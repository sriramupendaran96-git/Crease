import { isDismissedKind, isRegularInningNum } from "@/lib/cricketPrediction/featureEngineering";
import { classifyStrategyConfidence, safeDiv } from "./confidenceEngine";
import {
  BattingSlotRole,
  InferredPlayerRole,
  PlayerRoleProfile,
  StratEntryPointRow,
  StratFormat,
  StratPlayerInningRow,
} from "./types";

export function classifyEntrySlot(wicketsAtEntry: number): BattingSlotRole {
  if (wicketsAtEntry <= 0) return "opener";
  if (wicketsAtEntry <= 2) return "top-order";
  if (wicketsAtEntry <= 4) return "middle-order";
  return "finisher";
}

export function buildPlayerRoleProfiles(params: {
  inningsRows: StratPlayerInningRow[];
  entryRows: StratEntryPointRow[];
  styleMap: Map<string, "pace" | "spin">;
  format: StratFormat;
}): PlayerRoleProfile[] {
  const { inningsRows, entryRows, styleMap, format } = params;

  const entryByPlayer = new Map<string, StratEntryPointRow[]>();
  for (const e of entryRows) {
    if ((e.format || "").toUpperCase() !== format) continue;
    if (!isRegularInningNum(format, Number(e.inning_number || 0))) continue;
    const arr = entryByPlayer.get(e.batter) || [];
    arr.push(e);
    entryByPlayer.set(e.batter, arr);
  }

  const byPlayer = new Map<string, StratPlayerInningRow[]>();
  for (const r of inningsRows) {
    if ((r.match_type || "").toUpperCase() !== format) continue;
    if (!isRegularInningNum(format, Number(r.inning_number || 0))) continue;
    const arr = byPlayer.get(r.player) || [];
    arr.push(r);
    byPlayer.set(r.player, arr);
  }

  const profiles: PlayerRoleProfile[] = [];
  for (const [player, rows] of byPlayer.entries()) {
    const matchIds = new Set<string>();
    let batInnings = 0;
    let bowlSpells = 0;
    let runs = 0;
    let batBalls = 0;
    let dismissals = 0;
    let fours = 0;
    let sixes = 0;
    let batDots = 0;
    let ppR = 0, ppB = 0, midR = 0, midB = 0, deathR = 0, deathB = 0;
    let bowlBalls = 0, bowlRuns = 0, bowlWkts = 0, bowlMaidens = 0, bowlDots = 0;

    for (const r of rows) {
      matchIds.add(r.match_id);
      const isBat = Number(r.bat_balls || 0) > 0 || isDismissedKind(r.dismissal_kind);
      if (isBat) {
        batInnings += 1;
        runs += Number(r.bat_runs || 0);
        batBalls += Number(r.bat_balls || 0);
        if (isDismissedKind(r.dismissal_kind)) dismissals += 1;
        fours += Number(r.fours || 0);
        sixes += Number(r.sixes || 0);
        batDots += Number(r.bat_dots || 0);
        ppR += Number(r.pp_runs || 0);
        ppB += Number(r.pp_balls || 0);
        midR += Number(r.mid_runs || 0);
        midB += Number(r.mid_balls || 0);
        deathR += Number(r.death_runs || 0);
        deathB += Number(r.death_balls || 0);
      }
      if (Number(r.bowl_balls || 0) > 0) {
        bowlSpells += 1;
        bowlBalls += Number(r.bowl_balls || 0);
        bowlRuns += Number(r.bowl_runs || 0);
        bowlWkts += Number(r.bowl_wickets || 0);
        bowlMaidens += Number(r.bowl_maidens || 0);
        bowlDots += Number(r.bowl_dots || 0);
      }
    }

    const epRows = entryByPlayer.get(player) || [];
    const avgWktEntry =
      epRows.length > 0
        ? Number((epRows.reduce((s, e) => s + Number(e.wickets_at_entry || 0), 0) / epRows.length).toFixed(2))
        : null;

    let typicalEntryRole: BattingSlotRole | "unknown" = "unknown";
    if (epRows.length >= 2) {
      const slotCounts: Record<BattingSlotRole, number> = {
        opener: 0,
        "top-order": 0,
        "middle-order": 0,
        finisher: 0,
      };
      for (const e of epRows) slotCounts[classifyEntrySlot(Number(e.wickets_at_entry || 0))] += 1;
      typicalEntryRole = (Object.entries(slotCounts).sort((a, b) => b[1] - a[1])[0]?.[0] as BattingSlotRole) || "unknown";
    }

    const rawStyle = styleMap.get(player);
    const bowlingStyle: "pace" | "spin" | "unknown" =
      rawStyle === "pace" ? "pace" : rawStyle === "spin" ? "spin" : "unknown";

    // Infer role strictly from observable batting/bowling volume (never guess WK or handedness!)
    let primaryRole: InferredPlayerRole = "insufficient";
    if (batInnings >= 2 || bowlSpells >= 2) {
      const isStrongBat = batBalls >= (format === "TEST" ? 120 : format === "ODI" ? 90 : 40) && batInnings >= 3;
      const isStrongBowl = bowlBalls >= (format === "TEST" ? 120 : format === "ODI" ? 90 : 36) && bowlSpells >= 3;
      if (isStrongBat && isStrongBowl) {
        const bowlShare = bowlBalls / Math.max(1, batBalls + bowlBalls);
        primaryRole = bowlShare >= 0.45 ? "bowling-all-rounder" : "batting-all-rounder";
      } else if (bowlSpells >= 3 && bowlBalls > batBalls * 0.9) {
        primaryRole =
          bowlingStyle === "pace" ? "pace-bowler" : bowlingStyle === "spin" ? "spin-bowler" : "bowler";
      } else if (typicalEntryRole !== "unknown") {
        primaryRole = typicalEntryRole;
      } else if (batInnings >= 2) {
        primaryRole = "middle-order";
      } else if (bowlSpells >= 2) {
        primaryRole = bowlingStyle === "pace" ? "pace-bowler" : bowlingStyle === "spin" ? "spin-bowler" : "bowler";
      }
    }

    const conf = classifyStrategyConfidence({
      sampleCount: Math.max(batInnings, bowlSpells),
      highThreshold: format === "TEST" ? 12 : 16,
      moderateThreshold: 6,
      minThreshold: 3,
      completenessPct: bowlingStyle !== "unknown" && typicalEntryRole !== "unknown" ? 85 : 62,
    });

    profiles.push({
      player,
      format,
      primaryRole,
      bowlingStyle,
      handedness: "unknown",
      isWicketkeeper: "unknown",
      matches: matchIds.size,
      batInnings,
      bowlSpells,
      runs,
      batBalls,
      batAvg: dismissals > 0 ? safeDiv(runs, dismissals, 1, 1) : null,
      batSr: safeDiv(runs, batBalls, 100, 1),
      boundaryPct: safeDiv(fours + sixes, batBalls, 100, 1),
      dotPct: safeDiv(batDots, batBalls, 100, 1),
      dismissalRate: safeDiv(dismissals, batInnings, 100, 1),
      ppSr: safeDiv(ppR, ppB, 100, 1),
      ppBalls: ppB,
      midSr: safeDiv(midR, midB, 100, 1),
      midBalls: midB,
      deathSr: safeDiv(deathR, deathB, 100, 1),
      deathBalls: deathB,
      bowlBalls,
      bowlRuns,
      bowlWickets: bowlWkts,
      bowlMaidens,
      bowlEcon: safeDiv(bowlRuns, bowlBalls, 6, 2),
      bowlAvg: bowlWkts > 0 ? safeDiv(bowlRuns, bowlWkts, 1, 1) : null,
      bowlSr: bowlWkts > 0 ? safeDiv(bowlBalls, bowlWkts, 1, 1) : null,
      bowlDotPct: safeDiv(bowlDots, bowlBalls, 100, 1),
      wktsPerSpell: safeDiv(bowlWkts, bowlSpells, 1, 2),
      typicalEntryRole,
      avgWicketsAtEntry: avgWktEntry,
      confidence: conf.level,
      confidenceScore: conf.score,
    });
  }

  return profiles.sort((a, b) => b.matches - a.matches || b.runs + b.bowlWickets * 20 - (a.runs + a.bowlWickets * 20));
}
