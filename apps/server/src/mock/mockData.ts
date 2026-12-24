import type { FundingRate } from "../exchanges/types.js";

export const mockFundingRates: FundingRate[] = [
  {
    exchange: "binance",
    symbol: "BTC/USDT:USDT",
    rate: 0.00018,
    predictedNextRate: 0.00016,
    intervalHours: 8,
    nextFundingTime: Date.now() + 4 * 60 * 60 * 1000,
    markPrice: 68000,
    quoteVolume24h: 250000000,
    makerFee: 0.0002,
    takerFee: 0.0006
  },
  {
    exchange: "bybit",
    symbol: "BTC/USDT:USDT",
    rate: -0.00002,
    predictedNextRate: -0.00001,
    intervalHours: 8,
    nextFundingTime: Date.now() + 4 * 60 * 60 * 1000,
    markPrice: 68020,
    quoteVolume24h: 180000000,
    makerFee: 0.0002,
    takerFee: 0.0006
  },
  {
    exchange: "okx",
    symbol: "ETH/USDT:USDT",
    rate: 0.00012,
    intervalHours: 8,
    nextFundingTime: Date.now() + 4 * 60 * 60 * 1000,
    markPrice: 3600,
    quoteVolume24h: 90000000,
    makerFee: 0.0002,
    takerFee: 0.0006
  },
  {
    exchange: "gate",
    symbol: "ETH/USDT:USDT",
    rate: -0.00004,
    intervalHours: 8,
    nextFundingTime: Date.now() + 4 * 60 * 60 * 1000,
    markPrice: 3598,
    quoteVolume24h: 30000000,
    makerFee: 0.0002,
    takerFee: 0.0006
  },
  {
    exchange: "binance",
    symbol: "SOL/USDT:USDT",
    rate: 0.00009,
    intervalHours: 8,
    nextFundingTime: Date.now() + 4 * 60 * 60 * 1000,
    markPrice: 145,
    quoteVolume24h: 20000000,
    makerFee: 0.0002,
    takerFee: 0.0006
  },
  {
    exchange: "okx",
    symbol: "SOL/USDT:USDT",
    rate: -0.00003,
    intervalHours: 8,
    nextFundingTime: Date.now() + 4 * 60 * 60 * 1000,
    markPrice: 145.2,
    quoteVolume24h: 12000000,
    makerFee: 0.0002,
    takerFee: 0.0006
  }
];
