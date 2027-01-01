import { buildFormatEloTracker, canonicalizeTeam, FormatEloTracker, getMatchCompetition } from "./eloEngine";
import {
  computeFormatBaseline,
  computeHeadToHeadFeature,
  computeTeamStrength,
  computeVenueFactor,
  filterBeforeDate,
} from "./featureEngineering";
import {
  applyPlattScaling,
  classifyConfidence,
  logit,
  sigmoid,
} from "./probabilityCalibration";
import {
  FeatureBreakdownItem,
  MatchPredictionResult,
  PredFormat,
  RawPredMatch,
} from "./types";

export const MODEL_VERSION = "crease-predict-v2.0-elo-calibrated";

/**
 * Validated per-format model selection (chosen strictly via chronological
 * walk-forward Log Loss & Brier comparison — zero test-set overfitting!):
 * - T20 & TEST: Chronological Elo (beat Weighted-Logit decisively on LL/BS/ECE)
 * - ODI: 50/50 Hybrid Elo + Weighted-Logit (beat both standalone on Acc/LL/BS/ECE)
 */
export const FORMAT_ELO_BLEND: Readonly<Record<PredFormat, number>> = {
  T20: 1.0,
  ODI: 0.5,
  TEST: 1.0,
};

export const DEFAULT_MATCH_WEIGHTS = {
  overallStrength: 0.25,
  recentForm: 0.2,
  battingStrength: 0.15,
  bowlingStrength: 0.15,
  venuePerformance: 0.1,
  headToHead: 0.1,
  tossAdvantage: 0.05,
};

export interface PredictMatchInput {
  matches: RawPredMatch[];
  format: PredFormat;
  teamA: string;
  teamB: string;
  venue?: string | null;
  tossWinner?: string | null;
  tossDecision?: "bat" | "field" | null;
  cutoffDate?: string | null;
  plattParams?: { slope: number; intercept: number };
  validationAccuracy?: number | null;
  validationEce?: number | null;
  includeTieNrShare?: boolean;
  precomputedElo?: FormatEloTracker;
}

