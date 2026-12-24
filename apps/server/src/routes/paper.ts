import { Router, type RequestHandler } from "express";
import { bodyObject, InputError } from "../errors.js";
import {
  getAccount,
  getPaperSnapshot,
  listFundingSettlements,
  listLedgerEvents,
  listOpenPositions,
  listPositions,
  listTrades,
  resetAccount
} from "../data/store.js";
import { closePaperPositionPair, openPaperArbitragePosition } from "../services/paperTrading.js";
import { settleAllOpenPositions, settlePositionFunding } from "../services/settlement.js";
import {
  checkAndLiquidatePositions,
  refreshOpenPositionsMarkPrice
} from "../services/markPriceWatcher.js";

export const paperRouter = Router();

// Express 5 forwards rejected promises to the shared JSON error handler.
function respond(operation: () => Promise<unknown>): RequestHandler {
  return async (_req, res) => {
    res.json({ ok: true, data: await operation() });
  };
}

paperRouter.get("/snapshot", respond(getPaperSnapshot));
paperRouter.get("/account", respond(getAccount));
paperRouter.get("/positions", respond(listPositions));
paperRouter.get("/positions/open", respond(listOpenPositions));
paperRouter.get("/trades", respond(listTrades));
paperRouter.get("/funding-settlements", respond(listFundingSettlements));
paperRouter.get("/ledger", respond(listLedgerEvents));
paperRouter.post("/reset", respond(resetAccount));
paperRouter.post("/refresh-prices", respond(refreshOpenPositionsMarkPrice));
paperRouter.post("/check-liquidations", respond(checkAndLiquidatePositions));

paperRouter.post("/open", async (req, res) => {
  bodyObject(req.body);
  res.json({ ok: true, data: await openPaperArbitragePosition(req.body) });
});

paperRouter.post("/close", async (req, res) => {
  bodyObject(req.body);
  res.json({ ok: true, data: await closePaperPositionPair(req.body) });
});

paperRouter.post("/settle", async (req, res) => {
  const { positionId, rate, fundingTime } = bodyObject(req.body ?? {});
  if (positionId === undefined && (rate !== undefined || fundingTime !== undefined)) {
    throw new InputError("Manual settlement requires a position");
  }
  if (positionId !== undefined && (typeof positionId !== "string" || !positionId.trim())) {
    throw new InputError("Invalid position");
  }
  const data = positionId
    ? await settlePositionFunding({
        positionId,
        rate: req.body.rate,
        fundingTime: req.body.fundingTime
      })
    : await settleAllOpenPositions();
  res.json({ ok: true, data });
});
