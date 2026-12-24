import {
  applyFundingToAccount,
  calculateFundingSettlementAmount
} from "@funding-arbitrage-console/core";
import type { FundingSettlement, PaperAccount } from "@funding-arbitrage-console/core";
import { getStore, saveStore, writePaper, type ServerPaperPosition } from "../data/store.js";
import { CcxtPublicExchange } from "../exchanges/CcxtPublicExchange.js";
import { normalizeExchangeId } from "./paperMarket.js";
import { InputError } from "../errors.js";

export type SettlePositionFundingParams = {
  positionId: string;
  fundingTime?: number;
  rate?: number;
};

export type SettleAllOpenPositionsParams = {
  fundingTime?: number;
};

export type FundingSettlementResult =
  | {
      skipped: true;
      positionId: string;
      reason:
        | "position_not_found"
        | "position_not_open"
        | "already_settled"
        | "funding_rate_unavailable"
        | "not_perpetual"
        | "not_due";
    }
  | {
      skipped: false;
      settlement: FundingSettlement;
      account: PaperAccount;
    };

// Use the last completed exchange window, never the poll timestamp.
// Without a usable schedule do not invent a settlement.
export function completedWindow(next: number | undefined, hours: number, now: number) {
  const period = hours * 3_600_000;
  if (
    !next ||
    !Number.isSafeInteger(next) ||
    !Number.isSafeInteger(period) ||
    period <= 0 ||
    next <= now ||
    next - now > period
  )
    return undefined;
  return next - period;
}

export async function settlePositionFunding(
  params: SettlePositionFundingParams
): Promise<FundingSettlementResult> {
  const { positionId } = params;
  let { fundingTime, rate } = params;
  if (rate !== undefined && !Number.isFinite(rate)) throw new InputError("Invalid funding rate");
  if (
    fundingTime !== undefined &&
    (!Number.isSafeInteger(fundingTime) || fundingTime <= 0 || fundingTime > Date.now())
  ) {
    throw new InputError("Invalid settlement time");
  }
  const initial = (await getStore()).positions.find((p) => p.id === positionId);
  if (!initial) return { skipped: true, positionId, reason: "position_not_found" };
  if (initial.status !== "open") return { skipped: true, positionId, reason: "position_not_open" };
  if (initial.legType === "spot") return { skipped: true, positionId, reason: "not_perpetual" };

  if (rate === undefined) {
    if (initial.samplePrice)
      return { skipped: true, positionId, reason: "funding_rate_unavailable" };
    const exchange = new CcxtPublicExchange(normalizeExchangeId(initial.exchange));
    const quote = await exchange.getFundingRate(initial.symbol).catch(() => undefined);
    if (!quote || !Number.isFinite(quote.rate)) {
      return { skipped: true, positionId, reason: "funding_rate_unavailable" };
    }
    rate = quote.rate;
    fundingTime ??= completedWindow(quote.nextFundingTime, quote.intervalHours, Date.now());
  } else if (fundingTime === undefined) {
    throw new InputError("A manual rate requires a settlement time");
  }
  if (fundingTime === undefined || fundingTime < initial.openedAt) {
    return { skipped: true, positionId, reason: "not_due" };
  }
  const eventTime = fundingTime;
  const eventRate = rate;
  return writePaper(() => postSettlement(positionId, eventTime, eventRate));
}

async function postSettlement(
  positionId: string,
  fundingTime: number,
  rate: number
): Promise<FundingSettlementResult> {
  const store = await getStore();
  const position = store.positions.find((p) => p.id === positionId);
  if (!position) return { skipped: true, positionId, reason: "position_not_found" };
  if (position.status !== "open") return { skipped: true, positionId, reason: "position_not_open" };
  if (hasCursor(store, positionId, fundingTime)) {
    return { skipped: true, positionId, reason: "already_settled" };
  }

  const now = Date.now();
  const amount = calculateFundingSettlementAmount({
    side: position.side,
    rate,
    notional: position.notional
  });
  const settlement: FundingSettlement = {
    id: createId("paper-funding", now),
    accountId: position.accountId,
    positionId: position.id,
    symbol: position.symbol,
    exchange: position.exchange,
    rate,
    amount,
    createdAt: now
  };
  const account = applyFundingToAccount({
    account: store.account,
    settlementAmount: amount
  });

  await saveStore({
    ...store,
    account,
    fundingSettlements: [...store.fundingSettlements, settlement],
    settlementCursors: [
      ...store.settlementCursors,
      {
        positionId: position.id,
        fundingTime,
        createdAt: now
      }
    ]
  });

  return { skipped: false, settlement, account };
}

export async function settleAllOpenPositions(
  params: SettleAllOpenPositionsParams = {}
): Promise<FundingSettlementResult[]> {
  const store = await getStore();
  const openPositions = store.positions.filter((position) => position.status === "open");
  const results: FundingSettlementResult[] = [];

  for (const position of openPositions) {
    results.push(
      await settlePositionFunding({
        positionId: position.id,
        fundingTime: params.fundingTime
      })
    );
  }

  return results;
}

function hasCursor(
  store: { settlementCursors: Array<{ positionId: string; fundingTime?: number }> },
  positionId: string,
  fundingTime: number
): boolean {
  return store.settlementCursors.some(
    (cursor) => cursor.positionId === positionId && cursor.fundingTime === fundingTime
  );
}

function createId(prefix: string, time: number): string {
  return prefix + "-" + time + "-" + Math.random().toString(36).slice(2, 10);
}
