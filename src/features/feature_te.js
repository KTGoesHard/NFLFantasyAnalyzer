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
 * Build TE feature dataframe from player stats and snap counts.
 * Mirrors the WR builder but scoped to tight ends and pared-down features.
 *
 * @param {dfd.DataFrame} playerStatsDf
 * @param {dfd.DataFrame} snapCountsDf
 * @param {dfd.DataFrame} schedulesDf
 * @param {dfd.DataFrame} injuryReportsDf
 */
export async function buildTeFeatures(
  playerStatsDf,
  snapCountsDf,
  schedulesDf,
  injuryReportsDf = null,
  playerInfoDf = null,
  defenseStylesDf = null
) {
  let teDf = playerStatsDf.query(df => df["position"].eq("TE"));

  teDf = addGameContext(teDf, schedulesDf);
  teDf = addWeatherFeatures(teDf);

  const teamTempoDf = buildTeamTempo(playerStatsDf, schedulesDf);
  teDf = addTeamTempoFeatures(teDf, teamTempoDf);

  if (defenseStylesDf && defenseStylesDf.shape[0] > 0) {
    teDf = dfd.merge({
      left: teDf,
      right: defenseStylesDf,
      leftOn: ["season", "week", "opponent"],
      rightOn: ["season", "week", "def_team"],
      how: "left"
    });
  }

  if (snapCountsDf && snapCountsDf.shape[0] > 0) {
    teDf = dfd.merge({
      left: teDf,
      right: snapCountsDf,
      on: ["game_id", "player_id"],
      how: "left"
    });

    const offensiveSnaps = teDf["offense_snaps"]?.values || [];
    const teamSnaps = teDf["team_offense_snaps"]?.values || [];
    const snapShare = offensiveSnaps.map((v, i) => (teamSnaps[i] ? v / teamSnaps[i] : 0));
    teDf.addColumn("snap_share", snapShare);
  }

  // Capture competitive target environments via team target shares.
  teDf = addTeamShare(teDf, "targets", "target_share");
  teDf = addInjuryFlags(teDf, injuryReportsDf);

  teDf = addRollingMeansByPlayer(teDf, "rec_yards", [3, 5, 8]);
  teDf = addRollingMeansByPlayer(teDf, "receptions", [3, 5, 8]);
  teDf = addRollingMeansByPlayer(teDf, "targets", [3, 5, 8]);
  teDf = addRollingMeansByPlayer(teDf, "target_share", [3, 5, 8]);
  teDf = addRollingMeansByPlayer(teDf, "snap_share", [3, 5, 8]);

  teDf = addPlayerArchetypes(teDf, playerInfoDf, "TE");

  teDf = addOpponentRollingAllowed(teDf, {
    statCol: "rec_yards",
    windows: [8],
    featureBaseName: "feat_opp_rec_yards_allowed_te"
  });

  teDf = addOpponentArchetypeRollingAllowed(teDf, {
    statCol: "rec_yards",
    archetypeCols: teDf.columns.filter(c => c.startsWith("feat_arch_")),
    windows: [8],
    featureBaseName: "feat_opp_rec_yards_allowed_te_arch"
  });

  teDf = addArchetypeMatchupFit(teDf, {
    position: "TE",
    defenseArchPrefix: "feat_opp_rec_yards_allowed_te_arch",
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
    "rec_yards",
    "receptions",
    "targets",
    "rec_tds",
    "fumbles_lost",
    "game_date",
    ...BASE_FEATURE_COLUMNS.TE
  ];

  const existingCols = cols.filter(c => teDf.columns.includes(c));
  const trimmed = teDf.loc({ columns: existingCols });
  return ensureColumns(trimmed, BASE_FEATURE_COLUMNS.TE, 0);
}
