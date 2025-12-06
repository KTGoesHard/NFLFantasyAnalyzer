import assert from "node:assert";
import { test } from "node:test";
import * as dfd from "danfojs-node";
import { mergeOddsIntoSchedules } from "../src/data/odds_client.js";

test("mergeOddsIntoSchedules merges spread and total lines", () => {
  const schedules = new dfd.DataFrame({
    game_id: ["g1"],
    home_team: ["KC"],
    away_team: ["BUF"],
    week: [1],
    season: [2024]
  });

  const odds = [
    {
      home_team: "KC",
      away_team: "BUF",
      bookmakers: [
        {
          markets: [
            {
              key: "spreads",
              outcomes: [
                { name: "KC", point: -3.5 },
                { name: "BUF", point: 3.5 }
              ]
            },
            {
              key: "totals",
              outcomes: [{ name: "Over", point: 48.5 }, { name: "Under", point: 48.5 }]
            }
          ]
        }
      ]
    }
  ];

  const merged = mergeOddsIntoSchedules(schedules, odds);
  assert.strictEqual(merged["spread_line"].values[0], -3.5);
  assert.strictEqual(merged["total_line"].values[0], 48.5);
  assert.strictEqual(merged["team_favorite_id"].values[0], "KC");
});

test("mergeOddsIntoSchedules returns original when odds empty", () => {
  const schedules = new dfd.DataFrame({
    game_id: ["g1"],
    home_team: ["KC"],
    away_team: ["BUF"],
    week: [1],
    season: [2024]
  });

  const merged = mergeOddsIntoSchedules(schedules, []);
  assert.deepStrictEqual(merged["spread_line"]?.values?.[0], undefined);
});
