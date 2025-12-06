import axios from "axios";
import fs from "fs";
import path from "path";
import * as dfd from "danfojs-node";
import { ENV } from "../config/env.js";
import { logger } from "../config/logging.js";

const RELEASE_BASE =
  "https://github.com/nflverse/nflverse-data/releases/download";

const CACHE_BASE = path.join(ENV.DATA_RAW_DIR, "nflverse");

async function fetchCsvWithCache(url, cachePath) {
  if (fs.existsSync(cachePath)) {
    logger.info({ cachePath }, "Loading cached NFL data");
    return dfd.readCSV(cachePath);
  }

  logger.info({ url }, "Downloading NFL data");
  const response = await axios.get(url, { responseType: "arraybuffer" });
  const buffer = Buffer.from(response.data);

  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  fs.writeFileSync(cachePath, buffer);

  return dfd.readCSV(cachePath);
}

function concatDataFrames(dataframes) {
  const nonEmpty = dataframes.filter(df => df && df.shape[0] > 0);
  if (nonEmpty.length === 0) {
    return new dfd.DataFrame([]);
  }
  if (nonEmpty.length === 1) return nonEmpty[0];
  return dfd.concat(nonEmpty, { axis: 0, ignoreIndex: true });
}

export async function getPlayerWeeklyStats(seasons) {
  const frames = [];
  for (const season of seasons) {
    const url = `${RELEASE_BASE}/player_stats/player_stats_${season}.csv`; // regular + postseason
    const cachePath = path.join(CACHE_BASE, "player_stats", `player_stats_${season}.csv`);
    try {
      frames.push(await fetchCsvWithCache(url, cachePath));
    } catch (err) {
      logger.error(
        { season, err: err.message },
        "Failed to download player weekly stats"
      );
    }
  }
  return concatDataFrames(frames);
}

export async function getSchedules(seasons) {
  const frames = [];
  for (const season of seasons) {
    const url = `${RELEASE_BASE}/schedules/schedules_${season}.csv`;
    const cachePath = path.join(CACHE_BASE, "schedules", `schedules_${season}.csv`);
    try {
      frames.push(await fetchCsvWithCache(url, cachePath));
    } catch (err) {
      logger.error({ season, err: err.message }, "Failed to download schedules");
    }
  }
  return concatDataFrames(frames);
}

export async function getSnapCounts(seasons) {
  const frames = [];
  for (const season of seasons) {
    const url = `${RELEASE_BASE}/snap_counts/snap_counts_${season}.csv`;
    const cachePath = path.join(CACHE_BASE, "snap_counts", `snap_counts_${season}.csv`);
    try {
      frames.push(await fetchCsvWithCache(url, cachePath));
    } catch (err) {
      logger.error(
        { season, err: err.message },
        "Failed to download snap counts"
      );
    }
  }
  return concatDataFrames(frames);
}

export async function getWeeklyRosters(seasons) {
  const frames = [];
  for (const season of seasons) {
    const url = `${RELEASE_BASE}/weekly_rosters/weekly_rosters_${season}.csv`;
    const cachePath = path.join(CACHE_BASE, "weekly_rosters", `weekly_rosters_${season}.csv`);
    try {
      frames.push(await fetchCsvWithCache(url, cachePath));
    } catch (err) {
      logger.error(
        { season, err: err.message },
        "Failed to download weekly rosters"
      );
    }
  }
  return concatDataFrames(frames);
}

export async function getIdMappings() {
  const url = `${RELEASE_BASE}/player_ids/player_ids.csv`;
  const cachePath = path.join(CACHE_BASE, "player_ids", "player_ids.csv");
  try {
    return await fetchCsvWithCache(url, cachePath);
  } catch (err) {
    logger.error({ err: err.message }, "Failed to download player ID mappings");
    return new dfd.DataFrame([]);
  }
}

export async function getInjuryReports(seasons) {
  const frames = [];
  for (const season of seasons) {
    const url = `${RELEASE_BASE}/injury_reports/injury_reports_${season}.csv`;
    const cachePath = path.join(CACHE_BASE, "injury_reports", `injury_reports_${season}.csv`);
    try {
      frames.push(await fetchCsvWithCache(url, cachePath));
    } catch (err) {
      logger.error({ season, err: err.message }, "Failed to download injury reports");
    }
  }
  return concatDataFrames(frames);
}
