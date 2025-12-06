import cron from "node-cron";
import path from "path";
import { ENV } from "../config/env.js";
import { logger } from "../config/logging.js";
import { getNflState } from "../data/sleeper_client.js";
import { rebuildAllFeatures } from "./tasks/rebuild_features.js";
import { trainWrRecYardsModel } from "../ml/train_wr_rec_yards.js";
import { trainRbRushYardsModel } from "../ml/train_rb_rush_yards.js";
import { trainQbPassYardsModel } from "../ml/train_qb_pass_yards.js";
import { trainTeRecYardsModel } from "../ml/train_te_rec_yards.js";

async function retrainAllModelsJob() {
  const state = await getNflState();
  const season = Number(state.season);
  logger.info({ season, week: state.week }, "Running scheduled retrain");
  await rebuildAllFeatures(season);

  const featuresPathWr = path.join(ENV.DATA_PROCESSED_DIR, "features", "wr_features.csv");
  const featuresPathRb = path.join(ENV.DATA_PROCESSED_DIR, "features", "rb_features.csv");
  const featuresPathQb = path.join(ENV.DATA_PROCESSED_DIR, "features", "qb_features.csv");
  const featuresPathTe = path.join(ENV.DATA_PROCESSED_DIR, "features", "te_features.csv");
  const seasons = [];
  for (let s = ENV.TRAIN_MIN_SEASON; s <= season; s++) seasons.push(s);
  const valSeasons = [season];
  const trainSeasons = seasons.filter(s => s < season);
  const sharedOptions = { recencyHalfLifeWeeks: ENV.TRAIN_RECENCY_HALFLIFE_WEEKS };
  await trainWrRecYardsModel(featuresPathWr, trainSeasons, valSeasons, sharedOptions);
  await trainRbRushYardsModel(featuresPathRb, trainSeasons, valSeasons, sharedOptions);
  await trainQbPassYardsModel(featuresPathQb, trainSeasons, valSeasons, sharedOptions);
  await trainTeRecYardsModel(featuresPathTe, trainSeasons, valSeasons, sharedOptions);
  logger.info("Retrain cycle complete");
}

cron.schedule("0 6 * * 2", () => {
  retrainAllModelsJob().catch(err => {
    logger.error({ err }, "Retrain job failed");
  });
});

logger.info("Scheduler initialized: Tuesdays 06:00");
