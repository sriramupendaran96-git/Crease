import { classifyStrategyConfidence, safeDiv } from "./confidenceEngine";
import { FORMAT_CONFIG, getIccReducedOversQuota, getScaledPhaseBounds, IccQuotaRule } from "./historicalBenchmarks";
import {
  BowlingAllocationResult,
  BowlerAllocationSlot,
  BowlerPhaseMetric,
  BowlingSummaryRow,
  PhaseKey,
  StratBowlerOverRow,
  StratFormat,
} from "./types";

function aggOverRows(rows: StratBowlerOverRow[]): BowlerPhaseMetric {
  let balls = 0, runs = 0, wkts = 0, dots = 0, spells = 0;
  for (const r of rows) {
    balls += Number(r.balls || 0);
    runs += Number(r.runs || 0);
    wkts += Number(r.wickets || 0);
    dots += Number(r.dots || 0);
    spells += Number(r.spells || 0);
  }
  return {
    balls,
    runs,
    wickets: wkts,
    dots,
    spells,
    economy: safeDiv(runs, balls, 6, 2),
    strikeRate: wkts > 0 ? safeDiv(balls, wkts, 1, 1) : null,
    average: wkts > 0 ? safeDiv(runs, wkts, 1, 1) : null,
    dotPct: safeDiv(dots, balls, 100, 1),
    wktsPerOver: safeDiv(wkts, balls, 6, 2),
    boundaryConcededPct: null, // Not stored in cricsheet_bowler_overs (never fabricated as 0!)
  };
}

/**
 * Exact necessary-and-sufficient feasibility check for non-consecutive scheduling
 * of `remTotal` overs across `bowlers` under ICC reduced-overs quota rules
 * (`baseQuota` for everyone, plus at most `highQuotaBowlerLimit` bowlers may bowl `baseQuota + 1`).
 */
export function canCompleteLoiSchedule(params: {
  bowlers: string[];
  remTotal: number;
  usedOvers: Map<string, number>;
  prevBowler: string | null;
  rule: IccQuotaRule;
  allowedInRem?: Set<string> | null;
}): boolean {
  const { bowlers, remTotal, usedOvers, prevBowler, rule } = params;
  if (remTotal <= 0) return true;
  if (bowlers.length === 0) return false;

  const alreadyHigh = bowlers.filter((b) => (usedOvers.get(b) || 0) > rule.baseQuota).length;
  if (alreadyHigh > rule.highQuotaBowlerLimit) return false;
  const highSlotsLeft = rule.highQuotaBowlerLimit - alreadyHigh;

  const oddCap = Math.ceil(remTotal / 2);
  const evenCap = Math.floor(remTotal / 2);

  let regularSum = 0;
  let extraCapable = 0;

  for (const b of bowlers) {
    const used = usedOvers.get(b) || 0;
    const cap = b === prevBowler ? evenCap : oddCap;
    if (cap <= 0) continue;

    if (rule.highQuotaBowlerLimit === 0) {
      const rem = Math.max(0, rule.maxQuota - used);
      regularSum += Math.min(rem, cap);
    } else if (used > rule.baseQuota) {
      // Already consumed a high-quota slot; cannot bowl more than maxQuota
      const rem = Math.max(0, rule.maxQuota - used);
      regularSum += Math.min(rem, cap);
    } else {
      const regRem = Math.max(0, rule.baseQuota - used);
      const useReg = Math.min(regRem, cap);
      regularSum += useReg;
      if (highSlotsLeft > 0 && regRem + 1 <= cap) {
        extraCapable += 1;
      }
    }
  }

  return regularSum + Math.min(highSlotsLeft, extraCapable) >= remTotal;
}

/**
 * Validates cricket bowling quota, ICC reduced-over distribution, non-consecutive overs,
 * AND exact completeness (`allocation.length === oversLimit`) on any LOI allocation.
 */
