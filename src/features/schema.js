const WR_ARCH_TYPES = [
  "superstar",
  "speedster",
  "route_runner",
  "possession",
  "playmaker",
  "slot",
  "deep_threat",
  "contested",
  "yak_specialist",
  "big_body",
  "small"
];

const RB_ARCH_TYPES = [
  "superstar",
  "powerback",
  "elusive",
  "receiving_back",
  "workhorse",
  "goal_line",
  "third_down",
  "speedster",
  "big_body",
  "small",
  "playmaker"
];

const QB_ARCH_TYPES = ["superstar", "playmaker", "dual_threat", "pocket", "big_body", "small"];

const TE_ARCH_TYPES = [
  "superstar",
  "possession",
  "playmaker",
  "seam_stretcher",
  "blocker",
  "red_zone",
  "big_body",
  "small"
];

function buildArchetypeScoreFeatures(archTypes) {
  return archTypes.map(arch => `feat_arch_score_${arch}`);
}

function buildArchetypeDefenseFeatures(baseName, archTypes, windows = [8]) {
  return archTypes.flatMap(arch => windows.map(w => `${baseName}_${arch}_l${w}`));
}

const DEF_ARCH_FEATURES = [
  "feat_def_arch_run_funnel_score_l8",
  "feat_def_arch_pass_funnel_score_l8",
  "feat_def_arch_wr_friendly_score_l8",
  "feat_def_arch_te_friendly_score_l8",
  "feat_def_arch_rb_checkdown_score_l8",
  "feat_def_arch_run_funnel_l8",
  "feat_def_arch_pass_funnel_l8",
  "feat_def_arch_wr_friendly_l8",
  "feat_def_arch_te_friendly_l8",
  "feat_def_arch_rb_checkdown_l8"
];

export const BASE_TARGET_COLUMNS = {
  QB: ["pass_yards", "pass_tds", "ints", "rush_yards", "rush_tds"],
  RB: ["rush_yards", "rush_tds", "receptions", "rec_yards"],
  WR: ["receptions", "rec_yards", "rec_tds"],
  TE: ["receptions", "rec_yards", "rec_tds"]
};

export const BASE_FEATURE_COLUMNS = {
  QB: [
    "feat_pass_yards_l3",
    "feat_pass_yards_l8",
    "feat_pass_attempts_l3",
    "feat_pass_attempts_l8",
    "feat_team_total_plays_l3",
    "feat_team_total_plays_l8",
    "feat_team_pass_rate_l5",
    "feat_sack_rate_l3",
    "feat_sack_rate_l8",
    "feat_pressure_adj_ypt_l3",
    "feat_pressure_adj_ypt_l8",
    "feat_opp_pass_yards_allowed_l8",
    "feat_def_pressure_rate_l8",
    "feat_def_sack_rate_l8",
    "feat_def_blitz_rate_l8",
    "feat_is_home",
    "feat_spread",
    "feat_total",
    "feat_injury_severity",
    "feat_injury_dnp",
    "feat_weather_temp_f",
    "feat_weather_wind_mph",
    "feat_weather_precip_prob",
    "feat_is_indoor",
    ...DEF_ARCH_FEATURES,
    "feat_arch_matchup_fit_l8",
    ...QB_ARCH_TYPES.map(arch => `feat_arch_${arch}`),
    ...buildArchetypeScoreFeatures(QB_ARCH_TYPES),
    ...buildArchetypeDefenseFeatures(
      "feat_opp_pass_yards_allowed_qb_arch",
      QB_ARCH_TYPES
    )
  ],
  RB: [
    "feat_rush_yards_l3",
    "feat_rush_yards_l8",
    "feat_rush_attempts_l3",
    "feat_rush_attempts_l8",
    "feat_team_total_plays_l3",
    "feat_team_total_plays_l8",
    "feat_team_pass_rate_l5",
    "feat_snap_share_l3",
    "feat_rush_share_l3",
    "feat_target_share_l3",
    "feat_opp_rush_yards_allowed_l8",
    "feat_is_home",
    "feat_spread",
    "feat_total",
    "feat_injury_severity",
    "feat_injury_dnp",
    "feat_weather_temp_f",
    "feat_weather_wind_mph",
    "feat_weather_precip_prob",
    "feat_is_indoor",
    ...DEF_ARCH_FEATURES,
    "feat_arch_matchup_fit_l8",
    ...RB_ARCH_TYPES.map(arch => `feat_arch_${arch}`),
    ...buildArchetypeScoreFeatures(RB_ARCH_TYPES),
    ...buildArchetypeDefenseFeatures(
      "feat_opp_rush_yards_allowed_rb_arch",
      RB_ARCH_TYPES
    )
  ],
  WR: [
    "feat_rec_yards_l3",
    "feat_rec_yards_l8",
    "feat_targets_l3",
    "feat_targets_l8",
    "feat_receptions_l3",
    "feat_air_yards_l3",
    "feat_team_total_plays_l3",
    "feat_team_total_plays_l8",
    "feat_team_pass_rate_l5",
    "feat_snap_share_l3",
    "feat_target_share_l3",
    "feat_opp_rec_yards_allowed_wr_l8",
    "feat_is_home",
    "feat_spread",
    "feat_total",
    "feat_injury_severity",
    "feat_injury_dnp",
    "feat_weather_temp_f",
    "feat_weather_wind_mph",
    "feat_weather_precip_prob",
    "feat_is_indoor",
    ...DEF_ARCH_FEATURES,
    "feat_arch_matchup_fit_l8",
    ...WR_ARCH_TYPES.map(arch => `feat_arch_${arch}`),
    ...buildArchetypeScoreFeatures(WR_ARCH_TYPES),
    ...buildArchetypeDefenseFeatures(
      "feat_opp_rec_yards_allowed_wr_arch",
      WR_ARCH_TYPES
    )
  ],
  TE: [
    "feat_rec_yards_l3",
    "feat_rec_yards_l8",
    "feat_targets_l3",
    "feat_targets_l8",
    "feat_team_total_plays_l3",
    "feat_team_total_plays_l8",
    "feat_team_pass_rate_l5",
    "feat_snap_share_l3",
    "feat_target_share_l3",
    "feat_opp_rec_yards_allowed_te_l8",
    "feat_is_home",
    "feat_spread",
    "feat_total",
    "feat_injury_severity",
    "feat_injury_dnp",
    "feat_weather_temp_f",
    "feat_weather_wind_mph",
    "feat_weather_precip_prob",
    "feat_is_indoor",
    ...DEF_ARCH_FEATURES,
    "feat_arch_matchup_fit_l8",
    ...TE_ARCH_TYPES.map(arch => `feat_arch_${arch}`),
    ...buildArchetypeScoreFeatures(TE_ARCH_TYPES),
    ...buildArchetypeDefenseFeatures(
      "feat_opp_rec_yards_allowed_te_arch",
      TE_ARCH_TYPES
    )
  ]
};
