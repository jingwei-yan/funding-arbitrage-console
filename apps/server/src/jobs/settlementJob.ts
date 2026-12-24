import { settleAllOpenPositions } from "../services/settlement.js";
import { schedule } from "./schedule.js";

export function startSettlementJob(intervalMs = 30_000) {
  return schedule("Paper settlement", intervalMs, () => settleAllOpenPositions());
}
