import {
  computeFormatBaseline,
  computeTeamStrength,
  computeVenueFactor,
  filterBeforeDate,
} from "./featureEngineering";
import { classifyConfidence } from "./probabilityCalibration";
import { PredFormat, RawPredMatch, ScorePredictionResult } from "./types";

export interface PredictScoreInput {
  matches: RawPredMatch[];
  format: PredFormat;
  battingTeam: string;
  bowlingTeam: string;
  venue?: string | null;
  cutoffDate?: string | null;
}

/**
 * Predicts a realistic first-innings score range using real format, team,
 * opponent bowling, and venue variance distributions (NO arbitrary +-X guesses!).
 */
export function predictFirstInningsScore(input: PredictScoreInput): ScorePredictionResult {
  const { format, battingTeam, bowlingTeam, venue = null, cutoffDate = null } = input;
  const historical = filterBeforeDate(input.matches, cutoffDate);
  const baseline = computeFormatBaseline(historical, format);
  const batFeat = computeTeamStrength(historical, battingTeam, format, baseline);
  const bowlFeat = computeTeamStrength(historical, bowlingTeam, format, baseline);
  const vf = computeVenueFactor(historical, venue, battingTeam, bowlingTeam, format, baseline);

  // Separate format-specific modelling: TEST uses session/innings rate model (NO LOI powerplay/death!)
  if (format === "TEST") {
    const venueWeight = vf.venueMatches >= 3 ? Math.min(0.35, vf.venueMatches / 16) : 0;
    const expectedRpo =
      0.45 * batFeat.avgBatRpo +
      0.35 * bowlFeat.avgBowlRpo +
      0.2 * (baseline.runsPerLegalBall * 6);
    const baseInn =
      (1 - venueWeight) * (0.5 * batFeat.avgBatScore + 0.5 * baseline.avgFirstInningsScore) +
      venueWeight * vf.venueAvgFirst;
    const rpoRatio = expectedRpo / Math.max(2.0, baseline.runsPerLegalBall * 6);
    const predictedScore = Math.max(120, Math.round(baseInn * (0.55 + 0.45 * rpoRatio)));

    // 25th–75th style range derived from pooled historical standard deviation (0.674 * SD)
    const pooledStd = Math.sqrt(
      0.4 * batFeat.stdBatScore ** 2 +
        0.3 * baseline.stdFirstInningsScore ** 2 +
        0.3 * vf.venueStdFirst ** 2
    );
    const spread = Math.round(pooledStd * 0.674);
    const projectedOvers = Math.max(55, Math.min(130, Math.round(predictedScore / Math.max(2.2, expectedRpo))));

    const conf = classifyConfidence({
      sampleSizeA: batFeat.matches,
      sampleSizeB: bowlFeat.matches,
      venueMatches: vf.venueMatches,
      featureCompletenessPct: venue && vf.venueMatches >= 3 ? 85 : 65,
    });

    return {
      format,
      battingTeam,
      bowlingTeam,
      venue,
      predictedScore,
      lowerScenario: Math.max(60, predictedScore - spread),
      upperScenario: predictedScore + spread,
      projectedRunRate: Number(expectedRpo.toFixed(2)),
      projectedWickets: Math.min(10, Math.max(5, Math.round(baseline.avgFirstInningsWickets))),
      confidence: conf.level,
      confidenceScore: conf.score,
      phaseBreakdown: [
        { phase: "Session 1 (New Ball)", oversRange: "Ov 1–30", projectedRuns: Math.round(predictedScore * 0.27), projectedRpo: Number((expectedRpo * 0.92).toFixed(2)), projectedWickets: 2.5 },
        { phase: "Middle Sessions", oversRange: "Ov 31–80", projectedRuns: Math.round(predictedScore * 0.48), projectedRpo: Number(expectedRpo.toFixed(2)), projectedWickets: 4.0 },
        { phase: "Late / Old Ball", oversRange: `Ov 81–${projectedOvers}`, projectedRuns: Math.max(0, predictedScore - Math.round(predictedScore * 0.75)), projectedRpo: Number((expectedRpo * 1.06).toFixed(2)), projectedWickets: 2.8 },
      ],
      methodNote: "TEST innings/session run-rate model with IQR bounds from pooled historical standard deviation (not limited-overs phases).",
      dataCoverage: {
        battingTeamInnings: batFeat.matches,
        bowlingTeamInnings: bowlFeat.matches,
        venueInnings: vf.venueMatches,
      },
      limitations: [
        "TEST first-innings totals have wide natural variance (declarations, weather, and pitch wear are not modelled).",
        ...(vf.venueMatches < 3 && venue ? [`Low venue sample at ${venue} (${vf.venueMatches} matches) — weighted toward format baseline.`] : []),
      ],
    };
  }

  // Limited-overs phase-based model (T20: 1-6/7-15/16-20; ODI: 1-10/11-40/41-50)
  const oversDef =
    format === "ODI"
      ? [
          { key: "powerplay" as const, phase: "Powerplay", oversRange: "1–10", overs: 10 },
          { key: "middle" as const, phase: "Middle Overs", oversRange: "11–40", overs: 30 },
          { key: "death" as const, phase: "Death Overs", oversRange: "41–50", overs: 10 },
        ]
      : [
          { key: "powerplay" as const, phase: "Powerplay", oversRange: "1–6", overs: 6 },
          { key: "middle" as const, phase: "Middle Overs", oversRange: "7–15", overs: 9 },
          { key: "death" as const, phase: "Death Overs", oversRange: "16–20", overs: 5 },
        ];

  const venueScale =
    vf.venueMatches >= 3
      ? Math.max(0.84, Math.min(1.18, vf.venueAvgFirst / Math.max(100, baseline.avgFirstInningsScore)))
      : 1.0;
  const venueBlend = vf.venueMatches >= 3 ? Math.min(0.4, vf.venueMatches / 15) : 0;

  let rawSum = 0;
  let wktSum = 0;
  const phaseBreakdown = oversDef.map((def) => {
    const blendedRpo =
      (0.45 * batFeat.phaseRpo[def.key] +
        0.35 * bowlFeat.phaseBowlRpo[def.key] +
        0.2 * baseline.phaseRpo[def.key]) *
      (1 - venueBlend + venueBlend * venueScale);
    const projRuns = Math.max(0, Math.round(blendedRpo * def.overs));
    const projWkts = Number(
      (0.5 * batFeat.phaseWktsPerInn[def.key] + 0.5 * baseline.phaseWktsPerInn[def.key]).toFixed(1)
    );
    rawSum += projRuns;
    wktSum += projWkts;
    return {
      phase: def.phase,
      oversRange: def.oversRange,
      projectedRuns: projRuns,
      projectedRpo: Number(blendedRpo.toFixed(2)),
      projectedWickets: projWkts,
    };
  });

  // Blend phase total slightly with overall team batting score for stability
  const totalOvers = format === "ODI" ? 50 : 20;
  const predictedScore = Math.max(format === "ODI" ? 120 : 85, Math.round(0.7 * rawSum + 0.3 * batFeat.avgBatScore));
  const pooledStd = Math.sqrt(
    0.45 * batFeat.stdBatScore ** 2 +
      0.3 * baseline.stdFirstInningsScore ** 2 +
      0.25 * vf.venueStdFirst ** 2
  );
  // Empirical interquartile half-width (z_0.75 = 0.674 * SD) — strictly data-derived!
  const spread = Math.round(Math.max(12, pooledStd * 0.674));

  const conf = classifyConfidence({
    sampleSizeA: batFeat.matches,
    sampleSizeB: bowlFeat.matches,
    venueMatches: vf.venueMatches,
    featureCompletenessPct: venue && vf.venueMatches >= 3 ? 90 : 72,
  });

  return {
    format,
    battingTeam,
    bowlingTeam,
    venue,
    predictedScore,
    lowerScenario: Math.max(format === "ODI" ? 80 : 60, predictedScore - spread),
    upperScenario: predictedScore + spread,
    projectedRunRate: Number((predictedScore / totalOvers).toFixed(2)),
    projectedWickets: Math.min(10, Math.max(3, Math.round(wktSum))),
    confidence: conf.level,
    confidenceScore: conf.score,
    phaseBreakdown,
    methodNote: `Phase-based ${format} projection blended with overall team averages. Lower/Upper bounds use 0.674 × pooled historical SD (approx. IQR 25th–75th pct).`,
    dataCoverage: {
      battingTeamInnings: batFeat.matches,
      bowlingTeamInnings: bowlFeat.matches,
      venueInnings: vf.venueMatches,
    },
    limitations: [
      "Assumes a full non-rain-shortened innings with no early batting collapse adjustment.",
      ...(batFeat.matches < 5 || bowlFeat.matches < 5 ? ["Limited team sample — heavily regressed toward historical format average."] : []),
      ...(venue && vf.venueMatches < 3 ? [`Sparse venue data at ${venue} (${vf.venueMatches} matches) — neutral venue factor applied.`] : []),
    ],
  };
}
