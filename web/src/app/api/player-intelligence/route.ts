import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { callLlmFast } from "@/lib/sqlSafety";
import {
  BattingSummary,
  BowlingSummary,
  computePlayerDna,
  deriveStrengthsAndWeaknesses,
  detectPlayerRole,
} from "@/lib/playerDna";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

interface RawInning {
  id: string;
  match_id: string;
  league: string;
  match_type: string | null;
  match_date: string | null;
  venue: string | null;
  inning_number: number;
  player: string;
  team: string;
  opponent: string;
  bat_runs: number;
  bat_balls: number;
  fours: number;
  sixes: number;
  bat_dots: number;
  dismissal_kind: string | null;
  pp_runs: number;
  pp_balls: number;
  mid_runs: number;
  mid_balls: number;
  death_runs: number;
  death_balls: number;
  bowl_balls: number;
  bowl_maidens: number;
  bowl_runs: number;
  bowl_wickets: number;
  bowl_dots: number;
  bowl_wides: number;
  bowl_noballs: number;
}

interface RawBatMetric {
  player: string;
  format: string;
  runs: number;
  balls: number;
  dismissals: number;
  fours: number;
  sixes: number;
  dots: number;
  average: number | null;
  strike_rate: number | null;
  bpd: number | null;
  bpb: number | null;
  dot_ball_pct: number | null;
  boundary_pct: number | null;
  rotation_index: number | null;
  pp_balls: number;
  pp_sr: number | null;
  mid_balls: number;
  mid_sr: number | null;
  death_balls: number;
  death_sr: number | null;
  phase_shift_mid_vs_pp: number | null;
  phase_shift_death_vs_mid: number | null;
  phase_shift_death_vs_pp: number | null;
  adj_strike_rate?: number | null;
  adj_bpd?: number | null;
  adj_bpb?: number | null;
  adj_rotation_index?: number | null;
  data_hash?: string;
}

async function safeSelect<T>(
  promise: PromiseLike<{ data: unknown; error: { message?: string } | null }>
): Promise<T[]> {
  try {
    const { data, error } = await promise;
    if (error || !Array.isArray(data)) return [];
    return data as T[];
  } catch {
    return [];
  }
}

const NOT_OUT_KINDS = new Set(["", "not out", "retired hurt", "retired not out"]);

function isOutDismissal(kind: string | null | undefined): boolean {
  const dk = (kind || "").trim().toLowerCase();
  return !NOT_OUT_KINDS.has(dk);
}

