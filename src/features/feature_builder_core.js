import * as dfd from "danfojs-node";

export function addRollingMeansByPlayer(df, statCol, windows, prefix = "feat_") {
  const dfSorted = df.sortValues(["player_id", "game_date"]);
  const playerIds = dfSorted["player_id"].values;
  const statValues = dfSorted[statCol]?.values || [];

  const newCols = {};
  for (const w of windows) {
    newCols[`${prefix}${statCol}_l${w}`] = new Array(statValues.length).fill(0);
  }

  const historyByPlayer = {};

  for (let i = 0; i < statValues.length; i++) {
    const pid = playerIds[i];
    if (!historyByPlayer[pid]) historyByPlayer[pid] = [];
    const history = historyByPlayer[pid];

    for (const w of windows) {
      const window = history.slice(-w);
      const mean = window.length
        ? window.reduce((acc, cur) => acc + (cur ?? 0), 0) / window.length
        : 0;
      newCols[`${prefix}${statCol}_l${w}`][i] = mean;
    }

    history.push(statValues[i] ?? 0);
  }

  let out = dfSorted.copy();
  for (const [name, values] of Object.entries(newCols)) {
    out = out.addColumn(name, values);
  }
  return out;
}

function pickColumn(df, candidates) {
  if (!df || df.columns.length === 0) return null;
  return candidates.find(c => df.columns.includes(c)) || null;
}

