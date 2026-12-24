import type { ErrorRequestHandler } from "express";

export class InputError extends Error {}

export function bodyObject(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new InputError("Expected a JSON object");
  }
  return body as Record<string, unknown>;
}

export function queryNumber(value: unknown, name: "threshold" | "limit") {
  if (value === undefined) return undefined;
  const n = typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(n) || n < 0 || (name === "limit" && (!Number.isInteger(n) || n < 1))) {
    throw new InputError("Invalid " + name);
  }
  return n;
}

export const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof InputError) {
    res.status(400).json({ ok: false, error: error.message });
    return;
  }
  const status = [400, 413, 415].includes(error?.status) ? error.status : 500;
  if (status === 500) console.error("Request failed", error?.name);
  res.status(status).json({
    ok: false,
    error: status === 500 ? "Internal server error" : "Invalid request body"
  });
};
