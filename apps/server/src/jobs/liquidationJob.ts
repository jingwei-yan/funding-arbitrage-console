import {
  checkAndLiquidatePositions,
  refreshOpenPositionsMarkPrice
} from "../services/markPriceWatcher.js";
import { schedule } from "./schedule.js";

export function startLiquidationJob(intervalMs = 15_000) {
  return schedule("Paper liquidation", intervalMs, async () => {
    await refreshOpenPositionsMarkPrice();
    await checkAndLiquidatePositions();
  });
}
