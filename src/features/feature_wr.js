import * as dfd from "danfojs-node";
import {
  addGameContext,
  addInjuryFlags,
  addOpponentArchetypeRollingAllowed,
  addOpponentRollingAllowed,
  addRollingMeansByPlayer,
  addArchetypeMatchupFit,
  addTeamTempoFeatures,
  addTeamShare,
  addWeatherFeatures,
  ensureColumns,
  addPlayerArchetypes,
  buildTeamTempo
} from "./feature_builder_core.js";
import { BASE_FEATURE_COLUMNS } from "./schema.js";

export async function buildWrFeatures(
  playerStatsDf,
  snapCountsDf,
  schedulesDf,
  oppDefWrDf = null,
  injuryReportsDf = null,
  playerInfoDf = null,
  defenseStylesDf = null
) {
  let wrDf = playerStatsDf.query(df => df["position"].eq("WR"));
  wrDf = addGameContext(wrDf, schedulesDf);
  wrDf = addWeatherFeatures(wrDf);

  const teamTempoDf = buildTeamTempo(playerStatsDf, schedulesDf);
  wrDf = addTeamTempoFeatures(wrDf, teamTempoDf);

  if (defenseStylesDf && defenseStylesDf.shape[0] > 0) {
    wrDf = dfd.merge({
      left: wrDf,
      right: defenseStylesDf,
      leftOn: ["season", "week", "opponent"],
      rightOn: ["season", "week", "def_team"],
      how: "left"
    });
  }

  if (snapCountsDf && snapCountsDf.shape[0] > 0) {
    wrDf = dfd.merge({ left: wrDf, right: snapCountsDf, on: ["game_id", "player_id"], how: "left" });
    const offensiveSnaps = wrDf["offense_snaps"]?.values || [];
    const teamSnaps = wrDf["team_offense_snaps"]?.values || [];
    const snapShare = offensiveSnaps.map((v, i) => (teamSnaps[i] ? v / teamSnaps[i] : 0));
    wrDf.addColumn("snap_share", snapShare);
  }

  // Team-level usage shares provide correlation-aware context (target competition within offenses).
  wrDf = addTeamShare(wrDf, "targets", "target_share");
  wrDf = addInjuryFlags(wrDf, injuryReportsDf);

  wrDf = addRollingMeansByPlayer(wrDf, "rec_yards", [3, 5, 8]);
  wrDf = addRollingMeansByPlayer(wrDf, "receptions", [3, 5, 8]);
  wrDf = addRollingMeansByPlayer(wrDf, "targets", [3, 5, 8]);
  wrDf = addRollingMeansByPlayer(wrDf, "target_share", [3, 5, 8]);
  wrDf = addRollingMeansByPlayer(wrDf, "snap_share", [3, 5, 8]);

  if (oppDefWrDf) {
    wrDf = dfd.merge({
      left: wrDf,
      right: oppDefWrDf,
      leftOn: ["season", "week", "opponent"],
      rightOn: ["season", "week", "def_team"],
      how: "left"
    });
  }

  wrDf = addPlayerArchetypes(wrDf, playerInfoDf, "WR");

  // Defensive allowance context: rolling receiving yards conceded to WRs by archetype and overall.
  wrDf = addOpponentRollingAllowed(wrDf, {
    statCol: "rec_yards",
    windows: [8],
    featureBaseName: "feat_opp_rec_yards_allowed_wr"
  });

  wrDf = addOpponentArchetypeRollingAllowed(wrDf, {
    statCol: "rec_yards",
    archetypeCols: wrDf.columns.filter(c => c.startsWith("feat_arch_")),
    windows: [8],
    featureBaseName: "feat_opp_rec_yards_allowed_wr_arch"
  });

  wrDf = addArchetypeMatchupFit(wrDf, {
    position: "WR",
    defenseArchPrefix: "feat_opp_rec_yards_allowed_wr_arch",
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
    ...BASE_FEATURE_COLUMNS.WR
  ];

  const existingCols = cols.filter(c => wrDf.columns.includes(c));
  const trimmed = wrDf.loc({ columns: existingCols });
  return ensureColumns(trimmed, BASE_FEATURE_COLUMNS.WR, 0);
}
