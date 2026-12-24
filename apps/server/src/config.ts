import { config as loadEnv } from "dotenv";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

export const root = fileURLToPath(new URL("../../../", import.meta.url));
loadEnv({ path: resolve(root, ".env"), quiet: true });

export function integer(name: string, fallback: number, max = 2_147_483_647): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new Error(`${name} must be an integer from 1 to ${max}`);
  }
  return value;
}

export const config = {
  port: integer("PORT", 3001, 65535),
  production: process.env.NODE_ENV === "production",
  dataDir: resolve(root, process.env.PAPER_DATA_DIR?.trim() || "apps/server/data"),
  cacheMs: integer("MARKET_CACHE_MS", 30_000),
  exchangeTimeoutMs: integer("EXCHANGE_TIMEOUT_MS", 10_000),
  proxy: process.env.EXCHANGE_PROXY?.trim(),
  coach: {
    apiKey: process.env.LLM_API_KEY?.trim(),
    provider: process.env.LLM_PROVIDER?.trim().toLowerCase(),
    baseURL: process.env.LLM_BASE_URL?.trim(),
    model: process.env.LLM_MODEL?.trim()
  }
};
