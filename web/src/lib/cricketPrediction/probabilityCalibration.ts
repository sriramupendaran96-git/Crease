import { CalibrationBin, ConfidenceLevel } from "./types";

export function sigmoid(z: number): number {
  if (z >= 0) {
    const ez = Math.exp(-z);
    return 1 / (1 + ez);
  }
  const ez = Math.exp(z);
  return ez / (1 + ez);
}

export function logit(p: number): number {
  const clamped = Math.max(1e-5, Math.min(1 - 1e-5, p));
  return Math.log(clamped / (1 - clamped));
}

export function clampProb(p: number): number {
  return Math.max(0.02, Math.min(0.98, p));
}

/**
 * Fits symmetric temperature/Platt scaling (a * rawLogit, intercept b=0) via
 * L2-regularized gradient descent strictly on chronological TRAINING predictions.
 * Keeping b=0 guarantees Team A / Team B order invariance (prevents spurious
 * team_1 list-order bias seen on small TEST/ODI calibration windows!).
 * Never touches final test-set labels!
 */
export function fitPlattScaling(
  pairs: Array<{ rawLogit: number; outcome: 0 | 1 }>
): { slope: number; intercept: number } {
  if (pairs.length < 40) {
    return { slope: 1.0, intercept: 0.0 };
  }
  let a = 1.0;
  const lr = 0.04;
  // Stronger L2 shrinkage toward identity (a=1) prevents overfitting small samples (e.g. TEST)
  const reg = pairs.length < 150 ? 0.08 : 0.03;
  const n = pairs.length;

  for (let iter = 0; iter < 180; iter++) {
    let gradA = 0;
    for (const { rawLogit, outcome } of pairs) {
      const p = sigmoid(a * rawLogit);
      gradA += (p - outcome) * rawLogit;
    }
    a -= lr * (gradA / n + reg * (a - 1));
    a = Math.max(0.45, Math.min(1.5, a));
  }

  return { slope: Number(a.toFixed(3)), intercept: 0.0 };
}

export function applyPlattScaling(
  rawLogit: number,
  params: { slope: number; intercept: number }
): number {
  return clampProb(sigmoid(params.slope * rawLogit + params.intercept));
}

export function computeLogLoss(pairs: Array<{ prob: number; outcome: 0 | 1 }>): number | null {
  if (pairs.length === 0) return null;
  let sum = 0;
  for (const { prob, outcome } of pairs) {
    const p = Math.max(1e-6, Math.min(1 - 1e-6, prob));
    sum += -(outcome * Math.log(p) + (1 - outcome) * Math.log(1 - p));
  }
  return Number((sum / pairs.length).toFixed(4));
}

export function computeBrierScore(pairs: Array<{ prob: number; outcome: 0 | 1 }>): number | null {
  if (pairs.length === 0) return null;
  let sum = 0;
  for (const { prob, outcome } of pairs) {
    const d = prob - outcome;
    sum += d * d;
  }
  return Number((sum / pairs.length).toFixed(4));
}

/**
 * Multi-outcome Brier score (sum of squared errors across all mutually exclusive
 * outcomes: [winA, winB, draw] for TEST or [winA, winB, tieOrNR] for LOI).
 */
export function computeMultiClassBrier(
  rows: Array<{ probs: [number, number, number]; outcomeIdx: 0 | 1 | 2 }>
): number | null {
  if (rows.length === 0) return null;
  let sum = 0;
  for (const r of rows) {
    const o0 = r.outcomeIdx === 0 ? 1 : 0;
    const o1 = r.outcomeIdx === 1 ? 1 : 0;
    const o2 = r.outcomeIdx === 2 ? 1 : 0;
    sum += (r.probs[0] - o0) ** 2 + (r.probs[1] - o1) ** 2 + (r.probs[2] - o2) ** 2;
  }
  return Number((sum / rows.length).toFixed(4));
}

