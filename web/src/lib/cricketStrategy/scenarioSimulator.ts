import { oversToLegalBalls, predictChaseProbability } from "@/lib/cricketPrediction/chaseProbability";
import { createSeededRng } from "@/lib/cricketPrediction/matchSimulator";
import { RawPredMatch } from "@/lib/cricketPrediction/types";
import { safeDiv } from "./confidenceEngine";
import { FORMAT_CONFIG } from "./historicalBenchmarks";
import {
  GenderScope,
  ScenarioResult,
  ScenarioStrategyOption,
  ScenarioType,
  StratBowlerOverRow,
  StratFormat,
  StratMatchupRow,
  StratPlayerInningRow,
} from "./types";

function q(arr: number[], p: number): number {
  const s = [...arr].sort((a, b) => a - b);
  const idx = (s.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return Math.round(s[lo] + (s[hi] - s[lo]) * (idx - lo));
}

function simulateOverRuns(params: {
  expectedRpo: number;
  remainingOvers: number;
  seed: number;
  runs?: number;
}): { mean: number; p25p75: [number, number]; p10p90: [number, number]; samples: number[] } {
  const { expectedRpo, remainingOvers, seed, runs = 400 } = params;
  const rng = createSeededRng(seed);
  const wholeOvers = Math.floor(remainingOvers);
  const fracOver = Math.max(0, remainingOvers - wholeOvers);
  const sigmaPerOver = Math.max(2.2, expectedRpo * 0.42);
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    let tot = 0;
    for (let o = 0; o < wholeOvers; o++) {
      const u1 = Math.max(1e-7, rng());
      const u2 = rng();
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      tot += Math.max(0, Math.round(expectedRpo + z * sigmaPerOver));
    }
    if (fracOver > 1e-6) {
      const u1 = Math.max(1e-7, rng());
      const u2 = rng();
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      tot += Math.max(0, Math.round(expectedRpo * fracOver + z * sigmaPerOver * Math.sqrt(fracOver)));
    }
    samples.push(tot);
  }
  const mean = Number((samples.reduce((s, x) => s + x, 0) / samples.length).toFixed(1));
  return {
    mean,
    p25p75: [q(samples, 0.25), q(samples, 0.75)],
    p10p90: [q(samples, 0.1), q(samples, 0.9)],
    samples,
  };
}

/** Validates cricket overs notation (fractional ball digit must be .0.. .5). */
export function isValidOversNotation(overs: number): boolean {
  if (!Number.isFinite(overs) || overs < 0) return false;
  const whole = Math.floor(overs);
  const fracStr = String(overs).split(".")[1] || "";
  if (fracStr.length === 0) return true;
  if (fracStr.length > 1) return false;
  const balls = Math.round((overs - whole) * 10);
  return balls >= 0 && balls <= 5;
}

/**
 * Tactical Scenario Simulator — REUSES Module 07 (predictChaseProbability +
 * createSeededRng) instead of duplicating Elo, calibration, or match-winner models!
 *
 * Strictly aligns ALL comparison quantities on the SAME measurement basis:
 *   projectedFinalTotal = currentScore + remainingRuns
 * Clearly emits:
 *   - currentScore
 *   - historicalRemainingRuns / simulatedRemainingRuns
 *   - historicalProjectedFinalTotal / simulatedProjectedFinalTotal
 */
