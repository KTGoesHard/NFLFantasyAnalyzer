import express from "express";
import { getLeagueProjections } from "./projection_controller.js";
import { logger } from "../config/logging.js";

export function startServer(port = 3000) {
  const app = express();

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.get("/projections/sleeper/:leagueId", getLeagueProjections);

  app.listen(port, () => {
    logger.info({ port }, "API server listening");
  });
}
