import path from "path";
import { ENV } from "../config/env.js";
import { trainWrRecYardsModel } from "./train_wr_rec_yards.js";
import { trainRbRushYardsModel } from "./train_rb_rush_yards.js";
import { logger } from "../config/logging.js";
import { trainQbPassYardsModel } from "./train_qb_pass_yards.js";
import { trainTeRecYardsModel } from "./train_te_rec_yards.js";

async function main() {
  const featuresPathWr = path.join(ENV.DATA_PROCESSED_DIR, "features", "wr_features.csv");
  const featuresPathRb = path.join(ENV.DATA_PROCESSED_DIR, "features", "rb_features.csv");
  const featuresPathQb = path.join(ENV.DATA_PROCESSED_DIR, "features", "qb_features.csv");
  const featuresPathTe = path.join(ENV.DATA_PROCESSED_DIR, "features", "te_features.csv");
  const allSeasons = [];
  for (let s = ENV.TRAIN_MIN_SEASON; s <= ENV.TRAIN_MAX_SEASON; s++) {
    allSeasons.push(s);
  }
  const valSeason = ENV.TRAIN_MAX_SEASON;
  const trainSeasons = allSeasons.filter(s => s < valSeason);
  const valSeasons = [valSeason];
  const sharedOptions = { recencyHalfLifeWeeks: ENV.TRAIN_RECENCY_HALFLIFE_WEEKS };

  await trainWrRecYardsModel(featuresPathWr, trainSeasons, valSeasons, sharedOptions);
  await trainRbRushYardsModel(featuresPathRb, trainSeasons, valSeasons, sharedOptions);
  await trainQbPassYardsModel(featuresPathQb, trainSeasons, valSeasons, sharedOptions);
  await trainTeRecYardsModel(featuresPathTe, trainSeasons, valSeasons, sharedOptions);
  logger.info("Finished training all models");
}

main().catch(err => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
