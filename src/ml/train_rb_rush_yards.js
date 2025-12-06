import fs from "fs";
import path from "path";
import * as tf from "@tensorflow/tfjs-node";
import * as dfd from "danfojs-node";
import { ENV } from "../config/env.js";
import { logger } from "../config/logging.js";
import { buildRegressionModel } from "./model_defs.js";
import { updateModelRegistry } from "./model_registry.js";
import { BASE_FEATURE_COLUMNS } from "../features/schema.js";
import { buildTrainingCallbacks } from "./training_callbacks.js";
import { computeRecencySampleWeights } from "./training_weights.js";

export async function trainRbRushYardsModel(
  featuresCsvPath,
  trainSeasons,
  valSeasons,
  options = {}
) {
  if (!fs.existsSync(featuresCsvPath)) {
    logger.warn({ featuresCsvPath }, "Skipping RB training; features file missing");
    return;
  }

  logger.info({ featuresCsvPath }, "Loading RB features");
  const rbDf = await dfd.readCSV(featuresCsvPath);

  if (!rbDf.columns.includes("rush_yards")) {
    logger.warn({ columns: rbDf.columns }, "Skipping RB training; rush_yards column missing");
    return;
  }

  const targetCol = "rush_yards";
  const featureCols = BASE_FEATURE_COLUMNS.RB;

  const mask = rbDf[targetCol].values.map(v => v !== null && !Number.isNaN(v));
  const filtered = rbDf.loc({ rows: mask });

  const seasons = filtered["season"].values;
  const isTrain = seasons.map(s => trainSeasons.includes(Number(s)));
  const isVal = seasons.map(s => valSeasons.includes(Number(s)));

  const trainDf = filtered.loc({ rows: isTrain });
  const valDf = filtered.loc({ rows: isVal });

  if (trainDf.shape[0] === 0 || valDf.shape[0] === 0) {
    logger.warn(
      {
        trainRows: trainDf.shape[0],
        valRows: valDf.shape[0]
      },
      "Skipping RB training because train/val splits are empty"
    );
    return;
  }

  const xTrain = sanitizeMatrix(trainDf.loc({ columns: featureCols }).values);
  const yTrain = trainDf[targetCol].values;
  const xVal = sanitizeMatrix(valDf.loc({ columns: featureCols }).values);
  const yVal = valDf[targetCol].values;

  const { xTrainNorm, xValNorm, normConfig } = normalizeFeatures(xTrain, xVal);

  const restarts = Math.max(1, Number(options.restarts ?? ENV.TRAIN_RESTARTS ?? 1));
  const halfLifeWeeks =
    options.recencyHalfLifeWeeks ?? ENV.TRAIN_RECENCY_HALFLIFE_WEEKS ?? 0;
  const sampleWeights = computeRecencySampleWeights(trainDf, { halfLifeWeeks });
  const sampleWeightTensor =
    sampleWeights.length > 0 ? tf.tensor1d(sampleWeights) : null;
  const inputDim = featureCols.length;
  const trainXs = tf.tensor2d(xTrainNorm);
  const trainYs = tf.tensor2d(yTrain, [yTrain.length, 1]);
  const valXs = tf.tensor2d(xValNorm);
  const valYs = tf.tensor2d(yVal, [yVal.length, 1]);

  logger.info(
    { trainRows: yTrain.length, valRows: yVal.length, restarts },
    "Training RB rush yards model"
  );

  let bestModel = null;
  let bestMetrics = { valMae: Number.POSITIVE_INFINITY, valMse: Number.POSITIVE_INFINITY };

  for (let attempt = 1; attempt <= restarts; attempt++) {
    const model = buildRegressionModel(inputDim);
    await model.fit(trainXs, trainYs, {
      epochs: 40,
      batchSize: 256,
      validationData: [valXs, valYs],
      sampleWeight: sampleWeightTensor ?? undefined,
      callbacks: buildTrainingCallbacks({ position: "RB", stat: "rush_yards", attempt, restarts })
    });

    const evalRes = model.evaluate(valXs, valYs);
    const valMse = (await evalRes[0].data())[0];
    const valMae = (await evalRes[1].data())[0];
    evalRes.forEach(t => t.dispose());

    logger.info({ attempt, restarts, valMse, valMae }, "Validation metrics (RB rush yards)");

    if (valMae < bestMetrics.valMae) {
      if (bestModel) bestModel.dispose();
      bestModel = model;
      bestMetrics = { valMse, valMae };
    } else {
      model.dispose();
    }
  }

  if (!bestModel) {
    trainXs.dispose();
    trainYs.dispose();
    valXs.dispose();
    valYs.dispose();
    return;
  }

  const saveDir = path.join(ENV.MODELS_DIR, "rb", "rush_yards", `v-${Date.now()}`);
  fs.mkdirSync(saveDir, { recursive: true });
  await bestModel.save(`file://${saveDir}`);
  fs.writeFileSync(path.join(saveDir, "norm_config.json"), JSON.stringify(normConfig, null, 2));

  updateModelRegistry("RB", "rush_yards", {
    path: saveDir,
    mae: bestMetrics.valMae,
    mse: bestMetrics.valMse,
    featureCols,
    normConfig,
    trainedAt: new Date().toISOString(),
    trainSeasons,
    valSeasons,
    restarts,
    halfLifeWeeks
  });

  bestModel.dispose();
  trainXs.dispose();
  trainYs.dispose();
  valXs.dispose();
  valYs.dispose();
  sampleWeightTensor?.dispose();
}

function normalizeFeatures(xTrain, xVal) {
  if (!xTrain.length) {
    return { xTrainNorm: [], xValNorm: [], normConfig: { means: [], stds: [] } };
  }

  const nFeatures = xTrain[0]?.length || 0;
  const means = new Array(nFeatures).fill(0);
  const stds = new Array(nFeatures).fill(0);

  for (let j = 0; j < nFeatures; j++) {
    let sum = 0;
    for (let i = 0; i < xTrain.length; i++) {
      sum += xTrain[i][j];
    }
    means[j] = sum / xTrain.length;
  }

  for (let j = 0; j < nFeatures; j++) {
    let sqSum = 0;
    for (let i = 0; i < xTrain.length; i++) {
      const diff = xTrain[i][j] - means[j];
      sqSum += diff * diff;
    }
    stds[j] = Math.sqrt(sqSum / xTrain.length) || 1;
  }

  const xTrainNorm = xTrain.map(row => row.map((v, j) => (v - means[j]) / stds[j]));
  const xValNorm = xVal.map(row => row.map((v, j) => (v - means[j]) / stds[j]));

  return { xTrainNorm, xValNorm, normConfig: { means, stds } };
}

function sanitizeMatrix(matrix) {
  return matrix.map(row => row.map(v => (Number.isFinite(v) ? v : 0)));
}
