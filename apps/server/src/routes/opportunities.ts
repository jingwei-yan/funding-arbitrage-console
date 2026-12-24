import { queryNumber } from "../errors.js";
import { Router, type NextFunction, type Request, type Response } from "express";
import { getOpportunities } from "../services/scanner.js";
import type { OpportunitySort } from "../services/scanner.js";

export const opportunitiesRouter = Router();

opportunitiesRouter.get(
  "/opportunities",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sort = parseSort(req.query.sort);
      const threshold = queryNumber(req.query.threshold, "threshold");
      const includeLowLiquidity = req.query.includeLowLiquidity === "true";
      const result = await getOpportunities({
        sort,
        threshold,
        includeLowLiquidity
      });

      res.json({
        ok: true,
        source: result.source,
        updatedAt: result.updatedAt,
        errors: result.errors,
        data: result.opportunities
      });
    } catch (error) {
      next(error);
    }
  }
);

function parseSort(value: unknown): OpportunitySort | undefined {
  return value === "spread" || value === "netEdge" ? value : undefined;
}