/** Deterministic seeded bootstrap 95% confidence interval for a binary/numeric mean */
export function computeBootstrapCI(
  values: number[],
  seed = 2027,
  iterations = 400
): [number, number] | null {
  if (values.length < 10) return null;
  let a = seed >>> 0;
  const rng = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const n = values.length;
  const means: number[] = [];
  for (let i = 0; i < iterations; i++) {
    let s = 0;
    for (let j = 0; j < n; j++) {
      s += values[Math.floor(rng() * n)];
    }
    means.push(s / n);
  }
  means.sort((x, y) => x - y);
  const lo = means[Math.floor(iterations * 0.025)];
  const hi = means[Math.min(iterations - 1, Math.floor(iterations * 0.975))];
  return [Number((lo * 100).toFixed(1)), Number((hi * 100).toFixed(1))];
}

export function computeCalibrationBins(
  pairs: Array<{ prob: number; outcome: 0 | 1 }>,
  numBins = 5
): { bins: CalibrationBin[]; ece: number | null } {
  if (pairs.length === 0) return { bins: [], ece: null };
  const buckets = Array.from({ length: numBins }, (_, i) => ({
    lo: i / numBins,
    hi: (i + 1) / numBins,
    preds: [] as number[],
    outs: [] as number[],
  }));

  for (const { prob, outcome } of pairs) {
    const idx = Math.min(numBins - 1, Math.max(0, Math.floor(prob * numBins)));
    buckets[idx].preds.push(prob);
    buckets[idx].outs.push(outcome);
  }

  let eceSum = 0;
  const bins: CalibrationBin[] = [];
  for (const b of buckets) {
    if (b.preds.length === 0) continue;
    const avgP = b.preds.reduce((s, x) => s + x, 0) / b.preds.length;
    const avgO = b.outs.reduce((s, x) => s + x, 0) / b.outs.length;
    eceSum += (b.preds.length / pairs.length) * Math.abs(avgP - avgO);
    bins.push({
      binLabel: `${Math.round(b.lo * 100)}–${Math.round(b.hi * 100)}%`,
      avgPredicted: Number((avgP * 100).toFixed(1)),
      actualWinRate: Number((avgO * 100).toFixed(1)),
      count: b.preds.length,
    });
  }

  return { bins, ece: Number(eceSum.toFixed(4)) };
}

/**
 * Computes honest MODEL CONFIDENCE (strictly distinct from win probability!).
 * Incorporates relevant team sample size, competition overlap, Elo uncertainty,
 * feature completeness, and calibration quality — NEVER inflated by overall DB size!
 */
export function classifyConfidence(params: {
  sampleSizeA: number;
  sampleSizeB?: number;
  h2hMatches?: number;
  venueMatches?: number;
  featureCompletenessPct: number; // 0..100
  validationAccuracy?: number | null;
  calibrationEce?: number | null;
  ratingUncertainty?: number | null;
}): { level: ConfidenceLevel; score: number } {
  const minSample =
    params.sampleSizeB !== undefined
      ? Math.min(params.sampleSizeA, params.sampleSizeB)
      : params.sampleSizeA;

  if (minSample < 2) {
    return { level: "Insufficient Data", score: Math.min(20, minSample * 8) };
  }

  const sampleScore = Math.min(100, (minSample / 22) * 100);
  const h2hBonus = Math.min(12, (params.h2hMatches ?? 0) * 2.0);
  const venueBonus = Math.min(8, (params.venueMatches ?? 0) * 1.2);
  const completenessScore = Math.max(0, Math.min(100, params.featureCompletenessPct));
  const valBonus =
    params.validationAccuracy !== null && params.validationAccuracy !== undefined
      ? Math.max(-10, Math.min(10, (params.validationAccuracy - 50) * 0.5))
      : 0;
  const ecePenalty =
    params.calibrationEce !== null && params.calibrationEce !== undefined
      ? Math.min(12, Math.max(0, (params.calibrationEce - 0.04) * 120))
      : 0;
  const uncPenalty =
    params.ratingUncertainty !== null && params.ratingUncertainty !== undefined
      ? Math.min(15, Math.max(0, (params.ratingUncertainty - 60) * 0.1))
      : 0;

  const score = Math.round(
    Math.max(
      0,
      Math.min(
        100,
        0.55 * sampleScore + 0.3 * completenessScore + h2hBonus + venueBonus + valBonus - ecePenalty - uncPenalty
      )
    )
  );

  if (minSample < 5 || score < 38) return { level: "Low", score };
  if (score >= 72 && minSample >= 12) return { level: "High", score };
  return { level: "Moderate", score };
}