export function runTacticalScenario(params: {
  scenarioType: ScenarioType;
  format: StratFormat;
  genderScope?: GenderScope;
  team: string;
  opposition: string;
  currentScore: number;
  wicketsLost: number;
  oversCompleted: number;
  target?: number | null;
  selectedPlayers: string[];
  bowlerOversRows: StratBowlerOverRow[];
  playerInningsRows: StratPlayerInningRow[];
  matchupRows: StratMatchupRow[];
  styleMap: Map<string, "pace" | "spin">;
  predMatches: RawPredMatch[];
  seedBase?: number;
}): ScenarioResult {
  const {
    scenarioType,
    format,
    genderScope = "all",
    team,
    opposition,
    currentScore,
    wicketsLost,
    oversCompleted,
    target,
    selectedPlayers,
    bowlerOversRows,
    playerInningsRows,
    matchupRows,
    styleMap,
    predMatches,
    seedBase = 20270800,
  } = params;

  const cfg = FORMAT_CONFIG[format];
  const maxOvers = format === "TEST" ? 90 : cfg.standardOvers;
  const maxBalls = maxOvers * 6;
  const ballsDone = Math.min(maxBalls, oversToLegalBalls(oversCompleted));
  const ballsRemaining = Math.max(0, maxBalls - ballsDone);
  const remainingOvers = Number((ballsRemaining / 6).toFixed(2));
  const wktsRemaining = Math.max(0, 10 - wicketsLost);

  const options: ScenarioStrategyOption[] = [];
  const historicalEvidence: string[] = [];
  const assumptions: string[] = [
    `Scenario state: ${currentScore}/${wicketsLost} after ${oversCompleted} overs (${ballsRemaining} legal balls / ${remainingOvers} ov remaining, ${wktsRemaining} wkts in hand in ${format}, gender scope: ${genderScope}).`,
    `Projected Final Total = Current Score (${currentScore}) + Remaining-Over Runs — historical and simulated values use IDENTICAL bases.`,
    `Seeded Monte Carlo draws (seedBase=${seedBase}, 400 runs/option) around phase-rate baselines.`,
  ];
  const limitations: string[] = [
    "Historical averages do NOT guarantee future outcomes; pitch wear, dew, batters currently at the crease, and remaining bowler quotas are unmodeled.",
    "Module 07's resource-adjusted chase probability and seeded RNG are reused rather than duplicated.",
  ];

  // Wicket-resource moderation for remaining-overs batting projections (never ignores 8-9 wickets down!)
  const wktResourceMod = Math.min(1, 0.42 + 0.58 * (wktsRemaining / 10));

  const buildOption = (p: {
    label: string;
    description: string;
    histRemRuns: number | null;
    simRemRuns: number | null;
    rangeP25P75: [number, number] | null;
    rangeP10P90: [number, number] | null;
    winOrHoldProb: number | null;
    confidence: ScenarioStrategyOption["confidence"];
    sampleBasis: string;
  }): ScenarioStrategyOption => {
    const histFinal = p.histRemRuns !== null ? Number((currentScore + p.histRemRuns).toFixed(1)) : null;
    const simFinal = p.simRemRuns !== null ? Number((currentScore + p.simRemRuns).toFixed(1)) : null;
    return {
      label: p.label,
      description: p.description,
      currentScore,
      remainingOvers,
      historicalRemainingRuns: p.histRemRuns !== null ? Number(p.histRemRuns.toFixed(1)) : null,
      simulatedRemainingRuns: p.simRemRuns !== null ? Number(p.simRemRuns.toFixed(1)) : null,
      historicalProjectedFinalTotal: histFinal,
      simulatedProjectedFinalTotal: simFinal,
      historicalRefRuns: histFinal, // Same basis as simulatedExpectedRuns!
      simulatedExpectedRuns: simFinal,
      rangeP25P75: p.rangeP25P75,
      rangeP10P90: p.rangeP10P90,
      winOrHoldProb: p.winOrHoldProb,
      confidence: p.confidence,
      sampleBasis: p.sampleBasis,
    };
  };

  let title = "Tactical Scenario Simulation";

  if (scenarioType === "death_bowling") {
    title = `${format} Death-Over Bowling Strategy`;
    const phaseRows = bowlerOversRows.filter(
      (r) => (r.format || "").toUpperCase() === format && Number(r.over_number) > cfg.midEnd
    );
    const byBowler = new Map<string, { b: number; r: number; w: number }>();
    for (const r of phaseRows) {
      const rec = byBowler.get(r.bowler) || { b: 0, r: 0, w: 0 };
      rec.b += Number(r.balls || 0);
      rec.r += Number(r.runs || 0);
      rec.w += Number(r.wickets || 0);
      byBowler.set(r.bowler, rec);
    }
    const candidates = Array.from(new Set(selectedPlayers.filter(Boolean)))
      .map((name) => {
        const rec = byBowler.get(name) || { b: 0, r: 0, w: 0 };
        const hasSample = rec.b >= cfg.minBowlerPhaseBalls;
        const econ = hasSample ? (rec.r * 6) / rec.b : cfg.parPhaseEcon.death * 1.05;
        return { name, balls: rec.b, hasSample, econ: Number(econ.toFixed(2)), wkts: rec.w };
      })
      .sort((a, b) => a.econ - b.econ || a.name.localeCompare(b.name));

    const bestPair = candidates.slice(0, Math.min(2, candidates.length));
    const altPair = candidates.slice(-Math.min(2, candidates.length));
    const bestRpo = bestPair.length > 0 ? bestPair.reduce((s, c) => s + c.econ, 0) / bestPair.length : cfg.parPhaseEcon.death;
    const altRpo = altPair.length > 0 ? altPair.reduce((s, c) => s + c.econ, 0) / altPair.length : cfg.parPhaseEcon.death * 1.1;

    const simBest = simulateOverRuns({ expectedRpo: bestRpo, remainingOvers, seed: seedBase + 1 });
    const simPar = simulateOverRuns({ expectedRpo: cfg.parPhaseEcon.death, remainingOvers, seed: seedBase + 2 });
    const simAlt = simulateOverRuns({ expectedRpo: altRpo, remainingOvers, seed: seedBase + 3 });

    limitations.push("Bowler death rates come from global cricsheet_bowler_overs (no gender/venue/date filter) and are compared against format-wide par.");
    historicalEvidence.push(
      `Historical ${format} death-over par economy: ${cfg.parPhaseEcon.death} RPO (${(cfg.parPhaseEcon.death * remainingOvers).toFixed(1)} remaining runs over ${remainingOvers} ov → ${(currentScore + cfg.parPhaseEcon.death * remainingOvers).toFixed(1)} projected final).`
    );

    const bestAllEstablished = bestPair.length > 0 && bestPair.every((x) => x.hasSample);
    options.push(
      buildOption({
        label: "Best-Evidence Death Attack",
        description: bestPair.length ? `Lead death overs with ${bestPair.map((x) => x.name).join(" & ")} (${bestRpo.toFixed(2)} RPO).` : "No bowlers selected.",
        histRemRuns: bestRpo * remainingOvers,
        simRemRuns: simBest.mean,
        rangeP25P75: [currentScore + simBest.p25p75[0], currentScore + simBest.p25p75[1]],
        rangeP10P90: [currentScore + simBest.p10p90[0], currentScore + simBest.p10p90[1]],
        winOrHoldProb: null,
        confidence: bestAllEstablished ? "Moderate" : "Insufficient Evidence",
        sampleBasis: bestPair.map((x) => `${x.name}: ${x.balls}b`).join(" · ") || "0b",
      }),
      buildOption({
        label: "Format Par Reference",
        description: `Baseline ${format} death rate (${cfg.parPhaseEcon.death} RPO).`,
        histRemRuns: cfg.parPhaseEcon.death * remainingOvers,
        simRemRuns: simPar.mean,
        rangeP25P75: [currentScore + simPar.p25p75[0], currentScore + simPar.p25p75[1]],
        rangeP10P90: [currentScore + simPar.p10p90[0], currentScore + simPar.p10p90[1]],
        winOrHoldProb: null,
        confidence: "Moderate",
        sampleBasis: `${format} indexed benchmark`,
      }),
      buildOption({
        label: "Alternative Allocation",
        description: altPair.length ? `Alternative rotation using ${altPair.map((x) => x.name).join(" & ")} (${altRpo.toFixed(2)} RPO).` : "No alternative bowlers.",
        histRemRuns: altRpo * remainingOvers,
        simRemRuns: simAlt.mean,
        rangeP25P75: [currentScore + simAlt.p25p75[0], currentScore + simAlt.p25p75[1]],
        rangeP10P90: [currentScore + simAlt.p10p90[0], currentScore + simAlt.p10p90[1]],
        winOrHoldProb: null,
        confidence: altPair.length > 0 && altPair.every((x) => x.hasSample) ? "Low" : "Insufficient Evidence",
        sampleBasis: altPair.map((x) => `${x.name}: ${x.balls}b`).join(" · ") || "0b",
      })
    );
  } else if (scenarioType === "spin_opposition") {
    title = `${format} Spin-Heavy Opposition Analysis`;
    let totSpinB = 0, totSpinR = 0, totSpinW = 0;
    const rows = matchupRows.filter(
      (m) => (m.format || "").toUpperCase() === format && styleMap.get(m.bowler) === "spin" && (selectedPlayers.length === 0 || selectedPlayers.includes(m.batter))
    );
    for (const r of rows) {
      totSpinB += Number(r.balls || 0);
      totSpinR += Number(r.runs || 0);
      totSpinW += Number(r.dismissals || 0);
    }
    const spinSr = safeDiv(totSpinR, totSpinB, 100, 1);
    const hasSpinSample = totSpinB >= cfg.minMatchupBalls && spinSr !== null;
    const spinRpo = (hasSpinSample ? (spinSr! * 6) / 100 : cfg.parPhaseEcon.middle) * wktResourceMod;
    const parRpo = cfg.parPhaseEcon.middle * wktResourceMod;
    const simSpin = simulateOverRuns({ expectedRpo: spinRpo, remainingOvers, seed: seedBase + 4 });
    const simPar = simulateOverRuns({ expectedRpo: parRpo, remainingOvers, seed: seedBase + 5 });

    historicalEvidence.push(
      hasSpinSample
        ? `Selected batters vs verified classified spin in ${format}: ${totSpinR}r / ${totSpinB}b (SR ${spinSr}, ${totSpinW} wkts).`
        : `Insufficient classified spin sample (${totSpinB} balls) — falling back to format middle-over par.`
    );
    limitations.push("Only verified classified spin bowlers are included — unclassified bowlers are NEVER assumed to be spin.");
    limitations.push("Matchup records come from global cricsheet_matchups (no gender/date filter).");

    options.push(
      buildOption({
        label: "Observed vs Classified Spin",
        description: `Projected scoring vs classified spin (${spinRpo.toFixed(2)} RPO after ${wktsRemaining}-wkt resource factor).`,
        histRemRuns: spinRpo * remainingOvers,
        simRemRuns: simSpin.mean,
        rangeP25P75: [currentScore + simSpin.p25p75[0], currentScore + simSpin.p25p75[1]],
        rangeP10P90: [currentScore + simSpin.p10p90[0], currentScore + simSpin.p10p90[1]],
        winOrHoldProb: null,
        confidence: totSpinB >= cfg.minMatchupBalls * 3 ? "Moderate" : hasSpinSample ? "Low" : "Insufficient Evidence",
        sampleBasis: `${totSpinB} balls vs classified spin`,
      }),
      buildOption({
        label: "Format Middle-Over Par",
        description: `Benchmark ${format} middle-over rate (${parRpo.toFixed(2)} RPO adjusted for wickets in hand).`,
        histRemRuns: parRpo * remainingOvers,
        simRemRuns: simPar.mean,
        rangeP25P75: [currentScore + simPar.p25p75[0], currentScore + simPar.p25p75[1]],
        rangeP10P90: [currentScore + simPar.p10p90[0], currentScore + simPar.p10p90[1]],
        winOrHoldProb: null,
        confidence: "Moderate",
        sampleBasis: `${format} benchmark`,
      })
    );
  } else if (scenarioType === "defend_target" && target && target > 0) {
    title = `${format} Target Defence Simulation (Target ${target})`;
    // Directly REUSE Module 07 predictChaseProbability — zero duplicated model logic!
    const baseChase = predictChaseProbability({
      matches: predMatches,
      format,
      battingTeam: opposition,
      bowlingTeam: team,
      target,
      currentScore,
      oversCompleted,
      wicketsLost,
    });
    const tightChase = predictChaseProbability({
      matches: predMatches,
      format,
      battingTeam: opposition,
      bowlingTeam: team,
      target,
      currentScore,
      oversCompleted,
      wicketsLost: Math.min(10, wicketsLost + 1),
    });

    const baseRem = Math.max(0, baseChase.projectedFinalScore - currentScore);
    const tightRem = Math.max(0, tightChase.projectedFinalScore - currentScore);

    historicalEvidence.push(
      `Reused Module 07 resource-adjusted chase model (${predMatches.length} gender-scoped ${format} matches): chasing win prob ${baseChase.chaseProb}%, defence prob ${baseChase.defenceProb}%.`
    );
    options.push(
      buildOption({
        label: "Hold Current State",
        description: `Baseline defence from ${currentScore}/${wicketsLost} in ${oversCompleted} ov (target ${target}).`,
        histRemRuns: baseRem,
        simRemRuns: baseRem,
        rangeP25P75: [Math.max(currentScore, baseChase.projectedFinalScore - 16), baseChase.projectedFinalScore + 16],
        rangeP10P90: [Math.max(currentScore, baseChase.projectedFinalScore - 28), baseChase.projectedFinalScore + 28],
        winOrHoldProb: baseChase.defenceProb,
        confidence: baseChase.confidence === "Insufficient Data" ? "Insufficient Evidence" : baseChase.confidence,
        sampleBasis: `${baseChase.ballsRemaining} legal balls left · ${predMatches.length} matches`,
      }),
      buildOption({
        label: "Attacking Wicket-Taking Option (+1 wkt)",
        description: "Hypothetical sensitivity check if attacking bowling takes one extra wicket immediately.",
        histRemRuns: tightRem,
        simRemRuns: tightRem,
        rangeP25P75: [Math.max(currentScore, tightChase.projectedFinalScore - 16), tightChase.projectedFinalScore + 16],
        rangeP10P90: [Math.max(currentScore, tightChase.projectedFinalScore - 28), tightChase.projectedFinalScore + 28],
        winOrHoldProb: tightChase.defenceProb,
        confidence: tightChase.confidence === "Insufficient Data" ? "Insufficient Evidence" : tightChase.confidence,
        sampleBasis: "Sensitivity check via Module 07 engine",
      })
    );
  } else {
    title = `${format} Batting Acceleration Comparison`;
    const rows = playerInningsRows.filter(
      (r) => (r.match_type || "").toUpperCase() === format && (selectedPlayers.length === 0 || selectedPlayers.includes(r.player))
    );
    let mR = 0, mB = 0, dR = 0, dB = 0;
    for (const r of rows) {
      mR += Number(r.mid_runs || 0); mB += Number(r.mid_balls || 0);
      dR += Number(r.death_runs || 0); dB += Number(r.death_balls || 0);
    }
    const baseMidRpo = mB >= 30 ? (mR * 6) / mB : cfg.parPhaseEcon.middle;
    const baseDeathRpo = dB >= 30 ? (dR * 6) / dB : cfg.parPhaseEcon.death;
    const midRpo = baseMidRpo * wktResourceMod;
    const accelRpo = ((baseMidRpo + baseDeathRpo) / 2) * wktResourceMod;

    const simSteady = simulateOverRuns({ expectedRpo: midRpo, remainingOvers, seed: seedBase + 6 });
    const simAccel = simulateOverRuns({ expectedRpo: accelRpo, remainingOvers, seed: seedBase + 7 });

    historicalEvidence.push(
      `Selected batters phase rates (${genderScope}): Middle ${baseMidRpo.toFixed(2)} RPO (${mB}b), Death ${baseDeathRpo.toFixed(2)} RPO (${dB}b); adjusted by ${wktsRemaining}/10 wicket resource factor (${wktResourceMod.toFixed(2)}).`
    );
    options.push(
      buildOption({
        label: "Measured Consolidation Tempo",
        description: `Continue at historical middle-over tempo (${midRpo.toFixed(2)} RPO adjusted).`,
        histRemRuns: midRpo * remainingOvers,
        simRemRuns: simSteady.mean,
        rangeP25P75: [currentScore + simSteady.p25p75[0], currentScore + simSteady.p25p75[1]],
        rangeP10P90: [currentScore + simSteady.p10p90[0], currentScore + simSteady.p10p90[1]],
        winOrHoldProb: null,
        confidence: mB >= 60 ? "Moderate" : mB >= 30 ? "Low" : "Insufficient Evidence",
        sampleBasis: `${mB} middle-over balls`,
      }),
      buildOption({
        label: "Early Acceleration Blend",
        description: `Shift toward blended middle/death tempo (${accelRpo.toFixed(2)} RPO adjusted).`,
        histRemRuns: accelRpo * remainingOvers,
        simRemRuns: simAccel.mean,
        rangeP25P75: [currentScore + simAccel.p25p75[0], currentScore + simAccel.p25p75[1]],
        rangeP10P90: [currentScore + simAccel.p10p90[0], currentScore + simAccel.p10p90[1]],
        winOrHoldProb: null,
        confidence: dB >= 40 ? "Moderate" : dB >= 30 ? "Low" : "Insufficient Evidence",
        sampleBasis: `${dB} death-over balls`,
      })
    );
  }

  // Copy before sorting — NEVER mutate displayed `options` order in place!
  const preferred =
    scenarioType === "death_bowling"
      ? [...options].sort((a, b) => (a.simulatedProjectedFinalTotal ?? Infinity) - (b.simulatedProjectedFinalTotal ?? Infinity))[0]?.label || null
      : scenarioType === "defend_target"
      ? [...options].sort((a, b) => (b.winOrHoldProb ?? 0) - (a.winOrHoldProb ?? 0))[0]?.label || null
      : [...options].sort((a, b) => (b.simulatedProjectedFinalTotal ?? 0) - (a.simulatedProjectedFinalTotal ?? 0))[0]?.label || null;

  return {
    scenarioType,
    format,
    genderScope,
    title,
    currentScore,
    wicketsLost,
    oversCompleted,
    remainingOvers,
    seedBase,
    assumptions,
    historicalEvidence,
    options,
    preferredOption: preferred,
    rationale: `Preferred option (${preferred || "—"}) shows the best simulated outcome on the same final-total basis under the stated assumptions.`,
    limitations,
  };
}
