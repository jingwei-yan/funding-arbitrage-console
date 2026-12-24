import { randomUUID } from "node:crypto";
import {
  calculateOpenCost,
  roundMoney,
  type PaperAccount,
  type PaperPosition,
  type Side,
  type Trade,
  type OpenPaperArbitragePositionParams,
  type ClosePaperPositionPairParams,
  type PaperLegInput
} from "@funding-arbitrage-console/core";
import { getStore, saveStore, writePaper } from "../data/store.js";
import { InputError } from "../errors.js";
import type { ExchangeId } from "../exchanges/types.js";
import { normalizeExchangeId, pairPrices } from "./paperMarket.js";
import { defaultCosts, exitPair, samePair } from "./pairExit.js";
import { createOpenTrade, createPosition } from "./paperEntries.js";

export type PaperTradeResult = {
  account: PaperAccount;
  positions: PaperPosition[];
  trades: Trade[];
};

const DEFAULT_NOTIONAL = 1000;
const DEFAULT_LEVERAGE = 3;
const DEFAULT_MAINT_MARGIN_RATE = 0.005;

export async function openPaperArbitragePosition(
  params: OpenPaperArbitragePositionParams
): Promise<PaperTradeResult> {
  const strategyType = params.strategyType ?? "cross_exchange_perp";

  if (strategyType !== "cash_and_carry" && strategyType !== "cross_exchange_perp") {
    throw new InputError("Unsupported strategy");
  }
  if (params.samplePrice !== undefined && typeof params.samplePrice !== "boolean") {
    throw new InputError("Invalid price source");
  }
  if (!Number.isFinite(params.basisPnl ?? 0)) throw new InputError("Invalid basis PnL");
  const symbol = requireNonEmptyString(params.symbol, "symbol");
  const notional = params.notional ?? DEFAULT_NOTIONAL;
  const leverage = params.leverage ?? DEFAULT_LEVERAGE;
  const margin = params.marginPerLeg ?? notional / leverage;
  const feeRate = params.feeRate ?? defaultCosts.feeRate;
  const slippageBps = params.slippageBps ?? defaultCosts.slippageBps;
  const maintMarginRate = params.maintMarginRate ?? DEFAULT_MAINT_MARGIN_RATE;
  assertPositive("notional", notional);
  assertPositive("leverage", leverage);
  assertPositive("margin", margin);
  assertNonNegative("feeRate", feeRate);
  assertNonNegative("slippageBps", slippageBps);
  assertNonNegative("maintMarginRate", maintMarginRate);
  if (leverage < 1 || maintMarginRate * leverage >= 1) {
    throw new InputError("Invalid leverage or maintenance margin");
  }

  const cash = strategyType === "cash_and_carry";
  const carry = {
    borrowRatePerDay: params.borrowRatePerDay ?? defaultCosts.borrowRatePerDay,
    holdingDays: params.holdingDays ?? defaultCosts.holdingDays,
    basisPnl: params.basisPnl ?? 0
  };
  if (cash) {
    assertNonNegative("borrowRatePerDay", carry.borrowRatePerDay);
    assertPositive("holdingDays", carry.holdingDays);
  }

  const legA = normalizeLeg(params.legA, "legA");
  const legB = normalizeLeg(params.legB, "legB");
  if (!cash && (legA.side === legB.side || legA.exchange === legB.exchange)) {
    throw new InputError("Cross-exchange legs need opposite sides and distinct exchanges");
  }
  const { prices, sample } = await pairPrices(
    legA.exchange,
    legB.exchange,
    symbol,
    params.samplePrice ?? false
  );
  const cost = calculateOpenCost({ notional, feeRate, slippageBps });
  const capital = roundMoney(cash ? notional : margin) + roundMoney(margin);
  const expenses = roundMoney(2 * cost.totalCost);
  const required = roundMoney(capital + expenses);

  // Re-read available funds after price I/O while holding the write queue.
  return writePaper(async () => {
    const store = await getStore();
    if (!Number.isFinite(required) || required > store.account.equity)
      throw new InputError("Insufficient paper equity");
    const now = Date.now();
    const pairId = randomUUID();
    const accountId = store.account.id;
    const common = {
      pairId,
      accountId,
      symbol,
      notional,
      leverage,
      margin,
      maintMarginRate,
      strategyType,
      openedAt: now,
      samplePrice: sample,
      feeRate,
      slippageBps,
      ...(cash ? carry : {})
    };
    const positions = [
      createPosition({
        ...common,
        ...legA,
        markPrice: prices[0],
        legType: cash ? "spot" : "perp",
        side: cash ? "long" : legA.side
      }),
      createPosition({
        ...common,
        ...legB,
        markPrice: prices[1],
        legType: "perp",
        side: cash ? "short" : legB.side
      })
    ];
    const trades = positions.map((position) => createOpenTrade(position, cost));
    const account = {
      ...store.account,
      equity: roundMoney(store.account.equity - required),
      realizedPnl: roundMoney(store.account.realizedPnl - expenses),
      totalFees: roundMoney(store.account.totalFees + 2 * cost.fee)
    };
    await saveStore({
      ...store,
      account,
      positions: [...store.positions, ...positions],
      trades: [...store.trades, ...trades]
    });
    return { account, positions, trades };
  });
}

