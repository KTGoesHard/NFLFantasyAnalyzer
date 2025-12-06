import * as dfd from "danfojs-node";
import {
  addGameContext,
  addInjuryFlags,
  addOpponentArchetypeRollingAllowed,
  addOpponentRollingAllowed,
  addRollingMeansByPlayer,
  addTeamShare,
  addTeamTempoFeatures,
  addWeatherFeatures,
  ensureColumns,
  addPlayerArchetypes,
  addArchetypeMatchupFit,
  buildTeamTempo
} from "./feature_builder_core.js";
import { BASE_FEATURE_COLUMNS } from "./schema.js";

/**
 * Build RB feature dataframe from player stats and snap counts.
 *
 * @param {dfd.DataFrame} playerStatsDf
 * @param {dfd.DataFrame} snapCountsDf
 * @param {dfd.DataFrame} schedulesDf
 */
export async function buildRbFeatures(
  playerStatsDf,
  snapCountsDf,
  schedulesDf,
  injuryReportsDf = null,
  playerInfoDf = null,
  defenseStylesDf = null
) {
  let rbDf = playerStatsDf.query(df => df["position"].eq("RB"));

  rbDf = addGameContext(rbDf, schedulesDf);
  rbDf = addWeatherFeatures(rbDf);

  const teamTempoDf = buildTeamTempo(playerStatsDf, schedulesDf);
  rbDf = addTeamTempoFeatures(rbDf, teamTempoDf);

  if (defenseStylesDf && defenseStylesDf.shape[0] > 0) {
    rbDf = dfd.merge({
      left: rbDf,
      right: defenseStylesDf,
      leftOn: ["season", "week", "opponent"],
      rightOn: ["season", "week", "def_team"],
      how: "left"
    });
  }

  if (snapCountsDf && snapCountsDf.shape[0] > 0) {
    rbDf = dfd.merge({
      left: rbDf,
      right: snapCountsDf,
      on: ["game_id", "player_id"],
      how: "left"
    });

    const offensiveSnaps = rbDf["offense_snaps"].values || [];
    const teamSnaps = rbDf["team_offense_snaps"].values || [];
    const snapShare = offensiveSnaps.map((v, i) =>
      teamSnaps[i] ? v / teamSnaps[i] : 0
    );
    rbDf.addColumn("snap_share", snapShare);
  }

  // Add usage-based shares for rushing and targets to capture intra-team competition.
  rbDf = addTeamShare(rbDf, "rush_attempts", "rush_share");
  rbDf = addTeamShare(rbDf, "targets", "target_share");
  rbDf = addInjuryFlags(rbDf, injuryReportsDf);

  rbDf = addRollingMeansByPlayer(rbDf, "rush_yards", [3, 5, 8], "feat_");
  rbDf = addRollingMeansByPlayer(rbDf, "rush_attempts", [3, 5, 8], "feat_");
  rbDf = addRollingMeansByPlayer(rbDf, "receptions", [3, 5, 8], "feat_");
  rbDf = addRollingMeansByPlayer(rbDf, "rec_yards", [3, 5, 8], "feat_");
  rbDf = addRollingMeansByPlayer(rbDf, "rush_share", [3, 5, 8], "feat_");
  rbDf = addRollingMeansByPlayer(rbDf, "target_share", [3, 5, 8], "feat_");
  rbDf = addRollingMeansByPlayer(rbDf, "snap_share", [3, 5, 8], "feat_");

  rbDf = addPlayerArchetypes(rbDf, playerInfoDf, "RB");

  rbDf = addOpponentRollingAllowed(rbDf, {
    statCol: "rush_yards",
    windows: [8],
    featureBaseName: "feat_opp_rush_yards_allowed"
  });

  rbDf = addOpponentArchetypeRollingAllowed(rbDf, {
    statCol: "rush_yards",
    archetypeCols: rbDf.columns.filter(c => c.startsWith("feat_arch_")),
    windows: [8],
    featureBaseName: "feat_opp_rush_yards_allowed_rb_arch"
  });

  rbDf = addArchetypeMatchupFit(rbDf, {
    position: "RB",
    defenseArchPrefix: "feat_opp_rush_yards_allowed_rb_arch",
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
    "rush_yards",
    "rush_attempts",
    "rush_tds",
    "receptions",
    "rec_yards",
    "fumbles_lost",
    "game_date",
    ...BASE_FEATURE_COLUMNS.RB
  ];

  const existingCols = cols.filter(c => rbDf.columns.includes(c));
  rbDf = rbDf.loc({ columns: existingCols });

  return ensureColumns(rbDf, BASE_FEATURE_COLUMNS.RB, 0);
}
