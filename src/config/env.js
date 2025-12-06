import dotenv from "dotenv";

dotenv.config();

export const ENV = {
  NODE_ENV: process.env.NODE_ENV || "development",
  PORT: Number(process.env.PORT || 3000),
  DATA_RAW_DIR: process.env.DATA_RAW_DIR || "data/raw",
  DATA_PROCESSED_DIR: process.env.DATA_PROCESSED_DIR || "data/processed",
  MODELS_DIR: process.env.MODELS_DIR || "models",
  ODDS_API_KEY: process.env.ODDS_API_KEY || null,
  WEATHER_API_KEY: process.env.WEATHER_API_KEY || null,
  TRAIN_MIN_SEASON: Number(process.env.TRAIN_MIN_SEASON || 2015),
  TRAIN_MAX_SEASON: Number(process.env.TRAIN_MAX_SEASON || 2024),

  // Training restarts (best-of-N) for robustness
  TRAIN_RESTARTS: Number(process.env.TRAIN_RESTARTS || 1),

  // Exponential recency half-life (weeks) for sample weighting during training
  TRAIN_RECENCY_HALFLIFE_WEEKS: Number(
    process.env.TRAIN_RECENCY_HALFLIFE_WEEKS || 0
  )
};
