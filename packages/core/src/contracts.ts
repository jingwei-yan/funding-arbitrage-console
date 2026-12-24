import type {
  DiscoveryCandidate,
  HedgeabilityVerdict,
  Side,
  StrategyType,
  PaperAccount,
  PaperPosition,
  Trade,
  FundingSettlement
} from "./types.js";

export type ExchangeId = "binance" | "bybit" | "okx" | "gate";

export type FundingRate = {
  exchange: ExchangeId;
  symbol: string;
  rate: number;
  predictedNextRate?: number;
  intervalHours: number;
  nextFundingTime?: number;
  markPrice?: number;
  quoteVolume24h?: number;
  makerFee: number;
  takerFee: number;
};

export type Liquidity = "high" | "mid" | "low";

export type ArbOpportunity = {
  markPrice?: number;
  samplePrice?: boolean;
  symbol: string;
  legA: {
    exchange: ExchangeId;
    rate: number;
    side: Side;
  };
  legB: {
    exchange: ExchangeId;
    rate: number;
    side: Side;
  };
  spread: number;
  netEdge: number;
  predictedSpread?: number;
  estApr: number;
  netApr: number;
  liquidity: Liquidity;
  intervalHours: number;
  nextFundingTime?: number;
  fakeOpportunity: boolean;
  direction: string;
  strategyType?: StrategyType;
};

export type MiningCategory = "true" | "conditional" | "trap";

export type MiningSource = "live" | "partial" | "fallback_snapshot";

export type MinedOpportunity = DiscoveryCandidate & {
  pair?: ArbOpportunity;
  hedgeability: HedgeabilityVerdict;
  category: MiningCategory;
  strategyType: StrategyType;
  reason: string;
};

export type LedgerEvent = {
  id: string;
  type: "trade" | "funding";
  time: number;
  title: string;
  amount: number;
  meta?: Record<string, unknown>;
};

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

export type PaperSnapshot = {
  account: PaperAccount;
  positions: PaperPosition[];
  trades: Trade[];
  fundingSettlements: FundingSettlement[];
  ledger: LedgerEvent[];
};

export type AgentMode = "opportunity" | "trap" | "simulation_plan" | "paper_summary";

export type AgentResult = {
  title: string;
  summary: string;
  bullets: string[];
  riskLevel: "low" | "medium" | "high";
  nextActions: string[];
  disclaimer: string;
};

export type AgentSource = "rule_based" | "llm";

export type AgentProvider = "mimo" | "openai" | "openai_compatible";

export type AgentResponse = {
  ok: boolean;
  source: AgentSource;
  provider?: AgentProvider;
  model?: string;
  warning?: string;
  data: AgentResult;
  error?: string;
};
