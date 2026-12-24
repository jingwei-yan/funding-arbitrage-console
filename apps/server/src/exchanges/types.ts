import type { ExchangeId, FundingRate } from "@funding-arbitrage-console/core";
export type { ExchangeId, FundingRate } from "@funding-arbitrage-console/core";
export type Ticker = {
  exchange: ExchangeId;
  symbol: string;
  markPrice?: number;
  quoteVolume24h?: number;
};

export type MarketMeta = {
  exchange: ExchangeId;
  symbol: string;
  minOrderSize?: number;
  contractSize?: number;
  maintMarginRate?: number;
  makerFee: number;
  takerFee: number;
};

export interface Exchange {
  getFundingRate(symbol: string): Promise<FundingRate>;
  getFundingRates(symbols?: string[]): Promise<FundingRate[]>;
  getTicker(symbol: string): Promise<Ticker>;
  getMarketMeta(symbol: string): Promise<MarketMeta>;
}
