import { InputError } from "../errors.js";
import type { ExchangeId } from "../exchanges/types.js";
import { CcxtPublicExchange } from "../exchanges/CcxtPublicExchange.js";
import { mockFundingRates } from "../mock/mockData.js";
import { exchanges } from "./marketSnapshot.js";

export function normalizeExchangeId(value: string): ExchangeId {
  const id = exchanges.find((candidate) => candidate === value);
  if (!id) throw new InputError("Unsupported paper exchange");
  return id;
}

function valid(price: number | undefined): price is number {
  return price !== undefined && Number.isFinite(price) && price > 0;
}

// A missed refresh must never replace a live price with a fixture.
export async function resolveMarkPrice(exchange: string, symbol: string) {
  const client = new CcxtPublicExchange(normalizeExchangeId(exchange));
  const funding = await client.getFundingRate(symbol).catch(() => undefined);
  if (valid(funding?.markPrice)) return funding.markPrice;
  const ticker = await client.getTicker(symbol).catch(() => undefined);
  return valid(ticker?.markPrice) ? ticker.markPrice : undefined;
}

export function samplePrice(exchange: string, symbol: string): number {
  const row = mockFundingRates.find((r) => r.exchange === exchange && r.symbol === symbol);
  if (!valid(row?.markPrice)) throw new InputError("Sample price unavailable");
  return row.markPrice;
}

export async function pairPrices(a: string, b: string, symbol: string, sample: boolean) {
  if (sample) return { prices: [samplePrice(a, symbol), samplePrice(b, symbol)], sample: true };
  const [first, second] = await Promise.all([
    resolveMarkPrice(a, symbol),
    resolveMarkPrice(b, symbol)
  ]);
  if (first !== undefined && second !== undefined) {
    return { prices: [first, second], sample: false };
  }
  throw new InputError("Live price unavailable. Retry later.");
}
