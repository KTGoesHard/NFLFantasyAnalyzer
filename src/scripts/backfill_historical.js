import { logger } from "../config/logging.js";
import { ENV } from "../config/env.js";
import { getNflState } from "../data/sleeper_client.js";
import { rebuildAllFeatures } from "../cron/tasks/rebuild_features.js";

async function main() {
  const cliSeason = process.argv[2] ? Number(process.argv[2]) : null;
  let targetSeason = Number.isFinite(cliSeason) ? cliSeason : null;

  if (!targetSeason) {
    try {
      const state = await getNflState();
      if (state?.season) {
        targetSeason = Number(state.season);
        logger.info({ targetSeason }, "Resolved target season from Sleeper NFL state");
      }
    } catch (err) {
      logger.warn(
        { err: err?.message },
        "Falling back to ENV.TRAIN_MAX_SEASON because Sleeper NFL state lookup failed"
      );
    }
  }

  if (!targetSeason) {
    targetSeason = ENV.TRAIN_MAX_SEASON;
    logger.info({ targetSeason }, "Using ENV.TRAIN_MAX_SEASON as backfill target");
  }

  logger.info({ targetSeason }, "Starting historical feature backfill");
  await rebuildAllFeatures(targetSeason);
  logger.info({ targetSeason }, "Completed historical feature backfill");
}

main().catch(err => {
  logger.error({ err }, "Historical backfill failed");
  process.exit(1);
});
