import axios from "axios";
import fs from "fs";
import path from "path";
import * as dfd from "danfojs-node";
import { logger } from "../config/logging.js";
import { ENV } from "../config/env.js";

const CACHE_BASE = path.join(ENV.DATA_RAW_DIR, "weather");

const TEAM_COORDS = {
  ARI: { lat: 33.5277, lon: -112.2626 },
  ATL: { lat: 33.755, lon: -84.401 },
  BAL: { lat: 39.278, lon: -76.6227 },
  BUF: { lat: 42.7738, lon: -78.7868 },
  CAR: { lat: 35.225, lon: -80.853 },
  CHI: { lat: 41.8623, lon: -87.6167 },
  CIN: { lat: 39.0954, lon: -84.5161 },
  CLE: { lat: 41.5061, lon: -81.6995 },
  DAL: { lat: 32.7473, lon: -97.0945 },
  DEN: { lat: 39.7439, lon: -105.02 },
  DET: { lat: 42.340, lon: -83.0456 },
  GB: { lat: 44.5013, lon: -88.0622 },
  HOU: { lat: 29.6847, lon: -95.4107 },
  IND: { lat: 39.7601, lon: -86.1639 },
  JAX: { lat: 30.3239, lon: -81.6373 },
  KC: { lat: 39.0489, lon: -94.4839 },
  LAC: { lat: 34.013, lon: -118.287 },
  LAR: { lat: 34.013, lon: -118.287 },
  LV: { lat: 36.0909, lon: -115.183 },
  MIA: { lat: 25.958, lon: -80.2389 },
  MIN: { lat: 44.973, lon: -93.2581 },
  NE: { lat: 42.0909, lon: -71.2643 },
  NO: { lat: 29.9509, lon: -90.0818 },
  NYG: { lat: 40.8122, lon: -74.0742 },
  NYJ: { lat: 40.8122, lon: -74.0742 },
  PHI: { lat: 39.9008, lon: -75.1675 },
  PIT: { lat: 40.4468, lon: -80.0158 },
  SEA: { lat: 47.5952, lon: -122.3316 },
  SF: { lat: 37.403, lon: -121.969 },
  TB: { lat: 27.9759, lon: -82.5033 },
  TEN: { lat: 36.1665, lon: -86.7713 },
  WAS: { lat: 38.9077, lon: -76.8645 }
};

function cachePathFor(gameId) {
  return path.join(CACHE_BASE, `${gameId}.json`);
}

function maybeReadCache(gameId) {
  const cachePath = cachePathFor(gameId);
  if (!fs.existsSync(cachePath)) return null;
  try {
    const raw = fs.readFileSync(cachePath, "utf-8");
    return JSON.parse(raw);
  } catch (err) {
    logger.warn({ cachePath, err }, "Failed to read weather cache");
    return null;
  }
}

function writeCache(gameId, payload) {
  const cachePath = cachePathFor(gameId);
  try {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, JSON.stringify(payload, null, 2));
  } catch (err) {
    logger.warn({ cachePath, err }, "Failed to write weather cache");
  }
}

function fahrenheitFromCelsius(value) {
  return (Number(value) || 0) * (9 / 5) + 32;
}

function mphFromKph(value) {
  return (Number(value) || 0) / 1.609;
}

