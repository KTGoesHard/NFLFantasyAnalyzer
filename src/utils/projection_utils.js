import * as dfd from "danfojs-node";
import { ensureColumns, getArchetypeColumns } from "../features/feature_builder_core.js";

export function buildSleeperToGsisMap(idMappingsDf) {
  if (!idMappingsDf || idMappingsDf.shape[0] === 0) return new Map();

  const cols = idMappingsDf.columns.map(c => c.toLowerCase());
  const sleeperIdx = cols.indexOf("sleeper_id");
  const gsisIdx = cols.indexOf("gsis_id") >= 0 ? cols.indexOf("gsis_id") : cols.indexOf("gsisid");

  if (sleeperIdx === -1 || gsisIdx === -1) return new Map();

  const map = new Map();
  const values = idMappingsDf.values;
  for (const row of values) {
    const sleeper = row[sleeperIdx];
    const gsis = row[gsisIdx];
    if (sleeper && gsis) {
      map.set(String(sleeper), gsis);
    }
  }

  return map;
}

export function mapSleeperRosterIds(leagueRosters, sleeperToGsis) {
  const sleeperIds = leagueRosters.flatMap(r => r.players || []).filter(Boolean);
  const mapped = sleeperIds
    .map(id => sleeperToGsis.get(String(id)) || id)
    .filter(Boolean);
  return Array.from(new Set(mapped));
}

export function getLatestRowsForPrediction(featuresHist, playerIds) {
  const rowsToKeep = [];
  for (const pid of playerIds) {
    const mask = featuresHist["player_id"].values.map(v => v === pid);
    const playerDf = featuresHist.loc({ rows: mask });
    if (playerDf.shape[0] === 0) continue;
    const sorted = playerDf.sortValues(["game_date"]);
    rowsToKeep.push(sorted.tail(1));
  }
  if (rowsToKeep.length) {
    return dfd.concat(rowsToKeep);
  }

  // Preserve schema so downstream consumers can safely access columns even when empty
  return new dfd.DataFrame([], { columns: featuresHist.columns });
}

/**
 * Limit the current season data to weeks already played to avoid leaking future games.
 */
export function filterThroughWeek(df, season, maxWeek) {
  if (!df || df.shape[0] === 0) return df;
  if (maxWeek <= 0) return df;

  const seasonsCol = df["season"]?.values || [];
  const weeksCol = df["week"]?.values || [];

  const mask = seasonsCol.map((s, idx) => {
    if (Number(s) < season) return true;
    if (Number(s) > season) return false;
    return Number(weeksCol[idx]) <= maxWeek;
  });

  return df.loc({ rows: mask });
}

export function inferScoringFromSleeper(scoringSettings) {
  if (!scoringSettings) return null;
  return {
    passYards: scoringSettings.pass_yd ?? 0.04,
    passTD: scoringSettings.pass_td ?? 4,
    interception: scoringSettings.pass_int ?? -2,
    rushYards: scoringSettings.rush_yd ?? 0.1,
    rushTD: scoringSettings.rush_td ?? 6,
    recTD: scoringSettings.rec_td ?? 6,
    recYards: scoringSettings.rec_yd ?? 0.1,
    rec: scoringSettings.rec ?? 1,
    fumbleLost: scoringSettings.fum_lost ?? -2,
    miscTD: scoringSettings.misc_td ?? 6
  };
}

export function addArchetypeRankings(df, position, topN = 3) {
  if (!df) return df;

  const scoreCols = getArchetypeColumns(position).filter(
    col => col.startsWith("feat_arch_score_") && df.columns.includes(col)
  );

  if (!scoreCols.length) {
    return ensureColumns(df, ["feat_arch_top", "feat_arch_rankings_json"], "");
  }

  if (df.shape[0] === 0) {
    return ensureColumns(df, ["feat_arch_top", "feat_arch_rankings_json"], "");
  }

  const scoresByCol = scoreCols.map(col => df[col]?.values || new Array(df.shape[0]).fill(0));
  const topLabels = [];
  const rankingsJson = [];

  for (let i = 0; i < df.shape[0]; i++) {
    const entries = scoreCols.map((col, idx) => ({
      archetype: col.replace("feat_arch_score_", ""),
      score: Number(scoresByCol[idx][i]) || 0
    }));

    entries.sort((a, b) => b.score - a.score);
    const topEntries = entries.slice(0, topN);

    topLabels.push(topEntries.map(e => `${e.archetype}:${e.score.toFixed(2)}`).join("|"));
    rankingsJson.push(JSON.stringify(entries));
  }

  let out = df.addColumn("feat_arch_top", topLabels);
  out = out.addColumn("feat_arch_rankings_json", rankingsJson);
  return out;
}

export function addDefenseStyleRankings(df, topN = 3) {
  if (!df) return df;

  const scoreCols = df.columns.filter(
    c => c.startsWith("feat_def_arch_") && c.includes("_score_")
  );

  if (!scoreCols.length) {
    return ensureColumns(df, ["feat_def_arch_top", "feat_def_arch_rankings_json"], "");
  }

  if (df.shape[0] === 0) {
    return ensureColumns(df, ["feat_def_arch_top", "feat_def_arch_rankings_json"], "");
  }

  const scoresByCol = scoreCols.map(col => df[col]?.values || new Array(df.shape[0]).fill(0));
  const topLabels = [];
  const rankingsJson = [];

  for (let i = 0; i < df.shape[0]; i++) {
    const entries = scoreCols.map((col, idx) => ({
      style: col
        .replace("feat_def_arch_", "")
        .replace("_score_", "_")
        .replace(/_l\d+$/, ""),
      score: Number(scoresByCol[idx][i]) || 0
    }));

    entries.sort((a, b) => b.score - a.score);
    const topEntries = entries.slice(0, topN);

    topLabels.push(topEntries.map(e => `${e.style}:${e.score.toFixed(2)}`).join("|"));
    rankingsJson.push(JSON.stringify(entries));
  }

  let out = df.addColumn("feat_def_arch_top", topLabels);
  out = out.addColumn("feat_def_arch_rankings_json", rankingsJson);
  return out;
}
