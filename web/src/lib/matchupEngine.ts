export type BowlingStyleLabel = "pace" | "spin" | "unclassified";
export type SampleReliability = "high" | "moderate" | "small";
export type MatchupEdge = "batter" | "bowler" | "balanced" | "insufficient";

export interface EnrichedMatchupRow {
  batter: string;
  bowler: string;
  format: string;
  style: BowlingStyleLabel;
  runs: number;
  balls: number;
  dots: number;
  fours: number;
  sixes: number;
  dismissals: number;
  average: number | null;
  strikeRate: number | null;
  bpd: number | null;
  bpb: number | null;
  dotPct: number | null;
  boundaryPct: number | null;
  sampleTier: SampleReliability;
  edge: MatchupEdge;
  dominanceScore: number; // 0 (bowler dominant) .. 50 (even) .. 100 (batter dominant)
}

export interface StyleSplitRow {
  style: BowlingStyleLabel;
  bowlers: number;
  runs: number;
  balls: number;
  dots: number;
  fours: number;
  sixes: number;
  dismissals: number;
  ballSharePct: number;
  average: number | null;
  strikeRate: number | null;
  bpd: number | null;
  bpb: number | null;
  dotPct: number | null;
  boundaryPct: number | null;
}

export interface SituationBucket {
  label: string;
  innings: number;
  runs: number;
  balls: number;
  dots: number;
  fours: number;
  sixes: number;
  dismissals: number;
  average: number | null;
  strikeRate: number | null;
  dotPct: number | null;
  boundaryPct: number | null;
}