function clamp01(value) {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function parseHeightToInches(raw) {
  if (!raw) return 0;
  if (typeof raw === "number") return raw;
  const str = String(raw).trim();
  if (!str) return 0;
  // Formats like 6-2 or 6'2"
  const dashMatch = str.match(/(\d+)\s*[-']\s*(\d+)/);
  if (dashMatch) {
    const feet = Number(dashMatch[1]) || 0;
    const inches = Number(dashMatch[2]) || 0;
    return feet * 12 + inches;
  }

  const num = Number(str);
  return Number.isNaN(num) ? 0 : num;
}

function scoreAbove(value, start, span = 1) {
  if (span === 0) return value > start ? 1 : 0;
  return Math.max(0, Math.min(1, (value - start) / span));
}

function scoreBelow(value, ceiling, span = 1) {
  if (span === 0) return value < ceiling ? 1 : 0;
  return Math.max(0, Math.min(1, (ceiling - value) / span));
}

function scoreBand(value, center, radius) {
  if (radius === 0) return value === center ? 1 : 0;
  const dist = Math.abs(value - center);
  if (dist >= radius) return 0;
  return 1 - dist / radius;
}

function averageScores(scores) {
  const filtered = scores.filter(s => Number.isFinite(s));
  if (!filtered.length) return 0;
  return filtered.reduce((acc, cur) => acc + cur, 0) / filtered.length;
}

function meanWindow(values, window) {
  if (!values || !values.length) return 0;
  const slice = window > 0 ? values.slice(-window) : values;
  if (!slice.length) return 0;
  const sum = slice.reduce((acc, cur) => acc + (Number(cur) || 0), 0);
  return sum / slice.length;
}

function buildPlayerPhysicalMap(playerInfoDf) {
  if (!playerInfoDf || playerInfoDf.shape[0] === 0) return new Map();

  const lowerCols = playerInfoDf.columns.map(c => c.toLowerCase());
  const gsisIdx = lowerCols.indexOf("gsis_id") >= 0 ? lowerCols.indexOf("gsis_id") : lowerCols.indexOf("gsisid");
  const heightIdx =
    lowerCols.indexOf("height_inches") >= 0
      ? lowerCols.indexOf("height_inches")
      : lowerCols.indexOf("height");
  const weightIdx = lowerCols.indexOf("weight") >= 0 ? lowerCols.indexOf("weight") : lowerCols.indexOf("weight_lbs");

  const map = new Map();
  if (gsisIdx === -1) return map;

  const values = playerInfoDf.values;
  for (const row of values) {
    const gsis = row[gsisIdx];
    if (!gsis) continue;
    const height = heightIdx >= 0 ? parseHeightToInches(row[heightIdx]) : 0;
    const weight = weightIdx >= 0 ? Number(row[weightIdx]) || 0 : 0;
    map.set(gsis, { height, weight });
  }

  return map;
}

function getArchetypeFlagColumns(position) {
  switch (position) {
    case "RB":
      return [
        "feat_arch_superstar",
        "feat_arch_powerback",
        "feat_arch_elusive",
        "feat_arch_receiving_back",
        "feat_arch_workhorse",
        "feat_arch_goal_line",
        "feat_arch_third_down",
        "feat_arch_speedster",
        "feat_arch_big_body",
        "feat_arch_small",
        "feat_arch_playmaker"
      ];
    case "TE":
      return [
        "feat_arch_superstar",
        "feat_arch_possession",
        "feat_arch_playmaker",
        "feat_arch_seam_stretcher",
        "feat_arch_blocker",
        "feat_arch_red_zone",
        "feat_arch_big_body",
        "feat_arch_small"
      ];
    case "QB":
      return [
        "feat_arch_superstar",
        "feat_arch_playmaker",
        "feat_arch_dual_threat",
        "feat_arch_pocket",
        "feat_arch_big_body",
        "feat_arch_small"
      ];
    case "WR":
    default:
      return [
        "feat_arch_superstar",
        "feat_arch_speedster",
        "feat_arch_route_runner",
        "feat_arch_possession",
        "feat_arch_playmaker",
        "feat_arch_slot",
        "feat_arch_deep_threat",
        "feat_arch_contested",
        "feat_arch_yak_specialist",
        "feat_arch_big_body",
        "feat_arch_small"
      ];
  }
}

function getArchetypeScoreColumns(position) {
  return getArchetypeFlagColumns(position).map(c => c.replace("feat_arch_", "feat_arch_score_"));
}

export function getArchetypeColumns(position) {
  return [...getArchetypeFlagColumns(position), ...getArchetypeScoreColumns(position)];
}

function getColumnValues(df, candidates, fallback = 0) {
  for (const name of candidates) {
    if (df.columns.includes(name)) return df[name].values;
  }
  return new Array(df.shape[0]).fill(fallback);
}

export function addPlayerArchetypes(df, playerInfoDf, position) {
  const archetypeCols = getArchetypeColumns(position);
  if (!df || df.shape[0] === 0) return ensureColumns(df, archetypeCols, 0);

  const physMap = buildPlayerPhysicalMap(playerInfoDf);

  const playerIds = df["player_id"].values || [];
  const targetShare = getColumnValues(df, ["target_share"], 0);
  const rushShare = getColumnValues(df, ["rush_share"], 0);
  const snapShare = getColumnValues(df, ["snap_share"], 0);
  const recYards = getColumnValues(df, ["rec_yards"], 0);
  const receptions = getColumnValues(df, ["receptions"], 0);
  const recTds = getColumnValues(df, ["rec_tds", "receiving_tds"], 0);
  const rushYards = getColumnValues(df, ["rush_yards"], 0);
  const rushAttempts = getColumnValues(df, ["rush_attempts", "carries"], 0);
  const rushTds = getColumnValues(df, ["rush_tds"], 0);
  const passAttempts = getColumnValues(df, ["pass_attempts", "attempts"], 0);
  const passYards = getColumnValues(df, ["pass_yards"], 0);

  const archetypeValues = Object.fromEntries(archetypeCols.map(c => [c, new Array(df.shape[0]).fill(0)]));

  for (let i = 0; i < df.shape[0]; i++) {
    const phys = physMap.get(playerIds[i]) || { height: 0, weight: 0 };
    const height = phys.height || 0;
    const weight = phys.weight || 0;
    const tgtShare = Number(targetShare[i]) || 0;
    const rShare = Number(rushShare[i]) || 0;
    const sShare = Number(snapShare[i]) || 0;
    const recYds = Number(recYards[i]) || 0;
    const recs = Number(receptions[i]) || 0;
    const recTouchdowns = Number(recTds[i]) || 0;
    const rushYds = Number(rushYards[i]) || 0;
    const rushAtt = Number(rushAttempts[i]) || 0;
    const rushTouchdowns = Number(rushTds[i]) || 0;
    const passAtt = Number(passAttempts[i]) || 0;
    const passYds = Number(passYards[i]) || 0;

    const yardsPerRec = recs > 0 ? recYds / recs : 0;
    const touches = rushAtt + recs;
    const scrimYpt = touches > 0 ? (rushYds + recYds) / touches : 0;

    const isSpeedster = weight > 0 && weight <= 195 && height <= 73;
    const isBigBody = height >= 75 || weight >= 215;
    const isSmall = (height > 0 && height <= 70) || weight <= 190;

    const setFlag = (name, flag) => {
      if (archetypeValues[`feat_arch_${name}`] !== undefined) {
        archetypeValues[`feat_arch_${name}`][i] = flag ? 1 : 0;
      }
    };
    const setScore = (name, score) => {
      const col = `feat_arch_score_${name}`;
      if (archetypeValues[col] !== undefined) {
        archetypeValues[col][i] = Math.max(0, Math.min(1, score || 0));
      }
    };

    setFlag("speedster", isSpeedster);
    setFlag("big_body", isBigBody);
    setFlag("small", isSmall);
    setScore(
      "speedster",
      averageScores([
        scoreBelow(weight, 200, 20),
        scoreBelow(height, 72, 4),
        scoreAbove(yardsPerRec, 13, 5)
      ])
    );
    setScore(
      "big_body",
      averageScores([scoreAbove(height, 74, 3), scoreAbove(weight, 220, 15)])
    );
    setScore("small", averageScores([scoreBelow(height, 70, 3), scoreBelow(weight, 190, 10)]));

    if (position === "WR" || position === "TE") {
      const routeRunner = tgtShare >= 0.18 && yardsPerRec > 11 && yardsPerRec <= 14;
      const possession = tgtShare >= 0.2 && yardsPerRec < 12;
      const playmaker = yardsPerRec >= 15 || recYds >= 80;
      const superstar = tgtShare >= 0.28 || sShare >= 0.85 || recYds >= 100;
      const slot = (height > 0 && height <= 72) || yardsPerRec <= 12;
      const deepThreat = yardsPerRec >= 16;
      const contested = isBigBody && yardsPerRec >= 13;
      const yakSpecialist = yardsPerRec >= 12 && yardsPerRec <= 16 && recs >= 5;

      setFlag("route_runner", routeRunner);
      setFlag("possession", possession);
      setFlag("playmaker", playmaker);
      setFlag("superstar", superstar);
      setFlag("slot", slot);
      setFlag("deep_threat", deepThreat);
      setFlag("contested", contested);
      setFlag("yak_specialist", yakSpecialist);

      setScore(
        "route_runner",
        averageScores([scoreBand(yardsPerRec, 12.5, 2.5), scoreAbove(tgtShare, 0.18, 0.12)])
      );
      setScore(
        "possession",
        averageScores([scoreAbove(tgtShare, 0.22, 0.1), scoreBelow(yardsPerRec, 12, 3)])
      );
      setScore(
        "playmaker",
        averageScores([scoreAbove(yardsPerRec, 15, 6), scoreAbove(recYds, 80, 60)])
      );
      setScore(
        "superstar",
        averageScores([scoreAbove(tgtShare, 0.28, 0.12), scoreAbove(sShare, 0.85, 0.1), scoreAbove(recYds, 100, 60)])
      );
      setScore(
        "slot",
        averageScores([scoreBelow(height, 72, 4), scoreAbove(tgtShare, 0.16, 0.1), scoreBand(yardsPerRec, 11.5, 3)])
      );
      setScore(
        "deep_threat",
        averageScores([scoreAbove(yardsPerRec, 16, 6), scoreBelow(tgtShare, 0.25, 0.1)])
      );
      setScore(
        "contested",
        averageScores([scoreAbove(height, 75, 3), scoreAbove(recTouchdowns, 0.5, 1.5), scoreAbove(yardsPerRec, 13, 4)])
      );
      setScore(
        "yak_specialist",
        averageScores([scoreBand(yardsPerRec, 13.5, 3.5), scoreAbove(recs, 6, 6)])
      );
    } else if (position === "RB") {
      const powerback = weight >= 225 || (rShare >= 0.55 && weight >= 215);
      const elusive = weight > 0 && weight <= 205 && rShare >= 0.35;
      const receivingBack = tgtShare >= 0.12;
      const workhorse = sShare >= 0.65 && (rShare >= 0.5 || tgtShare >= 0.12);
      const playmaker = scrimYpt >= 5.5 || recYds >= 60;
      const superstar = workhorse && (playmaker || tgtShare >= 0.15);
      const goalLine = rShare >= 0.55 || rushTouchdowns >= 1;
      const thirdDown = tgtShare >= 0.14 || (sShare >= 0.5 && rShare <= 0.5);

      setFlag("powerback", powerback);
      setFlag("elusive", elusive);
      setFlag("receiving_back", receivingBack);
      setFlag("workhorse", workhorse);
      setFlag("playmaker", playmaker);
      setFlag("superstar", superstar);
      setFlag("goal_line", goalLine);
      setFlag("third_down", thirdDown);

      setScore(
        "powerback",
        averageScores([scoreAbove(weight, 225, 15), scoreAbove(rShare, 0.55, 0.25)])
      );
      setScore(
        "elusive",
        averageScores([scoreBelow(weight, 205, 20), scoreAbove(scrimYpt, 5, 1.5)])
      );
      setScore("receiving_back", scoreAbove(tgtShare, 0.12, 0.08));
      setScore(
        "workhorse",
        averageScores([scoreAbove(sShare, 0.65, 0.2), scoreAbove(rShare, 0.5, 0.2), scoreAbove(tgtShare, 0.12, 0.08)])
      );
      setScore(
        "playmaker",
        averageScores([scoreAbove(scrimYpt, 5.5, 1.5), scoreAbove(recYds, 60, 40)])
      );
      setScore(
        "superstar",
        averageScores([
          scoreAbove(sShare, 0.7, 0.2),
          scoreAbove(rShare, 0.55, 0.25),
          scoreAbove(tgtShare, 0.14, 0.08),
          scoreAbove(scrimYpt, 5.5, 1.5)
        ])
      );
      setScore(
        "goal_line",
        averageScores([scoreAbove(rShare, 0.55, 0.25), scoreAbove(rushTouchdowns, 0.7, 1.5), scoreAbove(weight, 220, 15)])
      );
      setScore(
        "third_down",
        averageScores([scoreAbove(tgtShare, 0.14, 0.08), scoreBand(rShare, 0.35, 0.25), scoreAbove(sShare, 0.5, 0.2)])
      );
      setScore(
        "speedster",
        averageScores([scoreBelow(weight, 200, 20), scoreBelow(height, 72, 4), scoreAbove(scrimYpt, 5.2, 1.2)])
      );
      setScore(
        "big_body",
        averageScores([scoreAbove(height, 74, 3), scoreAbove(weight, 220, 15)])
      );
      setScore("small", averageScores([scoreBelow(height, 70, 3), scoreBelow(weight, 190, 10)]));
    } else if (position === "QB") {
      const playmaker = scrimYpt >= 6 || rushYds >= 35;
      const superstar = sShare >= 0.9 || playmaker || passYds >= 300;
      const dualThreat = rushYds >= 25 || scrimYpt >= 6.5;
      const pocket = rushYds <= 20 && passAtt >= 30;

      setFlag("playmaker", playmaker);
      setFlag("superstar", superstar);
      setFlag("dual_threat", dualThreat);
      setFlag("pocket", pocket);

      setScore("playmaker", averageScores([scoreAbove(scrimYpt, 6, 2), scoreAbove(rushYds, 35, 40)]));
      setScore(
        "superstar",
        averageScores([scoreAbove(sShare, 0.9, 0.05), scoreAbove(passYds, 300, 80), scoreAbove(scrimYpt, 6.2, 2)])
      );
      setScore("dual_threat", averageScores([scoreAbove(rushYds, 25, 40), scoreAbove(scrimYpt, 6.5, 1.5)]));
      setScore("pocket", averageScores([scoreAbove(passAtt, 30, 15), scoreBelow(rushYds, 25, 20)]));
    }
  }

  let out = df;
  for (const col of archetypeCols) {
    out = out.addColumn(col, archetypeValues[col]);
  }

  return out;
}

export function buildDefenseStyleFeatures(playerStatsDf, windows = [8]) {
  const featureCols = windows.flatMap(w => [
    `feat_def_arch_run_funnel_score_l${w}`,
    `feat_def_arch_pass_funnel_score_l${w}`,
    `feat_def_arch_wr_friendly_score_l${w}`,
    `feat_def_arch_te_friendly_score_l${w}`,
    `feat_def_arch_rb_checkdown_score_l${w}`,
    `feat_def_arch_run_funnel_l${w}`,
    `feat_def_arch_pass_funnel_l${w}`,
    `feat_def_arch_wr_friendly_l${w}`,
    `feat_def_arch_te_friendly_l${w}`,
    `feat_def_arch_rb_checkdown_l${w}`,
    `feat_def_pressure_rate_l${w}`,
    `feat_def_sack_rate_l${w}`,
    `feat_def_blitz_rate_l${w}`
  ]);

  if (!playerStatsDf || playerStatsDf.shape[0] === 0) {
    return new dfd.DataFrame([], { columns: ["season", "week", "def_team", ...featureCols] });
  }

  const seasons = playerStatsDf["season"]?.values || [];
  const weeks = playerStatsDf["week"]?.values || [];
  const opponents = playerStatsDf["opponent"]?.values || [];
  const positions = playerStatsDf["position"]?.values || [];
  const passYards = getColumnValues(playerStatsDf, ["pass_yards", "passing_yards"], 0);
  const rushYards = getColumnValues(playerStatsDf, ["rush_yards", "rushing_yards"], 0);
  const recYards = getColumnValues(playerStatsDf, ["rec_yards", "receiving_yards"], 0);
  const passAttempts = getColumnValues(playerStatsDf, ["pass_attempts", "attempts"], 0);
  const sacks = getColumnValues(playerStatsDf, ["sacks", "sacked"], 0);
  const blitzes = getColumnValues(playerStatsDf, ["blitzes", "blitz_count"], 0);
  const qbHits = getColumnValues(playerStatsDf, ["qb_hits", "hits"], 0);

  const aggByDefense = new Map();

  for (let i = 0; i < opponents.length; i++) {
    const defense = opponents[i];
    if (!defense) continue;
    const key = `${defense}|${seasons[i]}|${weeks[i]}`;
    if (!aggByDefense.has(key)) {
      aggByDefense.set(key, {
        defense,
        season: Number(seasons[i]) || 0,
        week: Number(weeks[i]) || 0,
        pass: 0,
        rush: 0,
        wrRec: 0,
        teRec: 0,
        rbRec: 0,
        passAtt: 0,
        sacks: 0,
        blitzes: 0,
        qbHits: 0
      });
    }

    const entry = aggByDefense.get(key);
    const pos = positions[i];
    entry.pass += Number(passYards[i]) || 0;
    entry.rush += Number(rushYards[i]) || 0;
    const recVal = Number(recYards[i]) || 0;
    if (pos === "WR") entry.wrRec += recVal;
    else if (pos === "TE") entry.teRec += recVal;
    else if (pos === "RB") entry.rbRec += recVal;
    entry.passAtt += Number(passAttempts[i]) || 0;
    entry.sacks += Number(sacks[i]) || 0;
    entry.blitzes += Number(blitzes[i]) || 0;
    entry.qbHits += Number(qbHits[i]) || 0;
  }

  const rows = Array.from(aggByDefense.values()).sort((a, b) => {
    if (a.defense !== b.defense) return String(a.defense).localeCompare(String(b.defense));
    if (a.season !== b.season) return a.season - b.season;
    return a.week - b.week;
  });

  const history = new Map();
  const featureByKey = new Map();

  for (const row of rows) {
    const h =
      history.get(row.defense) || {
        pass: [],
        rush: [],
        wrRec: [],
        teRec: [],
        rbRec: [],
        passAtt: [],
        sacks: [],
        blitzes: [],
        qbHits: []
      };

    const entry = {};
    for (const w of windows) {
      const passMean = meanWindow(h.pass, w);
      const rushMean = meanWindow(h.rush, w);
      const wrMean = meanWindow(h.wrRec, w);
      const teMean = meanWindow(h.teRec, w);
      const rbMean = meanWindow(h.rbRec, w);
      const passAttMean = meanWindow(h.passAtt, w);
      const sackMean = meanWindow(h.sacks, w);
      const blitzMean = meanWindow(h.blitzes, w);
      const qbHitsMean = meanWindow(h.qbHits, w);

      const dropbacks = passAttMean + sackMean;
      const pressureEvents = sackMean + qbHitsMean;
      const pressureRate = dropbacks > 0 ? pressureEvents / dropbacks : 0;
      const sackRate = dropbacks > 0 ? sackMean / dropbacks : 0;
      const blitzRate = dropbacks > 0 ? blitzMean / dropbacks : 0;

      const totalYards = passMean + rushMean + 1e-6;
      const totalRec = wrMean + teMean + rbMean + 1e-6;

      const passShare = passMean / totalYards;
      const rushShare = rushMean / totalYards;

      const wrShare = wrMean / totalRec;
      const teShare = teMean / totalRec;
      const rbShare = rbMean / totalRec;

      const runFunnelScore = clamp01(rushShare);
      const passFunnelScore = clamp01(passShare);
      const wrFriendlyScore = clamp01(wrShare);
      const teFriendlyScore = clamp01(teShare);
      const rbCheckdownScore = clamp01(rbShare);

      const suffix = `_l${w}`;
      entry[`feat_def_arch_run_funnel_score${suffix}`] = runFunnelScore;
      entry[`feat_def_arch_pass_funnel_score${suffix}`] = passFunnelScore;
      entry[`feat_def_arch_wr_friendly_score${suffix}`] = wrFriendlyScore;
      entry[`feat_def_arch_te_friendly_score${suffix}`] = teFriendlyScore;
      entry[`feat_def_arch_rb_checkdown_score${suffix}`] = rbCheckdownScore;

      entry[`feat_def_pressure_rate${suffix}`] = pressureRate;
      entry[`feat_def_sack_rate${suffix}`] = sackRate;
      entry[`feat_def_blitz_rate${suffix}`] = blitzRate;

      entry[`feat_def_arch_run_funnel${suffix}`] = runFunnelScore >= 0.55 ? 1 : 0;
      entry[`feat_def_arch_pass_funnel${suffix}`] = passFunnelScore >= 0.55 ? 1 : 0;
      entry[`feat_def_arch_wr_friendly${suffix}`] = wrFriendlyScore >= 0.45 ? 1 : 0;
      entry[`feat_def_arch_te_friendly${suffix}`] = teFriendlyScore >= 0.35 ? 1 : 0;
      entry[`feat_def_arch_rb_checkdown${suffix}`] = rbCheckdownScore >= 0.35 ? 1 : 0;
    }

    featureByKey.set(`${row.defense}|${row.season}|${row.week}`, entry);

    h.pass.push(row.pass);
    h.rush.push(row.rush);
    h.wrRec.push(row.wrRec);
    h.teRec.push(row.teRec);
    h.rbRec.push(row.rbRec);
    h.passAtt.push(row.passAtt);
    h.sacks.push(row.sacks);
    h.blitzes.push(row.blitzes);
    h.qbHits.push(row.qbHits);
    history.set(row.defense, h);
  }

  const featureValues = Object.fromEntries(featureCols.map(col => [col, new Array(rows.length).fill(0)]));

  for (let i = 0; i < rows.length; i++) {
    const key = `${rows[i].defense}|${rows[i].season}|${rows[i].week}`;
    const feats = featureByKey.get(key);
    if (!feats) continue;
    for (const col of featureCols) {
      featureValues[col][i] = feats[col] ?? 0;
    }
  }

  const out = {
    season: rows.map(r => r.season),
    week: rows.map(r => r.week),
    def_team: rows.map(r => r.defense)
  };

  for (const col of featureCols) {
    out[col] = featureValues[col];
  }

  return new dfd.DataFrame(out);
}

function addRollingMeansByGroup(df, statCol, windows, groupCol, prefix = "feat_") {
  if (!df || df.shape[0] === 0) return df;

  const dfSorted = df.sortValues([groupCol, "game_date"]);
  const groupVals = dfSorted[groupCol]?.values || [];
  const statVals = dfSorted[statCol]?.values || [];

  if (!groupVals.length || !statVals.length) return dfSorted;

  const newCols = {};

  for (const w of windows) {
    newCols[`${prefix}${statCol}_l${w}`] = new Array(statVals.length).fill(0);
  }

  const historyByGroup = {};

  for (let i = 0; i < statVals.length; i++) {
    const group = groupVals[i];
    const val = statVals[i] ?? 0;
    if (!historyByGroup[group]) historyByGroup[group] = [];

    const history = historyByGroup[group];

    for (const w of windows) {
      const colName = `${prefix}${statCol}_l${w}`;
      const slice = history.slice(-w);
      newCols[colName][i] = slice.length
        ? slice.reduce((a, b) => a + (b ?? 0), 0) / slice.length
        : 0;
    }

    history.push(val);
  }

  let out = dfSorted.copy();
  for (const [name, vals] of Object.entries(newCols)) {
    out.addColumn(name, vals);
  }
  return out;
}

/**
 * Compute per-player usage shares within a season/week/team grouping and attach as a new column.
 * Useful for target share, rush share, etc.
 */
export function addTeamShare(df, numeratorCol, newColName, groupCols = ["season", "week", "team"]) {
  if (!df || df.shape[0] === 0 || !df.columns.includes(numeratorCol)) {
    return df;
  }

  const colValues = df[numeratorCol].values;
  const groupValues = groupCols.map(col => df[col]?.values || []);
  const totals = new Map();

  // First pass: compute totals per grouping key
  for (let i = 0; i < colValues.length; i++) {
    const key = groupCols.map((_, idx) => groupValues[idx][i]).join("|");
    const val = Number(colValues[i]) || 0;
    totals.set(key, (totals.get(key) || 0) + val);
  }

  // Second pass: compute share per row
  const shares = new Array(colValues.length).fill(0);
  for (let i = 0; i < colValues.length; i++) {
    const key = groupCols.map((_, idx) => groupValues[idx][i]).join("|");
    const total = totals.get(key) || 0;
    const val = Number(colValues[i]) || 0;
    shares[i] = total > 0 ? val / total : 0;
  }

  df.addColumn(newColName, shares);
  return df;
}

export function buildTeamTempo(playerStatsDf, schedulesDf) {
  if (!playerStatsDf || playerStatsDf.shape[0] === 0) return new dfd.DataFrame([]);

  const passCol = pickColumn(playerStatsDf, ["pass_attempts", "pass_att", "attempts"]);
  const rushCol = pickColumn(playerStatsDf, ["rush_attempts", "rushing_attempts", "rush_att"]);

  if (!passCol || !rushCol) {
    return new dfd.DataFrame([]);
  }

  const data = {
    game_id: playerStatsDf["game_id"]?.values || [],
    team: playerStatsDf["team"]?.values || [],
    pass_attempts: playerStatsDf[passCol]?.values || [],
    rush_attempts: playerStatsDf[rushCol]?.values || []
  };

  let tempoDf = new dfd.DataFrame(data);
  const grouped = tempoDf.groupby(["game_id", "team"]).agg({
    pass_attempts: "sum",
    rush_attempts: "sum"
  });

  grouped.rename({
    columns: {
      pass_attempts_sum: "team_pass_attempts",
      rush_attempts_sum: "team_rush_attempts"
    },
    inplace: true
  });

  const passAttempts = grouped["team_pass_attempts"].values;
  const rushAttempts = grouped["team_rush_attempts"].values;
  const totalPlays = passAttempts.map((v, i) => (v ?? 0) + (rushAttempts[i] ?? 0));
  const passRate = passAttempts.map((v, i) => {
    const total = totalPlays[i];
    return total ? (v ?? 0) / total : 0;
  });

  grouped.addColumn("team_total_plays", totalPlays);
  grouped.addColumn("team_pass_rate", passRate);

  if (schedulesDf && schedulesDf.shape[0] > 0) {
    const schedCols = schedulesDf.columns.filter(c => ["game_id", "game_date"].includes(c));
    const schedTrimmed = schedulesDf.loc({ columns: schedCols });
    tempoDf = dfd.merge({
      left: grouped,
      right: schedTrimmed,
      on: ["game_id"],
      how: "left"
    });
  } else {
    tempoDf = grouped;
  }

  return tempoDf;
}

export function addTeamTempoFeatures(
  df,
  teamTempoDf,
  { playWindows = [3, 8], passRateWindows = [5] } = {}
) {
  if (!df || df.shape[0] === 0) return df;

  let out = df;
  if (teamTempoDf && teamTempoDf.shape[0] > 0) {
    out = dfd.merge({
      left: df,
      right: teamTempoDf,
      on: ["game_id", "team"],
      how: "left"
    });
  } else {
    out = df.copy();
    out.addColumn("team_total_plays", new Array(out.shape[0]).fill(0));
    out.addColumn("team_pass_rate", new Array(out.shape[0]).fill(0));
  }

  if (!out.columns.includes("team_total_plays")) {
    out.addColumn("team_total_plays", new Array(out.shape[0]).fill(0));
  }
  if (!out.columns.includes("team_pass_rate")) {
    out.addColumn("team_pass_rate", new Array(out.shape[0]).fill(0));
  }

  if (!out.columns.includes("game_date") && df.columns.includes("game_date")) {
    out.addColumn("game_date", df["game_date"].values);
  }

  out = addRollingMeansByGroup(out, "team_total_plays", playWindows, "team");
  out = addRollingMeansByGroup(out, "team_pass_rate", passRateWindows, "team");

  return out;
}

export function addQbPressureFeatures(
  df,
  { attemptsCol = "pass_attempts", sacksCol = "sacks", passYardsCol = "pass_yards", rushYardsCol = "rush_yards", windows = [3, 8] } = {}
) {
  const featureCols = [
    ...windows.map(w => `feat_sack_rate_l${w}`),
    ...windows.map(w => `feat_pressure_adj_ypt_l${w}`)
  ];

  if (!df || df.shape[0] === 0) {
    return ensureColumns(df, featureCols, 0);
  }

  const attempts = getColumnValues(df, [attemptsCol, "attempts"], 0);
  const sacks = getColumnValues(df, [sacksCol, "sacked"], 0);
  const passYards = getColumnValues(df, [passYardsCol, "passing_yards"], 0);
  const rushYards = getColumnValues(df, [rushYardsCol, "rushing_yards"], 0);

  const dropbacks = attempts.map((att, idx) => Number(att || 0) + Number(sacks[idx] || 0));
  const sackRate = dropbacks.map((db, idx) => (db > 0 ? Number(sacks[idx] || 0) / db : 0));
  const adjYpt = dropbacks.map((db, idx) =>
    db > 0 ? (Number(passYards[idx] || 0) + Number(rushYards[idx] || 0)) / db : 0
  );

  df = df.addColumn("sack_rate", sackRate);
  df = df.addColumn("pressure_adj_ypt", adjYpt);

  df = addRollingMeansByPlayer(df, "sack_rate", windows, "feat_");
  df = addRollingMeansByPlayer(df, "pressure_adj_ypt", windows, "feat_");

  return ensureColumns(df, featureCols, 0);
}

export function ensureColumns(df, columns, fill = 0) {
  let out = df;

  // If we received no DataFrame, start with an empty one so callers that
  // request schema padding still get a valid object back instead of a crash.
  if (!out) {
    out = new dfd.DataFrame([]);
  }

  for (const col of columns) {
    if (!out.columns.includes(col)) {
      out = out.addColumn(col, new Array(out.shape[0]).fill(fill));
    }
  }
  return out;
}

/**
 * Compute rolling defensive allowances (e.g., yards allowed to a position) and attach to the input DataFrame.
 *
 * The function aggregates the provided stat column by defense/week, then computes rolling means per defense
 * prior to the current game to avoid leakage. It returns the original DataFrame with new columns appended:
 * `${featureBaseName}_l<window>` for each window length.
 */
export function addOpponentRollingAllowed(
  df,
  { statCol, windows = [8], featureBaseName, defenseCol = "opponent" }
) {
  if (!df || df.shape[0] === 0 || !df.columns.includes(statCol)) {
    const featureCols = windows.map(w => `${featureBaseName}_l${w}`);
    return ensureColumns(df, featureCols, 0);
  }

  const seasons = df["season"]?.values || [];
  const weeks = df["week"]?.values || [];
  const defenses = df[defenseCol]?.values || [];
  const stats = df[statCol]?.values || [];
  const gameDates = df["game_date"]?.values || [];

  // Aggregate stat totals per defense/week
  const allowanceRows = [];
  const keyToIdx = new Map();
  for (let i = 0; i < stats.length; i++) {
    const defense = defenses[i];
    if (!defense) continue;
    const season = Number(seasons[i]);
    const week = Number(weeks[i]);
    const key = `${defense}|${season}|${week}`;
    const statVal = Number(stats[i]) || 0;

    if (!keyToIdx.has(key)) {
      keyToIdx.set(key, allowanceRows.length);
      allowanceRows.push({
        defense,
        season,
        week,
        gameDate: gameDates[i],
        total: statVal
      });
    } else {
      const idx = keyToIdx.get(key);
      allowanceRows[idx].total += statVal;
    }
  }

  // Sort by defense/season/week to build rolling history
  allowanceRows.sort((a, b) => {
    if (a.defense !== b.defense) return String(a.defense).localeCompare(String(b.defense));
    if (a.season !== b.season) return a.season - b.season;
    return a.week - b.week;
  });

  const historyByDefense = new Map();
  const featureByKey = new Map();

  for (const row of allowanceRows) {
    const history = historyByDefense.get(row.defense) || [];
    const features = {};
    for (const w of windows) {
      const slice = history.slice(-w);
      const mean = slice.length
        ? slice.reduce((acc, cur) => acc + cur, 0) / slice.length
        : 0;
      features[`${featureBaseName}_l${w}`] = mean;
    }

    featureByKey.set(`${row.defense}|${row.season}|${row.week}`, features);
    history.push(row.total);
    historyByDefense.set(row.defense, history);
  }

  // Map defensive allowance features back onto player rows
  const featureCols = windows.map(w => `${featureBaseName}_l${w}`);
  const featureValues = featureCols.map(() => new Array(df.shape[0]).fill(0));

  for (let i = 0; i < df.shape[0]; i++) {
    const key = `${defenses[i]}|${seasons[i]}|${weeks[i]}`;
    const feat = featureByKey.get(key);
    if (!feat) continue;
    featureCols.forEach((col, idx) => {
      featureValues[idx][i] = feat[col] ?? 0;
    });
  }

  let out = df;
  featureCols.forEach((col, idx) => {
    out = out.addColumn(col, featureValues[idx]);
  });

  return out;
}

/**
 * Compute rolling defensive allowances stratified by offensive archetype flags.
 *
 * Each archetype column is treated as a weight (typically 0/1). For every defense/week,
 * we aggregate the specified stat multiplied by each archetype weight, then compute
 * rolling means over prior weeks. This yields columns like
 * `${featureBaseName}_<arch>_l<window>` that reflect how a defense performs against
 * specific player types (e.g., speedsters, powerbacks).
 */
export function addOpponentArchetypeRollingAllowed(
  df,
  { statCol, archetypeCols, windows = [8], featureBaseName, defenseCol = "opponent" }
) {
  const arches =
    archetypeCols && archetypeCols.length
      ? archetypeCols
      : df?.columns?.filter(c => c.startsWith("feat_arch_")) || [];

  const featureCols = arches.flatMap(arch =>
    windows.map(w => `${featureBaseName}_${arch.replace("feat_arch_", "")}_l${w}`)
  );

  if (!df || df.shape[0] === 0 || !df.columns.includes(statCol) || arches.length === 0) {
    return ensureColumns(df, featureCols, 0);
  }

  const seasons = df["season"]?.values || [];
  const weeks = df["week"]?.values || [];
  const defenses = df[defenseCol]?.values || [];
  const stats = df[statCol]?.values || [];
  const gameDates = df["game_date"]?.values || [];

  const archValues = arches.map(arch => df[arch]?.values || new Array(df.shape[0]).fill(0));

  // Aggregate per defense/week, broken out by archetype
  const allowanceRows = [];
  const keyToIdx = new Map();

  for (let i = 0; i < stats.length; i++) {
    const defense = defenses[i];
    if (!defense) continue;
    const season = Number(seasons[i]);
    const week = Number(weeks[i]);
    const statVal = Number(stats[i]) || 0;
    const key = `${defense}|${season}|${week}`;

    if (!keyToIdx.has(key)) {
      keyToIdx.set(key, allowanceRows.length);
      allowanceRows.push({ defense, season, week, gameDate: gameDates[i], totals: {} });
    }

    const rowIdx = keyToIdx.get(key);
    for (let a = 0; a < arches.length; a++) {
      const weight = Number(archValues[a][i]) || 0;
      if (weight === 0) continue;
      allowanceRows[rowIdx].totals[arches[a]] =
        (allowanceRows[rowIdx].totals[arches[a]] || 0) + statVal * weight;
    }
  }

  allowanceRows.sort((a, b) => {
    if (a.defense !== b.defense) return String(a.defense).localeCompare(String(b.defense));
    if (a.season !== b.season) return a.season - b.season;
    return a.week - b.week;
  });

  const historyByDefense = new Map();
  const featureByKey = new Map();

  for (const row of allowanceRows) {
    const history = historyByDefense.get(row.defense) || new Map();
    const featureEntry = {};

    for (const arch of arches) {
      const archHistory = history.get(arch) || [];
      for (const w of windows) {
        const slice = archHistory.slice(-w);
        const mean = slice.length ? slice.reduce((acc, cur) => acc + cur, 0) / slice.length : 0;
        featureEntry[`${featureBaseName}_${arch.replace("feat_arch_", "")}_l${w}`] = mean;
      }

      const nextHistory = archHistory.slice();
      nextHistory.push(row.totals[arch] || 0);
      history.set(arch, nextHistory);
    }

    historyByDefense.set(row.defense, history);
    featureByKey.set(`${row.defense}|${row.season}|${row.week}`, featureEntry);
  }

  const featureValues = Object.fromEntries(featureCols.map(col => [col, new Array(df.shape[0]).fill(0)]));

  for (let i = 0; i < df.shape[0]; i++) {
    const key = `${defenses[i]}|${seasons[i]}|${weeks[i]}`;
    const feats = featureByKey.get(key);
    if (!feats) continue;
    for (const col of featureCols) {
      featureValues[col][i] = feats[col] ?? 0;
    }
  }

  let out = df;
  for (const col of featureCols) {
    out = out.addColumn(col, featureValues[col]);
  }

  return out;
}

/**
 * Blend player archetype scores with archetype-specific defensive allowances to produce
 * matchup-fit signals. For each window, compute a weighted mean of the opponent allowance
 * columns using the player's archetype scores as weights.
 */
export function addArchetypeMatchupFit(
  df,
  { position, defenseArchPrefix, windows = [8], outputPrefix = "feat_arch_matchup_fit" }
) {
  const scoreCols = getArchetypeColumns(position)
    .filter(col => col.startsWith("feat_arch_score_"))
    .filter(col => df?.columns?.includes(col));

  const outputCols = windows.map(w => `${outputPrefix}_l${w}`);

  if (!df || df.shape[0] === 0 || !scoreCols.length) {
    return ensureColumns(df, outputCols, 0);
  }

  let out = df;

  for (const w of windows) {
    const allowances = scoreCols.map(col => {
      const arch = col.replace("feat_arch_score_", "");
      const allowCol = `${defenseArchPrefix}_${arch}_l${w}`;
      return df.columns.includes(allowCol)
        ? df[allowCol]?.values || new Array(df.shape[0]).fill(0)
        : new Array(df.shape[0]).fill(0);
    });

    const scores = scoreCols.map(col => df[col]?.values || new Array(df.shape[0]).fill(0));
    const fitVals = new Array(df.shape[0]).fill(0);

    for (let i = 0; i < df.shape[0]; i++) {
      let weighted = 0;
      let weightSum = 0;
      for (let a = 0; a < scoreCols.length; a++) {
        const score = Number(scores[a][i]) || 0;
        const allow = Number(allowances[a][i]) || 0;
        weighted += score * allow;
        weightSum += Math.abs(score);
      }
      fitVals[i] = weightSum > 0 ? weighted / weightSum : 0;
    }

    out = out.addColumn(`${outputPrefix}_l${w}`, fitVals);
  }

  return out;
}

export function addInjuryFlags(df, injuryReportsDf) {
  if (!df || df.shape[0] === 0 || !injuryReportsDf || injuryReportsDf.shape[0] === 0)
    return ensureColumns(df, ["feat_injury_severity", "feat_injury_dnp"], 0);

  const lowerCols = injuryReportsDf.columns.map(c => c.toLowerCase());
  const seasonIdx = lowerCols.indexOf("season");
  const weekIdx = lowerCols.indexOf("week");
  const statusIdx = lowerCols.indexOf("status") >= 0 ? lowerCols.indexOf("status") : lowerCols.indexOf("injury_status");
  const gsisIdx = lowerCols.indexOf("gsis_id") >= 0 ? lowerCols.indexOf("gsis_id") : lowerCols.indexOf("player_id");

  if (seasonIdx === -1 || weekIdx === -1 || statusIdx === -1 || gsisIdx === -1) {
    return ensureColumns(df, ["feat_injury_severity", "feat_injury_dnp"], 0);
  }

  const severityMap = new Map();
  const values = injuryReportsDf.values;
  for (const row of values) {
    const season = Number(row[seasonIdx]);
    const week = Number(row[weekIdx]);
    const playerId = row[gsisIdx];
    const status = String(row[statusIdx] || "").toLowerCase();
    if (!playerId || Number.isNaN(season) || Number.isNaN(week)) continue;

    let severity = 0;
    if (status.includes("ir") || status.includes("out")) severity = 1;
    else if (status.includes("doubt")) severity = 0.75;
    else if (status.includes("ques")) severity = 0.4;
    else if (status.includes("prob") || status.includes("active")) severity = 0.1;

    const key = `${season}|${week}|${playerId}`;
    const current = severityMap.get(key) ?? 0;
    severityMap.set(key, Math.max(current, severity));
  }

  const seasons = df["season"].values || [];
  const weeks = df["week"].values || [];
  const playerIds = df["player_id"].values || [];

  const severities = seasons.map((s, idx) => {
    const key = `${s}|${weeks[idx]}|${playerIds[idx]}`;
    return severityMap.get(key) ?? 0;
  });

  const dnpFlags = severities.map(v => (v >= 0.75 ? 1 : 0));

  df.addColumn("feat_injury_severity", severities);
  df.addColumn("feat_injury_dnp", dnpFlags);

  return df;
}

export function addWeatherFeatures(df) {
  const tempSource = df.columns.find(c => c.toLowerCase().includes("temp"));
  const windSource = df.columns.find(c => c.toLowerCase().includes("wind"));
  const precipSource = df.columns.find(c => c.toLowerCase().includes("precip"));
  const roofSource = df.columns.find(c => c.toLowerCase().includes("roof"));

  const temps = tempSource ? df[tempSource].values.map(v => Number(v) || 0) : new Array(df.shape[0]).fill(0);
  const winds = windSource ? df[windSource].values.map(v => Number(v) || 0) : new Array(df.shape[0]).fill(0);
  const precips = precipSource
    ? df[precipSource].values.map(v => Number(v) || 0)
    : new Array(df.shape[0]).fill(0);
  const roofs = roofSource ? df[roofSource].values : new Array(df.shape[0]).fill("");

  const isIndoor = roofs.map(r => {
    const val = String(r || "").toLowerCase();
    return val.includes("dome") || val.includes("indoor") ? 1 : 0;
  });

  df.addColumn("feat_weather_temp_f", temps);
  df.addColumn("feat_weather_wind_mph", winds);
  df.addColumn("feat_weather_precip_prob", precips);
  df.addColumn("feat_is_indoor", isIndoor);

  return df;
}

export function addGameContext(df, schedulesDf) {
  const merged = dfd.merge({ left: df, right: schedulesDf, on: ["game_id"], how: "left" });
  const team = merged["team"]?.values || [];
  const home = merged["home_team"]?.values || [];
  const isHome = team.map((t, idx) => (t === home[idx] ? 1 : 0));
  const gameDate = merged["game_date"]?.values || [];

  const lowerCols = schedulesDf?.columns?.map(c => c.toLowerCase()) || [];
  const spreadColIdx = lowerCols.findIndex(c => c.includes("spread_line"));
  const ouColIdx = lowerCols.findIndex(
    c => c.includes("total_line") || c.includes("over_under_line")
  );
  const favoriteIdx = lowerCols.findIndex(c => c.includes("team_favorite_id"));

  const spreadCol = spreadColIdx >= 0 ? schedulesDf.columns[spreadColIdx] : null;
  const totalCol = ouColIdx >= 0 ? schedulesDf.columns[ouColIdx] : null;
  const favoriteCol = favoriteIdx >= 0 ? schedulesDf.columns[favoriteIdx] : null;

  const spreadsRaw = spreadCol ? merged[spreadCol]?.values || [] : new Array(merged.shape[0]).fill(0);
  const totalsRaw = totalCol ? merged[totalCol]?.values || [] : new Array(merged.shape[0]).fill(0);
  const favorites = favoriteCol
    ? merged[favoriteCol]?.values || []
    : new Array(merged.shape[0]).fill("");

  const spreads = spreadsRaw.map(v => Number(v) || 0);
  const totals = totalsRaw.map(v => Number(v) || 0);

  const teamSpreads = team.map((t, idx) => {
    const spread = spreads[idx];
    const favorite = String(favorites[idx] || "").toUpperCase();
    if (!spread) return 0;
    if (favorite && favorite === String(t || "").toUpperCase()) {
      return -Math.abs(spread);
    }
    return Math.abs(spread);
  });

  merged.addColumn("feat_is_home", isHome);
  merged.addColumn("feat_spread", teamSpreads);
  merged.addColumn("feat_total", totals);
  merged.addColumn("game_date", gameDate);
  return merged;
}
