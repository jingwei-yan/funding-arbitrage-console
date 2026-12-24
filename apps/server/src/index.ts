import { app } from "./app.js";
import { config } from "./config.js";
import { initializeStore } from "./data/store.js";
import { startSettlementJob } from "./jobs/settlementJob.js";
import { startLiquidationJob } from "./jobs/liquidationJob.js";

await initializeStore();
const server = app.listen(config.port, () => {
  console.log("Console listening on port", config.port);
  const stopSettlement = startSettlementJob();
  const stopLiquidation = startLiquidationJob();
  server.once("close", () => {
    stopSettlement();
    stopLiquidation();
  });
});
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => server.close());
}
