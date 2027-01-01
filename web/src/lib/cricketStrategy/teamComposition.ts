import { FORMAT_CONFIG } from "./historicalBenchmarks";
import {
  DataScopeMeta,
  EvidenceRecommendation,
  GenderScope,
  PlayerRoleProfile,
  StratFormat,
  TeamCompositionResult,
} from "./types";

function isRegularBowler(p: PlayerRoleProfile, format: StratFormat): boolean {
  return p.bowlSpells >= 3 && p.bowlBalls >= (format === "TEST" ? 60 : 36);
}

function scoreBatterValue(p: PlayerRoleProfile, format: StratFormat): number {
  if (p.batInnings <= 0 || p.batBalls <= 0) return 0;
  const cfg = FORMAT_CONFIG[format];
  const parAvg = format === "TEST" ? 34 : format === "ODI" ? 32 : 24;
  // Mild empirical-Bayes shrinkage (k = 6 inns) prevents tiny-sample spikes from burying established regulars
  const k = 6;
  const n = p.batInnings;
  const srNorm =
    p.batSr !== null ? Math.min(1.4, ((n * p.batSr + k * cfg.parSr) / (n + k)) / cfg.parSr) : 0;
  const avgNorm =
    p.batAvg !== null ? Math.min(1.5, ((n * p.batAvg + k * parAvg) / (n + k)) / (format === "TEST" ? 38 : 30)) : 0.25;
  const volNorm = Math.min(1, p.batInnings / (format === "TEST" ? 12 : 12));
  return (0.42 * srNorm + 0.36 * avgNorm + 0.22 * volNorm) * 100;
}

function scoreBowlerValue(p: PlayerRoleProfile, format: StratFormat): number {
  if (p.bowlSpells <= 0 || p.bowlBalls <= 0) return 0;
  const cfg = FORMAT_CONFIG[format];
  const parWps = format === "TEST" ? 1.8 : format === "ODI" ? 1.25 : 1.0;
  // Mild empirical-Bayes shrinkage (k = 8 spells) prevents 3-4 spell debutants (e.g. 4.0 wkts/spell)
  // from outranking established 100+ spell regulars purely on small-sample variance.
  const k = 8;
  const n = p.bowlSpells;
  const shrunkEcon =
    p.bowlEcon !== null ? (n * p.bowlEcon + k * cfg.parEcon) / (n + k) : null;
  const shrunkWps =
    p.wktsPerSpell !== null ? (n * p.wktsPerSpell + k * parWps) / (n + k) : null;
  const econNorm = shrunkEcon !== null ? Math.max(0.3, Math.min(1.4, cfg.parEcon / Math.max(1, shrunkEcon))) : 0;
  const wktNorm = shrunkWps !== null ? Math.min(1.5, shrunkWps / (format === "TEST" ? 2.5 : 1.3)) : 0;
  const volNorm = Math.min(1, p.bowlSpells / (format === "TEST" ? 16 : 12));
  return (0.38 * econNorm + 0.37 * wktNorm + 0.25 * volNorm) * 100;
}