async function fetchOpenMeteo(lat, lon, dateIso) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&hourly=temperature_2m,precipitation_probability,windspeed_10m&start_date=${dateIso}&end_date=${dateIso}&timezone=UTC`;

  const resp = await axios.get(url, { timeout: 10000 });
  return resp.data || {};
}

function nearestHourIndex(times, kickoffIso) {
  if (!Array.isArray(times) || !times.length) return 0;
  const kickoffMs = Date.parse(kickoffIso);
  if (Number.isNaN(kickoffMs)) return 0;
  let bestIdx = 0;
  let bestDiff = Infinity;
  times.forEach((t, idx) => {
    const ts = Date.parse(t);
    const diff = Math.abs(ts - kickoffMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = idx;
    }
  });
  return bestIdx;
}

function applyIndoorDefault(roof) {
  const val = String(roof || "").toLowerCase();
  if (val.includes("dome") || val.includes("indoor")) {
    return { tempF: 70, windMph: 0, precipProb: 0, indoor: 1 };
  }
  return null;
}

export async function getWeatherForSchedules(schedulesDf) {
  if (!schedulesDf || schedulesDf.shape[0] === 0) return schedulesDf;

  const cols = schedulesDf.columns;
  const gameIdIdx = cols.indexOf("game_id");
  const homeIdx = cols.indexOf("home_team");
  const weekIdx = cols.indexOf("week");
  const seasonIdx = cols.indexOf("season");
  const roofIdx = cols.findIndex(c => c.toLowerCase().includes("roof"));
  const dateIdx = cols.findIndex(c => c.toLowerCase().includes("game_date"));

  const weatherRows = [];

  for (const row of schedulesDf.values) {
    const gameId = gameIdIdx >= 0 ? row[gameIdIdx] : null;
    const home = homeIdx >= 0 ? row[homeIdx] : null;
    const week = weekIdx >= 0 ? row[weekIdx] : null;
    const season = seasonIdx >= 0 ? row[seasonIdx] : null;
    const roof = roofIdx >= 0 ? row[roofIdx] : "";
    const gameDateRaw = dateIdx >= 0 ? row[dateIdx] : null;

    const kickoffIso = gameDateRaw ? new Date(gameDateRaw).toISOString() : null;
    const dateIso = kickoffIso ? kickoffIso.slice(0, 10) : null;

    const indoorDefaults = applyIndoorDefault(roof);
    if (!gameId || !home) {
      weatherRows.push({
        game_id: gameId,
        weather_temp_f: indoorDefaults?.tempF ?? 0,
        weather_wind_mph: indoorDefaults?.windMph ?? 0,
        weather_precip_prob: indoorDefaults?.precipProb ?? 0,
        weather_indoor: indoorDefaults?.indoor ?? 0
      });
      continue;
    }

    const coords = TEAM_COORDS[home] || null;
    const cached = maybeReadCache(gameId);
    if (cached) {
      weatherRows.push(cached);
      continue;
    }

    if (!coords || !dateIso) {
      weatherRows.push({
        game_id: gameId,
        weather_temp_f: indoorDefaults?.tempF ?? 0,
        weather_wind_mph: indoorDefaults?.windMph ?? 0,
        weather_precip_prob: indoorDefaults?.precipProb ?? 0,
        weather_indoor: indoorDefaults?.indoor ?? 0
      });
      continue;
    }

    try {
      const forecast = await fetchOpenMeteo(coords.lat, coords.lon, dateIso);
      const hourly = forecast.hourly || {};
      const idx = nearestHourIndex(hourly.time, kickoffIso || `${dateIso}T18:00:00Z`);
      const tempC = Array.isArray(hourly.temperature_2m) ? hourly.temperature_2m[idx] : 0;
      const precipProb = Array.isArray(hourly.precipitation_probability)
        ? hourly.precipitation_probability[idx]
        : 0;
      const windKph = Array.isArray(hourly.windspeed_10m) ? hourly.windspeed_10m[idx] : 0;

      const payload = {
        game_id: gameId,
        weather_temp_f: fahrenheitFromCelsius(tempC),
        weather_wind_mph: mphFromKph(windKph),
        weather_precip_prob: Number(precipProb) || 0,
        weather_indoor: indoorDefaults?.indoor ?? 0,
        weather_source: "open-meteo"
      };

      writeCache(gameId, payload);
      weatherRows.push(payload);
    } catch (err) {
      logger.warn({ gameId, season, week, err: err.message }, "Weather fetch failed; using defaults");
      weatherRows.push({
        game_id: gameId,
        weather_temp_f: indoorDefaults?.tempF ?? 0,
        weather_wind_mph: indoorDefaults?.windMph ?? 0,
        weather_precip_prob: indoorDefaults?.precipProb ?? 0,
        weather_indoor: indoorDefaults?.indoor ?? 0
      });
    }
  }

  const weatherDf = new dfd.DataFrame(weatherRows);
  return dfd.merge({ left: schedulesDf, right: weatherDf, on: ["game_id"], how: "left" });
}
