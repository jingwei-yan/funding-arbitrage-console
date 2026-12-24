# Funding Arbitrage Console

中文 · [English](README.en.md) · [在线演示](https://funding-arbitrage-console.onrender.com)

用公开行情比较永续合约资金费率，在模拟盘里核对每一笔成本。可以从一条高费率报价出发，寻找另一条腿，估算净收益，再用成交记录和资金流水复盘。只做教学模拟，无需交易所密钥，不会提交真实订单。

![机会挖掘页面，FALLBACK 表示当前展示教学样例](docs/console.png)

## 本地运行

使用 Node.js 22 或 24 和 npm，在仓库根目录执行以下命令。

```sh
npm ci
npm run dev
```

打开 [前端](http://localhost:5173) 和 [服务健康检查](http://localhost:3001/api/health)。在线演示可能运行其他版本，复现当前分支请使用本地构建。

| 命令 | 用途 |
| --- | --- |
| `npm test` | 编译核心包，运行计算和服务端回归测试，使用临时账本 |
| `npm run check` | 运行测试并构建所有工作区 |
| `npm run build && npm start` | 由 Express 在 3001 端口同时提供网页和 API |

## 跑通一次模拟

1. 打开「机会挖掘」，先看数据来源和更新时间。公开报价全部不可用时会显示教学样例。只有找到同标的第二条报价，才能进入双腿计算。
2. 在「收益计算」调整名义本金、持有周期和滑点，再到「爆仓风险」检查每条腿的保证金。双腿对冲仍可能单腿强平。
3. 从机会表进入「模拟建仓」，确认方向和价格来源。平仓后在「模拟盘」核对成交、资金费和余额。手动结算会写入模拟账本。

**核对成本**　假设两腿名义本金各 1,000 USDT，价格不变，资金费合计为零。开平仓共四次成交，每次手续费 0.06%、滑点 5 个基点。手续费共 2.40，滑点共 2.00，初始 10,000 平仓后剩 **9,995.60 USDT**。滑点作为成本单独扣除一次。

## 计算口径与限制

- **行情**　通过 CCXT 读取 Binance、Bybit、OKX 和 Gate 的公开数据。扫描与挖掘共享缓存，部分来源失败时保留其他报价。公开行情持仓刷新失败时沿用已有价格，不用样例价替换。
- **费差**　挖掘按日费率绝对值初筛。跨所比较时先计算 `8 小时费率 = 原始费率 × 8 / 周期小时数`，高费率腿做空，低费率腿做多。单周期净费差为 `高费率 − 低费率 − 2 × (手续费率 A + 手续费率 B)`。滑点在计算器中另计。年化是假设费率持续不变的简单外推。
- **结算**　后台每 30 秒检查一次，以持仓和最近已结束的结算时点去重。仅对有有效时间信息的公开行情永续腿自动估算。使用当前报价近似，不补齐历史窗口。手动结算是独立模拟事件。
- **现货与永续**　现货腿不收付资金费。现货价格以合约报价近似，借币成本和基差使用情景参数。强平为简化模型，未模拟真实撮合和交易所保证金阶梯。
- **账本**　`equity` 表示可用余额，开仓占用的保证金会从中扣除。单进程内串行写入并原子替换 JSON 文件。所有访问者共用一个账户，重置会清空该账户记录。请在可信环境单实例运行，勿直接暴露写接口。

## 配置与代码

可选配置见 [.env.example](.env.example)，复制到仓库根目录的 `.env` 后重启。默认端口 `PORT=3001`，账本位于 `PAPER_DATA_DIR=apps/server/data` 下的 `store.json`。行情缓存和请求超时分别由 `MARKET_CACHE_MS`、`EXCHANGE_TIMEOUT_MS` 控制，代理使用 `EXCHANGE_PROXY`。

未设置 `LLM_API_KEY` 时，教练使用本地规则。启用外部模型前请核对服务地址、模型名称和发送内容。密钥仅放在服务端。

| 目录 | 职责 |
| --- | --- |
| [packages/core/src](packages/core/src) | 费率、成本、收益和风险计算 |
| [apps/server/src/services](apps/server/src/services) | 行情快照、配对、模拟交易与结算 |
| [apps/server/src/routes](apps/server/src/routes) | 原始费率 `/api/funding-rates`、配对 `/api/opportunities`、挖掘 `/api/mining/opportunities`、账本 `/api/paper/ledger` |
| [apps/web/src/screens](apps/web/src/screens) | React 页面和交互 |

[MIT 许可证](LICENSE)
