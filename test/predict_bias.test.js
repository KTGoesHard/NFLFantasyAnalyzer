import assert from "node:assert";
import { test } from "node:test";
import fs from "fs";
import path from "path";

const tmpDir = path.join(process.cwd(), "tmp_test_models");
const evalPath = path.join(tmpDir, "eval_results.json");

function writeEvalResults(data) {
  fs.mkdirSync(tmpDir, { recursive: true });
  fs.writeFileSync(evalPath, JSON.stringify(data, null, 2));
}

async function loadPredictWithEnv(modelsDir) {
  process.env.MODELS_DIR = modelsDir;
  const cacheBuster = Math.random().toString(36).slice(2);
  const modulePath = `../src/ml/predict.js?${cacheBuster}`;
  return import(modulePath);
}

test("getBiasAdjustment prefers latest season bias when present", async () => {
  writeEvalResults([
    {
      position: "QB",
      stat: "pass_yards",
      bias: 3,
      perSeason: [
        { season: 2022, bias: 1 },
        { season: 2023, bias: -4 }
      ]
    }
  ]);

  const { getBiasAdjustment, clearBiasCache } = await loadPredictWithEnv(tmpDir);
  clearBiasCache();
  const bias = getBiasAdjustment("QB", "pass_yards");
  assert.strictEqual(bias, -4);
});

test("getBiasAdjustment falls back to overall bias when no per-season entries", async () => {
  writeEvalResults([
    {
      position: "RB",
      stat: "rush_yards",
      bias: 2
    }
  ]);

  const { getBiasAdjustment, clearBiasCache } = await loadPredictWithEnv(tmpDir);
  clearBiasCache();
  const bias = getBiasAdjustment("RB", "rush_yards");
  assert.strictEqual(bias, 2);
});

test("getBiasAdjustment returns zero when file missing or entry absent", async () => {
  const { getBiasAdjustment, clearBiasCache } = await loadPredictWithEnv(
    path.join(tmpDir, "missing")
  );
  clearBiasCache();
  const bias = getBiasAdjustment("WR", "rec_yards");
  assert.strictEqual(bias, 0);
});

