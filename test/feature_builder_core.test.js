import assert from "node:assert";
import { test } from "node:test";
import * as dfd from "danfojs-node";

import {
  addRollingMeansByPlayer,
  addTeamShare,
  addOpponentRollingAllowed,
  buildDefenseStyleFeatures,
  ensureColumns,
  buildTeamTempo,
  addTeamTempoFeatures
} from "../src/features/feature_builder_core.js";

test("ensureColumns returns empty DataFrame with requested columns when input is null", () => {
  const cols = ["feat_a", "feat_b"];
  const df = ensureColumns(null, cols, 0);

  assert.deepStrictEqual(df.columns.sort(), cols.sort());
  assert.strictEqual(df.shape[0], 0);
});

test("addRollingMeansByPlayer computes pre-game rolling means without leakage", () => {
  const df = new dfd.DataFrame({
    player_id: ["p1", "p1", "p1"],
    game_date: ["2021-01-01", "2021-01-08", "2021-01-15"],
    rec_yards: [10, 20, 30]
  });

  const withRolling = addRollingMeansByPlayer(df, "rec_yards", [2], "feat_");
  const col = withRolling["feat_rec_yards_l2"].values;

  assert.deepStrictEqual(col, [0, 10, 15]);
});

test("addTeamShare allocates per-team shares of a stat column", () => {
  const df = new dfd.DataFrame({
    season: [2023, 2023, 2023],
    week: [1, 1, 1],
    team: ["MIA", "MIA", "BUF"],
    targets: [10, 20, 15]
  });

  const withShares = addTeamShare(df, "targets", "target_share");
  const shares = withShares["target_share"].values;

  // For MIA rows: total targets = 30 -> shares = 10/30, 20/30. BUF row total 15 -> share 1.
  assert.ok(Math.abs(shares[0] - 10 / 30) < 1e-9);
  assert.ok(Math.abs(shares[1] - 20 / 30) < 1e-9);
  assert.ok(Math.abs(shares[2] - 1) < 1e-9);
});

test("addOpponentRollingAllowed computes rolling allowances per defense without leakage", () => {
  const df = new dfd.DataFrame({
    season: [2023, 2023],
    week: [1, 2],
    opponent: ["NYJ", "NYJ"],
    rush_yards: [100, 80],
    game_date: ["2023-09-10", "2023-09-17"]
  });

  const withAllowed = addOpponentRollingAllowed(df, {
    statCol: "rush_yards",
    windows: [2],
    featureBaseName: "feat_def_rush_allowed",
    defenseCol: "opponent"
  });

  const col = withAllowed["feat_def_rush_allowed_l2"].values;
  // Week 1 has no history -> 0. Week 2 uses week 1 value (100) as the rolling mean.
  assert.deepStrictEqual(col, [0, 100]);
});

test("addTeamTempoFeatures adds team-level pace and pass-rate history", () => {
  const playerStats = new dfd.DataFrame({
    game_id: ["g1", "g2", "g3"],
    team: ["MIA", "MIA", "MIA"],
    pass_attempts: [30, 28, 32],
    rush_attempts: [20, 18, 16]
  });

  const schedules = new dfd.DataFrame({
    game_id: ["g1", "g2", "g3"],
    game_date: ["2023-09-01", "2023-09-08", "2023-09-15"],
    home_team: ["MIA", "MIA", "MIA"],
    away_team: ["BUF", "BUF", "BUF"]
  });

  const teamTempo = buildTeamTempo(playerStats, schedules);
  const wrDf = new dfd.DataFrame({
    game_id: ["g2", "g3"],
    team: ["MIA", "MIA"],
    game_date: ["2023-09-08", "2023-09-15"],
    player_id: ["p1", "p1"],
    position: ["WR", "WR"]
  });

  const withTempo = addTeamTempoFeatures(wrDf, teamTempo, {
    playWindows: [1],
    passRateWindows: [1]
  });

  const plays = withTempo["feat_team_total_plays_l1"].values;
  const passRates = withTempo["feat_team_pass_rate_l1"].values;

  // g2 row should use g1 plays (30+20=50) and pass rate 0.6
  assert.ok(Math.abs(plays[0] - 50) < 1e-9);
  assert.ok(Math.abs(passRates[0] - 0.6) < 1e-9);

  // g3 row should use g2 plays (28+18=46) and pass rate 28/46
  assert.ok(Math.abs(plays[1] - 46) < 1e-9);
  assert.ok(Math.abs(passRates[1] - 28 / 46) < 1e-9);
});

test("buildDefenseStyleFeatures rolls defense tendencies forward week over week", () => {
  const df = new dfd.DataFrame({
    season: [2023, 2023, 2023, 2023, 2023, 2023],
    week: [1, 1, 1, 1, 2, 2],
    opponent: ["NYJ", "NYJ", "NYJ", "NYJ", "NYJ", "NYJ"],
    position: ["QB", "WR", "TE", "RB", "QB", "WR"],
    pass_yards: [250, 0, 0, 0, 300, 0],
    rush_yards: [20, 0, 0, 80, 10, 0],
    rec_yards: [0, 150, 40, 30, 0, 120],
    pass_attempts: [30, 0, 0, 0, 35, 0],
    sacks: [2, 0, 0, 0, 3, 0],
    blitzes: [5, 0, 0, 0, 7, 0],
    qb_hits: [4, 0, 0, 0, 5, 0]
  });

  const defFeatures = buildDefenseStyleFeatures(df, [2]);

  // Week 1 should have zeroed rates because no history precedes it.
  const week1 = defFeatures.query(row => row["week"].eq(1));
  assert.ok(
    week1.columns.includes("feat_def_pressure_rate_l2") &&
      Math.abs(week1.at(0, "feat_def_pressure_rate_l2")) < 1e-9
  );

  // Week 2 rates should reflect week 1 history (pressure events over dropbacks).
  const week2 = defFeatures.query(row => row["week"].eq(2));
  const pressureRate = week2.at(0, "feat_def_pressure_rate_l2");
  const blitzRate = week2.at(0, "feat_def_blitz_rate_l2");
  // From week 1: dropbacks=32, pressure events=6, blitzes=5 -> rates ≈ 0.1875 and 0.15625.
  assert.ok(Math.abs(pressureRate - 0.1875) < 1e-6);
  assert.ok(Math.abs(blitzRate - 0.15625) < 1e-6);
});
