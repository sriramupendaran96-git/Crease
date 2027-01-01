import { isDismissedKind, isRegularInningNum } from "@/lib/cricketPrediction/featureEngineering";
import { classifyStrategyConfidence, safeDiv } from "./confidenceEngine";
import { FORMAT_CONFIG } from "./historicalBenchmarks";
import { classifyEntrySlot } from "./playerRoleAnalysis";
import {
  BattingOrderEntry,
  BattingOrderResult,
  BattingSlotRole,
  DataScopeMeta,
  EvidenceRecommendation,
  GenderScope,
  PlayerRoleProfile,
  SlotPerformance,
  StratEntryPointRow,
  StratFormat,
  StratMatchupRow,
} from "./types";

function getSlotForPosition(pos: number): BattingSlotRole {
  if (pos <= 2) return "opener";
  if (pos <= 4) return "top-order";
  if (pos <= 6) return "middle-order";
  return "finisher";
}

function computeSlotPerformance(params: {
  player: string;
  slot: BattingSlotRole;
  entryRows: StratEntryPointRow[];
  profile: PlayerRoleProfile | undefined;
  format: StratFormat;
}): SlotPerformance {
  const { player, slot, entryRows, profile, format } = params;
  const minInns = FORMAT_CONFIG[format].minPlayerInnings;

  // Strictly exclude Super Overs (inning > 2 in T20/ODI, > 4 in TEST)!
  const matching = entryRows.filter(
    (e) =>
      e.batter === player &&
      (e.format || "").toUpperCase() === format &&
      isRegularInningNum(format, Number(e.inning_number || 0)) &&
      classifyEntrySlot(Number(e.wickets_at_entry || 0)) === slot
  );

  if (matching.length >= minInns) {
    const runs = matching.reduce((s, r) => s + Number(r.bat_runs || 0), 0);
    const balls = matching.reduce((s, r) => s + Number(r.bat_balls || 0), 0);
    const fours = matching.reduce((s, r) => s + Number(r.fours || 0), 0);
    const sixes = matching.reduce((s, r) => s + Number(r.sixes || 0), 0);
    const dots = matching.reduce((s, r) => s + Number(r.bat_dots || 0), 0);
    const outs = matching.filter((r) => isDismissedKind(r.dismissal_kind)).length;
    return {
      slot,
      innings: matching.length,
      runs,
      balls,
      runsPerInnings: safeDiv(runs, matching.length, 1, 1),
      average: outs > 0 ? safeDiv(runs, outs, 1, 1) : null,
      strikeRate: safeDiv(runs, balls, 100, 1),
      boundaryPct: safeDiv(fours + sixes, balls, 100, 1),
      dotPct: safeDiv(dots, balls, 100, 1),
      dismissalRate: safeDiv(outs, matching.length, 100, 1),
      isFallback: false,
    };
  }

  // Explicitly labeled fallback (NEVER silently disguised as position-specific!)
  return {
    slot,
    innings: matching.length,
    runs: profile?.runs ?? 0,
    balls: profile?.batBalls ?? 0,
    runsPerInnings: profile && profile.batInnings > 0 ? safeDiv(profile.runs, profile.batInnings, 1, 1) : null,
    average: profile?.batAvg ?? null,
    strikeRate: profile?.batSr ?? null,
    boundaryPct: profile?.boundaryPct ?? null,
    dotPct: profile?.dotPct ?? null,
    dismissalRate: profile?.dismissalRate ?? null,
    isFallback: true,
  };
}

function scoreSlotFit(entry: {
  slot: BattingSlotRole;
  metrics: SlotPerformance;
  profile: PlayerRoleProfile | undefined;
  format: StratFormat;
}): number {
  const { slot, metrics, profile, format } = entry;
  const cfg = FORMAT_CONFIG[format];
  const parAvg = format === "TEST" ? 32 : format === "ODI" ? 30 : 23;
  // Mild empirical-Bayes shrinkage (prior weight k=4 inns) prevents a single
  // exceptional innings in a 3-innings sample from dominating established regulars.
  const k = 4;
  const n = metrics.isFallback ? Math.min(2, profile?.batInnings ?? 0) : metrics.innings;
  const rawSr = metrics.strikeRate;
  const rawAvg = metrics.average;
  const sr = rawSr !== null ? (n * rawSr + k * cfg.parSr) / (n + k) : cfg.parSr * 0.72;
  const avg = rawAvg !== null ? (n * rawAvg + k * parAvg) / (n + k) : parAvg * 0.65;

  const phaseBoost =
    slot === "opener"
      ? (profile?.ppSr ?? sr * 0.85) * 0.35
      : slot === "finisher"
      ? (profile?.deathSr ?? sr * 0.85) * 0.45
      : (profile?.midSr ?? sr * 0.85) * 0.3;

  const fallbackPenalty = metrics.isFallback ? 0.86 : 1.0;
  const baseScore =
    slot === "opener"
      ? 0.45 * sr + 0.35 * avg * 2.5 + phaseBoost
      : slot === "top-order"
      ? 0.35 * sr + 0.5 * avg * 2.8 + phaseBoost
      : slot === "middle-order"
      ? 0.35 * sr + 0.4 * avg * 2.6 + phaseBoost
      : 0.55 * sr + 0.15 * avg * 2.0 + phaseBoost;

  return baseScore * fallbackPenalty;
}

