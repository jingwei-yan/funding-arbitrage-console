import { buildOpportunities } from "./scanner.js";
import { mockFundingRates } from "../mock/mockData.js";
import {
  buildDiscoveryCandidate,
  isExtremeFundingRate,
  judgeHedgeability,
  type ArbOpportunity,
  type FundingRate,
  type MinedOpportunity,
  type MiningSource,
  type StrategyType
} from "@funding-arbitrage-console/core";
import { readMarket } from "./marketSnapshot.js";
export type MineOpportunitiesParams = {
  threshold?: number;
  limit?: number;
  includeTraps?: boolean;
};

export type MiningResult = {
  source: MiningSource;
  updatedAt: string;
  errors: Record<string, string>;
  data: MinedOpportunity[];
};

const DEFAULT_THRESHOLD = 0.003;
const DEFAULT_LIMIT = 50;
const MIN_LIQUIDITY_USD = 10_000_000;

export async function mineOpportunities(
  params: MineOpportunitiesParams = {}
): Promise<MiningResult> {
  const threshold = params.threshold ?? DEFAULT_THRESHOLD;
  const limit = params.limit ?? DEFAULT_LIMIT;
  const includeTraps = params.includeTraps ?? true;
  const { fundingRates, errors, updatedAt } = await readMarket();

  const sample = !fundingRates.length;
  const rows = buildMinedOpportunities(sample ? mockFundingRates : fundingRates, threshold);
  return {
    source: sample ? "fallback_snapshot" : Object.keys(errors).length ? "partial" : "live",
    updatedAt,
    errors,
    data: rows
      .filter((row) => includeTraps || row.category !== "trap")
      .slice(0, Math.floor(limit))
      .map((row) =>
        sample && row.pair ? { ...row, pair: { ...row.pair, samplePrice: true } } : row
      )
  };
}

export function buildMinedOpportunities(
  fundingRates: FundingRate[],
  threshold = DEFAULT_THRESHOLD
): MinedOpportunity[] {
  const pairs = indexPairs(fundingRates);

  return fundingRates
    .map((rate) => buildMinedOpportunity(rate, pairs.get(rate.symbol + "@" + rate.exchange)))
    .filter((opportunity) => isExtremeFundingRate(opportunity.dailyRate, threshold))
    .sort((left, right) => Math.abs(right.dailyRate) - Math.abs(left.dailyRate));
}

function buildMinedOpportunity(fundingRate: FundingRate, pair?: ArbOpportunity): MinedOpportunity {
  const candidate = buildDiscoveryCandidate({
    symbol: fundingRate.symbol,
    exchange: fundingRate.exchange,
    rawRate: fundingRate.rate,
    intervalHours: fundingRate.intervalHours
  });
  const strategyType: StrategyType = pair ? "cross_exchange_perp" : "cash_and_carry";
  const hedgeability = judgeHedgeability({
    secondLegExists: !!pair,
    strategyType,
    liquidityOk: pair
      ? pair.liquidity !== "low"
      : (fundingRate.quoteVolume24h ?? 0) >= MIN_LIQUIDITY_USD
  });
  // A viable hedge can still lose money after the four fills.
  const needsReview = hedgeability.hedgeable === "conditional" || (pair && pair.netEdge <= 0);
  const category =
    hedgeability.hedgeable === "false" ? "trap" : needsReview ? "conditional" : "true";
  const reason =
    category === "conditional" && pair && pair.netEdge <= 0
      ? "单周期费差不足以覆盖开平仓手续费。"
      : hedgeability.reason;
  return { ...candidate, pair, hedgeability, category, strategyType, reason };
}

// A single extreme quote is not a pair. Link only observed counterparties.
function indexPairs(rates: FundingRate[]) {
  const best = new Map<string, ArbOpportunity>();
  for (const pair of buildOpportunities(rates)) {
    for (const leg of [pair.legA, pair.legB]) {
      const key = pair.symbol + "@" + leg.exchange;
      const current = best.get(key);
      if (!current || pair.netEdge > current.netEdge) best.set(key, pair);
    }
  }
  return best;
}
