import * as dfd from "danfojs-node";
import {
  addGameContext,
  addInjuryFlags,
  addOpponentArchetypeRollingAllowed,
  addOpponentRollingAllowed,
  addRollingMeansByPlayer,
  addTeamTempoFeatures,
  addWeatherFeatures,
  ensureColumns,
  addPlayerArchetypes,
  addArchetypeMatchupFit,
  addQbPressureFeatures,
  buildTeamTempo
} from "./feature_builder_core.js";
import { BASE_FEATURE_COLUMNS } from "./schema.js";

/**
 * Build QB feature dataframe from raw player stats, snaps, and schedules.
 * Adds rolling means for passing volume/efficiency and plugs missing context with zeros.
 */
export async function buildQbFeatures(
  playerStatsDf,
  snapCountsDf,
  schedulesDf,
  injuryReportsDf = null,
  playerInfoDf = null,
  defenseStylesDf = null
) {
  if (!playerStatsDf || playerStatsDf.shape[0] === 0) return playerStatsDf;

  let qbDf = playerStatsDf.query(row => row["position"].eq("QB"));
  qbDf = addGameContext(qbDf, schedulesDf);
  qbDf = addWeatherFeatures(qbDf);

  const teamTempoDf = buildTeamTempo(playerStatsDf, schedulesDf);
  qbDf = addTeamTempoFeatures(qbDf, teamTempoDf);

  if (defenseStylesDf && defenseStylesDf.shape[0] > 0) {
    qbDf = dfd.merge({
      left: qbDf,
      right: defenseStylesDf,
      leftOn: ["season", "week", "opponent"],
      rightOn: ["season", "week", "def_team"],
      how: "left"
    });
  }

  qbDf = addRollingMeansByPlayer(qbDf, "pass_yards", [3, 8], "feat_");
  qbDf = addRollingMeansByPlayer(qbDf, "pass_attempts", [3, 8], "feat_");
  qbDf = addQbPressureFeatures(qbDf);

  qbDf = addInjuryFlags(qbDf, injuryReportsDf);
  qbDf = addPlayerArchetypes(qbDf, playerInfoDf, "QB");

  qbDf = addOpponentRollingAllowed(qbDf, {
    statCol: "pass_yards",
    windows: [8],
    featureBaseName: "feat_opp_pass_yards_allowed"
  });

  qbDf = addOpponentArchetypeRollingAllowed(qbDf, {
    statCol: "pass_yards",
    archetypeCols: qbDf.columns.filter(c => c.startsWith("feat_arch_")),
    windows: [8],
    featureBaseName: "feat_opp_pass_yards_allowed_qb_arch"
  });

  qbDf = addArchetypeMatchupFit(qbDf, {
    position: "QB",
    defenseArchPrefix: "feat_opp_pass_yards_allowed_qb_arch",
    windows: [8]
  });

  const cols = [
    "season",
    "week",
    "game_id",
    "player_id",
    "player_name",
    "team",
    "opponent",
    "position",
    "pass_yards",
    "pass_tds",
    "ints",
    "rush_yards",
    "rush_tds",
    "game_date",
    ...BASE_FEATURE_COLUMNS.QB
  ];

  const existingCols = cols.filter(c => qbDf.columns.includes(c));
  qbDf = qbDf.loc({ columns: existingCols });
  return ensureColumns(qbDf, BASE_FEATURE_COLUMNS.QB, 0);
}
