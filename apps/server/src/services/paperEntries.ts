import { randomUUID } from "node:crypto";
import {
  calculateLiquidation,
  roundMoney,
  type PaperPosition,
  type Trade
} from "@funding-arbitrage-console/core";

type Entry = Omit<PaperPosition, "id" | "entryPrice" | "liqPrice" | "status">;

export function createPosition(input: Entry): PaperPosition {
  const spot = input.legType === "spot";
  return {
    ...input,
    id: randomUUID(),
    entryPrice: input.markPrice,
    margin: roundMoney(spot ? input.notional : input.margin),
    leverage: spot ? 1 : input.leverage,
    maintMarginRate: spot ? 0 : input.maintMarginRate,
    liqPrice: spot ? 0 : calculateLiquidation(input).liqPrice,
    status: "open"
  };
}

export function createOpenTrade(
  position: PaperPosition,
  cost: { fee: number; slippageCost: number }
): Trade {
  const {
    accountId,
    side,
    symbol,
    exchange,
    notional,
    strategyType,
    legType,
    borrowRatePerDay,
    holdingDays,
    basisPnl
  } = position;
  return {
    id: randomUUID(),
    accountId,
    positionId: position.id,
    type: "open",
    side,
    symbol,
    exchange,
    price: position.entryPrice,
    notional,
    fee: cost.fee,
    slippageCost: cost.slippageCost,
    realizedPnl: -roundMoney(cost.fee + cost.slippageCost),
    createdAt: position.openedAt,
    strategyType,
    legType,
    meta: { legType, borrowRatePerDay, holdingDays, basisPnl }
  };
}