export function validateLoiAllocation(params: {
  format: StratFormat;
  oversLimit: number;
  allocation: Array<{ overNumber: number; bowler: string; phase: PhaseKey }>;
}): { valid: boolean; violations: string[] } {
  const { format, oversLimit, allocation } = params;
  if (format === "TEST") return { valid: true, violations: [] };

  const violations: string[] = [];
  const rule = getIccReducedOversQuota(format, oversLimit);
  if (!rule) return { valid: true, violations: [] };

  if (allocation.length !== oversLimit) {
    violations.push(`Allocation covers ${allocation.length}/${oversLimit} overs (must equal exact innings limit ${oversLimit}).`);
  }

  const counts = new Map<string, number>();
  for (let i = 0; i < allocation.length; i++) {
    const slot = allocation[i];
    if (slot.overNumber !== i + 1) {
      violations.push(`Over sequence discontinuity at index ${i}: expected over ${i + 1}, got ${slot.overNumber}.`);
    }
    counts.set(slot.bowler, (counts.get(slot.bowler) || 0) + 1);
    if (i > 0 && allocation[i - 1].bowler === slot.bowler && allocation[i - 1].overNumber === slot.overNumber - 1) {
      violations.push(`${slot.bowler} bowls consecutive overs (${allocation[i - 1].overNumber} & ${slot.overNumber}).`);
    }
  }

  let highBowlers = 0;
  for (const [b, cnt] of counts.entries()) {
    if (cnt > rule.maxQuota) {
      violations.push(`${b} exceeds max ${format} quota (${cnt} > ${rule.maxQuota} overs for ${oversLimit}-over innings).`);
    } else if (rule.highQuotaBowlerLimit > 0 && cnt > rule.baseQuota) {
      highBowlers += 1;
    }
  }
  if (rule.highQuotaBowlerLimit > 0 && highBowlers > rule.highQuotaBowlerLimit) {
    violations.push(
      `ICC reduced-overs violation: ${highBowlers} bowlers exceed ${rule.baseQuota} overs (max ${rule.highQuotaBowlerLimit} allowed ${rule.maxQuota} overs in ${oversLimit}-over innings).`
    );
  }
  return { valid: violations.length === 0, violations };
}

