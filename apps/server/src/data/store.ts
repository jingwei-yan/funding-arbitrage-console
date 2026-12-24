import { roundMoney } from "@funding-arbitrage-console/core";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "../config.js";
import type {
  FundingSettlement,
  LedgerEvent,
  PaperSnapshot,
  PaperAccount,
  PaperPosition,
  Trade
} from "@funding-arbitrage-console/core";

export type SettlementCursor = {
  positionId: string;
  fundingTime: number;
  createdAt: number;
};

export type PaperStore = {
  account: PaperAccount;
  positions: PaperPosition[];
  trades: Trade[];
  fundingSettlements: FundingSettlement[];
  settlementCursors: SettlementCursor[];
};

const { dataDir } = config;
let initialized: Promise<void> | undefined;
let tail = Promise.resolve();

// Serialize read-modify-write operations within this single-process simulator.
export function writePaper<T>(operation: () => Promise<T>): Promise<T> {
  const result = tail.then(operation);
  tail = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

const storePath = resolve(dataDir, "store.json");

function createDefaultStore(): PaperStore {
  return {
    account: {
      id: "paper-default",
      equity: 10000,
      baseCurrency: "USDT",
      realizedPnl: 0,
      totalFundingReceived: 0,
      totalFees: 0
    },
    positions: [],
    trades: [],
    fundingSettlements: [],
    settlementCursors: []
  };
}

export function initializeStore(): Promise<void> {
  initialized ??= bootstrap().catch((error) => {
    initialized = undefined;
    throw error;
  });
  return initialized;
}

async function bootstrap(): Promise<void> {
  await mkdir(dataDir, { recursive: true });

  try {
    JSON.parse(await readFile(storePath, "utf8"));
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      await saveStore(createDefaultStore());
      return;
    }

    throw error;
  }
}

export async function getStore(): Promise<PaperStore> {
  await initializeStore();
  const raw = await readFile(storePath, "utf8");
  return JSON.parse(raw) as PaperStore;
}

export async function saveStore(store: PaperStore): Promise<void> {
  await mkdir(dataDir, { recursive: true });
  const temporary = storePath + "." + randomUUID() + ".tmp";
  const json = JSON.stringify(
    store,
    (_key, value) => {
      if (typeof value === "number" && !Number.isFinite(value)) {
        throw new Error("Non-finite account value");
      }
      return value;
    },
    2
  );
  try {
    await writeFile(temporary, json, { flag: "wx", mode: 0o600 });
    await rename(temporary, storePath);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function getAccount(): Promise<PaperAccount> {
  const store = await getStore();
  return store.account;
}

export async function resetAccount(): Promise<PaperStore> {
  return writePaper(async () => {
    await initializeStore();
    const store = createDefaultStore();
    await saveStore(store);
    return store;
  });
}

export async function listPositions(): Promise<PaperPosition[]> {
  const store = await getStore();
  return store.positions;
}

export async function listOpenPositions(): Promise<PaperPosition[]> {
  const positions = await listPositions();
  return positions.filter((position) => position.status === "open");
}

export async function listTrades(): Promise<Trade[]> {
  const store = await getStore();
  return store.trades;
}

export async function listFundingSettlements(): Promise<FundingSettlement[]> {
  const store = await getStore();
  return store.fundingSettlements;
}

export async function listLedgerEvents(): Promise<LedgerEvent[]> {
  const store = await getStore();
  return buildLedger(store);
}

export async function getPaperSnapshot(): Promise<PaperSnapshot> {
  const store = await getStore();
  const { account, positions, trades, fundingSettlements } = store;
  return { account, positions, trades, fundingSettlements, ledger: buildLedger(store) };
}

function buildLedger(store: PaperStore): LedgerEvent[] {
  const tradeEvents = store.trades.map<LedgerEvent>((trade) => ({
    id: trade.id,
    type: "trade",
    time: trade.createdAt,
    title: trade.type + " " + trade.symbol,
    amount: roundMoney(trade.realizedPnl),
    meta: {
      accountId: trade.accountId,
      positionId: trade.positionId,
      exchange: trade.exchange,
      side: trade.side,
      price: trade.price,
      notional: trade.notional,
      fee: trade.fee,
      slippageCost: trade.slippageCost,
      strategyType: trade.strategyType,
      legType: trade.legType,
      ...(trade.meta ?? {})
    }
  }));
  const fundingEvents = store.fundingSettlements.map<LedgerEvent>((settlement) => ({
    id: settlement.id,
    type: "funding",
    time: settlement.createdAt,
    title: "funding " + settlement.symbol,
    amount: roundMoney(settlement.amount),
    meta: {
      accountId: settlement.accountId,
      positionId: settlement.positionId,
      exchange: settlement.exchange,
      rate: settlement.rate
    }
  }));

  return [...tradeEvents, ...fundingEvents].sort((a, b) => b.time - a.time);
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
