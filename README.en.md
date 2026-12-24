# Funding Arbitrage Console

[中文](README.md) · English · [Hosted demo](https://funding-arbitrage-console.onrender.com)

Compare perpetual funding rates across exchanges and trace the cost of a hedge through a paper account. Start with one quote, find a matching contract, estimate the spread after fees, then reconcile fills and funding in the ledger. The console uses public data, requires no exchange credentials and never submits live orders.

![Opportunity dashboard showing the FALLBACK teaching dataset](docs/console.png)

## Run locally

Use Node.js 22 or 24 and npm from the repository root.

```sh
npm ci
npm run dev
```

Open the [web app](http://localhost:5173) and [API health check](http://localhost:3001/api/health). The hosted demo may run a different revision. Use a local build to reproduce this branch.

| Command | Purpose |
| --- | --- |
| `npm test` | Build core and run calculation and server tests with a temporary ledger |
| `npm run check` | Run tests and build all workspaces |
| `npm run build && npm start` | Serve the built UI and API through Express on port 3001 |

## Reconcile a paper trade

1. In Opportunity Mining (机会挖掘), check the source and timestamp. If all feeds fail, the app labels its teaching data as FALLBACK. A second quote for the same contract is required for a paired calculation.
2. Adjust notional, holding periods and slippage in the calculator (收益计算). Inspect margin on each leg under liquidation risk (爆仓风险). A hedge can still suffer a liquidation on one leg.
3. Choose 模拟建仓 in the opportunity table. Confirm the sides and price source. Close the pair and compare fills, funding and available balance in 模拟盘. Manual settlement writes to the paper ledger.

**Cost check** — With 1,000 USDT per leg, unchanged prices and zero net funding, opening and closing both legs produces four fills. At a 0.06% fee and 5 basis points of slippage per fill, fees total 2.40 and slippage totals 2.00. A starting balance of 10,000 ends at **9,995.60 USDT**. Slippage is charged once per fill as a separate cost.

## Assumptions and limits

- **Data** — CCXT reads public quotes from Binance, Bybit, OKX and Gate. Scanning and mining share a cached snapshot. A partial outage preserves available quotes. A failed refresh keeps the previous public mark and never substitutes a sample price.
- **Spread** — Mining screens absolute daily rates. The scanner compares `raw rate × 8 / interval hours`, shorts the higher rate and goes long the lower one. The one-period estimate is `high − low − 2 × (taker fee A + taker fee B)`. The calculator accounts for slippage separately. Annualization assumes constant rates.
- **Funding** — Every 30 seconds the server checks public perpetual positions for the latest completed funding window. A position and window can settle only once automatically. Missing schedules are skipped. The estimate uses the current quote and does not backfill missed windows. Manual settlements are separate simulation events.
- **Cash and carry** — Spot legs receive no funding. Contract prices approximate spot prices. Borrowing costs and basis are scenario inputs. Liquidation uses simplified margin assumptions without exchange tiers or order matching.
- **Storage** — Account `equity` is available balance after reserving margin. A single process serializes writes and atomically replaces a JSON file. All users share one account. Reset clears its history. Run one instance in a trusted environment and restrict access to write endpoints.

## Configuration and source

Optionally copy [.env.example](.env.example) to `.env` at the root and restart. Defaults are `PORT=3001` and `PAPER_DATA_DIR=apps/server/data` containing `store.json`. Set `MARKET_CACHE_MS`, `EXCHANGE_TIMEOUT_MS` and `EXCHANGE_PROXY` to tune caching, timeouts and proxy access.

The coach uses local rules without `LLM_API_KEY`. Review the provider endpoint, model and outbound data before enabling an external model. Keep credentials on the server.

| Directory | Responsibility |
| --- | --- |
| [packages/core/src](packages/core/src) | Funding, costs, returns and risk calculations |
| [apps/server/src/services](apps/server/src/services) | Snapshots, pairing, paper trades and settlement |
| [apps/server/src/routes](apps/server/src/routes) | Raw rates at `/api/funding-rates`, pairs at `/api/opportunities`, mining at `/api/mining/opportunities`, ledger at `/api/paper/ledger` |
| [apps/web/src/screens](apps/web/src/screens) | React screens and interactions |

[MIT license](LICENSE)
