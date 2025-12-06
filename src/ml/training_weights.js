const WEEKS_PER_SEASON = 18;

/**
 * Compute recency-based sample weights for a player-week DataFrame.
 * @param {dfd.DataFrame} df
 * @param {object} options
 * @param {number} [options.halfLifeWeeks] - Half-life in weeks; <=0 disables weighting.
 * @param {string} [options.seasonCol="season"]
 * @param {string} [options.weekCol="week"]
 * @returns {number[]}
 */
export function computeRecencySampleWeights(
  df,
  { halfLifeWeeks, seasonCol = "season", weekCol = "week" } = {}
) {
  const rows = df?.shape?.[0] ?? 0;
  if (!rows) return [];

  const halfLife = Number(halfLifeWeeks);
  if (!Number.isFinite(halfLife) || halfLife <= 0) {
    return new Array(rows).fill(1);
  }

  const seasons = df?.columns?.includes(seasonCol)
    ? df[seasonCol].values.map(Number)
    : new Array(rows).fill(0);
  const weeks = df?.columns?.includes(weekCol)
    ? df[weekCol].values.map(Number)
    : new Array(rows).fill(0);

  const weekIndices = weeks.map((w, i) => {
    const season = Number.isFinite(seasons[i]) ? seasons[i] : 0;
    const week = Number.isFinite(w) ? w : 0;
    return season * WEEKS_PER_SEASON + week;
  });

  const maxIdx = Math.max(...weekIndices);
  const lambda = Math.log(2) / halfLife;

  return weekIndices.map(idx => {
    const age = maxIdx - idx;
    return Math.exp(-lambda * age);
  });
}
