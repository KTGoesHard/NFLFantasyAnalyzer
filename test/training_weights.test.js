import assert from "node:assert";
import * as dfd from "danfojs-node";
import { computeRecencySampleWeights } from "../src/ml/training_weights.js";

test("recency weights decay with age", () => {
  const df = new dfd.DataFrame({
    season: [2023, 2023, 2022],
    week: [10, 9, 18]
  });

  const weights = computeRecencySampleWeights(df, { halfLifeWeeks: 8 });
  assert.equal(weights.length, 3);
  assert.ok(weights[0] > weights[1], "most recent week should weigh more than prior week");
  assert.ok(weights[1] > weights[2], "recent season should outweigh prior season week");
});

test("weights default to 1 when disabled", () => {
  const df = new dfd.DataFrame({ season: [2023], week: [5] });
  const weights = computeRecencySampleWeights(df, { halfLifeWeeks: 0 });
  assert.deepEqual(weights, [1]);
});