function summarizeBatting(rows: RawInning[], viewRow: RawBatMetric | null): BattingSummary {
  const matchesSet = new Set<string>();
  let innings = 0;
  let notOuts = 0;
  let runs = 0;
  let balls = 0;
  let dismissals = 0;
  let fours = 0;
  let sixes = 0;
  let dots = 0;
  let highScore = 0;
  let thirties = 0;
  let fifties = 0;
  let hundreds = 0;
  let ppBalls = 0;
  let ppRuns = 0;
  let midBalls = 0;
  let midRuns = 0;
  let deathBalls = 0;
  let deathRuns = 0;

  for (const r of rows) {
    matchesSet.add(r.match_id);
    const hasBat = (r.bat_balls || 0) > 0 || (r.bat_runs || 0) > 0 || Boolean(r.dismissal_kind);
    if (!hasBat) continue;
    innings += 1;
    const rr = r.bat_runs || 0;
    const bb = r.bat_balls || 0;
    runs += rr;
    balls += bb;
    fours += r.fours || 0;
    sixes += r.sixes || 0;
    dots += r.bat_dots || 0;
    ppBalls += r.pp_balls || 0;
    ppRuns += r.pp_runs || 0;
    midBalls += r.mid_balls || 0;
    midRuns += r.mid_runs || 0;
    deathBalls += r.death_balls || 0;
    deathRuns += r.death_runs || 0;
    if (rr > highScore) highScore = rr;
    if (rr >= 100) hundreds += 1;
    else if (rr >= 50) fifties += 1;
    else if (rr >= 30) thirties += 1;

    if (!isOutDismissal(r.dismissal_kind)) {
      notOuts += 1;
    } else {
      dismissals += 1;
    }
  }

  const bndCount = fours + sixes;
  const bndRuns = fours * 4 + sixes * 6;
  const nonBndBalls = balls - bndCount;

  const ppSr = viewRow?.pp_sr ?? (ppBalls > 0 ? Number(((ppRuns / ppBalls) * 100).toFixed(1)) : null);
  const midSr = viewRow?.mid_sr ?? (midBalls > 0 ? Number(((midRuns / midBalls) * 100).toFixed(1)) : null);
  const deathSr = viewRow?.death_sr ?? (deathBalls > 0 ? Number(((deathRuns / deathBalls) * 100).toFixed(1)) : null);

  return {
    matches: matchesSet.size,
    innings,
    notOuts,
    runs,
    balls,
    dismissals,
    fours,
    sixes,
    dots,
    highScore,
    thirties,
    fifties,
    hundreds,
    average: viewRow?.average ?? (dismissals > 0 ? Number((runs / dismissals).toFixed(1)) : null),
    strikeRate: viewRow?.strike_rate ?? (balls > 0 ? Number(((runs / balls) * 100).toFixed(1)) : null),
    bpd: viewRow?.bpd ?? (dismissals > 0 ? Number((balls / dismissals).toFixed(1)) : null),
    bpb: viewRow?.bpb ?? (bndCount > 0 ? Number((balls / bndCount).toFixed(1)) : null),
    dotPct: viewRow?.dot_ball_pct ?? (balls > 0 ? Number(((dots / balls) * 100).toFixed(1)) : null),
    boundaryPct: viewRow?.boundary_pct ?? (balls > 0 ? Number(((bndCount / balls) * 100).toFixed(1)) : null),
    boundaryRunPct: runs > 0 ? Number(((bndRuns / runs) * 100).toFixed(1)) : null,
    rotationIndex:
      viewRow?.rotation_index ??
      (nonBndBalls > 0 ? Number(((nonBndBalls - dots) / nonBndBalls).toFixed(3)) : null),
    ppBalls,
    ppRuns,
    ppSr,
    midBalls,
    midRuns,
    midSr,
    deathBalls,
    deathRuns,
    deathSr,
    phaseShiftMidVsPp:
      viewRow?.phase_shift_mid_vs_pp ??
      (ppSr !== null && midSr !== null ? Number((midSr - ppSr).toFixed(1)) : null),
    phaseShiftDeathVsMid:
      viewRow?.phase_shift_death_vs_mid ??
      (midSr !== null && deathSr !== null ? Number((deathSr - midSr).toFixed(1)) : null),
    phaseShiftDeathVsPp:
      viewRow?.phase_shift_death_vs_pp ??
      (ppSr !== null && deathSr !== null ? Number((deathSr - ppSr).toFixed(1)) : null),
    adjStrikeRate: viewRow?.adj_strike_rate ?? null,
    adjBpd: viewRow?.adj_bpd ?? null,
    adjBpb: viewRow?.adj_bpb ?? null,
    adjRotationIndex: viewRow?.adj_rotation_index ?? null,
  };
}

