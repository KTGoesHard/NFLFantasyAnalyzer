import assert from "node:assert";
import { test } from "node:test";
import * as dfd from "danfojs-node";

import {
  addArchetypeRankings,
  addDefenseStyleRankings,
  buildSleeperToGsisMap,
  filterThroughWeek,
  getLatestRowsForPrediction,
  inferScoringFromSleeper,
  mapSleeperRosterIds
} from "../src/utils/projection_utils.js";

import { ensureColumns } from "../src/features/feature_builder_core.js";

test("buildSleeperToGsisMap builds mapping when columns exist", () => {
  const df = new dfd.DataFrame({
    sleeper_id: ["1", "2", "3"],
    gsis_id: ["A", "B", null]
  });

  const map = buildSleeperToGsisMap(df);
  assert.strictEqual(map.get("1"), "A");
  assert.strictEqual(map.get("2"), "B");
  assert.strictEqual(map.get("3"), undefined);
});

test("mapSleeperRosterIds deduplicates mapped roster players", () => {
  const roster = [{ players: ["1", "2", "1"] }];
  const mapping = new Map([
    ["1", "gsis-1"],
    ["2", "gsis-2"]
  ]);

  const ids = mapSleeperRosterIds(roster, mapping);
  assert.deepStrictEqual(ids.sort(), ["gsis-1", "gsis-2"]);
});

test("filterThroughWeek removes future weeks in current season", () => {
  const df = new dfd.DataFrame({
    season: [2023, 2023, 2024],
    week: [1, 5, 1],
    value: [1, 2, 3]
  });

  const filtered = filterThroughWeek(df, 2023, 2);
  assert.deepStrictEqual(filtered["week"].values, [1]);
});

test("getLatestRowsForPrediction returns schema when empty", () => {
  const df = ensureColumns(new dfd.DataFrame([]), ["player_id", "game_date"], 0);
  const result = getLatestRowsForPrediction(df, ["p1"]);
  assert.deepStrictEqual(result.columns, df.columns);
  assert.strictEqual(result.shape[0], 0);
});

test("addArchetypeRankings adds top labels and json when score columns present", () => {
  const df = new dfd.DataFrame({
    feat_arch_score_speedster: [0.9, 0.2],
    feat_arch_score_route_runner: [0.1, 0.8]
  });

  const withRanks = addArchetypeRankings(df, "WR", 1);
  assert.ok(withRanks.columns.includes("feat_arch_top"));
  assert.ok(withRanks.columns.includes("feat_arch_rankings_json"));
  assert.strictEqual(withRanks.at(0, "feat_arch_top"), "speedster:0.90");
  const entries = JSON.parse(withRanks.at(1, "feat_arch_rankings_json"));
  assert.strictEqual(entries[0].archetype, "route_runner");
});

test("addArchetypeRankings returns schema defaults when no score columns", () => {
  const df = new dfd.DataFrame({ other: [1, 2] });
  const withRanks = addArchetypeRankings(df, "WR", 1);
  assert.ok(withRanks.columns.includes("feat_arch_top"));
  assert.ok(withRanks.columns.includes("feat_arch_rankings_json"));
});

test("addDefenseStyleRankings returns schema defaults when no score columns", () => {
  const df = new dfd.DataFrame({ other: [1, 2] });
  const withRanks = addDefenseStyleRankings(df, 1);
  assert.ok(withRanks.columns.includes("feat_def_arch_top"));
  assert.ok(withRanks.columns.includes("feat_def_arch_rankings_json"));
});

test("addDefenseStyleRankings ranks existing score columns", () => {
  const df = new dfd.DataFrame({
    feat_def_arch_pass_funnel_score_l8: [0.7],
    feat_def_arch_run_funnel_score_l8: [0.4]
  });
  const withRanks = addDefenseStyleRankings(df, 1);
  assert.strictEqual(withRanks.at(0, "feat_def_arch_top"), "pass_funnel_l8:0.70");
});

test("inferScoringFromSleeper maps scoring settings with defaults", () => {
  const scoring = inferScoringFromSleeper({ rec: 0.5, pass_yd: 0.05 });
  assert.strictEqual(scoring.rec, 0.5);
  assert.strictEqual(scoring.passYards, 0.05);
  assert.strictEqual(scoring.rushTD, 6); // default fallback
});
