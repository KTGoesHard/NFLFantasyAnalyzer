import * as tf from "@tensorflow/tfjs-node";
import * as dfd from "danfojs-node";
import fs from "fs";
import path from "path";
import { ENV } from "../config/env.js";
import { ensureColumns } from "../features/feature_builder_core.js";
import { getBestModelMeta } from "./model_registry.js";

const biasCache = new Map();

export function clearBiasCache() {
  biasCache.clear();
}

export function getBiasAdjustment(position, stat) {
  const cacheKey = `${position}_${stat}`;
  if (biasCache.has(cacheKey)) return biasCache.get(cacheKey);

  const evalPath = path.join(ENV.MODELS_DIR, "eval_results.json");
  if (!fs.existsSync(evalPath)) {
    biasCache.set(cacheKey, 0);
    return 0;
  }

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(evalPath, "utf-8"));
  } catch (err) {
    biasCache.set(cacheKey, 0);
    return 0;
  }

  const entry = (parsed || []).find(
    r => r.position === position && r.stat === stat
  );
  if (!entry) {
    biasCache.set(cacheKey, 0);
    return 0;
  }

  // Prefer the latest season bias when available, otherwise fall back to overall.
  let bias = Number(entry.bias);

  if (Array.isArray(entry.perSeason) && entry.perSeason.length) {
    const latest = entry.perSeason.reduce((acc, curr) => {
      if (!acc) return curr;
      return curr.season > acc.season ? curr : acc;
    }, null);
    if (latest && Number.isFinite(latest.bias)) bias = Number(latest.bias);
  }

  if (!Number.isFinite(bias)) bias = 0;
  biasCache.set(cacheKey, bias);
  return bias;
}

async function predictWithMeta(df, { position, stat, targetCol }) {
  // Normalize input to a DataFrame and ensure target column exists even when empty.
  const base = ensureColumns(df, [targetCol], 0);
  if (!base || base.shape[0] === 0) {
    return base;
  }

  const meta = getBestModelMeta(position, stat);
  if (!meta || !meta.featureCols?.length) {
    return ensureColumns(base, [targetCol], 0);
  }

  const featureCols = meta.featureCols;
  const withFeatures = ensureColumns(base, featureCols, 0);

  const means = Array.isArray(meta?.normConfig?.means)
    ? meta.normConfig.means
    : new Array(featureCols.length).fill(0);
  const stds = Array.isArray(meta?.normConfig?.stds)
    ? meta.normConfig.stds.map(s => (!Number.isFinite(s) || s === 0 ? 1 : s))
    : new Array(featureCols.length).fill(1);

  const xRaw = withFeatures.loc({ columns: featureCols }).values;
  const xNorm = xRaw.map(row =>
    row.map((v, j) => {
      const centered = (Number.isFinite(v) ? Number(v) : 0) - (means[j] ?? 0);
      const denom = stds[j] ?? 1;
      return denom === 0 ? centered : centered / denom;
    })
  );

  const model = await tf.loadLayersModel(`file://${meta.path}/model.json`);
  const predsTensor = model.predict(tf.tensor2d(xNorm));
  const preds = Array.from(await predsTensor.data());

  const bias = getBiasAdjustment(position, stat);
  const adjusted = Number.isFinite(bias)
    ? preds.map(p => p - bias)
    : preds;

  const out = withFeatures.addColumn(targetCol, adjusted);

  predsTensor.dispose();
  model.dispose();
  return out;
}

export async function predictWrRecYards(df) {
  return predictWithMeta(df, { position: "WR", stat: "rec_yards", targetCol: "proj_rec_yards" });
}

export async function predictRbRushYards(df) {
  return predictWithMeta(df, { position: "RB", stat: "rush_yards", targetCol: "proj_rush_yards" });
}

export async function predictQbPassYards(df) {
  return predictWithMeta(df, { position: "QB", stat: "pass_yards", targetCol: "proj_pass_yards" });
}

export async function predictTeRecYards(df) {
  return predictWithMeta(df, { position: "TE", stat: "rec_yards", targetCol: "proj_rec_yards" });
}