function buildSplits(rows: RawInning[], by: "team" | "league") {
  const map = new Map<
    string,
    {
      label: string;
      formats: Set<string>;
      matchIds: Set<string>;
      runs: number;
      balls: number;
      dismissals: number;
      fours: number;
      sixes: number;
      bowlBalls: number;
      bowlRuns: number;
      wickets: number;
    }
  >();

  for (const r of rows) {
    const fmt = (r.match_type || "T20").toUpperCase();
    const label = by === "team" ? r.team || "Unknown" : (r.league || fmt).toUpperCase();
    const key = by === "team" ? `${label}|${fmt}` : label;
    const cur = map.get(key) || {
      label,
      formats: new Set<string>(),
      matchIds: new Set<string>(),
      runs: 0,
      balls: 0,
      dismissals: 0,
      fours: 0,
      sixes: 0,
      bowlBalls: 0,
      bowlRuns: 0,
      wickets: 0,
    };
    cur.formats.add(fmt);
    cur.matchIds.add(r.match_id);
    cur.runs += r.bat_runs || 0;
    cur.balls += r.bat_balls || 0;
    if (isOutDismissal(r.dismissal_kind)) cur.dismissals += 1;
    cur.fours += r.fours || 0;
    cur.sixes += r.sixes || 0;
    cur.bowlBalls += r.bowl_balls || 0;
    cur.bowlRuns += r.bowl_runs || 0;
    cur.wickets += r.bowl_wickets || 0;
    map.set(key, cur);
  }

  return Array.from(map.values())
    .map((g) => ({
      label: g.label,
      format: Array.from(g.formats).sort().join("/"),
      matches: g.matchIds.size,
      runs: g.runs,
      balls: g.balls,
      average: g.dismissals > 0 ? Number((g.runs / g.dismissals).toFixed(1)) : null,
      sr: g.balls > 0 ? Number(((g.runs / g.balls) * 100).toFixed(1)) : null,
      fours: g.fours,
      sixes: g.sixes,
      bowlBalls: g.bowlBalls,
      wickets: g.wickets,
      economy: g.bowlBalls > 0 ? Number(((g.bowlRuns * 6) / g.bowlBalls).toFixed(2)) : null,
    }))
    .sort((a, b) => b.matches - a.matches || b.runs - a.runs);
}