export function optimizeBattingOrder(params: {
  team: string;
  format: StratFormat;
  genderScope?: GenderScope;
  players: string[];
  profiles: PlayerRoleProfile[];
  entryRows: StratEntryPointRow[];
  matchupRows: StratMatchupRow[];
  styleMap: Map<string, "pace" | "spin">;
  dataScope?: DataScopeMeta;
  entryPointsTruncated?: boolean;
}): BattingOrderResult {
  const { team, format, genderScope = "all", players, profiles, entryRows, matchupRows, styleMap, dataScope, entryPointsTruncated } = params;
  const cfg = FORMAT_CONFIG[format];
  const profileMap = new Map(profiles.map((p) => [p.player, p]));

  // Pre-compute verified pace/spin splits ONLY from classified bowlers
  const vsStyle = new Map<string, { paceR: number; paceB: number; spinR: number; spinB: number }>();
  for (const m of matchupRows) {
    if ((m.format || "").toUpperCase() !== format) continue;
    const st = styleMap.get(m.bowler);
    if (!st) continue;
    const rec = vsStyle.get(m.batter) || { paceR: 0, paceB: 0, spinR: 0, spinB: 0 };
    if (st === "pace") { rec.paceR += Number(m.runs || 0); rec.paceB += Number(m.balls || 0); }
    else { rec.spinR += Number(m.runs || 0); rec.spinB += Number(m.balls || 0); }
    vsStyle.set(m.batter, rec);
  }

  const buildEntry = (player: string, position: number): BattingOrderEntry => {
    const slotGroup = getSlotForPosition(position);
    const prof = profileMap.get(player);
    const metrics = computeSlotPerformance({ player, slot: slotGroup, entryRows, profile: prof, format });
    const st = vsStyle.get(player);
    const conf = classifyStrategyConfidence({
      sampleCount: metrics.isFallback ? Math.min(2, metrics.innings) : metrics.innings,
      highThreshold: format === "TEST" ? 8 : 10,
      moderateThreshold: 5,
      minThreshold: cfg.minPlayerInnings,
      completenessPct: metrics.isFallback ? 40 : 85,
    });
    const noReliableOverall = !prof || prof.batInnings < cfg.minPlayerInnings;
    const finalConf = metrics.isFallback
      ? noReliableOverall
        ? "Insufficient Evidence"
        : "Low"
      : conf.level;
    return {
      position,
      player,
      slotGroup,
      metrics,
      ppSr: prof?.ppSr ?? null,
      midSr: prof?.midSr ?? null,
      deathSr: prof?.deathSr ?? null,
      vsPaceSr: st && st.paceB >= cfg.minMatchupBalls ? safeDiv(st.paceR, st.paceB, 100, 1) : null,
      vsSpinSr: st && st.spinB >= cfg.minMatchupBalls ? safeDiv(st.spinR, st.spinB, 100, 1) : null,
      handedness: "unknown",
      confidence: finalConf,
      note: metrics.isFallback
        ? noReliableOverall
          ? `Insufficient historical evidence (${metrics.innings} slot inn, ${prof?.batInnings ?? 0} total ${format} inn).`
          : `Fallback proxy: only ${metrics.innings} ${format} inn(s) in ${slotGroup} entry bucket — showing overall format stats with reduced confidence.`
        : `${metrics.innings} ${format} inn(s) entering in ${slotGroup} wickets-at-entry proxy bucket.`,
    };
  };

  const uniquePlayers = Array.from(new Set(players.filter(Boolean))).slice(0, 11);
  const currentOrder = uniquePlayers.map((p, i) => buildEntry(p, i + 1));

  // Greedy slot-suitability assignment from position 1 -> 11 (deterministic!)
  const remaining = [...uniquePlayers];
  const suggestedPlayers: string[] = [];
  for (let pos = 1; pos <= uniquePlayers.length; pos++) {
    const slot = getSlotForPosition(pos);
    let bestIdx = 0;
    let bestScore = -Infinity;
    for (let j = 0; j < remaining.length; j++) {
      const pName = remaining[j];
      const prof = profileMap.get(pName);
      const metrics = computeSlotPerformance({ player: pName, slot, entryRows, profile: prof, format });
      const sc = scoreSlotFit({ slot, metrics, profile: prof, format });
      if (sc > bestScore) {
        bestScore = sc;
        bestIdx = j;
      }
    }
    suggestedPlayers.push(remaining.splice(bestIdx, 1)[0]);
  }
  const suggestedOrder = suggestedPlayers.map((p, i) => buildEntry(p, i + 1));

  // Alternative order: swap #4/#5 for middle-order tempo flexibility
  const altPlayers = [...suggestedPlayers];
  if (altPlayers.length >= 6) {
    const tmp = altPlayers[3];
    altPlayers[3] = altPlayers[4];
    altPlayers[4] = tmp;
  }
  const alternativeOrder = altPlayers.map((p, i) => buildEntry(p, i + 1));

  const fallbacks = suggestedOrder.filter((e) => e.metrics.isFallback);
  const sampleWarnings: string[] = [];
  if (fallbacks.length > 0) {
    sampleWarnings.push(
      `${fallbacks.length}/${suggestedOrder.length} players used overall-format fallback stats due to < ${cfg.minPlayerInnings} slot-specific innings.`
    );
  }
  if (uniquePlayers.length < 11) {
    sampleWarnings.push(`Only ${uniquePlayers.length} players provided — add 11 players for a full batting order.`);
  }
  if (entryPointsTruncated) {
    sampleWarnings.push("Some high-volume batters reached query row caps for entry-point history.");
  }

  const expectedAdvantages: string[] = [];
  const openers = suggestedOrder.slice(0, 2).map((e) => e.player);
  const finishers = suggestedOrder.filter((e) => e.slotGroup === "finisher").slice(0, 2).map((e) => e.player);
  if (openers.length > 0) {
    expectedAdvantages.push(`Opening slots assigned by powerplay/entry-bucket heuristic: ${openers.join(" & ")}.`);
  }
  if (finishers.length > 0) {
    expectedAdvantages.push(`Finishing slots allocated to: ${finishers.join(", ")}.`);
  }
  const changes = suggestedOrder.filter((e, i) => currentOrder[i] && e.player !== currentOrder[i].player).length;
  expectedAdvantages.push(
    changes > 0
      ? `Suggested order differs in ${changes} position(s) versus input order under the shrunk slot-suitability heuristic (not proof of guaranteed run gain).`
      : "Input batting order already matches the heuristic slot-suitability ranking."
  );

  const optimizationObjective =
    "Maximize greedy position-by-position heuristic combining empirical-Bayes shrunk slot SR, shrunk slot average (k=4 innings prior), and phase SR (PP for openers, Middle for #3–#6, Death for #7+), with 0.86x penalty when falling back to overall-format stats.";

  const dataLimitations: string[] = [
    "Position groups are entry-point PROXIES from cricsheet_entry_points.wickets_at_entry (0 = opener, 1–2 = top order, 3–4 = middle order, 5+ = finisher) — NOT verified official batting-card positions (collapses, retired hurt, and impact substitutes can shift entry wickets).",
    "Super Over innings (inning > 2 in T20/ODI, > 4 in TEST) are excluded from slot calculations.",
    "Left/right-handed batting combinations are unavailable in the current dataset.",
    "vs Pace / vs Spin figures come from global cricsheet_matchups (no gender/date filter) and cover only classified bowlers (139 indexed style records).",
  ];
  if (dataScope?.note) dataLimitations.push(dataScope.note);

  const recommendations: EvidenceRecommendation[] = [
    {
      id: `bat-order-${team}-${format}-${genderScope}`,
      category: "batting",
      recommendation:
        uniquePlayers.length - fallbacks.length < 3
          ? `Insufficient historical evidence for reliable ${format} batting-order optimization.`
          : changes > 0
          ? `Evaluate shifting ${changes} batting position(s) in ${format} (${genderScope}).`
          : `Input ${format} batting order aligns with current entry-bucket heuristic.`,
      evidence: expectedAdvantages.join(" "),
      sampleSize: `${uniquePlayers.length - fallbacks.length}/${uniquePlayers.length} players with >= ${cfg.minPlayerInnings} slot proxy innings`,
      format,
      assumptions: [optimizationObjective, "Assumes similar opposition and venue scoring conditions."],
      confidence:
        uniquePlayers.length - fallbacks.length < 3
          ? "Insufficient Evidence"
          : fallbacks.length <= 2
          ? "Moderate"
          : "Low",
      confidenceScore: Math.max(15, Math.min(80, Math.round(((uniquePlayers.length - fallbacks.length) / Math.max(1, uniquePlayers.length)) * 85))),
      limitations: dataLimitations,
      kind: "tactical_recommendation",
    },
  ];

  return {
    team,
    format,
    genderScope,
    positionMethod: "entry_point_proxy",
    optimizationObjective,
    dataScope,
    currentOrder,
    suggestedOrder,
    alternativeOrder,
    expectedAdvantages,
    sampleWarnings,
    dataLimitations,
    recommendations,
  };
}