export async function closePaperPositionPair(
  params: ClosePaperPositionPairParams
): Promise<PaperTradeResult> {
  if (!Array.isArray(params.positionIds) || params.positionIds.length !== 2) {
    throw new InputError("A paper arbitrage pair must contain exactly two positions");
  }

  const feeRate = params.feeRate ?? defaultCosts.feeRate;
  const slippageBps = params.slippageBps ?? defaultCosts.slippageBps;
  assertNonNegative("feeRate", feeRate);
  assertNonNegative("slippageBps", slippageBps);

  const ids = new Set(params.positionIds);
  const initial = (await getStore()).positions.filter((p) => ids.has(p.id));
  const [a, b] = initial;
  if (
    !a ||
    !b ||
    !samePair(a, b) ||
    a.side === b.side ||
    initial.some((p) => p.status !== "open")
  ) {
    throw new InputError("Select both open legs of the same pair");
  }
  const { prices: markPrices } = await pairPrices(
    a.exchange,
    b.exchange,
    a.symbol,
    a.samplePrice ?? false
  );
  return writePaper(async () => {
    const store = await getStore();
    const legs = store.positions.filter((p) => ids.has(p.id) && p.status === "open");
    if (legs.length !== 2) throw new InputError("Pair is no longer open");
    const result = exitPair(
      store.account,
      legs.map((leg, i) => ({ ...leg, markPrice: markPrices[i] })),
      { feeRate: params.feeRate, slippageBps: params.slippageBps }
    );
    const closed = new Map(result.positions.map((p) => [p.id, p]));
    await saveStore({
      ...store,
      account: result.account,
      positions: store.positions.map((p) => closed.get(p.id) ?? p),
      trades: [...store.trades, ...result.trades]
    });
    return result;
  });
}

function normalizeLeg(
  leg: PaperLegInput | undefined,
  name: string
): { exchange: ExchangeId; side: Side } {
  if (!leg) {
    throw new InputError(name + " is required");
  }

  return {
    exchange: normalizeExchangeId(leg.exchange),
    side: normalizeSide(leg.side)
  };
}

function normalizeSide(side: string): Side {
  if (side === "long" || side === "short") {
    return side;
  }

  throw new InputError("Unsupported paper side: " + side);
}

function assertPositive(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new InputError(name + " must be greater than 0.");
  }
}

function assertNonNegative(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new InputError(name + " must be greater than or equal to 0.");
  }
}

function requireNonEmptyString(value: unknown, name: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new InputError(name + " is required");
  }

  return value.trim();
}
