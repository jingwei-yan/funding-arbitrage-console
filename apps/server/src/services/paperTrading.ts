import {
  calculateCashCarryNetReturn,
  calculateCloseResult,
  calculateLiquidation,
  calculateOpenCost,
  roundMoney
} from "@funding-arbitrage-console/core";
import type {
  PaperAccount,
  PaperLegType,
  PaperPosition,
  Side,
  StrategyType,
  Trade
} from "@funding-arbitrage-console/core";
import { getStore, saveStore, writePaper } from "../data/store.js";
import { randomUUID } from "node:crypto";
import { InputError } from "../errors.js";
import type { ExchangeId } from "../exchanges/types.js";
import { normalizeExchangeId, pairPrices } from "./paperMarket.js";

export type PaperLegInput = {
  exchange: string;
  side: Side;
  rate?: number;
};

export type OpenPaperArbitragePositionParams = {
  symbol: string;
  samplePrice?: boolean;
  legA: PaperLegInput;
  legB: PaperLegInput;
  notional?: number;
  leverage?: number;
  marginPerLeg?: number;
  feeRate?: number;
  slippageBps?: number;
  maintMarginRate?: number;
  strategyType?: StrategyType;
  borrowRatePerDay?: number;
  holdingDays?: number;
  basisPnl?: number;
};

export type ClosePaperPositionPairParams = {
  positionIds: string[];
  feeRate?: number;
  slippageBps?: number;
};

export type PaperTradeResult = {
  account: PaperAccount;
  positions: PaperPosition[];
  trades: Trade[];
};

