import fs from "fs";
import path from "path";
import * as tf from "@tensorflow/tfjs-node";
import * as dfd from "danfojs-node";
import { ENV } from "../config/env.js";
import { logger } from "../config/logging.js";
import { ensureColumns } from "../features/feature_builder_core.js";
import { getBestModelMeta } from "./model_registry.js";

function parseEvalSeasons(defaultSeason) {
  const arg = process.argv.find(a => a.startsWith("--seasons="));
  const envVal = process.env.EVAL_SEASONS;
  const raw = arg ? arg.split("=")[1] : envVal;
  if (!raw) return [defaultSeason];

  return raw
    .split(",")
    .map(s => Number(s))
    .filter(s => Number.isFinite(s));
}

function summarizeDiffs(diffs) {
  const n = diffs.length;
  if (!n) return null;

  const mae = diffs.reduce((sum, d) => sum + Math.abs(d), 0) / n;
  const rmse = Math.sqrt(diffs.reduce((sum, d) => sum + d * d, 0) / n);
  const bias = diffs.reduce((sum, d) => sum + d, 0) / n;

  return { mae, rmse, bias };
}

function r2Score(actuals, preds) {
  if (!actuals.length) return null;
  const meanActual = actuals.reduce((s, v) => s + v, 0) / actuals.length;
  const ssRes = actuals.reduce((s, v, i) => {
    const diff = v - preds[i];
    return s + diff * diff;
  }, 0);
  const ssTot = actuals.reduce((s, v) => {
    const diff = v - meanActual;
    return s + diff * diff;
  }, 0);
  return ssTot === 0 ? null : 1 - ssRes / ssTot;
}

async function evaluateModel({ position, stat, targetCol, featuresPath, evalSeasons }) {
  const meta = getBestModelMeta(position, stat);
  if (!meta) {
    logger.warn({ position, stat }, "Skipping evaluation: no model in registry");
    return null;
  }

  if (!fs.existsSync(featuresPath)) {
    logger.warn({ featuresPath }, "Skipping evaluation: features file missing");
    return null;
  }

  const df = await dfd.readCSV(featuresPath);
  if (!df.columns.includes(targetCol)) {
    logger.warn({ targetCol }, "Skipping evaluation: target column missing");
    return null;
  }

  const seasonValues = df["season"]?.values || [];
  const isEval = seasonValues.map(s => evalSeasons.includes(Number(s)));
  const hasTarget = df[targetCol].values.map(v => v !== null && Number.isFinite(Number(v)));

  const filtered = df.loc({ rows: isEval.map((flag, idx) => flag && hasTarget[idx]) });
  if (!filtered || filtered.shape[0] === 0) {
    logger.warn({ position, stat }, "Skipping evaluation: no rows after filtering");
    return null;
  }

  const featureCols = meta.featureCols || [];
  const means = Array.isArray(meta?.normConfig?.means)
    ? meta.normConfig.means
    : new Array(featureCols.length).fill(0);
  const stds = Array.isArray(meta?.normConfig?.stds)
    ? meta.normConfig.stds.map(s => (!Number.isFinite(s) || s === 0 ? 1 : s))
    : new Array(featureCols.length).fill(1);

  const padded = ensureColumns(filtered, featureCols, 0);
  const xRaw = padded.loc({ columns: featureCols }).values;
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
  const actuals = filtered[targetCol].values.map(v => Number(v) || 0);

  const diffs = preds.map((p, i) => p - actuals[i]);
  const overall = summarizeDiffs(diffs);
  const r2 = r2Score(actuals, preds);

  const perSeason = {};
  filtered["season"].values.forEach((season, idx) => {
    const seasonKey = String(season);
    if (!perSeason[seasonKey]) perSeason[seasonKey] = { diffs: [], actuals: [], preds: [] };
    perSeason[seasonKey].diffs.push(diffs[idx]);
    perSeason[seasonKey].actuals.push(actuals[idx]);
    perSeason[seasonKey].preds.push(preds[idx]);
  });

  const perSeasonMetrics = Object.entries(perSeason).map(([season, data]) => {
    const summary = summarizeDiffs(data.diffs);
    const seasonR2 = r2Score(data.actuals, data.preds);
    return {
      season: Number(season),
      rows: data.diffs.length,
      ...summary,
      r2: seasonR2
    };
  });

  predsTensor.dispose();
  model.dispose();

  const metrics = {
    position,
    stat,
    rows: diffs.length,
    seasons: evalSeasons,
    ...overall,
    r2,
    perSeason: perSeasonMetrics
  };

  logger.info(metrics, "Evaluation complete");
  return metrics;
}

function writeResults(results) {
  const cleaned = results.filter(Boolean);
  if (!cleaned.length) return;
  const outPath = path.join(ENV.MODELS_DIR, "eval_results.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(cleaned, null, 2));
  logger.info({ outPath }, "Saved evaluation summary");
}

async function main() {
  const evalSeasons = parseEvalSeasons(ENV.TRAIN_MAX_SEASON);
  const featuresDir = path.join(ENV.DATA_PROCESSED_DIR, "features");

  const jobs = [
    {
      position: "WR",
      stat: "rec_yards",
      targetCol: "rec_yards",
      featuresPath: path.join(featuresDir, "wr_features.csv")
    },
    {
      position: "RB",
      stat: "rush_yards",
      targetCol: "rush_yards",
      featuresPath: path.join(featuresDir, "rb_features.csv")
    },
    {
      position: "QB",
      stat: "pass_yards",
      targetCol: "pass_yards",
      featuresPath: path.join(featuresDir, "qb_features.csv")
    },
    {
      position: "TE",
      stat: "rec_yards",
      targetCol: "rec_yards",
      featuresPath: path.join(featuresDir, "te_features.csv")
    }
  ];

  const results = [];
  for (const job of jobs) {
    const metrics = await evaluateModel({ ...job, evalSeasons });
    if (metrics) results.push(metrics);
  }

  writeResults(results);
}

main().catch(err => {
  logger.error(err, "Evaluation failed");
  process.exit(1);
});
