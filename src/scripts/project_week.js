import path from "path";
import * as dfd from "danfojs-node";
import { ENV } from "../config/env.js";
import { logger } from "../config/logging.js";
import { getNflState, getLeagueConfig, getLeagueRosters } from "../data/sleeper_client.js";
import { buildWrFeatures } from "../features/feature_wr.js";
import { buildRbFeatures } from "../features/feature_rb.js";
import { buildQbFeatures } from "../features/feature_qb.js";
import { buildTeFeatures } from "../features/feature_te.js";
import { buildDefenseStyleFeatures } from "../features/feature_builder_core.js";
import { predictWrRecYards } from "../ml/predict.js";
import { predictRbRushYards } from "../ml/predict.js";
import { predictQbPassYards } from "../ml/predict.js";
import { predictTeRecYards } from "../ml/predict.js";
import { SCORING_PRESETS, calcFantasyPoints } from "../config/scoring_presets.js";
import {
  getIdMappings,
  getInjuryReports,
  getPlayerWeeklyStats,
  getSchedules,
  getSnapCounts
} from "../data/nflverse_client.js";
import { fetchOddsForWeek, mergeOddsIntoSchedules } from "../data/odds_client.js";
import { getWeatherForSchedules } from "../data/weather_client.js";
import {
  buildSleeperToGsisMap,
  filterThroughWeek,
  getLatestRowsForPrediction,
  addArchetypeRankings,
  addDefenseStyleRankings,
  inferScoringFromSleeper,
  mapSleeperRosterIds
} from "../utils/projection_utils.js";
import { ensureScheduleContextColumns } from "../utils/schedule_utils.js";

