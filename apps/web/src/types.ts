import type {
  ArbOpportunity,
  MinedOpportunity,
  MiningSource,
  Side
} from "@funding-arbitrage-console/core";
export type {
  AgentMode,
  AgentResponse,
  AgentResult,
  AgentSource,
  AgentProvider,
  ArbOpportunity,
  MinedOpportunity,
  MiningCategory,
  MiningSource,
  ExchangeId,
  Side,
  Liquidity,
  StrategyType,
  PaperLegType,
  PaperAccount,
  PaperPosition,
  Trade as PaperTrade,
  FundingSettlement,
  LedgerEvent
} from "@funding-arbitrage-console/core";
export type ApiSource = "live" | "partial" | "mock";

export type OpportunitiesResponse = {
  ok: boolean;
  source: ApiSource;
  updatedAt: string;
  errors: Record<string, string>;
  data: ArbOpportunity[];
};

export type ActiveTab =
  | "opportunityMining"
  | "scanner"
  | "calculator"
  | "liquidation"
  | "paper"
  | "monitor"
  | "education"
  | "aiCoach";

export type CalculatorSeed = {
  symbol: string;
  legA: ArbOpportunity["legA"];
  legB: ArbOpportunity["legB"];
  notional: number;
  cycles: number;
  intervalHours: number;
  slippageBps: number;
};

export type LiquidationSeed = {
  symbol: string;
  markPrice: number;
  legA: {
    side: Side;
  };
  legB: {
    side: Side;
  };
  leverage: number;
  margin: number;
  maintMarginRate: number;
};

export type PaperSeed = ArbOpportunity;

export type MiningResponse = {
  ok: boolean;
  source: MiningSource;
  updatedAt: string;
  errors: Record<string, string>;
  data: MinedOpportunity[];
};
