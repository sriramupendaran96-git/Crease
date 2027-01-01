import { enrichMatchupRow } from "@/lib/matchupEngine";
import { classifyStrategyConfidence, safeDiv, strikeRateCI95 } from "./confidenceEngine";
import { FORMAT_CONFIG } from "./historicalBenchmarks";
import {
  EvidenceRecommendation,
  StratBowlerOverRow,
  StratFormat,
  StratMatchupRow,
  StratPlayerInningRow,
  StrategyMatchupResult,
} from "./types";

export function analyzeBatterBowlerMatchup(params: {
  batter: string;
  bowler: string;
  format: StratFormat;
  directRow: StratMatchupRow | null;
  batterInnings: StratPlayerInningRow[];
  bowlerOvers: StratBowlerOverRow[];
  styleMap: Map<string, "pace" | "spin">;
  styleProxyRows: StratMatchupRow[];
}): StrategyMatchupResult {
  const { batter, bowler, format, directRow, batterInnings, bowlerOvers, styleMap, styleProxyRows } = params;
  const cfg = FORMAT_CONFIG[format];
  const rawStyle = styleMap.get(bowler);
  const bowlerStyle: "pace" | "spin" | "unknown" =
    rawStyle === "pace" ? "pace" : rawStyle === "spin" ? "spin" : "unknown";

  const hasData = Boolean(directRow && Number(directRow.balls || 0) > 0);
  const balls = hasData ? Number(directRow!.balls || 0) : 0;
  const runs = hasData ? Number(directRow!.runs || 0) : 0;
  const dismissals = hasData ? Number(directRow!.dismissals || 0) : 0;
  const dots = hasData ? Number(directRow!.dots || 0) : 0;
  const fours = hasData ? Number(directRow!.fours || 0) : 0;
  const sixes = hasData ? Number(directRow!.sixes || 0) : 0;

  let enriched = null;
  if (hasData) {
    enriched = enrichMatchupRow({
      batter,
      bowler,
      format,
      style: bowlerStyle === "unknown" ? "unclassified" : bowlerStyle,
      runs,
      balls,
      dots,
      fours,
      sixes,
      dismissals,
    });
  }

  // Critical statistical rule: NEVER claim matchup advantage from small ball counts!
  const enoughBalls = balls >= cfg.minMatchupBalls;
  const edge: StrategyMatchupResult["directH2H"]["edge"] = !enoughBalls
    ? "insufficient"
    : enriched?.edge || "balanced";

  const categoryLabel =
    edge === "batter"
      ? "Historically favourable for batter"
      : edge === "bowler"
      ? "Historically favourable for bowler"
      : edge === "balanced"
      ? "Relatively balanced"
      : "Insufficient evidence";

  const srVal = safeDiv(runs, balls, 100, 1);
  const srCI95 = enoughBalls ? strikeRateCI95(srVal, balls, format) : null;
  const srUncertaintyNote = srCI95
    ? `Approx. 95% descriptive uncertainty range (normal approximation around empirical ${format} per-ball SD — NOT a validated predictive CI).`
    : null;

  const sampleTier: StrategyMatchupResult["directH2H"]["sampleTier"] = !enoughBalls
    ? "insufficient"
    : balls >= cfg.minMatchupBalls * 3
    ? "high"
    : balls >= cfg.minMatchupBalls * 1.5
    ? "moderate"
    : "small";

  // Separate batter phase reference (NOT direct H2H!)
  let ppR = 0, ppB = 0, midR = 0, midB = 0, dR = 0, dB = 0;
  for (const r of batterInnings) {
    if ((r.match_type || "").toUpperCase() !== format) continue;
    ppR += Number(r.pp_runs || 0);
    ppB += Number(r.pp_balls || 0);
    midR += Number(r.mid_runs || 0);
    midB += Number(r.mid_balls || 0);
    dR += Number(r.death_runs || 0);
    dB += Number(r.death_balls || 0);
  }

  // Separate bowler phase reference from cricsheet_bowler_overs
  let bPpR = 0, bPpB = 0, bMidR = 0, bMidB = 0, bDR = 0, bDB = 0;
  for (const o of bowlerOvers) {
    if ((o.format || "").toUpperCase() !== format) continue;
    const ov = Number(o.over_number || 0);
    if (ov <= cfg.ppEnd) { bPpR += Number(o.runs || 0); bPpB += Number(o.balls || 0); }
    else if (ov <= cfg.midEnd) { bMidR += Number(o.runs || 0); bMidB += Number(o.balls || 0); }
    else { bDR += Number(o.runs || 0); bDB += Number(o.balls || 0); }
  }

  // Separate pace/spin style proxy (ONLY when bowler style is classified — clearly marked as PROXY, never H2H!)
  let batterVsStyleProxy: StrategyMatchupResult["batterVsStyleProxy"] = null;
  if (bowlerStyle !== "unknown") {
    let pR = 0, pB = 0, pW = 0;
    for (const m of styleProxyRows) {
      if ((m.format || "").toUpperCase() !== format) continue;
      if (styleMap.get(m.bowler) === bowlerStyle) {
        pR += Number(m.runs || 0);
        pB += Number(m.balls || 0);
        pW += Number(m.dismissals || 0);
      }
    }
    if (pB >= cfg.minMatchupBalls) {
      batterVsStyleProxy = {
        style: bowlerStyle,
        balls: pB,
        runs: pR,
        strikeRate: safeDiv(pR, pB, 100, 1),
        average: pW > 0 ? safeDiv(pR, pW, 1, 1) : null,
        dismissals: pW,
        note: `Style proxy only (${batter} vs all classified ${bowlerStyle} bowlers in ${format}) — NOT direct H2H vs ${bowler}.`,
      };
    }
  }

  const conf = classifyStrategyConfidence({
    sampleCount: balls,
    highThreshold: cfg.minMatchupBalls * 3,
    moderateThreshold: Math.round(cfg.minMatchupBalls * 1.5),
    minThreshold: cfg.minMatchupBalls,
    completenessPct: bowlerStyle !== "unknown" ? 80 : 60,
  });

  const limitations: string[] = [
    "Batter/bowler handedness (LHB/RHB) is unavailable in the current dataset — no handedness claims made.",
    "Direct H2H comes from cricsheet_matchups aggregated across all venues/dates in the format (no gender/date filter). Per ICC scoring, balls faced exclude wides and include no-balls; batter runs exclude extras; run-outs/retirements are excluded from bowler wickets.",
    "Upstream cricsheet_matchups and cricsheet_bowler_overs ingestion includes Super Over deliveries in T20 where applicable.",
    "Strike-rate range is an approximate descriptive normal-approximation band, NOT a validated predictive confidence interval.",
  ];
  if (bowlerStyle === "unknown") {
    limitations.push(`${bowler}'s pace/spin classification is currently unknown in player style records.`);
  }
  if (!enoughBalls) {
    limitations.push(`Direct sample (${balls} balls) is below the ${cfg.minMatchupBalls}-ball ${format} minimum threshold — matchup advantage withheld.`);
  }

  const recommendations: EvidenceRecommendation[] = [
    {
      id: `matchup-${batter}-${bowler}-${format}`,
      category: "matchup",
      recommendation: enoughBalls
        ? `${categoryLabel} in ${format} direct H2H.`
        : `Collect larger sample before relying on ${batter} vs ${bowler} in ${format}.`,
      evidence: hasData
        ? `${runs} runs off ${balls} balls faced, ${dismissals} dismissal(s), SR ${srVal ?? "—"}${srCI95 ? ` (approx. 95% range ${srCI95[0]}–${srCI95[1]})` : ""}, dot% ${enriched?.dotPct ?? "—"}%.`
        : `No indexed ${format} direct deliveries found between ${batter} and ${bowler}.`,
      sampleSize: `${balls} balls faced`,
      format,
      assumptions: ["Direct H2H does not adjust for match situation, pitch wear, or current form."],
      confidence: conf.level,
      confidenceScore: conf.score,
      limitations,
      kind: "historical_evidence",
    },
  ];

  return {
    batter,
    bowler,
    format,
    bowlerStyle,
    batterHandedness: "unknown",
    directH2H: {
      hasData,
      balls,
      runs,
      dismissals,
      dots,
      fours,
      sixes,
      average: dismissals > 0 ? safeDiv(runs, dismissals, 1, 1) : null,
      strikeRate: srVal,
      dotPct: safeDiv(dots, balls, 100, 1),
      boundaryPct: safeDiv(fours + sixes, balls, 100, 1),
      srCI95,
      srUncertaintyNote,
      dominanceScore: enoughBalls ? enriched?.dominanceScore ?? null : null,
      edge,
      categoryLabel,
      sampleTier,
    },
    batterPhaseRef: {
      ppSr: safeDiv(ppR, ppB, 100, 1),
      midSr: safeDiv(midR, midB, 100, 1),
      deathSr: safeDiv(dR, dB, 100, 1),
      ppBalls: ppB,
      midBalls: midB,
      deathBalls: dB,
    },
    bowlerPhaseRef: {
      ppEcon: safeDiv(bPpR, bPpB, 6, 2),
      midEcon: safeDiv(bMidR, bMidB, 6, 2),
      deathEcon: safeDiv(bDR, bDB, 6, 2),
      ppBalls: bPpB,
      midBalls: bMidB,
      deathBalls: bDB,
    },
    batterVsStyleProxy,
    confidence: conf.level,
    confidenceScore: conf.score,
    limitations,
    recommendations,
  };
}
