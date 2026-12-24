# Funding Arbitrage Console

中文 · [English](README.en.md) · [在线演示](https://funding-arbitrage-console.onrender.com) · [机会挖掘截图](docs/console.png) · [MIT](LICENSE)

**跨交易所永续合约资金费率分析与模拟交易工作台。** 从 Binance、Bybit、OKX 和 Gate 的公开行情出发，比较同一合约的多空组合，估算持有成本，检查两腿强平风险，再用模拟账户核对资金流水。网页中的产品名为 ArbiLearn。

适合想研究资金费率或阅读完整 TypeScript 金融应用实现的开发者。无需交易所密钥，程序不会向交易所提交订单。

## 工作台能做什么

| 页面 | 解决的问题 | 输出 |
| --- | --- | --- |
| 机会挖掘 | 哪些单边报价值得进一步检查？ | 按日费率绝对值筛选，标注第二腿和成交量条件 |
| 标准教学 | 不同结算周期如何比较？ | 同标的跨所配对、8 小时费差、扣手续费后的排序 |
| 收益计算 | 持有几轮可以覆盖成本？ | 双腿资金费、四次成交费用、滑点、净收益与回本周期 |
| 爆仓风险 | 哪条腿距离强平更近？ | 按方向、杠杆和维持保证金率估算强平价与安全距离 |
| 模拟盘与监控 | 每一笔余额变化来自哪里？ | 仓位、成交、资金费、账本和持仓风险提示 |
| 学习说明与 AI 教练 | 如何读懂结果？ | 概念说明和四组示例解读，可使用本地规则或外部模型 |

## 快速开始

在仓库根目录使用 Node.js 22 或 24 和 npm。默认配置即可运行，在线演示可能使用其他版本。

```sh
npm ci
npm run dev
```

打开 [工作台](http://localhost:5173) 和 [服务健康检查](http://localhost:3001/api/health)。先看数据来源。`partial` 表示部分行情可用，`mock` 和 `fallback_snapshot` 表示教学数据。离线时标准教学和机会挖掘使用同一组样例，两个页面的筛选条件不同。

## 从费差到账本

### 一、比较持有成本

在「收益计算」输入下图的 BTC 样例。每腿名义本金 1,000 USDT。A 腿做空，8 小时费率为 0.14%，B 腿做多，费率为 −0.002%。每笔手续费为 0.06%，滑点为 5 个基点。表单费率使用小数，例如 0.14% 填 `0.0014`。

![收益计算页展示两条腿的输入参数、收益账单和回本周期](docs/calculator.png)

两腿一轮共收 **1.42 USDT**。开仓和平仓各成交两次，共扣 2.40 手续费和 2.00 滑点。若只持有一轮，净收益为 **−2.98 USDT**。假设每轮费率不变且只开平一次，至少需要 4 轮才能覆盖这 4.40 的成本。扫描页的净费差只扣手续费，计算器再计入滑点。

### 二、核对模拟账户

从机会表选择「模拟建仓」，确认两腿后点击「手动结算资金费」，再平掉双腿。下图使用固定样例价和默认参数。手动按钮对两条永续腿都使用 0.01%，由多空方向决定收付，与上面的计算器假设分开。

![模拟账本中的两次开仓、两笔资金费和两次平仓](docs/ledger.png)

两笔资金费分别为 +0.10 和 −0.10，四笔成交各扣 1.10。平仓释放保证金后，初始 10,000 USDT 的可用余额为 **9,995.60 USDT**。持仓期间 `equity` 表示扣除已占用保证金后的可用余额。

## 技术架构

三个 npm 工作区共享 TypeScript 计算包。浏览器可以直接计算假设场景，服务端负责对外请求、定时任务和模拟账户写入。

```mermaid
flowchart LR
  Web["React 工作台"] -->|HTTP| API["Express API"]
  Web --> Core["共享计算包"]
  API --> Core
  API --> Market["行情快照与 CCXT"]
  Market --> Public["四家交易所公开接口"]
  Jobs["定时任务"] --> Paper["模拟交易与结算"]
  API --> Paper
  Paper --> Core
  Paper --> Store["JSON 账本"]
```

| 代码入口 | 技术栈与职责 |
| --- | --- |
| [网页](apps/web/src/main.tsx) · [API 客户端](apps/web/src/api/client.ts) | React 19、Vite 6。机会表把所选组合带入计算、风险或建仓页面 |
| [行情快照](apps/server/src/services/marketSnapshot.ts) · [配对](apps/server/src/services/scanner.ts) | Node.js、Express 5、CCXT。合并并发请求，缓存快照，按 `原始费率 × 8 / 周期小时数` 统一比较，高费率做空、低费率做多 |
| [收益](packages/core/src/funding.ts) · [风险](packages/core/src/liquidation.ts) · [模拟交易](packages/core/src/paper.ts) | 纯 TypeScript 函数，分别计算资金费、强平距离和交易损益 |
| [结算](apps/server/src/services/settlement.ts) · [存储](apps/server/src/data/store.ts) | 按持仓和结算时点去重，进程内串行写入并原子替换文件 |
| [教练](apps/server/src/services/coachAgent.ts) | OpenAI SDK，可配置 MiMo 或兼容服务。未配置密钥或模型请求失败时使用本地规则 |

## 运行和维护

| 命令 | 用途 |
| --- | --- |
| `npm test` | 编译计算包，运行 [Vitest 计算测试](packages/core/test) 和 [Node.js 服务测试](apps/server/test/console.test.ts)。服务测试使用临时账本 |
| `npm run check` | 运行测试并构建三个工作区 |
| `npm run build && npm start` | 由 Express 同时提供网页和 API，默认端口 3001 |

可选配置见 [.env.example](.env.example)。复制到根目录的 `.env`，修改后重启。

- `PORT`、`PAPER_DATA_DIR` 控制端口和账本目录。默认文件为 `apps/server/data/store.json`。
- `MARKET_CACHE_MS`、`EXCHANGE_TIMEOUT_MS`、`EXCHANGE_PROXY` 控制缓存、请求超时和代理。
- `LLM_PROVIDER`、`LLM_BASE_URL`、`LLM_MODEL`、`LLM_API_KEY` 只用于服务端教练。启用前核对服务地址及发送内容。

可从 [API 路由](apps/server/src/routes) 追踪结果。`GET /api/funding-rates` 保留原始周期，`GET /api/opportunities` 返回配对，`GET /api/mining/opportunities` 返回初筛结果，`GET /api/paper/ledger` 返回模拟流水。

## 模拟边界

- 后台每 15 秒尝试刷新标记价并检查强平，每 30 秒检查最近结束的资金费周期。使用当前报价估算，跳过无有效时间的报价、样例仓位与现货腿，不补历史周期。
- 现货与永续组合使用合约价近似现货价。借币、基差、手续费和滑点是模拟参数。强平模型简化了保证金规则，年化值按固定费率外推。
- 服务只有一个共享账户，重置会清空所有访问者的记录。请在可信环境单实例运行，限制写接口访问。
