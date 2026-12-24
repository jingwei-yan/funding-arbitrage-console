import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { mockFundingRates } from "../src/mock/mockData.js";

const directory = await mkdtemp(join(tmpdir(), "funding-test-"));
process.env.PAPER_DATA_DIR = directory;
process.env.LLM_API_KEY = "";
const { app } = await import("../src/app.js");
const { buildOpportunities } = await import("../src/services/scanner.js");
const { buildMinedOpportunities } = await import("../src/services/opportunityMining.js");
const { snapshotReader } = await import("../src/services/marketSnapshot.js");
const { openPaperArbitragePosition: open, closePaperPositionPair: close } = await import(
  "../src/services/paperTrading.js"
);
const { completedWindow, settlePositionFunding: settle } = await import(
  "../src/services/settlement.js"
);
const { getStore, resetAccount, saveStore, writePaper } = await import("../src/data/store.js");
const { checkAndLiquidatePositions } = await import("../src/services/markPriceWatcher.js");
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const api = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api";
after(async () => {
  server.close();
  await rm(directory, { force: true, recursive: true });
});
beforeEach(async () => {
  await resetAccount();
});

const input = {
  symbol: "BTC/USDT:USDT",
  samplePrice: true,
  legA: { exchange: "binance", side: "short" },
  legB: { exchange: "bybit", side: "long" }
} as const;

test("compare unequal intervals before selecting sides and charging both fills", () => {
  const quotes = [
    { ...mockFundingRates[0], rate: 0.003, intervalHours: 8 },
    { ...mockFundingRates[1], rate: 0.002, intervalHours: 4 }
  ];
  const [pair] = buildOpportunities([...quotes, quotes[0]]);
  assert.equal(pair.legA.exchange, "bybit");
  assert.equal(pair.legA.rate, 0.004);
  assert.equal(pair.spread, 0.001);
  assert.ok(Math.abs(pair.netEdge + 0.0014) < 1e-10);
  assert.equal(quotes[1].rate, 0.002);
  assert.equal(buildOpportunities([quotes[0], quotes[0]]).length, 0);
  assert.deepEqual(buildMinedOpportunities(quotes, 0)[0].pair, pair);
  assert.equal(buildMinedOpportunities(quotes.slice(0, 1), 0)[0].pair, undefined);
});

test("concurrent scans share a request and retry after failure", async () => {
  let calls = 0;
  const read = snapshotReader(async () => {
    if (++calls === 1) throw new Error("offline");
    return { updatedAt: "now", errors: {}, fundingRates: [] };
  }, 1000);
  await assert.rejects(read());
  await Promise.all([read(), read(), read()]);
  await read();
  assert.equal(calls, 2);
});

test("flat prices deduct one slippage and fee per fill", async () => {
  const { positions } = await open(input);
  const result = await close({ positionIds: positions.map((p) => p.id) });
  assert.equal(result.account.equity, 9995.6);
  assert.equal(result.account.realizedPnl, -4.4);
  assert.equal(result.account.totalFees, 2.4);
});

test("concurrent settlement is idempotent without losing the other leg", async () => {
  const {
    positions: [a, b]
  } = await open(input);
  const event = { fundingTime: Date.now(), rate: 0.001 };
  await Promise.all([a, a, b].map((p) => settle({ ...event, positionId: p.id })));
  const store = await getStore();
  assert.equal(store.fundingSettlements.length, 2);
  assert.equal(store.account.totalFundingReceived, 0);
  assert.equal(store.settlementCursors.length, 2);
});

test("ignore spot legs and missing or stale funding clocks", async () => {
  const {
    positions: [spot]
  } = await open({ ...input, strategyType: "cash_and_carry" });
  assert.equal(
    (await settle({ positionId: spot.id, rate: 0.001, fundingTime: Date.now() })).skipped,
    true
  );
  assert.equal((await getStore()).fundingSettlements.length, 0);
  assert.deepEqual(await checkAndLiquidatePositions(), []);
  const hour = 3600000;
  assert.equal(completedWindow(16 * hour, 8, 10 * hour), 8 * hour);
  assert.equal(completedWindow(16 * hour, 8, 15 * hour), 8 * hour);
  assert.equal(completedWindow(undefined, 8, 10 * hour), undefined);
  assert.equal(completedWindow(8 * hour, 8, 10 * hour), undefined);
});

test("reject mixed pairs and prevent a concurrent double close", async () => {
  const [a, b] = await Promise.all([open(input), open(input)]);
  await assert.rejects(close({ positionIds: [a.positions[0].id, b.positions[1].id] }));
  const params = { positionIds: a.positions.map((p) => p.id) };
  const results = await Promise.allSettled([close(params), close(params)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await getStore()).positions.filter((p) => p.status === "open").length, 2);
});

test("failed writes preserve the last committed account and release the queue", async () => {
  const store = await getStore();
  store.account.equity = Infinity;
  await assert.rejects(writePaper(() => saveStore(store)));
  assert.equal((await getStore()).account.equity, 10000);
  await open(input);
});

test("API returns JSON errors and the coach runs without credentials", async () => {
  for (const path of [
    "/mining/opportunities?limit=-1",
    "/opportunities?threshold=NaN",
    "/unknown"
  ]) {
    const res = await fetch(api + path);
    assert.equal(res.status, path === "/unknown" ? 404 : 400);
    assert.equal((await res.json()).ok, false);
  }
  const post = (path: string, body: string) =>
    fetch(api + path, { method: "POST", headers: { "Content-Type": "application/json" }, body });
  for (const body of ["{", "{}", JSON.stringify({ ...input, legB: input.legA })]) {
    const res = await post("/paper/open", body);
    assert.equal(res.status, 400);
    assert.equal((await res.json()).ok, false);
  }
  const res = await post("/agent/explain", JSON.stringify({ mode: "paper_summary", payload: {} }));
  assert.equal((await res.json()).source, "rule_based");
});