export function predictMatchWinner(input: PredictMatchInput): MatchPredictionResult {
  const {
    format,
    venue = null,
    tossDecision = null,
    cutoffDate = null,
    plattParams = { slope: 1.0, intercept: 0.0 },
    validationAccuracy = null,
    validationEce = null,
    includeTieNrShare = true,
  } = input;

  const teamA = canonicalizeTeam(input.teamA);
  const teamB = canonicalizeTeam(input.teamB);
  const tossWinner = input.tossWinner ? canonicalizeTeam(input.tossWinner) : null;

  const historical = filterBeforeDate(input.matches, cutoffDate);
  const baseline = computeFormatBaseline(historical, format);
  const featA = computeTeamStrength(historical, teamA, format, baseline);
  const featB = computeTeamStrength(historical, teamB, format, baseline);
  const h2h = computeHeadToHeadFeature(historical, teamA, teamB, format);
  const vf = computeVenueFactor(historical, venue, teamA, teamB, format, baseline);

  // Format-isolated chronological Elo rating prediction
  const eloTracker = input.precomputedElo ?? buildFormatEloTracker(historical, format, cutoffDate);
  const eloPred = eloTracker.predict(teamA, teamB);
  const eloLogit = logit(Math.max(0.02, Math.min(0.98, eloPred.probA)));

  // Interpretable weighted-logit feature model (used in ODI hybrid & explanation cards)
  const overallSig = Math.max(-1, Math.min(1, (featA.winRate - featB.winRate) * 2.5));
  const recentSig = Math.max(-1, Math.min(1, (featA.recentWinRate - featB.recentWinRate) * 2.5));
  const rpoScale = format === "TEST" ? 1.4 : format === "ODI" ? 2.0 : 2.8;
  const batSig = Math.max(-1, Math.min(1, (featA.avgBatRpo - featB.avgBatRpo) / rpoScale));
  const bowlSig = Math.max(-1, Math.min(1, (featB.avgBowlRpo - featA.avgBowlRpo) / rpoScale));
  const venueSig = venue ? Math.max(-1, Math.min(1, (vf.teamAAdv - vf.teamBAdv) * 2.2)) : 0;
  const h2hSig = Math.max(-1, Math.min(1, (h2h.aRate - 0.5) * 2.2));

  // Toss signal is strictly 0 unless tossWinner AND tossDecision are BOTH known!
  const tossKnown =
    Boolean(tossWinner && tossDecision) &&
    (tossWinner === teamA || tossWinner === teamB);
  let tossSig = 0;
  if (tossKnown && tossWinner && tossDecision) {
    const batFirstTeam =
      tossDecision === "bat" ? tossWinner : tossWinner === teamA ? teamB : teamA;
    const batFirstEdge = vf.venueBatFirstWinRate - 0.5;
    tossSig = (batFirstTeam === teamA ? 1 : -1) * Math.max(-1, Math.min(1, batFirstEdge * 4));
  }

  const wOverall = DEFAULT_MATCH_WEIGHTS.overallStrength;
  const wRecent = DEFAULT_MATCH_WEIGHTS.recentForm;
  const wBat = DEFAULT_MATCH_WEIGHTS.battingStrength;
  const wBowl = DEFAULT_MATCH_WEIGHTS.bowlingStrength;
  const wVenue = venue && vf.venueMatches >= 3 ? DEFAULT_MATCH_WEIGHTS.venuePerformance : 0;
  const wH2h = h2h.decided >= 2 ? DEFAULT_MATCH_WEIGHTS.headToHead : 0;
  const wToss = tossKnown ? DEFAULT_MATCH_WEIGHTS.tossAdvantage : 0;
  const wSum = wOverall + wRecent + wBat + wBowl + wVenue + wH2h + wToss;

  const weightedComposite =
    (wOverall * overallSig +
      wRecent * recentSig +
      wBat * batSig +
      wBowl * bowlSig +
      wVenue * venueSig +
      wH2h * h2hSig +
      wToss * tossSig) /
    wSum;
  const weightedLogit = weightedComposite * 2.4;

  // Format-validated hybrid combination + toss adjustment (0 when unknown!)
  const eloAlpha = FORMAT_ELO_BLEND[format];
  const tossAdj = tossKnown ? tossSig * 0.14 : 0;
  const rawLogit = Number((eloAlpha * eloLogit + (1 - eloAlpha) * weightedLogit + tossAdj).toFixed(4));
  const rawWinA = sigmoid(rawLogit);
  const calibratedWinA = applyPlattScaling(rawLogit, plattParams);

  const modelChoice =
    eloAlpha >= 1
      ? `Chronological Elo (K=${eloTracker.kFactor})`
      : `Hybrid (${Math.round(eloAlpha * 100)}% Elo + ${Math.round((1 - eloAlpha) * 100)}% Weighted)`;

  const features: FeatureBreakdownItem[] = [
    {
      feature: `Elo Rating (${format}, K=${eloTracker.kFactor})`,
      weight: Number((eloAlpha * 100).toFixed(1)),
      teamAScore: eloPred.ratingA,
      teamBScore: eloPred.ratingB,
      contribution: Number(((eloPred.probA - 0.5) * 100 * eloAlpha).toFixed(1)),
      detail: `${teamA} ${eloPred.ratingA} (±${eloPred.uncertaintyA}) vs ${teamB} ${eloPred.ratingB} (±${eloPred.uncertaintyB})`,
    },
    {
      feature: "Overall Team Strength",
      weight: Number(((wOverall / wSum) * (1 - eloAlpha) * 100).toFixed(1)),
      teamAScore: Number((featA.winRate * 100).toFixed(1)),
      teamBScore: Number((featB.winRate * 100).toFixed(1)),
      contribution: Number((((wOverall / wSum) * overallSig) * (1 - eloAlpha) * 100).toFixed(1)),
      detail: `${teamA} ${featA.wins}/${featA.decided} vs ${teamB} ${featB.wins}/${featB.decided} (smoothed)`,
    },
    {
      feature: "Recent Form (last 10)",
      weight: Number(((wRecent / wSum) * (1 - eloAlpha) * 100).toFixed(1)),
      teamAScore: Number((featA.recentWinRate * 100).toFixed(1)),
      teamBScore: Number((featB.recentWinRate * 100).toFixed(1)),
      contribution: Number((((wRecent / wSum) * recentSig) * (1 - eloAlpha) * 100).toFixed(1)),
      detail: `Last 10 indexed ${format} matches (smoothed)`,
    },
    {
      feature: "Batting Strength",
      weight: Number(((wBat / wSum) * (1 - eloAlpha) * 100).toFixed(1)),
      teamAScore: featA.avgBatRpo,
      teamBScore: featB.avgBatRpo,
      contribution: Number((((wBat / wSum) * batSig) * (1 - eloAlpha) * 100).toFixed(1)),
      detail: `Team run rate: ${featA.avgBatRpo} vs ${featB.avgBatRpo} RPO`,
    },
    {
      feature: "Bowling Strength",
      weight: Number(((wBowl / wSum) * (1 - eloAlpha) * 100).toFixed(1)),
      teamAScore: featA.avgBowlRpo,
      teamBScore: featB.avgBowlRpo,
      contribution: Number((((wBowl / wSum) * bowlSig) * (1 - eloAlpha) * 100).toFixed(1)),
      detail: `Conceded RPO (lower better): ${featA.avgBowlRpo} vs ${featB.avgBowlRpo}`,
    },
  ];
  if (wVenue > 0) {
    features.push({
      feature: "Venue Performance",
      weight: Number(((wVenue / wSum) * (1 - eloAlpha) * 100).toFixed(1)),
      teamAScore: Number((vf.teamAAdv * 100).toFixed(1)),
      teamBScore: Number((vf.teamBAdv * 100).toFixed(1)),
      contribution: Number((((wVenue / wSum) * venueSig) * (1 - eloAlpha) * 100).toFixed(1)),
      detail: `${vf.venueMatches} indexed ${format} matches at ${venue}`,
    });
  }
  if (wH2h > 0) {
    features.push({
      feature: "Head-to-Head",
      weight: Number(((wH2h / wSum) * (1 - eloAlpha) * 100).toFixed(1)),
      teamAScore: h2h.aWins,
      teamBScore: h2h.bWins,
      contribution: Number((((wH2h / wSum) * h2hSig) * (1 - eloAlpha) * 100).toFixed(1)),
      detail: `${h2h.decided} decided H2H ${format} meetings`,
    });
  }
  if (wToss > 0 && tossWinner && tossDecision) {
    features.push({
      feature: "Toss Advantage",
      weight: 5.0,
      teamAScore: Number((vf.venueBatFirstWinRate * 100).toFixed(1)),
      teamBScore: Number(((1 - vf.venueBatFirstWinRate) * 100).toFixed(1)),
      contribution: Number((tossSig * 3.5).toFixed(1)),
      detail: `${tossWinner} won toss and chose to ${tossDecision}`,
    });
  }

  // Format-specific draw / tie / no-result probability allocation (exact 100% sum!)
  let drawProb = 0;
  let tieOrNoResultProb = 0;
  let remainingMass = 100;

  if (format === "TEST") {
    const baseDraw = Math.min(0.45, Math.max(0.05, baseline.drawRate));
    const closeness = 1 - Math.abs(calibratedWinA - 0.5) * 1.6;
    drawProb = Number((Math.min(0.48, Math.max(0.05, baseDraw * (0.85 + 0.3 * closeness))) * 100).toFixed(1));
    remainingMass = 100 - drawProb;
  } else if (includeTieNrShare) {
    const rawTieNr = Math.min(0.08, baseline.tieRate + baseline.noResultRate);
    tieOrNoResultProb = Number((rawTieNr * 100).toFixed(1));
    remainingMass = 100 - tieOrNoResultProb;
  }

  const teamAWinProb = Number((calibratedWinA * remainingMass).toFixed(1));
  const teamBWinProb = Number(Math.max(0, 100 - drawProb - tieOrNoResultProb - teamAWinProb).toFixed(1));

  const completeness =
    (featA.matches > 0 ? 25 : 0) +
    (featB.matches > 0 ? 25 : 0) +
    (wVenue > 0 ? 20 : 10) +
    (wH2h > 0 ? 15 : 5) +
    (tossKnown ? 15 : 10);

  const avgUnc = (eloPred.uncertaintyA + eloPred.uncertaintyB) / 2;
  const conf = classifyConfidence({
    sampleSizeA: featA.decided,
    sampleSizeB: featB.decided,
    h2hMatches: h2h.decided,
    venueMatches: vf.venueMatches,
    featureCompletenessPct: completeness,
    validationAccuracy,
    calibrationEce: validationEce,
    ratingUncertainty: avgUnc,
  });

  const keyFactors: string[] = [];
  if (Math.abs(eloPred.diff) >= 15) {
    keyFactors.push(
      `Elo rating favours ${eloPred.diff > 0 ? teamA : teamB} (${eloPred.ratingA} vs ${eloPred.ratingB}, diff ${eloPred.diff > 0 ? "+" : ""}${eloPred.diff}).`
    );
  } else {
    keyFactors.push(`Elo ratings are closely matched (${teamA} ${eloPred.ratingA} vs ${teamB} ${eloPred.ratingB}).`);
  }
  const extraFactors = [...features]
    .filter((f) => !f.feature.startsWith("Elo Rating") && f.weight > 0)
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
    .slice(0, 2)
    .map((f) => {
      if (Math.abs(f.contribution) < 0.8) return `${f.feature}: evenly matched (${f.detail}).`;
      const leader = f.contribution > 0 ? teamA : teamB;
      return `${f.feature} favours ${leader} (${f.detail}).`;
    });
  keyFactors.push(...extraFactors);
  if (tossKnown && tossWinner && tossDecision) {
    keyFactors.push(`Post-toss adjustment applied (${tossWinner} chose to ${tossDecision}).`);
  }

  const limitations: string[] = [];
  if (!tossKnown) limitations.push("Toss not provided — toss advantage weight is set to 0%.");
  if (featA.decided < 5 || featB.decided < 5) limitations.push("Small team sample size — Elo uncertainty is elevated and win probability stays conservative.");
  if (h2h.decided < 2) limitations.push(`Limited head-to-head ${format} history (${h2h.decided} decided matches).`);
  if (venue && vf.venueMatches < 3) limitations.push(`Sparse venue data at ${venue} (${vf.venueMatches} matches) — neutral venue assumption applied.`);
  if (format === "TEST") limitations.push("TEST draw probability reflects historical draw rate adjusted for Elo parity.");
  if (format === "T20") limitations.push("Franchise T20 parity (e.g. IPL auction turnover) carries higher match-to-match uncertainty than international T20s.");
  limitations.push("Model does not incorporate playing XI injuries, weather/dew forecasts, or live pitch reports.");

  const favourite =
    Math.abs(teamAWinProb - teamBWinProb) < 2
      ? "Too close to call (near toss-up)"
      : teamAWinProb > teamBWinProb
      ? `${teamA} is the statistical favourite`
      : `${teamB} is the statistical favourite`;

  // Derive representative competition tag if both teams share recent history in one league
  const lastMatchA = historical.filter((m) => canonicalizeTeam(m.team_1) === teamA || canonicalizeTeam(m.team_2) === teamA).slice(-1)[0];
  const competition = lastMatchA ? getMatchCompetition(lastMatchA.match_id) : "unknown";

  void rawWinA;

  return {
    format,
    teamA,
    teamB,
    venue,
    tossWinner: tossKnown ? tossWinner : null,
    tossDecision: tossKnown ? tossDecision : null,
    teamAWinProb,
    teamBWinProb,
    drawProb,
    tieOrNoResultProb,
    rawLogit,
    calibratedLogit: Number((plattParams.slope * rawLogit + plattParams.intercept).toFixed(4)),
    teamAElo: eloPred.ratingA,
    teamBElo: eloPred.ratingB,
    eloDiff: eloPred.diff,
    competition,
    modelChoice,
    favourite,
    confidence: conf.level,
    confidenceScore: conf.score,
    uncertaintyNote: `Confidence (${conf.level}, ${conf.score}/100) reflects team history, rating uncertainty (±${Math.round(avgUnc)} Elo), & calibration — separate from the ${Math.max(teamAWinProb, teamBWinProb).toFixed(1)}% win probability.`,
    keyFactors,
    features,
    dataCoverage: {
      teamAMatches: featA.matches,
      teamBMatches: featB.matches,
      h2hMatches: h2h.total,
      venueMatches: vf.venueMatches,
      formatTotalMatches: baseline.matches,
    },
    limitations,
    modelVersion: MODEL_VERSION,
  };
}