function evaluateXI(xi: PlayerRoleProfile[], format: StratFormat) {
  const cfg = FORMAT_CONFIG[format];
  const bats = xi.filter((p) => p.batInnings >= 2 && p.batBalls > 0);
  const bowlers = xi.filter((p) => isRegularBowler(p, format));
  const paceCount = bowlers.filter((p) => p.bowlingStyle === "pace").length;
  const spinCount = bowlers.filter((p) => p.bowlingStyle === "spin").length;
  const unknownStyleCount = bowlers.filter((p) => p.bowlingStyle === "unknown").length;
  const allRounderCount = xi.filter(
    (p) => p.primaryRole === "batting-all-rounder" || p.primaryRole === "bowling-all-rounder"
  ).length;

  const openers = xi.filter((p) => p.typicalEntryRole === "opener" || p.primaryRole === "opener");
  const middle = xi.filter((p) => p.typicalEntryRole === "middle-order" || p.primaryRole === "middle-order");
  const finishers = xi.filter(
    (p) =>
      p.typicalEntryRole === "finisher" ||
      p.primaryRole === "finisher" ||
      (p.deathBalls >= 24 && p.deathSr !== null && p.deathSr >= cfg.parPhaseSr.death * 0.9)
  );

  // Missing batSr contributes 0 (never substitutes cfg.parSr!)
  const openerSrBonus = openers.reduce(
    (s, p) => s + (p.batSr !== null ? (p.batSr / cfg.parSr) * 8 : 0),
    0
  );
  const topOrderScore = Math.min(
    100,
    Math.round(openers.length >= 2 ? 78 + Math.min(22, openerSrBonus) : 40 + openers.length * 18)
  );
  const middleOrderScore = Math.min(100, Math.round(middle.length >= 2 ? 72 + Math.min(28, middle.length * 8) : 35 + middle.length * 16));
  const finishingScore = Math.min(100, Math.round(finishers.length >= 1 ? 65 + Math.min(35, finishers.length * 14) : 30));
  const battingDepthScore = Math.min(100, Math.round((bats.filter((p) => (p.batAvg !== null && p.batAvg >= 18) || p.batBalls >= 60).length / 8) * 100));
  const bowlingCoverageScore = Math.min(100, Math.round((Math.min(6, bowlers.length) / 5) * 85 + (paceCount >= 1 && spinCount >= 1 ? 15 : 0)));

  // Heuristic composite (NOT a statistically validated team-strength rating!)
  const balanceScore = Math.round(
    0.25 * battingDepthScore +
      0.2 * topOrderScore +
      0.15 * middleOrderScore +
      0.15 * finishingScore +
      0.25 * bowlingCoverageScore
  );

  return {
    balanceScore,
    battingDepthScore,
    topOrderScore,
    middleOrderScore,
    finishingScore,
    bowlingCoverageScore,
    paceCount,
    spinCount,
    unknownStyleCount,
    allRounderCount,
    handednessStatus: "unavailable" as const,
    wicketkeeperStatus: "unknown" as const,
    isHeuristic: true as const,
  };
}

