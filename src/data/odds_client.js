import axios from "axios";
import fs from "fs";
import path from "path";
import * as dfd from "danfojs-node";
import { ENV } from "../config/env.js";
import { logger } from "../config/logging.js";

const CACHE_BASE = path.join(ENV.DATA_RAW_DIR, "odds");

function readCache(cachePath) {
  if (!fs.existsSync(cachePath)) return null;
  try {
    const raw = fs.readFileSync(cachePath, "utf-8");
    return JSON.parse(raw);
  } catch (err) {
    logger.warn({ cachePath, err }, "Failed to read odds cache");
    return null;
  }
}

function writeCache(cachePath, data) {
  try {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, JSON.stringify(data, null, 2));
  } catch (err) {
    logger.warn({ cachePath, err }, "Failed to write odds cache");
  }
}

function normalizeTeam(team) {
  return String(team || "").toUpperCase();
}

function findOddsForMatchup(oddsData, homeTeam, awayTeam) {
  const home = normalizeTeam(homeTeam);
  const away = normalizeTeam(awayTeam);
  return oddsData.find(game => {
    const homeMatch = normalizeTeam(game.home_team) === home;
    const awayMatch = normalizeTeam(game.away_team) === away;
    return homeMatch && awayMatch;
  });
}

function extractSpreadAndTotal(game) {
  if (!game?.bookmakers?.length) return { spread: null, favorite: null, total: null };

  const spreadsMarket = game.bookmakers
    .flatMap(b => b.markets || [])
    .find(m => (m.key || m.market_key) === "spreads");
  const totalsMarket = game.bookmakers
    .flatMap(b => b.markets || [])
    .find(m => (m.key || m.market_key) === "totals");

  let spread = null;
  let favorite = null;

  if (spreadsMarket?.outcomes?.length) {
    const homeOutcome = spreadsMarket.outcomes.find(o => normalizeTeam(o.name) === normalizeTeam(game.home_team));
    const awayOutcome = spreadsMarket.outcomes.find(o => normalizeTeam(o.name) === normalizeTeam(game.away_team));
    const homePoint = homeOutcome?.point;
    const awayPoint = awayOutcome?.point;

    if (typeof homePoint === "number" && typeof awayPoint === "number") {
      spread = Number(homePoint) || 0;
      favorite = homePoint < awayPoint ? game.home_team : game.away_team;
    }
  }

  let total = null;
  if (totalsMarket?.outcomes?.length) {
    const overOutcome = totalsMarket.outcomes.find(o => String(o.name || "").toLowerCase().includes("over"));
    if (overOutcome?.point) total = Number(overOutcome.point) || null;
  }

  return { spread, favorite, total };
}

export async function fetchOddsForWeek(season, week) {
  if (!ENV.ODDS_API_KEY) {
    logger.warn("ODDS_API_KEY not set; skipping odds download");
    return [];
  }

  const cachePath = path.join(CACHE_BASE, `${season}_week${week}.json`);
  const cached = readCache(cachePath);
  if (cached) return cached;

  const url =
    "https://api.the-odds-api.com/v4/sports/americanfootball_nfl/odds/?regions=us&markets=h2h,spreads,totals&dateFormat=iso" +
    `&oddsFormat=american&apiKey=${ENV.ODDS_API_KEY}&seasons=${season}&weeks=${week}`;

  try {
    const resp = await axios.get(url, { timeout: 10000 });
    const data = resp.data || [];
    writeCache(cachePath, data);
    return data;
  } catch (err) {
    logger.warn({ url, err: err.message }, "Failed to download odds; continuing without market data");
    return [];
  }
}

export function mergeOddsIntoSchedules(schedulesDf, oddsData) {
  if (!schedulesDf || schedulesDf.shape[0] === 0) return schedulesDf;
  if (!oddsData || oddsData.length === 0) return schedulesDf;

  const rows = schedulesDf.values.map(row => {
    const cols = schedulesDf.columns;
    const homeIdx = cols.indexOf("home_team");
    const awayIdx = cols.indexOf("away_team");
    const gameIdIdx = cols.indexOf("game_id");

    const home = homeIdx >= 0 ? row[homeIdx] : null;
    const away = awayIdx >= 0 ? row[awayIdx] : null;
    const gameId = gameIdIdx >= 0 ? row[gameIdIdx] : null;

    const gameOdds = findOddsForMatchup(oddsData, home, away);
    if (!gameOdds) {
      return { game_id: gameId, spread_line: null, team_favorite_id: null, total_line: null };
    }

    const { spread, favorite, total } = extractSpreadAndTotal(gameOdds);
    return { game_id: gameId, spread_line: spread, team_favorite_id: favorite, total_line: total };
  });

  const oddsDf = new dfd.DataFrame(rows);
  return dfd.merge({
    left: schedulesDf,
    right: oddsDf,
    on: ["game_id"],
    how: "left"
  });
}
