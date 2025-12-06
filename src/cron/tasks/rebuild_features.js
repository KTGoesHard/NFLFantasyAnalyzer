import fs from "fs";
import path from "path";
import * as dfd from "danfojs-node";
import { ENV } from "../../config/env.js";
import { logger } from "../../config/logging.js";
import {
  getInjuryReports,
  getIdMappings,
  getPlayerWeeklyStats,
  getSchedules,
  getSnapCounts
} from "../../data/nflverse_client.js";
import { fetchOddsForWeek, mergeOddsIntoSchedules } from "../../data/odds_client.js";
import { getWeatherForSchedules } from "../../data/weather_client.js";
import { buildDefenseStyleFeatures } from "../../features/feature_builder_core.js";
import { buildWrFeatures } from "../../features/feature_wr.js";
import { buildRbFeatures } from "../../features/feature_rb.js";
import { buildQbFeatures } from "../../features/feature_qb.js";
import { buildTeFeatures } from "../../features/feature_te.js";
import { ensureScheduleContextColumns } from "../../utils/schedule_utils.js";

export async function rebuildAllFeatures(season) {
  const seasons = [];
  for (let s = ENV.TRAIN_MIN_SEASON; s <= season; s++) seasons.push(s);

  logger.info({ seasons }, "Rebuilding feature store");
  const [playerStats, schedules, snaps, injuryReports, idMappings] = await Promise.all([
    getPlayerWeeklyStats(seasons),
    getSchedules(seasons),
    getSnapCounts(seasons),
    getInjuryReports(seasons),
    getIdMappings()
  ]);

  const currentSeasonMask = schedules["season"]?.values?.map(v => Number(v) === Number(season)) || [];
  const currentSeasonSchedules = schedules.loc({ rows: currentSeasonMask });

  // Enrich the current season with live weather and odds when available; past seasons keep cached schedule lines.
  const weatherEnriched = ensureScheduleContextColumns(
    await getWeatherForSchedules(currentSeasonSchedules)
  );

  let oddsEnriched = weatherEnriched;
  if (ENV.ODDS_API_KEY) {
    const uniqueWeeks = Array.from(new Set(weatherEnriched["week"]?.values || []))
      .map(w => Number(w))
      .filter(w => Number.isFinite(w));

    const oddsPayloads = (
      await Promise.all(uniqueWeeks.map(week => fetchOddsForWeek(season, week)))
    ).flat();
    oddsEnriched = ensureScheduleContextColumns(
      mergeOddsIntoSchedules(weatherEnriched, oddsPayloads)
    );
  }

  const nonCurrentMask = currentSeasonMask.map(v => !v);
  const historicalSchedules = schedules.loc({ rows: nonCurrentMask });
  const schedulesEnriched = ensureScheduleContextColumns(
    historicalSchedules.shape[0]
      ? dfd.concat([historicalSchedules, oddsEnriched], { axis: 0, ignoreIndex: true })
      : oddsEnriched
  );

  const defenseStyles = buildDefenseStyleFeatures(playerStats);

  const wrFeatures = await buildWrFeatures(
    playerStats,
    snaps,
    schedulesEnriched,
    null,
    injuryReports,
    idMappings,
    defenseStyles
  );
  const wrFeaturesPath = path.join(ENV.DATA_PROCESSED_DIR, "features", "wr_features.csv");
  fs.mkdirSync(path.dirname(wrFeaturesPath), { recursive: true });
  await wrFeatures.toCSV(wrFeaturesPath);
  logger.info({ wrFeaturesPath }, "Saved WR features");

  const rbFeatures = await buildRbFeatures(
    playerStats,
    snaps,
    schedulesEnriched,
    injuryReports,
    idMappings,
    defenseStyles
  );
  const rbFeaturesPath = path.join(ENV.DATA_PROCESSED_DIR, "features", "rb_features.csv");
  fs.mkdirSync(path.dirname(rbFeaturesPath), { recursive: true });
  await rbFeatures.toCSV(rbFeaturesPath);
  logger.info({ rbFeaturesPath }, "Saved RB features");

  const qbFeatures = await buildQbFeatures(
    playerStats,
    snaps,
    schedulesEnriched,
    injuryReports,
    idMappings,
    defenseStyles
  );
  const qbFeaturesPath = path.join(ENV.DATA_PROCESSED_DIR, "features", "qb_features.csv");
  fs.mkdirSync(path.dirname(qbFeaturesPath), { recursive: true });
  await qbFeatures.toCSV(qbFeaturesPath);
  logger.info({ qbFeaturesPath }, "Saved QB features");

  const teFeatures = await buildTeFeatures(
    playerStats,
    snaps,
    schedulesEnriched,
    injuryReports,
    idMappings,
    defenseStyles
  );
  const teFeaturesPath = path.join(ENV.DATA_PROCESSED_DIR, "features", "te_features.csv");
  fs.mkdirSync(path.dirname(teFeaturesPath), { recursive: true });
  await teFeatures.toCSV(teFeaturesPath);
  logger.info({ teFeaturesPath }, "Saved TE features");
}