export function analyzeTeamComposition(params: {
  team: string;
  format: StratFormat;
  genderScope?: GenderScope;
  opposition: string | null;
  venue: string | null;
  periodLabel: string;
  profiles: PlayerRoleProfile[];
  customPlayers?: string[] | null;
  dataScope?: DataScopeMeta;
}): TeamCompositionResult {
  const { team, format, genderScope = "all", opposition, venue, periodLabel, profiles, customPlayers, dataScope } = params;
  const eligible = profiles.filter((p) => p.batInnings >= 2 || p.bowlSpells >= 2);

  // Build evidence-based Suggested XI:
  // core bowling attack (up to 4) + all-rounders (up to 2) + strongest batting (fill to 11)
  const rankedBat = [...eligible].sort((a, b) => scoreBatterValue(b, format) - scoreBatterValue(a, format));
  const rankedBowl = [...eligible]
    .filter((p) => isRegularBowler(p, format))
    .sort((a, b) => scoreBowlerValue(b, format) - scoreBowlerValue(a, format));
  const rankedAR = [...eligible]
    .filter((p) => p.primaryRole === "batting-all-rounder" || p.primaryRole === "bowling-all-rounder")
    .sort((a, b) => scoreBatterValue(b, format) + scoreBowlerValue(b, format) - (scoreBatterValue(a, format) + scoreBowlerValue(a, format)));

  const suggested: PlayerRoleProfile[] = [];
  const used = new Set<string>();
  const add = (p: PlayerRoleProfile | undefined) => {
    if (!p || used.has(p.player) || suggested.length >= 11) return;
    used.add(p.player);
    suggested.push(p);
  };

  rankedBowl.slice(0, 4).forEach(add);
  rankedAR.slice(0, 2).forEach(add);
  rankedBat.forEach(add);
  rankedBowl.forEach(add);
  eligible.forEach(add);

  // Alternative XI: swap bottom 3 slots with next-best unused eligible players
  const alt: PlayerRoleProfile[] = [];
  const usedAlt = new Set<string>();
  const addAlt = (p: PlayerRoleProfile | undefined) => {
    if (!p || usedAlt.has(p.player) || alt.length >= 11) return;
    usedAlt.add(p.player);
    alt.push(p);
  };
  suggested.slice(0, Math.min(8, suggested.length)).forEach(addAlt);
  // Prioritize players NOT already in Suggested XI before falling back to suggested slots 9-11
  eligible.filter((p) => !used.has(p.player)).forEach(addAlt);
  suggested.forEach(addAlt);

  const uniqueCustom = customPlayers ? Array.from(new Set(customPlayers)) : null;
  const customXIComparison =
    uniqueCustom && uniqueCustom.length > 0
      ? uniqueCustom
          .map((name) => profiles.find((p) => p.player === name))
          .filter((x): x is PlayerRoleProfile => Boolean(x))
      : null;

  const evalTarget = customXIComparison && customXIComparison.length >= 5 ? customXIComparison : suggested;
  const scores = evaluateXI(evalTarget, format);

  const roleGapWarnings: string[] = [];
  if (evalTarget.length < 11) {
    roleGapWarnings.push(`Only ${evalTarget.length} eligible indexed players available for ${team} (${genderScope}) in ${format}.`);
  }
  const bowlingOpts = evalTarget.filter((p) => isRegularBowler(p, format)).length;
  if (bowlingOpts < (format === "TEST" ? 4 : 5)) {
    roleGapWarnings.push(`Thin bowling coverage (${bowlingOpts} regular bowlers — ${format === "TEST" ? "4+" : "5+"} recommended).`);
  }
  if (scores.unknownStyleCount > 0) {
    roleGapWarnings.push(`${scores.unknownStyleCount} bowler(s) lack verified pace/spin style metadata (labeled unknown, never guessed).`);
  }
  if (scores.allRounderCount === 0) {
    roleGapWarnings.push("No dual-volume all-rounders identified in this XI under current format thresholds.");
  }
  if (dataScope?.isTruncated) {
    roleGapWarnings.push(
      `Historical scope capped at newest ${dataScope.matchesLoaded}/${dataScope.totalMatchingMatches} matching matches (${dataScope.dateFrom || "—"} → ${dataScope.dateTo || "—"}).`
    );
  }
  roleGapWarnings.push("Wicketkeeper availability is unknown (not explicitly tagged in match records).");
  roleGapWarnings.push("Left/right-handed batting combination analysis is unavailable (handedness not stored).");

  const dataLimitations: string[] = [
    "Suggested XI is strictly an evidence-based historical reference — NOT the official, current, or predicted playing XI.",
    "Player roles are inferred solely from observed batting/bowling volume and entry-over history.",
    "Composite Balance Score is a documented heuristic (not statistically validated against win probability).",
    opposition ? `Opposition filter (${opposition}) narrows sample size; verify low-sample players.` : "Includes all indexed oppositions within the selected period and gender scope.",
  ];
  if (dataScope?.note) dataLimitations.push(dataScope.note);

  const recommendations: EvidenceRecommendation[] = [
    {
      id: `comp-balance-${team}-${format}-${genderScope}`,
      category: "composition",
      recommendation:
        eligible.length < 5
          ? `Insufficient historical evidence to assess ${team} ${format} XI balance (${eligible.length} eligible players).`
          : scores.bowlingCoverageScore >= 80 && scores.battingDepthScore >= 75
          ? `Balanced heuristic ${format} XI structure identified (${scores.balanceScore}/100).`
          : `Address role gaps before finalizing the ${format} XI (heuristic balance ${scores.balanceScore}/100).`,
      evidence: `${bowlingOpts} regular bowling option(s) (${scores.paceCount} pace, ${scores.spinCount} spin, ${scores.unknownStyleCount} unknown), ${scores.allRounderCount} all-rounder(s), top-order ${scores.topOrderScore}/100, finishing ${scores.finishingScore}/100.`,
      sampleSize: `${eligible.length} indexed squad players (${genderScope})`,
      format,
      assumptions: ["Heuristic composite weighting: 25% batting depth, 25% bowling coverage, 20% top order, 15% middle order, 15% finishing."],
      confidence: eligible.length >= 14 ? "Moderate" : eligible.length >= 8 ? "Low" : "Insufficient Evidence",
      confidenceScore: Math.min(82, Math.round((eligible.length / 18) * 80)),
      limitations: dataLimitations,
      kind: "tactical_recommendation",
    },
  ];

  return {
    team,
    format,
    genderScope,
    opposition,
    venue,
    periodLabel,
    squadCount: eligible.length,
    suggestedXI: suggested,
    alternativeXI: alt,
    customXIComparison,
    scores,
    scoreMethodology: "Heuristic composite (NOT statistically validated): 25% Batting Depth + 25% Bowling Coverage + 20% Top Order + 15% Middle Order + 15% Finishing.",
    dataScope,
    roleGapWarnings,
    dataLimitations,
    recommendations,
  };
}
