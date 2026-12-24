import { randomUUID } from "node:crypto";
import {
  calculateCloseResult,
  roundMoney,
  type PaperAccount,
  type PaperPosition,
  type Trade
} from "@funding-arbitrage-console/core";

export const defaultCosts = {
  feeRate: 0.0006,
  slippageBps: 5,
  borrowRatePerDay: 0.0002,
  holdingDays: 1
} as const;

export function samePair(a: PaperPosition, b: PaperPosition) {
  return (
    a.accountId === b.accountId &&
    a.symbol === b.symbol &&
    a.openedAt === b.openedAt &&
    a.pairId === b.pairId
  );
}

// Both exits use the same journal entries. Only the triggering leg is liquidated.
export function exitPair(
  account: PaperAccount,
  legs: PaperPosition[],
  options: { triggerId?: string; feeRate?: number; slippageBps?: number } = {}
) {
  const now = Date.now();
  const trades = legs.map((leg): Trade => {
    const result = calculateCloseResult({
      side: leg.side,
      entryPrice: leg.entryPrice,
      exitPrice: leg.markPrice,
      notional: leg.notional,
      feeRate: options.feeRate ?? leg.feeRate ?? defaultCosts.feeRate,
      slippageBps: options.slippageBps ?? leg.slippageBps ?? defaultCosts.slippageBps
    });
    const carry =
      leg.legType === "spot"
        ? {
            borrowCost: roundMoney(
              leg.notional *
                (leg.borrowRatePerDay ?? defaultCosts.borrowRatePerDay) *
                (leg.holdingDays ?? defaultCosts.holdingDays)
            ),
            basisPnl: leg.basisPnl ?? 0,
            borrowRatePerDay: leg.borrowRatePerDay,
            holdingDays: leg.holdingDays
          }
        : undefined;
    return {
      id: randomUUID(),
      accountId: leg.accountId,
      positionId: leg.id,
      type: leg.id === options.triggerId ? "liquidation" : "close",
      side: leg.side,
      symbol: leg.symbol,
      exchange: leg.exchange,
      price: leg.markPrice,
      notional: leg.notional,
      fee: result.fee,
      slippageCost: result.slippageCost,
      realizedPnl: roundMoney(
        result.realizedPnl + (carry?.basisPnl ?? 0) - (carry?.borrowCost ?? 0)
      ),
      createdAt: now,
      strategyType: leg.strategyType,
      legType: leg.legType,
      meta: carry
    };
  });
  const positions = legs.map(
    (leg): PaperPosition => ({
      ...leg,
      status: leg.id === options.triggerId ? "liquidated" : "closed",
      closedAt: now,
      unrealizedPnl: 0
    })
  );
  const margin = legs.reduce((sum, p) => sum + p.margin, 0);
  const pnl = trades.reduce((sum, t) => sum + t.realizedPnl, 0);
  const fees = trades.reduce((sum, t) => sum + t.fee, 0);
  return {
    positions,
    trades,
    account: {
      ...account,
      equity: roundMoney(account.equity + margin + pnl),
      realizedPnl: roundMoney(account.realizedPnl + pnl),
      totalFees: roundMoney(account.totalFees + fees)
    }
  };
}
