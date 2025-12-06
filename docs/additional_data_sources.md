# Additional data sources for normalization and calibration

These sources are reliable, terms-friendly, and help normalize projections by anchoring them to league-wide efficiency, market expectations, and environment. Each feed can be cached locally alongside nflverse artifacts to keep the pipeline reproducible.

## Efficiency and pace (open data)
- **nflfastR / nflverse play-by-play** (`https://github.com/nflverse/nflfastR-data`): EPA/play, success rate, pressure/blitz rates, neutral-situation pace, and 4th-down aggressiveness. Use per-team rolling averages (offense and defense) as baselines to normalize player usage/efficiency.
- **nflverse team season tables** (`team_stats`, `pbp_stats`): season-level offensive/defensive efficiency splits (rush/pass EPA, success, pressure). Good for long-horizon priors when weekly data is sparse.

## Market expectations (requires API key)
- **Odds APIs** (e.g., TheOddsAPI, SportsDataIO, or other sportsbook aggregators subject to your licensing): pull current spread/total and team totals to normalize projections toward market-implied scoring. Cache snapshots per week to make training reproducible.
- **Player prop markets** (same providers): median props for yards/receptions/rush attempts can be used as an external prior and calibration target. Respect each provider’s ToS and rate limits.

> Implementation note: The repository now includes a TheOddsAPI-backed client that enriches current-season schedules (when `ODDS_API_KEY` is set) and caches responses under `data/raw/odds`.

## Weather (free, ToS-friendly)
- **Open-Meteo** (`https://open-meteo.com/`) or **NOAA/NWS API** (U.S. games): stadium-level hourly forecasts for temp, wind, precipitation, and humidity. Use kickoff-hour values plus rolling variance to normalize environment-sensitive stats.
- Continue using indoor flags from schedules; combine with wind/precip thresholds for normalization (e.g., wind > 15 mph dampens deep passing).

> Implementation note: Open-Meteo forecasts are fetched for current-season games using team-to-stadium coordinates and cached under `data/raw/weather` to avoid repeated calls.

## Player availability and participation
- **nflverse injuries / weekly rosters**: already integrated; extend by keeping a rolling DNP/limited/full participation rate and IR/PUP/OUT counts per team to normalize expected snap volume.
- **Depth charts** (team-released PDFs/feeds or licensed providers): derive expected snap shares and role competition; cache snapshots weekly to avoid scraping.

## Film/athlete metrics (if licensed)
- **Next Gen Stats / tracking-derived metrics** (requires licensing): route speed, separation, time-to-throw. Useful to normalize archetype scores and pressure sensitivity; only use if you have rights.

## Recommended normalization patterns
- Align player projections to **market-implied team totals** and **team EPA baselines**, then let the model learn residuals.
- Use **player prop medians** as soft priors in calibration (never hard labels) to reduce variance in sparse weeks.
- Apply **weather- and pressure-aware adjustments** as features, not post-hoc scalars, so the model learns context interactions.
- Keep **all external feeds cached** under `data/raw/<source>` with timestamps to ensure runs are reproducible and auditable.
