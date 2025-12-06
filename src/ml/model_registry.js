import fs from "fs";
import path from "path";
import { ENV } from "../config/env.js";
import { logger } from "../config/logging.js";

const REGISTRY_PATH = path.join(ENV.MODELS_DIR, "registry.json");

function loadRegistry() {
  if (!fs.existsSync(REGISTRY_PATH)) {
    return {};
  }
  const raw = fs.readFileSync(REGISTRY_PATH, "utf-8");
  return JSON.parse(raw);
}

function saveRegistry(registry) {
  fs.mkdirSync(ENV.MODELS_DIR, { recursive: true });
  fs.writeFileSync(REGISTRY_PATH, JSON.stringify(registry, null, 2));
}

export function updateModelRegistry(position, stat, newEntry) {
  const registry = loadRegistry();
  const key = `${position}_${stat}`;
  const current = registry[key];

  if (!current || newEntry.mae <= current.mae) {
    logger.info({ key, mae: newEntry.mae }, "Updating model registry");
    registry[key] = newEntry;
    saveRegistry(registry);
    return true;
  }

  logger.info({ key, mae: newEntry.mae, currentMae: current.mae }, "Existing model retained");
  return false;
}

export function getBestModelMeta(position, stat) {
  const registry = loadRegistry();
  return registry[`${position}_${stat}`] || null;
}
