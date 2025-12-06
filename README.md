# NFLFantasyAnalyzer

Self-improving fantasy NFL projection engine scaffolding using Node.js, TensorFlow.js, and Danfo.js. The project pulls NFL data, builds player-game features, trains position/stat-specific neural nets, and exposes projections via an HTTP API.

## Project layout
- `src/config/` – environment, logging, and fantasy scoring presets.
- `src/data/` – clients for nflverse data and Sleeper public API.
- `src/features/` – feature schemas and builders (WR, RB, QB, and TE examples included).
- `src/ml/` – TensorFlow.js model definitions, training loops, registry, and predictors.
- `src/scripts/` – utilities like weekly projection generation.
- `src/cron/` – scheduled retraining and feature refresh tasks.
- `src/api/` – Express server and projection controller.

## Quick start
1. Install dependencies: `npm install` (Node 20+, uses ES modules).
2. Set environment variables as needed (`.env`), e.g. `PORT`, `TRAIN_MIN_SEASON`, `TRAIN_MAX_SEASON`, `TRAIN_RESTARTS` (best-of-N training seeds), and `TRAIN_RECENCY_HALFLIFE_WEEKS` (exponential half-life for recency-weighted training).
3. Backfill features (wire nflverse client first) via `npm run backfill:features -- [season]`, then train: `npm run train:all`.
4. Serve projections: `npm run dev` and call `GET /projections/sleeper/:leagueId`.
5. Evaluate the latest registry models on a holdout season (defaults to `TRAIN_MAX_SEASON`) and write `models/eval_results.json` (overall MAE/RMSE/bias/R² plus per-season breakdowns):
   - `npm run eval:all -- --seasons=2023` (or set `EVAL_SEASONS=2023,2024`)

## Notes
- nflverse downloads are cached under `data/raw/nflverse` so repeated runs can reuse local CSVs instead of re-fetching.
- Player ID mapping uses the nflverse `player_ids` release to convert Sleeper IDs to GSIS IDs; ensure the download succeeds before running projections end-to-end.
- Feature builders now calculate team-relative target and rush shares (with rolling windows) to capture intra-team usage competition and introduce correlation-aware signals to the models.
- Team-level tempo and pass-rate features are rolled from per-game play totals (pass + rush) so models see how fast and how pass-heavy each offense operates heading into a matchup.
- Defensive allowance context is added via rolling opponent yards allowed (by position) so projections reflect matchup strength, not just player-side form.
- Defensive matchup context now also tracks rolling yards allowed by opponent vs. each archetype (e.g., speedsters, powerbacks, possession TEs) so the models can learn style-versus-defense interactions.
- Injury reports from nflverse are merged into features (`feat_injury_severity`, `feat_injury_dnp`) and schedule-level weather context (temp/wind/precip + indoor flag) is added so models can learn availability and environment effects.
- Player archetype flags (e.g., superstar, speedster, route runner/possession receiver, playmaker, big body/small, powerback, elusive/receiving back, workhorse) are derived from nflverse player metadata plus usage shares so models can learn style- and role-based outcomes.
- Archetype coverage now spans additional roles (slot, deep threat, contested, yak specialist, goal-line, third-down, seam-stretcher, blocker, dual-threat/pocket QBs) and each player-week emits both binary flags and 0–1 archetype scores so you can rank how strongly a player fits each style.
- Archetype-versus-defense matchup fit is computed by weighting opponent archetype allowances with each player's archetype scores (e.g., speedster vs WR-friendly defenses) and exposed as `feat_arch_matchup_fit_l8` for the models.
- Projection outputs now also include `feat_arch_top` (pipe-delimited top-N with scores) and `feat_arch_rankings_json` (full ranked list) so downstream consumers can sort players by stylistic fit without recomputing archetype scores.
- Defensive style rankings accompany each projection via `feat_def_arch_top` and `feat_def_arch_rankings_json`, summarizing opponent run/pass funnel and position-friendliness scores for quick matchup context.
- QB projections now ingest rolling sack-rate/pressure-adjusted yards-per-dropback signals plus opponent blitz/pressure rates derived from defensive production, so blitz-heavy defenses and resilient QBs are reflected in outputs.
- WR/TE receiving yards, RB rush yards, and QB passing yards training/prediction are implemented as templates; replicate patterns for other positions/stats.
- Training loops apply early stopping with best-weight restoration and epoch-by-epoch logging to limit overfitting and keep training runs stable on sparse datasets.
- Set `TRAIN_RESTARTS` to run best-of-N training restarts; the best validation MAE model is saved/registered so randomness in initialization is less likely to harm accuracy.
- Set `TRAIN_RECENCY_HALFLIFE_WEEKS` to exponentially up-weight recent player-weeks during training (e.g., `8` halves the weight every 8 weeks) so the models focus more on current-season form while still learning from older data.
- Projection generation keeps player stats and snaps capped at already completed weeks to avoid leakage while still allowing current-week schedule lines and injury reports to flow into features for matchup-aware projections.
- Schedule spreads/totals (team-relative spread) are merged from nflverse schedules when available, alongside weather context, so environment and market expectations inform the models.
- Current-season schedules are further enriched with live market data (TheOddsAPI via `ODDS_API_KEY`) and Open-Meteo stadium forecasts; responses are cached under `data/raw/odds` and `data/raw/weather` so repeated runs reuse the same snapshots.
- Predictions apply optional bias calibration using `models/eval_results.json` (overall or latest-season bias) so outputs are corrected for recent over/under-projection drift when evaluation summaries are available.
- For additional, ToS-friendly normalization feeds (market lines, player props, weather/NOAA, nflfastR play-by-play EPA/pace, depth charts, tracking metrics), see `docs/additional_data_sources.md` for vetted sources and integration ideas.
