import { queryNumber } from "../errors.js";
import { Router, type Request, type Response } from "express";
import { mineOpportunities } from "../services/opportunityMining.js";

export const miningRouter = Router();

miningRouter.get("/opportunities", async (req: Request, res: Response) => {
  const result = await mineOpportunities({
    threshold: queryNumber(req.query.threshold, "threshold"),
    limit: queryNumber(req.query.limit, "limit"),
    includeTraps: req.query.includeTraps !== "false"
  });
  res.json({ ok: true, ...result });
});
