# Funding Arbitrage Console

[中文](README.md) · English · [Hosted demo](https://funding-arbitrage-console.onrender.com) · [Market view](docs/console.png) · [MIT](LICENSE)

**A funding-rate explorer and paper trading workbench for perpetual contracts.** Compare the same contract across Binance, Bybit, OKX and Gate, estimate holding costs, inspect liquidation risk on each leg and reconcile fills against a paper ledger. The Chinese UI calls the workbench ArbiLearn.

The app uses public quotes and never submits exchange orders. You can explore the calculations or run the full TypeScript application without exchange credentials.

## What you can do

| Screen | Question | Output |
| --- | --- | --- |
| Opportunity Mining · 机会挖掘 | Which individual quotes warrant a closer look? | Absolute daily rate, matching contract and volume checks |
| Standard Learning · 标准教学 | How do different funding intervals compare? | Cross-exchange pairs, eight-hour spreads and rankings after fees |
| Calculator · 收益计算 | How many periods cover execution costs? | Funding on each leg, four fills, slippage, net result and break-even period |
| Liquidation · 爆仓风险 | Which leg has less room to move? | Estimated liquidation prices and safety margins by side, leverage and maintenance rate |
| Paper Trading and Monitor · 模拟盘与监控 | Why did available balance change? | Positions, fills, funding payments, ledger and position alerts |
| Education and AI Coach · 学习说明与 AI 教练 | How should I read the results? | Explanations and four worked scenarios using local rules or an optional model |

## Quick start

Use Node.js 22 or 24 and npm at the repository root. No configuration is required. The hosted demo may run a different revision.

```sh
npm ci
npm run dev
```

Open the [workbench](http://localhost:5173) and [health endpoint](http://localhost:3001/api/health). Check the source label. `partial` means some feeds are unavailable. `mock` and `fallback_snapshot` identify teaching data. The scanner and mining screen use separate offline examples and can show different rates.

## From spreads to ledger entries

### Estimate the cost of holding a pair

Enter the BTC example below in 收益计算. Each leg has 1,000 USDT in notional. Short A at 0.14% per eight hours and go long B at −0.002% over the same interval. Each fill costs 0.06% in fees and five basis points in slippage. The form takes decimal rates, so enter `0.0014` for 0.14%.

![Calculator showing both legs, the cost breakdown and the break-even period](docs/calculator.png)

The two legs earn **1.42 USDT** in one period. Entering and exiting both legs costs 2.40 in fees and 2.00 in slippage. The one-period result is **−2.98 USDT**. At constant rates the pair needs four periods to cover the 4.40 round trip. The scanner deducts fees. The calculator also deducts slippage.

### Reconcile the paper account

Choose 模拟建仓 on a paired quote, confirm the position, click 手动结算资金费 and close the pair. This separate example uses fixed sample prices and default costs. Manual settlement applies 0.01% to both perpetual legs, with opposite signs for the long and short.

![Paper ledger showing two entries, offsetting funding payments and two exits](docs/ledger.png)

The +0.10 and −0.10 funding payments cancel. Four fills cost 1.10 each. After releasing margin, a starting balance of 10,000 USDT ends at **9,995.60 USDT**. While positions are open, `equity` means available balance after reserving margin.

## Architecture

Three npm workspaces share TypeScript calculations. The browser runs scenarios locally. The server handles market requests, scheduled jobs and paper account writes.

```mermaid
flowchart LR
  Web["React UI"] -->|HTTP| API["Express API"]
  Web --> Core["Shared calculations"]
  API --> Core
  API --> Market["Market cache and CCXT"]
  Market --> Public["Public exchange APIs"]
  Jobs["Scheduled jobs"] --> Paper["Trading and settlement"]
  API --> Paper
  Paper --> Core
  Paper --> Store["JSON ledger"]
```

| Source | Stack and responsibility |
| --- | --- |
| [UI](apps/web/src/main.tsx) · [API client](apps/web/src/api/client.ts) | React 19 and Vite 6. Pass a selected pair into the calculator, risk view or paper trade form |
| [Snapshots](apps/server/src/services/marketSnapshot.ts) · [Pairing](apps/server/src/services/scanner.ts) | Node.js, Express 5 and CCXT. Share in-flight requests and cached quotes. Compare `raw rate × 8 / interval hours`, short the higher rate and go long the lower rate |
| [Funding](packages/core/src/funding.ts) · [Liquidation](packages/core/src/liquidation.ts) · [Paper trading](packages/core/src/paper.ts) | Pure TypeScript functions for cash flows, liquidation distance and trading P&L |
| [Settlement](apps/server/src/services/settlement.ts) · [Storage](apps/server/src/data/store.ts) | Deduplicate by position and funding window. Serialize writes in one process and replace the file atomically |
| [Coach](apps/server/src/services/coachAgent.ts) | OpenAI SDK with MiMo or a compatible endpoint. Local rules handle missing credentials and model failures |

## Development

| Command | Purpose |
| --- | --- |
| `npm test` | Build the core package, run [Vitest calculations](packages/core/test) and [Node.js service tests](apps/server/test/console.test.ts) with a temporary ledger |
| `npm run check` | Run tests and build all three workspaces |
| `npm run build && npm start` | Serve the built UI and API through Express on port 3001 by default |

Optionally copy [.env.example](.env.example) to `.env` at the root and restart after changes.

- `PORT` and `PAPER_DATA_DIR` set the port and ledger directory. The default file is `apps/server/data/store.json`.
- `MARKET_CACHE_MS`, `EXCHANGE_TIMEOUT_MS` and `EXCHANGE_PROXY` configure caching, timeouts and proxy access.
- `LLM_PROVIDER`, `LLM_BASE_URL`, `LLM_MODEL` and `LLM_API_KEY` configure the server-side coach. Review the endpoint and outbound content before enabling it.

Trace responses through the [API routes](apps/server/src/routes). `GET /api/funding-rates` preserves original intervals, `GET /api/opportunities` returns pairs, `GET /api/mining/opportunities` returns screened quotes and `GET /api/paper/ledger` returns paper events.

## Simulation limits

- The server attempts mark refresh and liquidation checks every 15 seconds. Every 30 seconds it checks the latest completed funding window using a current quote. It skips invalid schedules, sample positions and spot legs. Missed windows are not backfilled.
- Cash-and-carry uses a contract price as a spot proxy. Borrowing, basis, fees and slippage are scenario inputs. Liquidation rules are simplified and annualized values assume constant rates.
- All visitors share one paper account. Reset clears its history for everyone. Use a single instance in a trusted environment and restrict access to write endpoints.