export function optimizeBowlingAllocation(params: {
  format: StratFormat;
  bowlers: string[];
  oversLimit?: number;
  bowlerOversRows: StratBowlerOverRow[];
  styleMap: Map<string, "pace" | "spin">;
  deathAllowedBowlers?: string[] | null; // Optional adversarial/tactical constraint
}): BowlingAllocationResult {
  const { format, bowlerOversRows, styleMap, deathAllowedBowlers } = params;
  const cfg = FORMAT_CONFIG[format];
  const uniqueBowlers = Array.from(new Set(params.bowlers.filter(Boolean)));
  const oversLimit =
    format === "TEST"
      ? 90
      : Math.max(5, Math.min(cfg.standardOvers, Math.floor(params.oversLimit || cfg.standardOvers)));
  const rule = getIccReducedOversQuota(format, oversLimit);

  const bounds = getScaledPhaseBounds(format, oversLimit);
  const phaseFor = (ov: number): PhaseKey =>
    ov <= bounds.ppEnd ? "powerplay" : ov <= bounds.midEnd ? "middle" : "death";

  const rowsByBowler = new Map<string, StratBowlerOverRow[]>();
  for (const r of bowlerOversRows) {
    if ((r.format || "").toUpperCase() !== format) continue;
    const arr = rowsByBowler.get(r.bowler) || [];
    arr.push(r);
    rowsByBowler.set(r.bowler, arr);
  }

  const getStyle = (b: string): "pace" | "spin" | "unknown" => {
    const s = styleMap.get(b);
    return s === "pace" ? "pace" : s === "spin" ? "spin" : "unknown";
  };

  // TEST cricket: NO limited-overs over-by-over quota allocation!
  if (format === "TEST" || !rule) {
    const bowlerSummaries: BowlingSummaryRow[] = uniqueBowlers.map((bowler) => {
      const bRows = rowsByBowler.get(bowler) || [];
      const overall = aggOverRows(bRows);
      const p1 = aggOverRows(bRows.filter((r) => Number(r.over_number) <= 30));
      const p2 = aggOverRows(bRows.filter((r) => Number(r.over_number) > 30 && Number(r.over_number) <= 80));
      const p3 = aggOverRows(bRows.filter((r) => Number(r.over_number) > 80));
      const conf = classifyStrategyConfidence({
        sampleCount: overall.balls,
        highThreshold: 300,
        moderateThreshold: 120,
        minThreshold: 36,
      });
      return {
        bowler,
        style: getStyle(bowler),
        allocatedOvers: 0,
        maxQuota: 0,
        overall,
        powerplay: p1,
        middle: p2,
        death: p3,
        confidence: conf.level,
      };
    });

    const dataLimitations = [
      "TEST cricket does NOT apply limited-overs bowling quotas or consecutive-over caps.",
      "Phase windows represent ball-age analytical proxies: New Ball (ov 1–30), Middle (ov 31–80), Old Ball (ov 81+) — NOT literal day-by-day session laws.",
      "Workload guidance is analytical only, not a formal cricket regulation.",
      "Aggregated bowler over profiles span all indexed matches in the format (no date, team, venue, or gender filter) and upstream ingestion includes Super Overs.",
      "Boundary-conceded% per over is not stored in aggregated bowler over records.",
    ];

    return {
      format: "TEST",
      oversLimit: 90,
      maxOversPerBowler: null,
      baseOversPerBowler: null,
      highQuotaBowlerLimit: null,
      isLimitedOversQuota: false,
      infeasible: false,
      ruleValid: true,
      ruleViolations: [],
      allocation: [],
      bowlerSummaries,
      vulnerableOvers: [],
      paceOvers: 0,
      spinOvers: 0,
      unknownStyleOvers: 0,
      dataLimitations,
      recommendations: [
        {
          id: "bowl-test-sessions",
          category: "bowling",
          recommendation: "Rotate spells around new-ball (ov 1–30) and old-ball (ov 81+) windows without LOI quotas (analytical guidance).",
          evidence: `Evaluated ${uniqueBowlers.length} TEST bowlers across indexed multi-innings spells.`,
          sampleSize: `${bowlerSummaries.reduce((s, b) => s + b.overall.balls, 0)} legal balls`,
          format: "TEST",
          assumptions: ["Ball-age windows approximate session pressure rather than literal day-by-day spells."],
          confidence: uniqueBowlers.length >= 4 ? "Moderate" : "Low",
          confidenceScore: uniqueBowlers.length >= 4 ? 62 : 35,
          limitations: dataLimitations,
          kind: "tactical_recommendation",
        },
      ],
    };
  }

  // Limited-overs (T20 / ODI)
  const phaseStatsByBowler = new Map<string, Record<PhaseKey, BowlerPhaseMetric>>();
  for (const b of uniqueBowlers) {
    const bRows = rowsByBowler.get(b) || [];
    phaseStatsByBowler.set(b, {
      powerplay: aggOverRows(bRows.filter((r) => Number(r.over_number) <= cfg.ppEnd)),
      middle: aggOverRows(bRows.filter((r) => Number(r.over_number) > cfg.ppEnd && Number(r.over_number) <= cfg.midEnd)),
      death: aggOverRows(bRows.filter((r) => Number(r.over_number) > cfg.midEnd)),
    });
  }

  const deathSet = deathAllowedBowlers ? new Set(deathAllowedBowlers.filter((b) => uniqueBowlers.includes(b))) : null;

  const makeSummaries = (usedMap: Map<string, number>): BowlingSummaryRow[] =>
    uniqueBowlers.map((bowler) => {
      const bRows = rowsByBowler.get(bowler) || [];
      const overall = aggOverRows(bRows);
      const pMap = phaseStatsByBowler.get(bowler)!;
      const conf = classifyStrategyConfidence({
        sampleCount: overall.balls,
        highThreshold: cfg.minBowlerPhaseBalls * 4,
        moderateThreshold: cfg.minBowlerPhaseBalls * 2,
        minThreshold: cfg.minBowlerPhaseBalls,
      });
      return {
        bowler,
        style: getStyle(bowler),
        allocatedOvers: usedMap.get(bowler) || 0,
        maxQuota: rule.maxQuota,
        overall,
        powerplay: pMap.powerplay,
        middle: pMap.middle,
        death: pMap.death,
        confidence: conf.level,
      };
    });

  const dataLimitations: string[] = [
    "Aggregated bowler over profiles span all indexed matches in the selected format (not filtered by date, team, venue, or gender).",
    "Upstream pre-aggregated bowler over totals include Super Over deliveries in T20 where applicable.",
    "Bowler boundary-conceded% per phase is unavailable in aggregated over records.",
    "Left/right-handed bowling matchup splits are unavailable in the current dataset.",
  ];
  if (rule.highQuotaBowlerLimit > 0) {
    dataLimitations.push(
      `ICC reduced-overs rule (${oversLimit} ov): max ${rule.highQuotaBowlerLimit} bowler(s) may bowl ${rule.maxQuota} overs; remaining bowlers capped at ${rule.baseQuota} overs.`
    );
  }

  // Exact initial feasibility check — NEVER emit partial/invalid schedules!
  const initialUsed = new Map<string, number>();
  const deathOversCount = Math.max(0, oversLimit - bounds.midEnd);
  const maxDeathCap = deathSet ? deathSet.size * rule.maxQuota : oversLimit;
  const deathFeasible =
    !deathSet ||
    (deathSet.size >= (deathOversCount > 1 ? 2 : 1) && maxDeathCap >= deathOversCount);

  if (
    !deathFeasible ||
    !canCompleteLoiSchedule({
      bowlers: uniqueBowlers,
      remTotal: oversLimit,
      usedOvers: initialUsed,
      prevBowler: null,
      rule,
    })
  ) {
    const maxTotalCap =
      uniqueBowlers.length * rule.baseQuota + Math.min(uniqueBowlers.length, rule.highQuotaBowlerLimit);
    const reason = !deathFeasible
      ? `Infeasible death-over constraint: ${deathSet?.size ?? 0} death-eligible bowler(s) cannot legally bowl ${deathOversCount} consecutive-free death overs (max ${rule.maxQuota} ov/bowler).`
      : `Infeasible ${oversLimit}-over ${format} allocation: ${uniqueBowlers.length} bowler(s) can legally bowl at most ${maxTotalCap} overs under ICC quotas (need ${oversLimit}). Add more bowlers or reduce oversLimit.`;
    return {
      format,
      oversLimit,
      maxOversPerBowler: rule.maxQuota,
      baseOversPerBowler: rule.baseQuota,
      highQuotaBowlerLimit: rule.highQuotaBowlerLimit,
      isLimitedOversQuota: true,
      infeasible: true,
      ruleValid: false,
      ruleViolations: [reason],
      allocation: [],
      bowlerSummaries: makeSummaries(initialUsed),
      vulnerableOvers: [],
      paceOvers: 0,
      spinOvers: 0,
      unknownStyleOvers: 0,
      dataLimitations: [...dataLimitations, reason],
      recommendations: [
        {
          id: `bowl-infeasible-${format}-${oversLimit}`,
          category: "bowling",
          recommendation: `Cannot build valid ${oversLimit}-over ${format} schedule with current constraints.`,
          evidence: reason,
          sampleSize: `${uniqueBowlers.length} bowlers evaluated`,
          format,
          assumptions: [`ICC quota: max ${rule.maxQuota} ov/bowler, zero consecutive overs.`],
          confidence: "Insufficient Evidence",
          confidenceScore: 0,
          limitations: dataLimitations,
          kind: "tactical_recommendation",
        },
      ],
    };
  }

  const usedOvers = new Map<string, number>();
  const allocation: BowlerAllocationSlot[] = [];

  for (let ov = 1; ov <= oversLimit; ov++) {
    const phase = phaseFor(ov);
    const prevBowler = allocation.length > 0 ? allocation[allocation.length - 1].bowler : null;
    const alreadyHigh = uniqueBowlers.filter((b) => (usedOvers.get(b) || 0) > rule.baseQuota).length;
    const highSlotsLeft = rule.highQuotaBowlerLimit - alreadyHigh;

    const candidates = uniqueBowlers.filter((b) => {
      if (b === prevBowler) return false;
      if (phase === "death" && deathSet && !deathSet.has(b)) return false;
      const used = usedOvers.get(b) || 0;
      if (rule.highQuotaBowlerLimit === 0) return used < rule.maxQuota;
      if (used < rule.baseQuota) return true;
      return used === rule.baseQuota && highSlotsLeft > 0;
    });

    // Exact lookahead filter: keep ONLY picks that leave remaining overs mathematically completable!
    const feasibleCandidates = candidates.filter((b) => {
      const nextUsed = new Map(usedOvers);
      nextUsed.set(b, (nextUsed.get(b) || 0) + 1);
      const ok = canCompleteLoiSchedule({
        bowlers: uniqueBowlers,
        remTotal: oversLimit - ov,
        usedOvers: nextUsed,
        prevBowler: b,
        rule,
      });
      if (!ok || !deathSet) return ok;
      // If death-only subset exists, also verify death window remains completable
      const remDeath = Math.max(0, oversLimit - Math.max(ov, bounds.midEnd));
      if (remDeath <= 0) return true;
      return canCompleteLoiSchedule({
        bowlers: Array.from(deathSet),
        remTotal: remDeath,
        usedOvers: nextUsed,
        prevBowler: ov >= bounds.midEnd ? b : null,
        rule,
      });
    });

    if (feasibleCandidates.length === 0) {
      // Should be unreachable when unconstrained, or reached only by strict death-only interaction
      const msg = `No mathematically valid full ${oversLimit}-over schedule found under the selected death-over constraints at over ${ov}.`;
      return {
        format,
        oversLimit,
        maxOversPerBowler: rule.maxQuota,
        baseOversPerBowler: rule.baseQuota,
        highQuotaBowlerLimit: rule.highQuotaBowlerLimit,
        isLimitedOversQuota: true,
        infeasible: true,
        ruleValid: false,
        ruleViolations: [msg],
        allocation: [],
        bowlerSummaries: makeSummaries(new Map()),
        vulnerableOvers: [],
        paceOvers: 0,
        spinOvers: 0,
        unknownStyleOvers: 0,
        dataLimitations: [...dataLimitations, msg],
        recommendations: [
          {
            id: `bowl-infeasible-${format}-${oversLimit}`,
            category: "bowling",
            recommendation: `Constraint conflict prevented a valid ${oversLimit}-over ${format} plan.`,
            evidence: msg,
            sampleSize: `${uniqueBowlers.length} bowlers evaluated`,
            format,
            assumptions: [`ICC quota: max ${rule.maxQuota} ov/bowler, zero consecutive overs.`],
            confidence: "Insufficient Evidence",
            confidenceScore: 0,
            limitations: dataLimitations,
            kind: "tactical_recommendation",
          },
        ],
      };
    }

    const scored = feasibleCandidates.map((b) => {
      const pm = phaseStatsByBowler.get(b)![phase];
      const par = cfg.parPhaseEcon[phase];
      const econ = pm.balls >= cfg.minBowlerPhaseBalls && pm.economy !== null ? pm.economy : par * 1.06;
      const dotP = pm.balls >= cfg.minBowlerPhaseBalls && pm.dotPct !== null ? pm.dotPct : cfg.parDotPct * 0.92;
      const wktOv = pm.balls >= cfg.minBowlerPhaseBalls && pm.wktsPerOver !== null ? pm.wktsPerOver : 0.25;
      const remShare = (rule.maxQuota - (usedOvers.get(b) || 0)) / rule.maxQuota;
      const score = (par - econ) * 1.8 + (dotP - cfg.parDotPct) * 0.08 + wktOv * 2.2 + remShare * 1.6;
      return { b, pm, score };
    });

    scored.sort((a, b) => b.score - a.score || a.b.localeCompare(b.b));
    const pick = scored[0];
    usedOvers.set(pick.b, (usedOvers.get(pick.b) || 0) + 1);

    const conf = classifyStrategyConfidence({
      sampleCount: pick.pm.balls,
      highThreshold: cfg.minBowlerPhaseBalls * 3,
      moderateThreshold: Math.round(cfg.minBowlerPhaseBalls * 1.5),
      minThreshold: cfg.minBowlerPhaseBalls,
    });

    allocation.push({
      overNumber: ov,
      phase,
      bowler: pick.b,
      style: getStyle(pick.b),
      phaseEcon: pick.pm.economy,
      phaseDotPct: pick.pm.dotPct,
      phaseWktsPerOver: pick.pm.wktsPerOver,
      phaseBalls: pick.pm.balls,
      reason:
        pick.pm.balls >= cfg.minBowlerPhaseBalls
          ? `Phase econ ${pick.pm.economy ?? "—"}, dot% ${pick.pm.dotPct ?? "—"}%, ${pick.pm.wktsPerOver ?? "—"} wkt/ov (${pick.pm.balls}b).`
          : `Low ${phase} sample (${pick.pm.balls}b < ${cfg.minBowlerPhaseBalls}b min) — assigned by ICC quota & non-consecutive rule.`,
      confidence: conf.level,
    });
  }

  const check = validateLoiAllocation({ format, oversLimit, allocation });
  let paceOvers = 0, spinOvers = 0, unknownStyleOvers = 0;
  for (const s of allocation) {
    if (s.style === "pace") paceOvers += 1;
    else if (s.style === "spin") spinOvers += 1;
    else unknownStyleOvers += 1;
  }

  const vulnerableOvers = allocation
    .filter((s) => {
      const par = cfg.parPhaseEcon[s.phase];
      return s.phaseBalls < cfg.minBowlerPhaseBalls || (s.phaseEcon !== null && s.phaseEcon > par * 1.15);
    })
    .map((s) => ({
      overNumber: s.overNumber,
      phase: s.phase,
      bowler: s.bowler,
      reason:
        s.phaseBalls < cfg.minBowlerPhaseBalls
          ? `Thin ${s.phase} experience (${s.phaseBalls} balls).`
          : `${s.phase} econ (${s.phaseEcon}) runs above ${format} par (${cfg.parPhaseEcon[s.phase]}).`,
    }));

  const quotaDesc =
    rule.highQuotaBowlerLimit > 0
      ? `max ${rule.highQuotaBowlerLimit} bowler(s) × ${rule.maxQuota} ov, rest × ${rule.baseQuota} ov`
      : `max ${rule.maxQuota} ov/bowler`;

  return {
    format,
    oversLimit,
    maxOversPerBowler: rule.maxQuota,
    baseOversPerBowler: rule.baseQuota,
    highQuotaBowlerLimit: rule.highQuotaBowlerLimit,
    isLimitedOversQuota: true,
    infeasible: false,
    ruleValid: check.valid,
    ruleViolations: check.violations,
    allocation,
    bowlerSummaries: makeSummaries(usedOvers),
    vulnerableOvers,
    paceOvers,
    spinOvers,
    unknownStyleOvers,
    dataLimitations,
    recommendations: [
      {
        id: `bowl-alloc-${format}-${oversLimit}`,
        category: "bowling",
        recommendation: check.valid
          ? `Compliant ${oversLimit}-over ${format} plan (${quotaDesc}, zero consecutive overs).`
          : `Allocation needs adjustment: ${check.violations[0]}`,
        evidence: `Style split: ${paceOvers} pace ov, ${spinOvers} spin ov, ${unknownStyleOvers} unknown-style ov; ${vulnerableOvers.length} flagged vulnerable over(s).`,
        sampleSize: `${uniqueBowlers.length} bowlers evaluated`,
        format,
        assumptions: [`ICC quotas enforced: ${quotaDesc} for ${oversLimit}-over innings.`],
        confidence: uniqueBowlers.length >= 5 && vulnerableOvers.length <= 3 ? "Moderate" : "Low",
        confidenceScore: Math.max(25, Math.min(82, 80 - vulnerableOvers.length * 6)),
        limitations: dataLimitations,
        kind: "tactical_recommendation",
      },
    ],
  };
}
