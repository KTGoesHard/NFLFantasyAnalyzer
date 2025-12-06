import * as dfd from "danfojs-node";

/**
 * Ensure schedule DataFrames always contain odds and weather context columns so downstream
 * feature builders can rely on a stable schema even when external feeds are absent.
 */
export function ensureScheduleContextColumns(schedulesDf) {
  const defaults = {
    spread_line: null,
    team_favorite_id: "",
    total_line: null,
    weather_temp_f: 0,
    weather_wind_mph: 0,
    weather_precip_prob: 0,
    weather_indoor: 0
  };

  let out = schedulesDf || new dfd.DataFrame([]);

  for (const [col, defaultValue] of Object.entries(defaults)) {
    if (!out.columns.includes(col)) {
      out = out.addColumn(col, new Array(out.shape[0]).fill(defaultValue));
    }
  }

  return out;
}