export async function GET(request: NextRequest) {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Analytics service is temporarily unavailable." }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode") || "search";
  const formatParam = (searchParams.get("format") || "ALL").toUpperCase();

  // 1) Fast unified player search (batters + bowlers + all-rounders)
  if (mode === "search") {
    const q = (searchParams.get("q") || "").trim();
    if (!q) {
      return NextResponse.json({ players: [] });
    }
    let batReq = supabase
      .from("player_batting_metrics")
      .select("player,format,runs,balls")
      .ilike("player", `%${q}%`)
      .order("runs", { ascending: false })
      .limit(50);
    let bowlReq = supabase
      .from("cricsheet_bowler_overs")
      .select("bowler,format,balls,wickets")
      .ilike("bowler", `%${q}%`)
      .order("balls", { ascending: false })
      .limit(50);

    if (formatParam !== "ALL") {
      batReq = batReq.eq("format", formatParam);
      bowlReq = bowlReq.eq("format", formatParam);
    }

    const [batRows, bowlRows] = await Promise.all([
      safeSelect<{ player: string; format: string; balls: number; runs: number }>(batReq),
      safeSelect<{ bowler: string; format: string; balls: number; wickets: number }>(bowlReq),
    ]);

    const agg = new Map<string, { name: string; formats: Set<string>; batBalls: number; bowlBalls: number }>();
    for (const r of batRows) {
      const cur = agg.get(r.player) || { name: r.player, formats: new Set(), batBalls: 0, bowlBalls: 0 };
      cur.formats.add(r.format);
      cur.batBalls += r.balls || 0;
      agg.set(r.player, cur);
    }
    for (const r of bowlRows) {
      const cur = agg.get(r.bowler) || { name: r.bowler, formats: new Set(), batBalls: 0, bowlBalls: 0 };
      cur.formats.add(r.format);
      cur.bowlBalls += r.balls || 0;
      agg.set(r.bowler, cur);
    }

    const players = Array.from(agg.values())
      .map((p) => ({
        name: p.name,
        formats: Array.from(p.formats).sort(),
        role: detectPlayerRole(p.batBalls, p.bowlBalls),
        volume: p.batBalls + p.bowlBalls,
      }))
      .sort((a, b) => b.volume - a.volume)
      .slice(0, 20);

    return NextResponse.json({ players });
  }

  // 2) Full unified Player Intelligence Profile
  if (mode === "profile") {
    const player = (searchParams.get("player") || "").trim();
    if (!player) {
      return NextResponse.json({ error: "player parameter is required." }, { status: 400 });
    }

    const [allInnings, batMetricsAll, overRowsAll, styleRows, matchupsBat, matchupsBowl, entryAll] =
      await Promise.all([
        safeSelect<RawInning>(
          supabase
            .from("cricsheet_player_innings")
            .select("*")
            .eq("player", player)
            .order("match_date", { ascending: false })
            .limit(500)
        ),
        safeSelect<RawBatMetric>(
          supabase.from("player_batting_metrics").select("*").eq("player", player)
        ),
        safeSelect<{
          format: string;
          over_number: number;
          balls: number;
          runs: number;
          wickets: number;
          dots: number;
          spells: number;
        }>(
          supabase
            .from("cricsheet_bowler_overs")
            .select("format,over_number,balls,runs,wickets,dots,spells")
            .eq("bowler", player)
            .order("over_number", { ascending: true })
            .limit(250)
        ),
        safeSelect<{ bowler_type: string }>(
          supabase.from("player_bowling_styles").select("bowler_type").eq("player", player).limit(1)
        ),
        safeSelect<{
          batter: string;
          bowler: string;
          format: string;
          runs: number;
          balls: number;
          dots: number;
          fours: number;
          sixes: number;
          dismissals: number;
        }>(
          supabase
            .from("cricsheet_matchups")
            .select("*")
            .eq("batter", player)
            .order("balls", { ascending: false })
            .limit(25)
        ),
        safeSelect<{
          batter: string;
          bowler: string;
          format: string;
          runs: number;
          balls: number;
          dots: number;
          fours: number;
          sixes: number;
          dismissals: number;
        }>(
          supabase
            .from("cricsheet_matchups")
            .select("*")
            .eq("bowler", player)
            .order("balls", { ascending: false })
            .limit(25)
        ),
        safeSelect<{
          format: string;
          entry_bucket: string;
          after_collapse: boolean;
          bat_runs: number;
          bat_balls: number;
          fours: number;
          sixes: number;
          bat_dots: number;
          dismissal_kind: string | null;
        }>(
          supabase
            .from("cricsheet_entry_points")
            .select("format,entry_bucket,after_collapse,bat_runs,bat_balls,fours,sixes,bat_dots,dismissal_kind")
            .eq("batter", player)
            .limit(300)
        ),
      ]);

    if (allInnings.length === 0 && batMetricsAll.length === 0 && overRowsAll.length === 0) {
      return NextResponse.json({ error: `No records found for "${player}".` }, { status: 404 });
    }

    const fmtSet = new Set<string>();
    allInnings.forEach((r) => fmtSet.add((r.match_type || "T20").toUpperCase()));
    batMetricsAll.forEach((r) => fmtSet.add((r.format || "T20").toUpperCase()));
    overRowsAll.forEach((r) => fmtSet.add((r.format || "T20").toUpperCase()));
    const availableFormats = Array.from(fmtSet).sort();

    // Determine effective format for coherent single-format metrics & DNA
    const strictFormat = searchParams.get("strictFormat") === "true";
    let effectiveFormat = formatParam;

    if (strictFormat && formatParam !== "ALL" && !availableFormats.includes(formatParam)) {
      return NextResponse.json(
        {
          error: `${player} has no ${formatParam} matches in the current dataset.`,
          unavailableFormat: true,
          availableFormats,
        },
        { status: 404 }
      );
    }

    if (effectiveFormat === "ALL" || !availableFormats.includes(effectiveFormat)) {
      if (availableFormats.includes("T20")) effectiveFormat = "T20";
      else if (availableFormats.includes("ODI")) effectiveFormat = "ODI";
      else effectiveFormat = availableFormats[0] || "T20";
    }

    // Scope ALL single-format profile metrics, DNA, phases, and heatmap coherently to effectiveFormat
    const scopedInnings = allInnings.filter(
      (r) => (r.match_type || "T20").toUpperCase() === effectiveFormat
    );

    const viewBat =
      batMetricsAll.find((b) => (b.format || "").toUpperCase() === effectiveFormat) || null;
    const batting = summarizeBatting(scopedInnings, viewBat);

    // Bowling summary & over heatmap (coherently scoped to effectiveFormat)
    const bowlInns = scopedInnings;
    const overScoped = overRowsAll.filter(
      (r) => (r.format || "").toUpperCase() === effectiveFormat
    );

    let bowlBalls = 0;
    let bowlRuns = 0;
    let bowlWkts = 0;
    let bowlDots = 0;
    let bowlMaidens = 0;
    let bowlWides = 0;
    let bowlNoballs = 0;
    let bestW = -1;
    let bestR = 9999;
    for (const r of bowlInns) {
      if ((r.bowl_balls || 0) <= 0) continue;
      bowlBalls += r.bowl_balls || 0;
      bowlRuns += r.bowl_runs || 0;
      bowlWkts += r.bowl_wickets || 0;
      bowlDots += r.bowl_dots || 0;
      bowlMaidens += r.bowl_maidens || 0;
      bowlWides += r.bowl_wides || 0;
      bowlNoballs += r.bowl_noballs || 0;
      if ((r.bowl_wickets || 0) > bestW || ((r.bowl_wickets || 0) === bestW && (r.bowl_runs || 0) < bestR)) {
        bestW = r.bowl_wickets || 0;
        bestR = r.bowl_runs || 0;
      }
    }

    const isT20 = effectiveFormat === "T20";
    const maxOver = isT20 ? 20 : 50;
    const overMap = new Map(overScoped.map((o) => [o.over_number, o]));
    const overHeatmap = Array.from({ length: maxOver }, (_, idx) => {
      const ov = idx + 1;
      const cell = overMap.get(ov);
      const b = cell?.balls ?? 0;
      const rn = cell?.runs ?? 0;
      return {
        over: ov,
        balls: b,
        runs: rn,
        wickets: cell?.wickets ?? 0,
        spells: cell?.spells ?? 0,
        economy: b > 0 ? Number(((rn * 6) / b).toFixed(2)) : null,
      };
    });

    const phaseRanges = isT20
      ? [
          { label: "Powerplay (1–6)", lo: 1, hi: 6 },
          { label: "Middle (7–15)", lo: 7, hi: 15 },
          { label: "Death (16–20)", lo: 16, hi: 20 },
        ]
      : effectiveFormat === "ODI"
      ? [
          { label: "Powerplay (1–10)", lo: 1, hi: 10 },
          { label: "Middle (11–40)", lo: 11, hi: 40 },
          { label: "Death (41–50)", lo: 41, hi: 50 },
        ]
      : [
          { label: "Early (1–25)", lo: 1, hi: 25 },
          { label: "Middle (26–65)", lo: 26, hi: 65 },
          { label: "Late (66+)", lo: 66, hi: 99 },
        ];

    const bowlPhases = phaseRanges.map((pr) => {
      const sl = overScoped.filter((c) => c.over_number >= pr.lo && c.over_number <= pr.hi);
      const b = sl.reduce((s, c) => s + (c.balls || 0), 0);
      const rn = sl.reduce((s, c) => s + (c.runs || 0), 0);
      const w = sl.reduce((s, c) => s + (c.wickets || 0), 0);
      const sp = sl.reduce((s, c) => s + (c.spells || 0), 0);
      return {
        label: pr.label,
        balls: b,
        runs: rn,
        wickets: w,
        spells: sp,
        economy: b > 0 ? Number(((rn * 6) / b).toFixed(2)) : null,
        strikeRate: w > 0 ? Number((b / w).toFixed(1)) : null,
      };
    });

    const bowlStyle = styleRows[0]?.bowler_type || null;
    const bowling: BowlingSummary | null =
      bowlBalls > 0
        ? {
            style: bowlStyle,
            balls: bowlBalls,
            overs: `${Math.floor(bowlBalls / 6)}.${bowlBalls % 6}`,
            runs: bowlRuns,
            wickets: bowlWkts,
            dots: bowlDots,
            maidens: bowlMaidens,
            wides: bowlWides,
            noballs: bowlNoballs,
            economy: Number(((bowlRuns * 6) / bowlBalls).toFixed(2)),
            average: bowlWkts > 0 ? Number((bowlRuns / bowlWkts).toFixed(1)) : null,
            strikeRate: bowlWkts > 0 ? Number((bowlBalls / bowlWkts).toFixed(1)) : null,
            dotPct: Number(((bowlDots / bowlBalls) * 100).toFixed(1)),
            wicketPct: Number(((bowlWkts / bowlBalls) * 100).toFixed(2)),
            bestFigures: bestW >= 0 ? `${bestW}/${bestR}` : null,
            phases: bowlPhases,
          }
        : null;

    const role = detectPlayerRole(batting.balls, bowling?.balls || 0);
    const dna = computePlayerDna(role, effectiveFormat, batting, bowling);

    // Dismissals breakdown
    const dismissalCounts: Record<string, number> = {
      Caught: 0,
      "Bowled / LBW": 0,
      "Run Out": 0,
      Stumped: 0,
      Other: 0,
    };
    let topRawDismissal: { kind: string; count: number } | null = null;
    const rawDismissalMap = new Map<string, number>();

    for (const r of scopedInnings) {
      const k = (r.dismissal_kind || "").trim().toLowerCase();
      if (!isOutDismissal(k)) continue;
      rawDismissalMap.set(k, (rawDismissalMap.get(k) || 0) + 1);
      if (k.includes("caught")) dismissalCounts.Caught += 1;
      else if (k.includes("bowled") || k.includes("lbw")) dismissalCounts["Bowled / LBW"] += 1;
      else if (k.includes("run out")) dismissalCounts["Run Out"] += 1;
      else if (k.includes("stumped")) dismissalCounts.Stumped += 1;
      else dismissalCounts.Other += 1;
    }
    const topEntry = Array.from(rawDismissalMap.entries()).sort((a, b) => b[1] - a[1])[0];
    if (topEntry) topRawDismissal = { kind: topEntry[0], count: topEntry[1] };

    const commonDismissalStr = topRawDismissal
      ? `${topRawDismissal.kind} (${topRawDismissal.count}×)`
      : null;

    const { strengths, weaknesses, tacticalNotes } = deriveStrengthsAndWeaknesses(
      role,
      effectiveFormat,
      batting,
      bowling,
      commonDismissalStr
    );

    // Rolling Form (last 12 chronological batting or bowling innings)
    const batChrono = [...scopedInnings]
      .filter((r) => (r.bat_balls || 0) > 0 || (r.bat_runs || 0) > 0)
      .reverse()
      .slice(-12);
    const rollingForm = batChrono.map((inn, idx) => {
      const win = batChrono.slice(Math.max(0, idx - 4), idx + 1);
      const rollAvg = win.reduce((s, w) => s + (w.bat_runs || 0), 0) / win.length;
      return {
        date: inn.match_date,
        opponent: inn.opponent,
        runs: inn.bat_runs || 0,
        balls: inn.bat_balls || 0,
        sr: inn.bat_balls > 0 ? Number(((inn.bat_runs / inn.bat_balls) * 100).toFixed(1)) : 0,
        rollingAvg: Number(rollAvg.toFixed(1)),
      };
    });

    // Entry-point buckets (coherently scoped to effectiveFormat)
    const entryScoped = entryAll.filter(
      (e) => (e.format || "").toUpperCase() === effectiveFormat
    );
    const eMap = new Map<string, { inns: number; runs: number; balls: number; outs: number }>();
    const collapse = { inns: 0, runs: 0, balls: 0, outs: 0 };
    for (const e of entryScoped) {
      const cur = eMap.get(e.entry_bucket) || { inns: 0, runs: 0, balls: 0, outs: 0 };
      const isOut = isOutDismissal(e.dismissal_kind);
      cur.inns += 1;
      cur.runs += e.bat_runs || 0;
      cur.balls += e.bat_balls || 0;
      if (isOut) cur.outs += 1;
      eMap.set(e.entry_bucket, cur);
      if (e.after_collapse) {
        collapse.inns += 1;
        collapse.runs += e.bat_runs || 0;
        collapse.balls += e.bat_balls || 0;
        if (isOut) collapse.outs += 1;
      }
    }
    const order = ["1-3", "4-10", "11-15", "16+", "1-10", "11-25", "26-40", "41+", "1-20", "21-50", "51-80", "81+"];
    const entryBuckets = Array.from(eMap.entries())
      .map(([bucket, s]) => ({
        bucket,
        inns: s.inns,
        runs: s.runs,
        balls: s.balls,
        avg: s.outs > 0 ? Number((s.runs / s.outs).toFixed(1)) : null,
        sr: s.balls > 0 ? Number(((s.runs / s.balls) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => order.indexOf(a.bucket) - order.indexOf(b.bucket));

    // Top matchups (batting & bowling)
    const fmtMatchup = (m: (typeof matchupsBat)[number], opponentKey: "bowler" | "batter") => ({
      opponent: m[opponentKey],
      format: m.format,
      runs: m.runs,
      balls: m.balls,
      dots: m.dots,
      fours: m.fours,
      sixes: m.sixes,
      dismissals: m.dismissals,
      sr: m.balls > 0 ? Number(((m.runs / m.balls) * 100).toFixed(1)) : 0,
      dotPct: m.balls > 0 ? Number(((m.dots / m.balls) * 100).toFixed(1)) : 0,
    });

    const teamsList = Array.from(new Set(allInnings.map((r) => r.team).filter(Boolean))).slice(0, 6);
    const totalMatchesAll = new Set(allInnings.map((r) => r.match_id)).size;

    return NextResponse.json({
      player,
      role,
      style: bowlStyle,
      teams: teamsList,
      availableFormats,
      effectiveFormat,
      selectedFormat: formatParam,
      totalMatchesAll,
      batting,
      bowling,
      dna,
      strengths,
      weaknesses,
      tacticalNotes,
      overHeatmap,
      dismissals: {
        buckets: dismissalCounts,
        totalDismissals: Object.values(dismissalCounts).reduce((a, b) => a + b, 0),
        notOuts: batting.notOuts,
        common: commonDismissalStr,
      },
      rollingForm,
      entryPoints: {
        buckets: entryBuckets,
        collapse: {
          ...collapse,
          avg: collapse.outs > 0 ? Number((collapse.runs / collapse.outs).toFixed(1)) : null,
          sr: collapse.balls > 0 ? Number(((collapse.runs / collapse.balls) * 100).toFixed(1)) : 0,
        },
      },
      matchups: {
        vsBowlers: matchupsBat
          .filter((m) => m.format === effectiveFormat)
          .slice(0, 10)
          .map((m) => fmtMatchup(m, "bowler")),
        vsBatters: matchupsBowl
          .filter((m) => m.format === effectiveFormat)
          .slice(0, 10)
          .map((m) => fmtMatchup(m, "batter")),
      },
      splits: {
        byTeam: buildSplits(allInnings, "team"),
        byTournament: buildSplits(allInnings, "league"),
      },
      recentMatches: scopedInnings.slice(0, 20).map((r) => ({
        id: r.id,
        date: r.match_date,
        opponent: r.opponent,
        team: r.team,
        league: r.league,
        format: r.match_type,
        venue: r.venue,
        batRuns: r.bat_runs,
        batBalls: r.bat_balls,
        fours: r.fours,
        sixes: r.sixes,
        dismissal: r.dismissal_kind,
        bowlBalls: r.bowl_balls,
        bowlRuns: r.bowl_runs,
        bowlWkts: r.bowl_wickets,
      })),
    });
  }

  return NextResponse.json({ error: "Unsupported mode" }, { status: 400 });
}

// POST: Generate AI-powered prescriptive scouting report for ANY player (cached when available)
export async function POST(request: NextRequest) {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Analytics service is temporarily unavailable." }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const player = String(body.player || "").trim();
  const format = String(body.format || "T20").toUpperCase();
  const force = Boolean(body.force);
  const profileSummary = body.profileSummary as Record<string, unknown> | undefined;

  if (!player) {
    return NextResponse.json({ error: "player is required." }, { status: 400 });
  }

  const dataHash = crypto
    .createHash("md5")
    .update(JSON.stringify({ player, format, profileSummary }))
    .digest("hex");

  // Cache key MUST match upsert_scouting_report_cache uppercasing (PLAYER|FORMAT|INTEL)
  const fmtUpper = format.toUpperCase();
  const cacheKey = `${player}|${fmtUpper}|INTEL`;

  if (!force) {
    const cached = await safeSelect<{
      data_hash: string;
      provider: string;
      report_json: Record<string, unknown>;
      updated_at: string;
    }>(
      supabase
        .from("scouting_report_cache")
        .select("data_hash,provider,report_json,updated_at")
        .eq("cache_key", cacheKey)
        .limit(1)
    );
    if (
      cached[0] &&
      cached[0].data_hash === dataHash &&
      cached[0].provider !== "engine" &&
      cached[0].report_json
    ) {
      return NextResponse.json({
        player,
        format: fmtUpper,
        cached: true,
        cachedAt: cached[0].updated_at,
        aiStatus: "live",
        engine: "crease-ai",
        report: cached[0].report_json,
      });
    }
  }

  const systemPrompt = `You are Crease Analytics' Principal Cricket Scout.
Write an actionable, prescriptive scouting report using ONLY the exact numbers provided in the JSON payload.
STRICT RULES:
1. Never invent statistics not present in the payload.
2. Never mention databases, APIs, SQL, vendors, or AI model names.
3. Return ONLY valid JSON matching:
{
  "headline": "Short 5-8 word tactical headline",
  "confidence": "high | moderate | directional",
  "executiveSummary": "2-3 crisp sentences describing the player's DNA, threat level, and best tactical approach.",
  "matchupDirectives": ["3 imperative tactical directives backed by exact numbers"],
  "bowlingOrBattingPlan": ["2-3 specific phase/length/tempo plans"],
  "watchouts": ["1-2 concrete failure risks or sample caveats"]
}`;

  const llm = await callLlmFast({
    systemPrompt,
    userPrompt: JSON.stringify({ player, format: fmtUpper, data: profileSummary }),
    temperature: 0.25,
    maxOutputTokens: 680,
    timeoutMs: 8000,
    jsonMode: true,
  });

  let report: Record<string, unknown> | null = null;
  let aiStatus: "live" | "fallback" = "fallback";
  if (llm.ok) {
    const cleaned = llm.text.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
    try {
      const parsed = JSON.parse(cleaned);
      if (parsed && parsed.executiveSummary && Array.isArray(parsed.matchupDirectives)) {
        report = parsed;
        aiStatus = "live";
      }
    } catch {
      report = null;
    }
  }

  if (!report) {
    report = {
      headline: `${player} — ${fmtUpper} Tactical Briefing`,
      confidence: "moderate",
      executiveSummary:
        "Generated from live performance splits and DNA metrics. Use the phase and matchup tabs to target peak threat windows and pressure zones.",
      matchupDirectives: [
        "Set tight ring fields during early deliveries to build consecutive dot-ball pressure.",
        "Adjust bowling discipline based on the player's strongest phase strike rate or economy split.",
        "Review recent multi-format adaptability rows before finalizing match-day matchups.",
      ],
      bowlingOrBattingPlan: [
        "Prioritize wicket-taking variations before the 15-ball comfort threshold.",
        "Cross-reference venue pace/spin bias on Pitch Reports prior to selecting match-ups.",
      ],
      watchouts: [
        "AI briefing service was temporarily busy; showing structured tactical guidance from live metrics.",
      ],
    };
  }

  // Only cache REAL AI reports — never pollute cache with fallback text during transient outages
  if (aiStatus === "live" && llm.ok) {
    try {
      await supabase.rpc("upsert_scouting_report_cache", {
        p_player: player,
        p_format: `${fmtUpper}|INTEL`,
        p_data_hash: dataHash,
        p_provider: llm.provider,
        p_report_json: report,
        p_balls: Number((profileSummary?.batting as { balls?: number } | undefined)?.balls || 0),
      });
    } catch (err) {
      console.error("[Crease AI] scouting_report_cache write failed:", err);
    }
  }

  return NextResponse.json({
    player,
    format: fmtUpper,
    cached: false,
    aiStatus,
    engine: "crease-ai",
    report,
  });
}
