import { calculateUnrealizedPnl, shouldLiquidate } from "@funding-arbitrage-console/core";
import type { PaperAccount, PaperPosition, Trade } from "@funding-arbitrage-console/core";
import { getStore, saveStore, writePaper } from "../data/store.js";
import { exitPair, samePair } from "./pairExit.js";
import { resolveMarkPrice } from "./paperMarket.js";

export type RefreshPriceResult = {
  updated: PaperPosition[];
  skipped: Array<{ positionId: string; reason: string }>;
};

export type LiquidationEvent = {
  triggerPositionId: string;
  pairedPositionId?: string;
  account: PaperAccount;
  positions: PaperPosition[];
  trades: Trade[];
};

export async function refreshOpenPositionsMarkPrice(): Promise<RefreshPriceResult> {
  const store = await getStore();
  const updated: PaperPosition[] = [];
  const skipped: Array<{ positionId: string; reason: string }> = [];

  for (const position of store.positions.filter((item) => item.status === "open")) {
    if (position.samplePrice) continue;
    const price = await resolveMarkPrice(position.exchange, position.symbol);
    if (price === undefined) {
      skipped.push({ positionId: position.id, reason: "mark_price_unavailable" });
      continue;
    }

    updated.push({
      ...position,
      markPrice: price,
      unrealizedPnl: calculateUnrealizedPnl({
        side: position.side,
        entryPrice: position.entryPrice,
        markPrice: price,
        notional: position.notional
      })
    });
  }

  if (updated.length > 0) {
    await writePaper(async () => {
      const latestStore = await getStore();
      const updatedById = new Map(updated.map((position) => [position.id, position] as const));
      await saveStore({
        ...latestStore,
        positions: latestStore.positions.map((position) =>
          position.status === "open" ? (updatedById.get(position.id) ?? position) : position
        )
      });
    });
  }
  return { updated, skipped };
}

export async function checkAndLiquidatePositions(): Promise<LiquidationEvent[]> {
  return writePaper(liquidate);
}

async function liquidate(): Promise<LiquidationEvent[]> {
  const store = await getStore();
  let account = store.account;
  const positions = store.positions;
  const trades = [...store.trades];
  const events: LiquidationEvent[] = [];
  const closed = new Map<string, PaperPosition>();
  for (const position of positions) {
    if (
      position.status !== "open" ||
      position.legType === "spot" ||
      closed.has(position.id) ||
      position.liqPrice <= 0
    )
      continue;
    if (!shouldLiquidate(position)) continue;
    const pair = positions.filter((p) => p.status === "open" && samePair(p, position));
    if (pair.length !== 2) continue;
    const other = pair.find((p) => p.id !== position.id);
    if (!other || other.side === position.side) continue;
    const result = exitPair(account, [position, other], { triggerId: position.id });
    account = result.account;
    result.positions.forEach((p) => closed.set(p.id, p));
    trades.push(...result.trades);
    events.push({ triggerPositionId: position.id, pairedPositionId: other.id, ...result });
  }
  if (events.length) {
    await saveStore({
      ...store,
      account,
      positions: positions.map((p) => closed.get(p.id) ?? p),
      trades
    });
  }
  return events;
}