const DEFAULT_NOTIONAL = 1000;
const DEFAULT_LEVERAGE = 3;
const DEFAULT_FEE_RATE = 0.0006;
const DEFAULT_SLIPPAGE_BPS = 5;
const DEFAULT_MAINT_MARGIN_RATE = 0.005;
const DEFAULT_BORROW_RATE_PER_DAY = 0.0002;
const DEFAULT_HOLDING_DAYS = 1;
const DEFAULT_BASIS_PNL = 0;
export async function openPaperArbitragePosition(
  params: OpenPaperArbitragePositionParams
): Promise<PaperTradeResult> {
  const strategyType = params.strategyType ?? "cross_exchange_perp";

  if (strategyType !== "cash_and_carry" && strategyType !== "cross_exchange_perp") {
    throw new InputError("Unsupported strategy");
  }
  if (params.samplePrice !== undefined && typeof params.samplePrice !== "boolean")
    throw new InputError("Invalid price source");
  if (!Number.isFinite(params.basisPnl ?? 0)) throw new InputError("Invalid basis PnL");
  const symbol = requireNonEmptyString(params.symbol, "symbol");
  const notional = params.notional ?? DEFAULT_NOTIONAL;
  const leverage = params.leverage ?? DEFAULT_LEVERAGE;
  const margin = params.marginPerLeg ?? notional / leverage;
  const feeRate = params.feeRate ?? DEFAULT_FEE_RATE;
  const slippageBps = params.slippageBps ?? DEFAULT_SLIPPAGE_BPS;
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
    borrowRatePerDay: params.borrowRatePerDay ?? DEFAULT_BORROW_RATE_PER_DAY,
    holdingDays: params.holdingDays ?? DEFAULT_HOLDING_DAYS,
    basisPnl: params.basisPnl ?? DEFAULT_BASIS_PNL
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
  const expenses = roundMoney(2 * (cost.fee + cost.slippageCost));
  const required = roundMoney(capital + expenses);

  // Re-read available funds after price I/O while holding the write queue.
  return writePaper(async () => {
    const store = await getStore();
    if (required > store.account.equity) throw new InputError("Insufficient paper equity");
    const now = Date.now();
    const pairId = randomUUID();
    const accountId = store.account.id;
    const common = { accountId, symbol, notional, now };
    const perp = {
      ...common,
      leverage,
      margin,
      maintMarginRate,
      strategyType,
      legType: "perp" as const
    };
    const first = cash
      ? createSpotPosition({ ...common, ...carry, exchange: legA.exchange, markPrice: prices[0] })
      : createOpenPosition({ ...perp, ...legA, markPrice: prices[0], index: "A" });
    const second = createOpenPosition({
      ...perp,
      ...legB,
      ...(cash ? carry : {}),
      side: cash ? "short" : legB.side,
      markPrice: prices[1],
      index: "B"
    });
    const positions = [first, second].map((position) => ({
      ...position,
      pairId,
      samplePrice: sample
    }));
    const trades = positions.map((position, index) =>
      createOpenTrade({
        accountId,
        position,
        fee: cost.fee,
        slippageCost: cost.slippageCost,
        now,
        index
      })
    );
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

  const feeRate = params.feeRate ?? DEFAULT_FEE_RATE;
  const slippageBps = params.slippageBps ?? DEFAULT_SLIPPAGE_BPS;
  assertNonNegative("feeRate", feeRate);
  assertNonNegative("slippageBps", slippageBps);

  const ids = new Set(params.positionIds);
  const initial = (await getStore()).positions.filter((p) => ids.has(p.id));
  const [a, b] = initial;
  if (
    !a ||
    !b ||
    a.accountId !== b.accountId ||
    a.symbol !== b.symbol ||
    a.pairId !== b.pairId ||
    a.openedAt !== b.openedAt ||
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
    const now = Date.now();
    const store = await getStore();
    const positionsToClose = store.positions.filter((p) => ids.has(p.id) && p.status === "open");
    if (positionsToClose.length !== 2) throw new InputError("Pair is no longer open");
    const strategyType = getPairStrategyType(positionsToClose);
    const cashCarryAdjustment =
      strategyType === "cash_and_carry"
        ? calculateCashCarryAdjustment(positionsToClose)
        : { borrowCost: 0, basisPnl: 0 };
    const closeTrades: Trade[] = [];
    const closedPositions = positionsToClose.map((position, index) => {
      const markPrice = markPrices[index];
      const exitPrice = markPrice;
      const closeResult = calculateCloseResult({
        side: position.side,
        entryPrice: position.entryPrice,
        exitPrice,
        notional: position.notional,
        feeRate,
        slippageBps
      });
      const adjustment =
        strategyType === "cash_and_carry" && index === 0
          ? roundMoney(cashCarryAdjustment.basisPnl - cashCarryAdjustment.borrowCost)
          : 0;
      const realizedPnl = roundMoney(closeResult.realizedPnl + adjustment);
      const closedPosition: PaperPosition = {
        ...position,
        markPrice,
        status: "closed",
        closedAt: now
      };
      const meta: Record<string, unknown> = {
        legType: position.legType
      };
      if (strategyType === "cash_and_carry" && index === 0) {
        meta.borrowCost = cashCarryAdjustment.borrowCost;
        meta.basisPnl = cashCarryAdjustment.basisPnl;
        meta.borrowRatePerDay = position.borrowRatePerDay ?? DEFAULT_BORROW_RATE_PER_DAY;
        meta.holdingDays = position.holdingDays ?? DEFAULT_HOLDING_DAYS;
      }
      closeTrades.push({
        id: createId("paper-trade-close", now, index),
        accountId: position.accountId,
        positionId: position.id,
        type: "close",
        side: position.side,
        symbol: position.symbol,
        exchange: position.exchange,
        price: roundMoney(exitPrice),
        notional: position.notional,
        fee: closeResult.fee,
        slippageCost: closeResult.slippageCost,
        realizedPnl,
        createdAt: now,
        strategyType,
        legType: position.legType,
        meta
      });
      return closedPosition;
    });
    const marginReturned = roundMoney(
      closedPositions.reduce((total, position) => total + position.margin, 0)
    );
    const realizedPnl = roundMoney(
      closeTrades.reduce((total, trade) => total + trade.realizedPnl, 0)
    );
    const closeFees = roundMoney(closeTrades.reduce((total, trade) => total + trade.fee, 0));
    const account: PaperAccount = {
      ...store.account,
      equity: roundMoney(store.account.equity + marginReturned + realizedPnl),
      realizedPnl: roundMoney(store.account.realizedPnl + realizedPnl),
      totalFees: roundMoney(store.account.totalFees + closeFees)
    };
    const closedPositionById = new Map(
      closedPositions.map((position) => [position.id, position] as const)
    );

    await saveStore({
      ...store,
      account,
      positions: store.positions.map((position) => closedPositionById.get(position.id) ?? position),
      trades: [...store.trades, ...closeTrades]
    });

    return { account, positions: closedPositions, trades: closeTrades };
  });
}

function createOpenPosition(params: {
  accountId: string;
  exchange: ExchangeId;
  symbol: string;
  side: Side;
  notional: number;
  leverage: number;
  margin: number;
  maintMarginRate: number;
  markPrice: number;
  now: number;
  index: string;
  strategyType: StrategyType;
  legType: PaperLegType;
  borrowRatePerDay?: number;
  holdingDays?: number;
  basisPnl?: number;
}): PaperPosition {
  const entryPrice = params.markPrice;
  const liquidation = calculateLiquidation({
    side: params.side,
    markPrice: entryPrice,
    leverage: params.leverage,
    margin: params.margin,
    maintMarginRate: params.maintMarginRate
  });

  return withCashCarryFields(
    {
      id: createId("paper-position-" + params.index, params.now, 0),
      accountId: params.accountId,
      exchange: params.exchange,
      symbol: params.symbol,
      side: params.side,
      notional: params.notional,
      leverage: params.leverage,
      entryPrice: roundMoney(entryPrice),
      markPrice: roundMoney(params.markPrice),
      margin: roundMoney(params.margin),
      maintMarginRate: params.maintMarginRate,
      liqPrice: roundMoney(liquidation.liqPrice),
      status: "open",
      openedAt: params.now,
      strategyType: params.strategyType,
      legType: params.legType
    },
    params
  );
}

function createSpotPosition(params: {
  accountId: string;
  exchange: ExchangeId;
  symbol: string;
  notional: number;
  markPrice: number;
  now: number;
  borrowRatePerDay: number;
  holdingDays: number;
  basisPnl: number;
}): PaperPosition {
  const entryPrice = params.markPrice;

  return {
    id: createId("paper-position-spot", params.now, 0),
    accountId: params.accountId,
    exchange: params.exchange,
    symbol: params.symbol,
    side: "long",
    notional: params.notional,
    leverage: 1,
    entryPrice: roundMoney(entryPrice),
    markPrice: roundMoney(params.markPrice),
    margin: roundMoney(params.notional),
    maintMarginRate: 0,
    liqPrice: 0,
    status: "open",
    openedAt: params.now,
    strategyType: "cash_and_carry",
    legType: "spot",
    borrowRatePerDay: params.borrowRatePerDay,
    holdingDays: params.holdingDays,
    basisPnl: params.basisPnl
  };
}

function withCashCarryFields(
  position: PaperPosition,
  params: { borrowRatePerDay?: number; holdingDays?: number; basisPnl?: number }
): PaperPosition {
  if (position.strategyType !== "cash_and_carry") {
    return position;
  }

  return {
    ...position,
    borrowRatePerDay: params.borrowRatePerDay,
    holdingDays: params.holdingDays,
    basisPnl: params.basisPnl
  };
}

function createOpenTrade(params: {
  accountId: string;
  position: PaperPosition;
  fee: number;
  slippageCost: number;
  now: number;
  index: number;
}): Trade {
  return {
    id: createId("paper-trade-open", params.now, params.index),
    accountId: params.accountId,
    positionId: params.position.id,
    type: "open",
    side: params.position.side,
    symbol: params.position.symbol,
    exchange: params.position.exchange,
    price: params.position.entryPrice,
    notional: params.position.notional,
    fee: params.fee,
    slippageCost: params.slippageCost,
    realizedPnl: -roundMoney(params.fee + params.slippageCost),
    createdAt: params.now,
    strategyType: params.position.strategyType,
    legType: params.position.legType,
    meta: {
      legType: params.position.legType,
      borrowRatePerDay: params.position.borrowRatePerDay,
      holdingDays: params.position.holdingDays,
      basisPnl: params.position.basisPnl
    }
  };
}

function getPairStrategyType(positions: PaperPosition[]): StrategyType {
  return positions.some((position) => position.strategyType === "cash_and_carry")
    ? "cash_and_carry"
    : "cross_exchange_perp";
}

function calculateCashCarryAdjustment(positions: PaperPosition[]): {
  borrowCost: number;
  basisPnl: number;
} {
  const base =
    positions.find((position) => position.strategyType === "cash_and_carry") ?? positions[0];
  const result = calculateCashCarryNetReturn({
    notional: base.notional,
    fundingRate: 0,
    intervalHours: 8,
    cycles: 0,
    basisPnl: base.basisPnl ?? DEFAULT_BASIS_PNL,
    openFeeRate: 0,
    closeFeeRate: 0,
    slippageBps: 0,
    borrowRatePerDay: base.borrowRatePerDay ?? DEFAULT_BORROW_RATE_PER_DAY,
    holdingDays: base.holdingDays ?? DEFAULT_HOLDING_DAYS
  });

  return {
    borrowCost: roundMoney(result.borrowCost),
    basisPnl: roundMoney(result.basisPnl)
  };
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

function createId(prefix: string, time: number, index: number): string {
  return prefix + "-" + time + "-" + index + "-" + Math.random().toString(36).slice(2, 10);
}
