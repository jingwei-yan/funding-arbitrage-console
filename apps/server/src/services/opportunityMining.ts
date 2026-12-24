import { buildOpportunities, type ArbOpportunity } from "./scanner.js";
import { mockFundingRates } from "../mock/mockData.js";
import {
  buildDiscoveryCandidate,
  isExtremeFundingRate,
  judgeHedgeability
} from "@funding-arbitrage-console/core";
import type {
  DiscoveryCandidate,
  HedgeabilityInput,
  HedgeabilityVerdict,
  StrategyType
} from "@funding-arbitrage-console/core";
import { readMarket } from "./marketSnapshot.js";
import type { ExchangeId, FundingRate } from "../exchanges/types.js";

export type MiningSource = "live" | "partial" | "fallback_snapshot";
export type MiningCategory = "true" | "conditional" | "trap";

export type MinedOpportunity = {
  pair?: ArbOpportunity;
  symbol: string;
  exchange: string;
  rawRate: number;
  intervalHours: number;
  dailyRate: number;
  annualizedRate: number;
  change24h?: number;
  intervalShortened: boolean;
  trendDirection: "long_crowded" | "short_crowded";
  singleSidedStrength: "mild" | "clear" | "severe";
  hedgeability: HedgeabilityVerdict;
  category: MiningCategory;
  strategyType: StrategyType;
  reason: string;
};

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

  if (fundingRates.length === 0) {
    return {
      source: "fallback_snapshot",
      updatedAt,
      errors,
      data: applyResultOptions(
        buildFallbackSnapshot().filter((item) => isExtremeFundingRate(item.dailyRate, threshold)),
        includeTraps,
        limit
      )
    };
  }

  return {
    source: Object.keys(errors).length === 0 ? "live" : "partial",
    updatedAt,
    errors,
    data: applyResultOptions(buildMinedOpportunities(fundingRates, threshold), includeTraps, limit)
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
  const secondLegExists = Boolean(pair);
  const liquidityOk = pair
    ? pair.liquidity !== "low"
    : (fundingRate.quoteVolume24h ?? 0) >= MIN_LIQUIDITY_USD;
  const hedgeability = judgeHedgeability({
    secondLegExists,
    strategyType: pair ? "cross_exchange_perp" : "cash_and_carry",
    liquidityOk,
    spotBorrowAvailable: undefined,
    marginAssetRisk: "low"
  });
  const strategyType: StrategyType = secondLegExists ? "cross_exchange_perp" : "cash_and_carry";

  return {
    pair,
    ...fromCandidate({
      candidate,
      hedgeability,
      strategyType,
      reason: buildReason(hedgeability, strategyType)
    })
  };
}

function buildFallbackSnapshot(): MinedOpportunity[] {
  const trueHedgeability = judgeHedgeability({
    secondLegExists: true,
    liquidityOk: true,
    depthUsd: 180_000_000,
    spotBorrowAvailable: true,
    spotBorrowRate: 0.0002,
    marginAssetRisk: "low"
  });
  const conditionalHedgeability = judgeHedgeability({
    secondLegExists: true,
    liquidityOk: true,
    depthUsd: 48_000_000,
    spotBorrowAvailable: undefined,
    marginAssetRisk: "low"
  });
  const trapHedgeability = judgeHedgeability({
    secondLegExists: false,
    liquidityOk: true,
    depthUsd: 32_000_000,
    spotBorrowAvailable: undefined,
    marginAssetRisk: "low"
  });

  return [
    fromCandidate({
      candidate: buildDiscoveryCandidate({
        symbol: "BTC/USDT:USDT",
        exchange: "binance",
        rawRate: 0.0014,
        intervalHours: 8,
        change24h: 0.18
      }),
      hedgeability: trueHedgeability,
      strategyType: "cross_exchange_perp",
      reason: "跨交易所存在可对冲腿，流动性满足要求，可作为真机会继续观察。"
    }),
    fromCandidate({
      candidate: buildDiscoveryCandidate({
        symbol: "ETH/USDT:USDT",
        exchange: "okx",
        rawRate: -0.0011,
        intervalHours: 8,
        change24h: -0.22
      }),
      hedgeability: conditionalHedgeability,
      strategyType: "cross_exchange_perp",
      reason: "资金费率极端且存在第二交易所，但借贷可得性暂不可确认，需要保守处理。"
    }),
    fromCandidate({
      candidate: buildDiscoveryCandidate({
        symbol: "ALT/USDT:USDT",
        exchange: "gate",
        rawRate: 0.002,
        intervalHours: 4,
        change24h: 0.56
      }),
      hedgeability: trapHedgeability,
      strategyType: "cash_and_carry",
      reason: "资金费率极端，但缺少可对冲腿，裸吃费率风险很高。"
    })
  ]
    .map((item) => {
      const quotes = mockFundingRates
        .filter((row) => row.symbol === item.symbol)
        .map((row) => (row.exchange === item.exchange ? { ...row, rate: item.rawRate } : row));
      const [pair] = buildOpportunities(quotes);
      return pair ? { ...item, pair: { ...pair, samplePrice: true } } : item;
    })
    .sort((left, right) => Math.abs(right.dailyRate) - Math.abs(left.dailyRate));
}

function fromCandidate(params: {
  candidate: DiscoveryCandidate;
  hedgeability: HedgeabilityVerdict;
  strategyType: StrategyType;
  reason: string;
}): MinedOpportunity {
  return {
    symbol: params.candidate.symbol,
    exchange: params.candidate.exchange,
    rawRate: params.candidate.rawRate,
    intervalHours: params.candidate.intervalHours,
    dailyRate: params.candidate.dailyRate,
    annualizedRate: params.candidate.annualizedRate,
    change24h: params.candidate.change24h,
    intervalShortened: params.candidate.intervalShortened,
    trendDirection: params.candidate.trendDirection,
    singleSidedStrength: params.candidate.singleSidedStrength,
    hedgeability: params.hedgeability,
    category: toCategory(params.hedgeability),
    strategyType: params.strategyType,
    reason: params.reason
  };
}

function toCategory(hedgeability: HedgeabilityVerdict): MiningCategory {
  if (hedgeability.hedgeable === "true") {
    return "true";
  }

  if (hedgeability.hedgeable === "conditional") {
    return "conditional";
  }

  return "trap";
}

function buildReason(hedgeability: HedgeabilityVerdict, strategyType: StrategyType): string {
  if (hedgeability.hedgeable === "false") {
    return hedgeability.reason;
  }

  if (hedgeability.hedgeable === "conditional") {
    return strategyType === "cash_and_carry"
      ? hedgeability.reason + " 当前仅标记为 cash-and-carry 候选，不假设一定可交易。"
      : hedgeability.reason;
  }

  return hedgeability.reason;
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

function applyResultOptions(
  opportunities: MinedOpportunity[],
  includeTraps: boolean,
  limit: number
): MinedOpportunity[] {
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : DEFAULT_LIMIT;

  return opportunities
    .filter((opportunity) => includeTraps || opportunity.category !== "trap")
    .sort((left, right) => Math.abs(right.dailyRate) - Math.abs(left.dailyRate))
    .slice(0, safeLimit);
}