async function main() {
  const leagueId = process.argv[2];
  if (!leagueId) {
    throw new Error("Usage: node src/scripts/project_week.js <sleeperLeagueId>");
  }

  const nflState = await getNflState();
  const season = Number(nflState.season);
  const week = Number(nflState.week);
  logger.info({ season, week, leagueId }, "Projecting fantasy points");

  const [leagueConfig, leagueRosters] = await Promise.all([
    getLeagueConfig(leagueId),
    getLeagueRosters(leagueId)
  ]);

  const seasons = [];
  for (let s = ENV.TRAIN_MIN_SEASON; s <= season; s++) seasons.push(s);
  const [playerStatsDf, schedulesDf, snapCountsDf, idMappingsDf, injuryReportsDf] = await Promise.all([
    getPlayerWeeklyStats(seasons),
    getSchedules(seasons),
    getSnapCounts(seasons),
    getIdMappings(),
    getInjuryReports(seasons)
  ]);

  const filteredPlayerStats = filterThroughWeek(playerStatsDf, season, week - 1);
  const filteredSchedules = filterThroughWeek(schedulesDf, season, week);
  const filteredSnapCounts = filterThroughWeek(snapCountsDf, season, week - 1);
  const filteredInjuries = filterThroughWeek(injuryReportsDf, season, week);
  const schedulesWithWeather = ensureScheduleContextColumns(
    await getWeatherForSchedules(filteredSchedules)
  );
  const oddsPayload = await fetchOddsForWeek(season, week);
  const schedulesEnriched = ensureScheduleContextColumns(
    mergeOddsIntoSchedules(schedulesWithWeather, oddsPayload)
  );
  const defenseStyles = buildDefenseStyleFeatures(filteredPlayerStats);

  const wrFeatures = await buildWrFeatures(
    filteredPlayerStats,
    filteredSnapCounts,
    schedulesEnriched,
    null,
    filteredInjuries,
    idMappingsDf,
    defenseStyles
  );
  const rbFeatures = await buildRbFeatures(
    filteredPlayerStats,
    filteredSnapCounts,
    schedulesEnriched,
    filteredInjuries,
    idMappingsDf,
    defenseStyles
  );
  const qbFeatures = await buildQbFeatures(
    filteredPlayerStats,
    filteredSnapCounts,
    schedulesEnriched,
    filteredInjuries,
    idMappingsDf,
    defenseStyles
  );
  const teFeatures = await buildTeFeatures(
    filteredPlayerStats,
    filteredSnapCounts,
    schedulesEnriched,
    filteredInjuries,
    idMappingsDf,
    defenseStyles
  );
  const sleeperToGsis = buildSleeperToGsisMap(idMappingsDf);
  const rosterIds = mapSleeperRosterIds(leagueRosters, sleeperToGsis);

  const wrLatestRows = getLatestRowsForPrediction(wrFeatures, rosterIds);
  const wrWithProjections = addDefenseStyleRankings(
    addArchetypeRankings(await predictWrRecYards(wrLatestRows), "WR")
  );

  const rbLatestRows = getLatestRowsForPrediction(rbFeatures, rosterIds);
  const rbWithProjections = addDefenseStyleRankings(
    addArchetypeRankings(await predictRbRushYards(rbLatestRows), "RB")
  );

  const qbLatestRows = getLatestRowsForPrediction(qbFeatures, rosterIds);
  const qbWithProjections = addDefenseStyleRankings(
    addArchetypeRankings(await predictQbPassYards(qbLatestRows), "QB")
  );

  const teLatestRows = getLatestRowsForPrediction(teFeatures, rosterIds);
  const teWithProjections = addDefenseStyleRankings(
    addArchetypeRankings(await predictTeRecYards(teLatestRows), "TE")
  );

  const scoring = inferScoringFromSleeper(leagueConfig.scoringSettings) || SCORING_PRESETS.PPR;
  const wrFantasy = wrWithProjections["proj_rec_yards"].values.map((recYards, i) => {
    const rec = wrWithProjections["feat_receptions_l3"].values[i] || 0;
    const recTds = wrWithProjections["rec_tds"]?.values?.[i] || 0;
    const statline = { recYards, receptions: rec, recTD: recTds };
    return calcFantasyPoints(statline, scoring);
  });

  const rbFantasy = rbWithProjections["proj_rush_yards"].values.map((rushYards, i) => {
    const recYards = rbWithProjections["rec_yards"]?.values?.[i] || 0;
    const rec = rbWithProjections["receptions"]?.values?.[i] || 0;
    const rushTds = rbWithProjections["rush_tds"]?.values?.[i] || 0;
    const recTds = rbWithProjections["rec_tds"]?.values?.[i] || 0;
    const statline = { rushYards, recYards, receptions: rec, rushTD: rushTds, recTD: recTds };
    return calcFantasyPoints(statline, scoring);
  });

  const qbFantasy = qbWithProjections["proj_pass_yards"].values.map((passYards, i) => {
    const passTds = qbWithProjections["pass_tds"]?.values?.[i] || 0;
    const interceptions = qbWithProjections["ints"]?.values?.[i] || 0;
    const rushYards = qbWithProjections["rush_yards"]?.values?.[i] || 0;
    const rushTds = qbWithProjections["rush_tds"]?.values?.[i] || 0;
    const statline = { passYards, passTD: passTds, interceptions, rushYards, rushTD: rushTds };
    return calcFantasyPoints(statline, scoring);
  });

  const teFantasy = teWithProjections["proj_rec_yards"].values.map((recYards, i) => {
    const rec = teWithProjections["feat_receptions_l3"].values[i] || 0;
    const recTds = teWithProjections["rec_tds"]?.values?.[i] || 0;
    const statline = { recYards, receptions: rec, recTD: recTds };
    return calcFantasyPoints(statline, scoring);
  });

  wrWithProjections.addColumn("proj_fantasy_points", wrFantasy);
  rbWithProjections.addColumn("proj_fantasy_points", rbFantasy);
  qbWithProjections.addColumn("proj_fantasy_points", qbFantasy);
  teWithProjections.addColumn("proj_fantasy_points", teFantasy);
  const outWr = path.join(ENV.DATA_PROCESSED_DIR, `projections_wr_${season}_w${week}.csv`);
  const outRb = path.join(ENV.DATA_PROCESSED_DIR, `projections_rb_${season}_w${week}.csv`);
  const outQb = path.join(ENV.DATA_PROCESSED_DIR, `projections_qb_${season}_w${week}.csv`);
  const outTe = path.join(ENV.DATA_PROCESSED_DIR, `projections_te_${season}_w${week}.csv`);
  await wrWithProjections.toCSV(outWr);
  await rbWithProjections.toCSV(outRb);
  await qbWithProjections.toCSV(outQb);
  await teWithProjections.toCSV(outTe);
  logger.info({ outWr, outRb, outQb, outTe }, "Saved projections");
}

main().catch(err => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
