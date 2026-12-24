import {
  calculateEstimatedApr,
  calculateNetEdge,
  calculateSpread
} from "@funding-arbitrage-console/core";
import { readMarket } from "./marketSnapshot.js";
import type { ExchangeId, FundingRate } from "../exchanges/types.js";
import { mockFundingRates } from "../mock/mockData.js";

export type ScanSource = "live" | "partial" | "mock";
export type LiquidityLevel = "high" | "mid" | "low";
export type OpportunitySort = "spread" | "netEdge";

export type ArbOpportunity = {
  markPrice?: number;
  samplePrice?: boolean;
  symbol: string;
  legA: {
    exchange: ExchangeId;
    rate: number;
    side: "long" | "short";
  };
  legB: {
    exchange: ExchangeId;
    rate: number;
    side: "long" | "short";
  };
  spread: number;
  netEdge: number;
  predictedSpread?: number;
  estApr: number;
  netApr: number;
  liquidity: LiquidityLevel;
  intervalHours: number;
  nextFundingTime?: number;
  fakeOpportunity: boolean;
  direction: string;
};

export type ScanOptions = {
  sort?: OpportunitySort;
  threshold?: number;
  includeLowLiquidity?: boolean;
};

export type ScanResult = {
  source: ScanSource;
  updatedAt: string;
  errors: Record<string, string>;
  fundingRates: FundingRate[];
  opportunities: ArbOpportunity[];
};

const DEFAULT_THRESHOLD = 0.0001;

export async function getFundingRates(
  options: Pick<ScanOptions, "includeLowLiquidity"> = {}
): Promise<Omit<ScanResult, "opportunities">> {
  const result = await scan();
  const fundingRates = options.includeLowLiquidity
    ? result.fundingRates
    : result.fundingRates.filter((rate) => classifyLiquidity(rate.quoteVolume24h) !== "low");

  return {
    source: result.source,
    updatedAt: result.updatedAt,
    errors: result.errors,
    fundingRates
  };
}

export async function getOpportunities(
  options: ScanOptions = {}
): Promise<Omit<ScanResult, "fundingRates">> {
  const result = await scan();
  const { source, opportunities: baseOpportunities } = result;
  const threshold = options.threshold ?? DEFAULT_THRESHOLD;
  const sort = options.sort ?? "netEdge";
  const opportunities = baseOpportunities
    .filter((opportunity) => options.includeLowLiquidity || opportunity.liquidity !== "low")
    .filter((opportunity) => opportunity.spread >= threshold)
    .sort((left, right) => right[sort] - left[sort]);

  return {
    source,
    updatedAt: result.updatedAt,
    errors: result.errors,
    opportunities
  };
}

export async function scan(): Promise<ScanResult> {
  const snapshot = await readMarket();
  const empty = !snapshot.fundingRates.length;
  const fundingRates = empty ? mockFundingRates : snapshot.fundingRates;
  return {
    ...snapshot,
    source: empty ? "mock" : Object.keys(snapshot.errors).length ? "partial" : "live",
    fundingRates,
    opportunities: buildOpportunities(fundingRates).map((pair) => ({ ...pair, samplePrice: empty }))
  };
}

// Compare equivalent eight-hour flows. Raw quotes stay in the funding endpoint.
function comparableRate(row: FundingRate): FundingRate {
  const scale = 8 / row.intervalHours;
  return {
    ...row,
    intervalHours: 8,
    rate: row.rate * scale,
    predictedNextRate:
      row.predictedNextRate === undefined ? undefined : row.predictedNextRate * scale
  };
}

export function buildOpportunities(fundingRates: FundingRate[]): ArbOpportunity[] {
  const ratesBySymbol = new Map<string, FundingRate[]>();

  for (const rate of fundingRates) {
    const rates = ratesBySymbol.get(rate.symbol) ?? [];
    if (!rates.some((item) => item.exchange === rate.exchange)) {
      rates.push(comparableRate(rate));
    }
    ratesBySymbol.set(rate.symbol, rates);
  }

  const opportunities: ArbOpportunity[] = [];

  for (const [symbol, rates] of ratesBySymbol.entries()) {
    for (let i = 0; i < rates.length; i += 1) {
      for (let j = i + 1; j < rates.length; j += 1) {
        opportunities.push(buildOpportunity(symbol, rates[i], rates[j]));
      }
    }
  }

  return opportunities;
}

function buildOpportunity(symbol: string, first: FundingRate, second: FundingRate): ArbOpportunity {
  const highRateLeg = first.rate >= second.rate ? first : second;
  const lowRateLeg = first.rate >= second.rate ? second : first;
  const spread = calculateSpread(first.rate, second.rate);
  const netEdge = calculateNetEdge(spread, 2 * first.takerFee, 2 * second.takerFee);
  const intervalHours = first.intervalHours;
  const predictedSpread =
    first.predictedNextRate !== undefined && second.predictedNextRate !== undefined
      ? calculateSpread(first.predictedNextRate, second.predictedNextRate)
      : undefined;
  const liquidity = classifyLiquidity(
    Math.min(first.quoteVolume24h ?? 0, second.quoteVolume24h ?? 0)
  );

  return {
    symbol,
    markPrice: highRateLeg.markPrice ?? lowRateLeg.markPrice,
    legA: {
      exchange: highRateLeg.exchange,
      rate: highRateLeg.rate,
      side: "short"
    },
    legB: {
      exchange: lowRateLeg.exchange,
      rate: lowRateLeg.rate,
      side: "long"
    },
    spread,
    netEdge,
    predictedSpread,
    estApr: calculateEstimatedApr(spread, intervalHours),
    netApr: calculateEstimatedApr(netEdge, intervalHours),
    liquidity,
    intervalHours,
    nextFundingTime:
      first.nextFundingTime !== undefined && second.nextFundingTime !== undefined
        ? Math.min(first.nextFundingTime, second.nextFundingTime)
        : (first.nextFundingTime ?? second.nextFundingTime),
    fakeOpportunity: netEdge <= 0,
    direction: `short ${highRateLeg.exchange} / long ${lowRateLeg.exchange}`
  };
}

function classifyLiquidity(quoteVolume24h?: number): LiquidityLevel {
  const volume = quoteVolume24h ?? 0;

  if (volume >= 100_000_000) {
    return "high";
  }

  if (volume >= 10_000_000) {
    return "mid";
  }

  return "low";
}
