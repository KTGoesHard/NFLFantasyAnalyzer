export const SCORING_PRESETS = {
  PPR: {
    passYards: 1 / 25,
    passTD: 4,
    interception: -2,
    rushYards: 1 / 10,
    rushTD: 6,
    recTD: 6,
    recYards: 1 / 10,
    rec: 1,
    fumbleLost: -2,
    miscTD: 6
  },
  HALF_PPR: {
    passYards: 1 / 25,
    passTD: 4,
    interception: -2,
    rushYards: 1 / 10,
    rushTD: 6,
    recTD: 6,
    recYards: 1 / 10,
    rec: 0.5,
    fumbleLost: -2,
    miscTD: 6
  },
  STANDARD: {
    passYards: 1 / 25,
    passTD: 4,
    interception: -2,
    rushYards: 1 / 10,
    rushTD: 6,
    recTD: 6,
    recYards: 1 / 10,
    rec: 0,
    fumbleLost: -2,
    miscTD: 6
  }
};

export function calcFantasyPoints(statline, scoring) {
  const s = scoring;
  const interceptions =
    statline.interceptions ?? statline.interception ?? statline.ints ?? 0;
  return (
    (statline.passYards || 0) * s.passYards +
    (statline.passTD || 0) * s.passTD +
    interceptions * s.interception +
    (statline.rushYards || 0) * s.rushYards +
    (statline.rushTD || 0) * s.rushTD +
    (statline.recYards || 0) * s.recYards +
    (statline.recTD || 0) * s.recTD +
    (statline.receptions || 0) * s.rec +
    (statline.fumblesLost || 0) * s.fumbleLost +
    (statline.miscTD || 0) * s.miscTD
  );
}
