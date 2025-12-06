import * as tf from "@tensorflow/tfjs-node";
import { logger } from "../config/logging.js";

/**
 * Build shared training callbacks with early stopping and structured logging.
 *
 * @param {object} context - metadata to attach to epoch logs (e.g., position/stat)
 * @returns {Array} callbacks array usable in model.fit
 */
export function buildTrainingCallbacks(context = {}) {
  const earlyStopping = tf.callbacks.earlyStopping({
    monitor: "val_loss",
    patience: 5,
    restoreBestWeights: true,
    minDelta: 0
  });

  const epochLogger = {
    onEpochEnd: (epoch, logs = {}) => {
      logger.info(
        {
          ...context,
          epoch,
          loss: logs.loss,
          valLoss: logs.val_loss ?? logs.valLoss,
          valMae: logs.val_mae ?? logs.valMae
        },
        "Epoch metrics"
      );
    }
  };

  return [earlyStopping, epochLogger];
}

