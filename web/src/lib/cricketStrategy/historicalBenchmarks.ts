import { PhaseKey, StratFormat } from "./types";

export interface FormatPhaseConfig {
  format: StratFormat;
  standardOvers: number;
  maxOversPerBowler: number | null; // null = unlimited (TEST)
  ppEnd: number;
  midEnd: number;
  parSr: number;
  parEcon: number;
  parDotPct: number;
  parPhaseEcon: Record<PhaseKey, number>;
  parPhaseSr: Record<PhaseKey, number>;
  minPlayerInnings: number;
  minBowlerPhaseBalls: number;
  minMatchupBalls: number;
}

/**
 * Format-isolated historical benchmarks & official cricket rule boundaries.
 * T20, ODI, and TEST benchmarks are NEVER mixed.
 */
export const FORMAT_CONFIG: Readonly<Record<StratFormat, FormatPhaseConfig>> = {
  T20: {
    format: "T20",
    standardOvers: 20,
    maxOversPerBowler: 4,
    ppEnd: 6,
    midEnd: 15,
    parSr: 134,
    parEcon: 8.3,
    parDotPct: 37,
    parPhaseEcon: { powerplay: 7.9, middle: 7.9, death: 10.1 },
    parPhaseSr: { powerplay: 129, middle: 126, death: 158 },
    minPlayerInnings: 3,
    minBowlerPhaseBalls: 18,
    minMatchupBalls: 12,
  },
  ODI: {
    format: "ODI",
    standardOvers: 50,
    maxOversPerBowler: 10,
    ppEnd: 10,
    midEnd: 40,
    parSr: 88,
    parEcon: 5.5,
    parDotPct: 52,
    parPhaseEcon: { powerplay: 4.7, middle: 5.0, death: 7.5 },
    parPhaseSr: { powerplay: 78, middle: 82, death: 118 },
    minPlayerInnings: 3,
    minBowlerPhaseBalls: 30,
    minMatchupBalls: 18,
  },
  TEST: {
    format: "TEST",
    standardOvers: 90,
    maxOversPerBowler: null, // TEST has NO limited-overs bowling quotas
    ppEnd: 30,
    midEnd: 80,
    parSr: 54,
    parEcon: 3.3,
    parDotPct: 72,
    parPhaseEcon: { powerplay: 3.1, middle: 3.3, death: 3.7 },
    parPhaseSr: { powerplay: 48, middle: 54, death: 60 },
    minPlayerInnings: 3,
    minBowlerPhaseBalls: 36,
    minMatchupBalls: 24,
  },
};

export function getPhaseForOver(format: StratFormat, overNumber: number): PhaseKey {
  const cfg = FORMAT_CONFIG[format];
  if (overNumber <= cfg.ppEnd) return "powerplay";
  if (overNumber <= cfg.midEnd) return "middle";
  return "death";
}

export interface IccQuotaRule {
  maxQuota: number;
  baseQuota: number;
  highQuotaBowlerLimit: number; // max number of bowlers allowed baseQuota + 1 (0 when divisible by 5)
}

/**
 * ICC Playing Conditions (LOI reduced-overs rule):
 * - Full T20 (>= 20 ov): max 4 overs per bowler (all bowlers).
 * - Full ODI (>= 50 ov): max 10 overs per bowler (all bowlers).
 * - Reduced-overs (1/5 rule): baseQuota = floor(overs / 5); if overs % 5 > 0,
 *   AT MOST (overs % 5) bowlers may bowl (baseQuota + 1) overs so total capacity
 *   across 5 bowlers equals oversLimit without letting > (overs % 5) exceed baseQuota.
 *   Example: 12-over T20 -> max 2 bowlers bowl 3 overs, all others max 2 (3+3+2+2+2 = 12).
 * Returns null for TEST (no limited-overs quota).
 */
export function getIccReducedOversQuota(format: StratFormat, oversLimit: number): IccQuotaRule | null {
  if (format === "TEST") return null;
  const ov = Math.max(1, Math.floor(oversLimit));
  if (format === "T20" && ov >= 20) return { maxQuota: 4, baseQuota: 4, highQuotaBowlerLimit: 0 };
  if (format === "ODI" && ov >= 50) return { maxQuota: 10, baseQuota: 10, highQuotaBowlerLimit: 0 };
  const baseQuota = Math.floor(ov / 5);
  const rem = ov % 5;
  if (rem === 0) return { maxQuota: Math.max(1, baseQuota), baseQuota: Math.max(1, baseQuota), highQuotaBowlerLimit: 0 };
  return { maxQuota: baseQuota + 1, baseQuota, highQuotaBowlerLimit: rem };
}

/** Upper per-bowler quota convenience helper (ICC max overs any single bowler may bowl). */
export function getMaxOversPerBowler(format: StratFormat, oversLimit: number): number | null {
  const rule = getIccReducedOversQuota(format, oversLimit);
  return rule ? rule.maxQuota : null;
}

export function getScaledPhaseBounds(format: StratFormat, oversLimit: number): { ppEnd: number; midEnd: number } {
  const cfg = FORMAT_CONFIG[format];
  if (format === "TEST") return { ppEnd: cfg.ppEnd, midEnd: cfg.midEnd };
  if (oversLimit >= cfg.standardOvers) return { ppEnd: cfg.ppEnd, midEnd: cfg.midEnd };
  const ratio = Math.max(0.1, oversLimit / cfg.standardOvers);
  const ppEnd = Math.max(1, Math.round(cfg.ppEnd * ratio));
  const midEnd = Math.max(ppEnd, Math.round(cfg.midEnd * ratio));
  return { ppEnd, midEnd };
}
