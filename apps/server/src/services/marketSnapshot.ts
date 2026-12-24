import { config } from "../config.js";
import { CcxtPublicExchange } from "../exchanges/CcxtPublicExchange.js";
import type { ExchangeId, FundingRate } from "../exchanges/types.js";

export const exchanges: ExchangeId[] = ["binance", "bybit", "okx", "gate"];

export type MarketSnapshot = {
  updatedAt: string;
  errors: Record<string, string>;
  fundingRates: FundingRate[];
};

async function collect(): Promise<MarketSnapshot> {
  const errors: Record<string, string> = {};
  const batches = await Promise.allSettled(
    exchanges.map(async (id) => new CcxtPublicExchange(id).getFundingRates())
  );
  const fundingRates: FundingRate[] = [];
  batches.forEach((batch, index) => {
    const id = exchanges[index];
    if (batch.status === "rejected") {
      errors[id] = "Public market data unavailable";
      return;
    }
    const valid = batch.value.filter(
      (row) =>
        row.symbol &&
        Number.isFinite(row.rate) &&
        Number.isFinite(row.intervalHours) &&
        row.intervalHours > 0
    );
    if (!valid.length || valid.length !== batch.value.length) {
      errors[id] = "Missing or invalid funding rates";
    }
    fundingRates.push(...valid);
  });
  return { fundingRates, errors, updatedAt: new Date().toISOString() };
}

// Share the cold request too. Consumers filter their own copy after collection.
export function snapshotReader(load: () => Promise<MarketSnapshot>, ttl: number) {
  let cached: MarketSnapshot | undefined;
  let expires = 0;
  let pending: Promise<MarketSnapshot> | undefined;
  return async () => {
    if (cached && Date.now() < expires) return cached;
    pending ??= load()
      .then((snapshot) => {
        cached = snapshot;
        expires = Date.now() + ttl;
        return snapshot;
      })
      .finally(() => {
        pending = undefined;
      });
    return pending;
  };
}

export const readMarket = snapshotReader(collect, config.cacheMs);
