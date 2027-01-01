import {
  BattingOrderResult,
  BowlingAllocationResult,
  DataScopeMeta,
  EvidenceRecommendation,
  GenderScope,
  StratConfidenceLevel,
  StratFormat,
  TacticalReportResult,
  TeamCompositionResult,
} from "./types";

export function buildTacticalReport(params: {
  team: string;
  opposition: string | null;
  format: StratFormat;
  genderScope?: GenderScope;
  venue: string | null;
  composition: TeamCompositionResult;
  battingOrder: BattingOrderResult;
  bowlingAllocation: BowlingAllocationResult;
  topMatchups: EvidenceRecommendation[];
  dataScope?: DataScopeMeta;
}): TacticalReportResult {
  const { team, opposition, format, genderScope = "all", venue, composition, battingOrder, bowlingAllocation, topMatchups, dataScope } = params;

  const strengths: EvidenceRecommendation[] = [];
  const weaknesses: EvidenceRecommendation[] = [];

  // Evidence-strength confidence strictly tracks sample size (never inflated by composite score alone!)
  const hasMinSquad = composition.squadCount >= 8;
  const squadConf: StratConfidenceLevel =
    composition.squadCount >= 14 ? "Moderate" : hasMinSquad ? "Low" : "Insufficient Evidence";
  const squadConfScore = Math.min(80, Math.round((composition.squadCount / 18) * 78));

  if (!hasMinSquad) {
    weaknesses.push({
      id: "wk-insuff-data",
      category: "general",
      recommendation: "Insufficient historical evidence for reliable team strength/weakness conclusions.",
      evidence: `Only ${composition.squadCount} indexed ${format} player(s) available for ${team} (${genderScope}).`,
      sampleSize: `${composition.squadCount} squad players`,
      format,
      assumptions: ["Minimum 8 eligible squad players required for composition claims."],
      confidence: "Insufficient Evidence",
      confidenceScore: squadConfScore,
      limitations: composition.dataLimitations,
      kind: "historical_evidence",
    });
  } else {
    if (composition.scores.battingDepthScore >= 70) {
      strengths.push({
        id: "str-bat-depth",
        category: "composition",
        recommendation: `Strong heuristic ${format} batting depth (${composition.scores.battingDepthScore}/100).`,
        evidence: `Top order ${composition.scores.topOrderScore}/100, middle ${composition.scores.middleOrderScore}/100, finishing ${composition.scores.finishingScore}/100.`,
        sampleSize: `${composition.suggestedXI.length} XI players (${composition.squadCount} squad)`,
        format,
        assumptions: ["Derived from indexed batting volume and strike-rate benchmarks (heuristic score)."],
        confidence: squadConf,
        confidenceScore: squadConfScore,
        limitations: composition.dataLimitations,
        kind: "historical_evidence",
      });
    } else {
      weaknesses.push({
        id: "wk-bat-depth",
        category: "composition",
        recommendation: `Batting depth vulnerability (${composition.scores.battingDepthScore}/100).`,
        evidence: `Finishing ${composition.scores.finishingScore}/100 and middle order ${composition.scores.middleOrderScore}/100 show thinner historical support.`,
        sampleSize: `${composition.suggestedXI.length} XI players (${composition.squadCount} squad)`,
        format,
        assumptions: ["Includes only indexed players for this team, format & gender scope."],
        confidence: squadConf,
        confidenceScore: Math.max(25, squadConfScore - 10),
        limitations: composition.dataLimitations,
        kind: "historical_evidence",
      });
    }

    if (composition.scores.bowlingCoverageScore >= 75) {
      // Never mark High solely because unknownStyleCount === 0!
      const bowlConf: StratConfidenceLevel =
        composition.squadCount >= 16 && composition.scores.unknownStyleCount === 0 && !bowlingAllocation.infeasible
          ? "Moderate"
          : squadConf;
      strengths.push({
        id: "str-bowl-cov",
        category: "bowling",
        recommendation: `Solid heuristic ${format} bowling coverage (${composition.scores.bowlingCoverageScore}/100).`,
        evidence: `${composition.scores.paceCount} pace, ${composition.scores.spinCount} spin, ${composition.scores.unknownStyleCount} unknown-style options.`,
        sampleSize: `${composition.squadCount} squad players`,
        format,
        assumptions: ["Pace/spin labels come strictly from verified style metadata."],
        confidence: bowlConf,
        confidenceScore: Math.min(72, squadConfScore),
        limitations: bowlingAllocation.dataLimitations,
        kind: "historical_evidence",
      });
    } else {
      weaknesses.push({
        id: "wk-bowl-cov",
        category: "bowling",
        recommendation: `Limited bowling depth (${composition.scores.bowlingCoverageScore}/100).`,
        evidence: bowlingAllocation.infeasible
          ? bowlingAllocation.ruleViolations[0] || "Insufficient bowlers for legal allocation."
          : bowlingAllocation.vulnerableOvers.length > 0
          ? `${bowlingAllocation.vulnerableOvers.length} potentially vulnerable over(s) flagged.`
          : "Fewer than 5 verified regular bowlers available.",
        sampleSize: `${composition.squadCount} squad players`,
        format,
        assumptions: ["Does not account for unindexed part-time options."],
        confidence: squadConf,
        confidenceScore: Math.max(25, squadConfScore - 12),
        limitations: bowlingAllocation.dataLimitations,
        kind: "historical_evidence",
      });
    }
  }

  const vulnerabilities: string[] = [
    ...composition.roleGapWarnings,
    ...bowlingAllocation.ruleViolations,
    ...bowlingAllocation.vulnerableOvers.slice(0, 4).map((v) => `Over ${v.overNumber} (${v.phase}) — ${v.bowler}: ${v.reason}`),
  ];

  const alternatives: string[] = [
    composition.alternativeXI.length > 0
      ? `Alternative XI swaps up to 3 lower-order/squad slots (${composition.alternativeXI.slice(0, 11).map((p) => p.player).join(", ")}).`
      : "Alternative XI requires eligible indexed squad players.",
    battingOrder.alternativeOrder.length >= 5
      ? `Alternative batting order flexes #4/#5 (${battingOrder.alternativeOrder[3]?.player} ↔ ${battingOrder.alternativeOrder[4]?.player}).`
      : "Alternative batting order requires at least 5 players.",
  ];

  const overallConfidence: StratConfidenceLevel =
    composition.squadCount >= 14 && battingOrder.sampleWarnings.length === 0 && !bowlingAllocation.infeasible
      ? "Moderate"
      : composition.squadCount >= 8
      ? "Low"
      : "Insufficient Evidence";

  return {
    team,
    opposition,
    format,
    genderScope,
    venue,
    generatedAt: new Date().toISOString(),
    overallConfidence,
    dataCoverageSummary: `${composition.squadCount} indexed ${format} (${genderScope}) players for ${team}${opposition ? ` vs ${opposition}` : ""}${venue ? ` at ${venue}` : ""}${dataScope?.isTruncated ? ` · Capped at newest ${dataScope.matchesLoaded}/${dataScope.totalMatchingMatches} matches (${dataScope.dateFrom || "—"} → ${dataScope.dateTo || "—"})` : ""}.`,
    dataScope,
    strengths,
    weaknesses,
    battingStrategy: battingOrder.recommendations,
    bowlingStrategy: bowlingAllocation.recommendations,
    matchupInsights: topMatchups,
    playingXISummary: composition.suggestedXI.map(
      (p, i) => `${i + 1}. ${p.player} (${p.primaryRole}, style: ${p.bowlingStyle})`
    ),
    vulnerabilities,
    alternatives,
    limitations: Array.from(new Set([
      ...composition.dataLimitations,
      ...battingOrder.dataLimitations,
      ...bowlingAllocation.dataLimitations,
      "Left/right handedness and wicketkeeper tags are unavailable in the indexed database — never fabricated.",
    ])),
  };
}
