import express, { type Request, type Response } from "express";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config, root } from "./config.js";
import { handleError } from "./errors.js";
import { fundingRouter } from "./routes/funding.js";
import { healthRouter } from "./routes/health.js";
import { opportunitiesRouter } from "./routes/opportunities.js";
import { miningRouter } from "./routes/mining.js";
import { paperRouter } from "./routes/paper.js";
import { agentRouter } from "./routes/agent.js";

export const app = express();
const webDistPath = resolve(root, "apps/web/dist");
const webIndexPath = resolve(webDistPath, "index.html");

app.use(express.json());
app.use("/api", healthRouter);
app.use("/api", fundingRouter);
app.use("/api", opportunitiesRouter);
app.use("/api/mining", miningRouter);
app.use("/api/paper", paperRouter);
app.use("/api/agent", agentRouter);

if (config.production && existsSync(webIndexPath)) {
  app.use(express.static(webDistPath));
  app.get(/^(?!\/api).*/, (_req: Request, res: Response) => {
    res.sendFile(webIndexPath);
  });
}

app.use("/api", (_req, res) => {
  res.status(404).json({ ok: false, error: "Unknown API route" });
});
app.use(handleError);
