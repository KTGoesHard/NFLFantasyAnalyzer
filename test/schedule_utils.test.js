import assert from "assert/strict";
import * as dfd from "danfojs-node";
import { ensureScheduleContextColumns } from "../src/utils/schedule_utils.js";

describe("ensureScheduleContextColumns", () => {
  it("pads missing odds and weather columns with defaults", () => {
    const df = new dfd.DataFrame([{ game_id: "g1", week: 1 }]);
    const out = ensureScheduleContextColumns(df);

    const cols = out.columns;
    const expected = [
      "spread_line",
      "team_favorite_id",
      "total_line",
      "weather_temp_f",
      "weather_wind_mph",
      "weather_precip_prob",
      "weather_indoor"
    ];

    for (const col of expected) {
      assert(cols.includes(col), `expected column ${col} to be present`);
    }

    assert.equal(out.shape[0], 1);
    assert.equal(out["team_favorite_id"].values[0], "");
    assert.equal(out["weather_temp_f"].values[0], 0);
    assert.equal(out["spread_line"].values[0], null);
  });

  it("preserves existing context values", () => {
    const df = new dfd.DataFrame([
      {
        game_id: "g2",
        spread_line: -3.5,
        total_line: 47.5,
        weather_temp_f: 55,
        weather_indoor: 1
      }
    ]);

    const out = ensureScheduleContextColumns(df);
    assert.equal(out["spread_line"].values[0], -3.5);
    assert.equal(out["total_line"].values[0], 47.5);
    assert.equal(out["weather_temp_f"].values[0], 55);
    assert.equal(out["weather_indoor"].values[0], 1);
  });
});