function clamp(v: number, lo = 0, hi = 100): number {
  if (!Number.isFinite(v)) return 50;
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

export function formatParSr(format: string): number {
  if (format === "TEST") return 55;
  if (format === "ODI") return 92;
  return 135;
}

export function formatParBpd(format: string): number {
  if (format === "TEST") return 52;
  if (format === "ODI") return 38;
  return 22;
}

export function formatParDotPct(format: string): number {
  if (format === "TEST") return 72;
  if (format === "ODI") return 52;
  return 36;
}

export function classifySample(balls: number): SampleReliability {
  if (balls >= 36) return "high";
  if (balls >= 18) return "moderate";
  return "small";
}

export function enrichMatchupRow(raw: {
  batter: string;
  bowler: string;
  format: string;
  style: BowlingStyleLabel;
  runs: number;
  balls: number;
  dots: number;
  fours: number;
  sixes: number;
  dismissals: number;
}): EnrichedMatchupRow {
  const { runs, balls, dots, fours, sixes, dismissals, format } = raw;
  const bnds = fours + sixes;
  const average = dismissals > 0 ? Number((runs / dismissals).toFixed(1)) : null;
  const strikeRate = balls > 0 ? Number(((runs / balls) * 100).toFixed(1)) : null;
  const bpd = dismissals > 0 ? Number((balls / dismissals).toFixed(1)) : null;
  const bpb = bnds > 0 ? Number((balls / bnds).toFixed(1)) : null;
  const dotPct = balls > 0 ? Number(((dots / balls) * 100).toFixed(1)) : null;
  const boundaryPct = balls > 0 ? Number(((bnds / balls) * 100).toFixed(1)) : null;
  const sampleTier = classifySample(balls);

  // Calculate balanced dominance index (50 = neutral, >60 batter edge, <40 bowler edge)
  const parSr = formatParSr(format);
  const parBpd = formatParBpd(format);
  const parDot = formatParDotPct(format);

  const srDelta = strikeRate !== null ? ((strikeRate - parSr) / parSr) * 32 : 0;
  const dotDelta = dotPct !== null ? ((parDot - dotPct) / parDot) * 20 : 0;
  const wicketPenalty =
    dismissals > 0 && bpd !== null
      ? Math.max(-32, Math.min(18, ((bpd - parBpd) / parBpd) * 24))
      : Math.min(12, Math.max(0, (balls / 36) * 12));

  const dominanceScore = clamp(50 + srDelta + dotDelta + wicketPenalty);

  let edge: MatchupEdge = "balanced";
  if (balls < 12) edge = "insufficient";
  else if (dominanceScore >= 60) edge = "batter";
  else if (dominanceScore <= 40) edge = "bowler";

  return {
    ...raw,
    average,
    strikeRate,
    bpd,
    bpb,
    dotPct,
    boundaryPct,
    sampleTier,
    edge,
    dominanceScore,
  };
}

export function buildMatchupSummary(
  batter: string,
  format: string,
  rows: EnrichedMatchupRow[],
  styleSplits: StyleSplitRow[],
  collapse: SituationBucket | null,
  normal: SituationBucket | null
): { headline: string; findings: string[]; plan: string[] } {
  const findings: string[] = [];
  const plan: string[] = [];

  const pace = styleSplits.find((s) => s.style === "pace");
  const spin = styleSplits.find((s) => s.style === "spin");
  const unclassified = styleSplits.find((s) => s.style === "unclassified");

  if (pace && spin && pace.balls >= 18 && spin.balls >= 18) {
    const srDiff = Number(((pace.strikeRate ?? 0) - (spin.strikeRate ?? 0)).toFixed(1));
    if (Math.abs(srDiff) >= 12) {
      const faster = srDiff > 0 ? "pace" : "spin";
      const slower = srDiff > 0 ? "spin" : "pace";
      findings.push(
        `${batter} scores faster vs ${faster} (${srDiff > 0 ? pace.strikeRate : spin.strikeRate} SR) than ${slower} (${srDiff > 0 ? spin.strikeRate : pace.strikeRate} SR) in ${format} — a ${Math.abs(srDiff)} SR gap.`
      );
      plan.push(
        `Prioritize ${slower} overs to contain ${batter}'s scoring tempo in ${format}.`
      );
    } else {
      findings.push(
        `Balanced tempo across classified styles: ${pace.strikeRate ?? "—"} SR vs pace and ${spin.strikeRate ?? "—"} SR vs spin.`
      );
    }
    if (pace.bpd !== null && spin.bpd !== null) {
      const moreThreat = pace.bpd < spin.bpd ? pace : spin;
      findings.push(
        `${moreThreat.style === "pace" ? "Pace" : "Spin"} strikes more frequently (${moreThreat.bpd} BPD, ${moreThreat.dismissals} dismissals).`
      );
    }
  } else {
    findings.push(
      `Classified pace/spin sample is limited in ${format}; evaluate individual bowler matchups directly.`
    );
  }

  if (unclassified && unclassified.ballSharePct >= 25) {
    findings.push(
      `${unclassified.ballSharePct}% of balls faced are against bowlers whose pace/spin style is currently unclassified (kept as Unknown rather than guessed).`
    );
  }

  const nemesis = [...rows]
    .filter((r) => r.balls >= 12)
    .sort((a, b) => a.dominanceScore - b.dominanceScore || b.dismissals - a.dismissals)[0];
  if (nemesis && nemesis.edge === "bowler") {
    findings.push(
      `Toughest matchup: ${nemesis.bowler} (${nemesis.dismissals} outs in ${nemesis.balls}b, ${nemesis.strikeRate} SR, ${nemesis.dotPct}% dots).`
    );
    plan.push(`Hold ${nemesis.bowler} for ${batter}'s entry or pressure window.`);
  }

  const target = [...rows]
    .filter((r) => r.balls >= 12)
    .sort((a, b) => b.dominanceScore - a.dominanceScore)[0];
  if (target && target.edge === "batter") {
    findings.push(
      `Most favorable matchup: ${target.bowler} (${target.runs} runs off ${target.balls}b, ${target.strikeRate} SR, ${target.dismissals} outs).`
    );
  }

  if (collapse && normal && collapse.balls >= 12 && normal.balls >= 12) {
    const diff = Number(((collapse.strikeRate ?? 0) - (normal.strikeRate ?? 0)).toFixed(1));
    if (diff <= -12) {
      findings.push(
        `Drops tempo after collapses (${collapse.strikeRate} SR vs ${normal.strikeRate} SR in normal entries).`
      );
      plan.push(`Press aggressively with attacking fields if walking in after 2 quick wickets.`);
    } else if (diff >= 12) {
      findings.push(
        `Counter-attacks after collapses (${collapse.strikeRate} SR vs ${normal.strikeRate} SR normally).`
      );
    } else {
      findings.push(
        `Maintains steady tempo after collapses (${collapse.strikeRate} SR vs ${normal.strikeRate} SR normally).`
      );
    }
  }

  if (plan.length === 0) {
    plan.push(`Pair bowling matchups with venue pace/spin bias before finalizing match-day plans.`);
  }

  const headline =
    nemesis && nemesis.edge === "bowler"
      ? `${batter} (${format}): Key threat ${nemesis.bowler}`
      : `${batter} (${format}) Matchup Intelligence`;

  return { headline, findings, plan };
}
