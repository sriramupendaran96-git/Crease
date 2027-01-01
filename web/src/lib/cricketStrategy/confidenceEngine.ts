import { StratConfidenceLevel } from "./types";

/**
 * Wilson 95% score confidence interval for a binomial proportion (k / n).
 */
export function wilsonCI95(successes: number, trials: number): [number, number] | null {
  if (trials <= 0) return null;
  const z = 1.959964;
  const p = Math.max(0, Math.min(1, successes / trials));
  const denom = 1 + (z * z) / trials;
  const center = (p + (z * z) / (2 * trials)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * trials)) / trials)) / denom;
  return [
    Number((Math.max(0, center - half) * 100).toFixed(1)),
    Number((Math.min(1, center + half) * 100).toFixed(1)),
  ];
}

/**
 * Approximate descriptive 95% uncertainty range for strike rate (runs per 100 balls)
 * using a normal approximation around empirical per-ball scoring SD measured from
 * indexed cricsheet_matchups (T20: ~1.63, ODI: ~1.24, TEST: ~1.09).
 *
 * NOTE: This is NOT a validated predictive confidence interval — cricket deliveries
 * follow a discrete {0, 1, 2, 3, 4, 6} distribution and batters/phases correlate.
 */
export const EMPIRICAL_PER_BALL_SD: Readonly<Record<"T20" | "ODI" | "TEST", number>> = {
  T20: 1.65, // empirical 1.627 across 34,860 indexed T20 balls
  ODI: 1.25, // empirical 1.238 across 34,022 indexed ODI balls
  TEST: 1.1, // updated from 0.95 -> empirical 1.089 across 57,215 indexed TEST balls
};

export function strikeRateCI95(
  strikeRate: number | null,
  balls: number,
  format: "T20" | "ODI" | "TEST"
): [number, number] | null {
  if (strikeRate === null || balls < 6) return null;
  const perBallSd = EMPIRICAL_PER_BALL_SD[format];
  const se = (perBallSd / Math.sqrt(balls)) * 100;
  return [
    Number(Math.max(0, strikeRate - 1.96 * se).toFixed(1)),
    Number((strikeRate + 1.96 * se).toFixed(1)),
  ];
}

/**
 * Deterministic confidence classification grounded strictly in relevant sample depth
 * and feature completeness (never inflated by unrelated global DB counts).
 */
export function classifyStrategyConfidence(params: {
  sampleCount: number;
  highThreshold: number;
  moderateThreshold: number;
  minThreshold: number;
  completenessPct?: number; // 0..100
}): { level: StratConfidenceLevel; score: number } {
  const { sampleCount, highThreshold, moderateThreshold, minThreshold, completenessPct = 75 } = params;
  if (sampleCount < minThreshold) {
    return {
      level: "Insufficient Evidence",
      score: Math.min(20, Math.round((sampleCount / Math.max(1, minThreshold)) * 18)),
    };
  }
  const sampleRatio = Math.min(1, sampleCount / Math.max(1, highThreshold));
  const score = Math.max(
    1,
    Math.min(100, Math.round(70 * sampleRatio + 0.3 * Math.max(0, Math.min(100, completenessPct))))
  );
  if (sampleCount >= highThreshold && score >= 72) {
    return { level: "High", score };
  }
  if (sampleCount >= moderateThreshold && score >= 45) {
    return { level: "Moderate", score };
  }
  return { level: "Low", score };
}

export function safeDiv(num: number, den: number, scale = 1, dp = 2): number | null {
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return null;
  return Number(((num * scale) / den).toFixed(dp));
}
