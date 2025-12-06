import axios from "axios";
import { logger } from "../config/logging.js";

const BASE_URL = "https://api.sleeper.app/v1";

export async function getUser(user) {
  const url = `${BASE_URL}/user/${user}`;
  const { data } = await axios.get(url);
  logger.debug({ url }, "Fetched Sleeper user");
  return data;
}

export async function getUserLeagues(userId, season) {
  const url = `${BASE_URL}/user/${userId}/leagues/nfl/${season}`;
  const { data } = await axios.get(url);
  logger.debug({ url }, "Fetched Sleeper user leagues");
  return data;
}

export async function getLeague(leagueId) {
  const url = `${BASE_URL}/league/${leagueId}`;
  const { data } = await axios.get(url);
  logger.debug({ url }, "Fetched league");
  return data;
}

export async function getLeagueRosters(leagueId) {
  const url = `${BASE_URL}/league/${leagueId}/rosters`;
  const { data } = await axios.get(url);
  logger.debug({ url }, "Fetched rosters");
  return data;
}

export async function getLeagueUsers(leagueId) {
  const url = `${BASE_URL}/league/${leagueId}/users`;
  const { data } = await axios.get(url);
  logger.debug({ url }, "Fetched league users");
  return data;
}

export async function getLeagueMatchups(leagueId, week) {
  const url = `${BASE_URL}/league/${leagueId}/matchups/${week}`;
  const { data } = await axios.get(url);
  logger.debug({ url }, "Fetched matchups");
  return data;
}

export async function getNflState() {
  const url = `${BASE_URL}/state/nfl`;
  const { data } = await axios.get(url);
  logger.debug({ url }, "Fetched NFL state");
  return data;
}

export async function getLeagueConfig(leagueId) {
  const league = await getLeague(leagueId);
  return {
    scoringSettings: league.scoring_settings || {},
    rosterPositions: league.roster_positions || [],
    season: Number(league.season),
    name: league.name
  };
}
