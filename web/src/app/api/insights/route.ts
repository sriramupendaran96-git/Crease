import { NextRequest, NextResponse } from "next/server";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import type {
  PlayerBattingMetric,
  VenueBiasIndex,
  VenueBowlerTypeStat,
} from "@/lib/tacticalEngine";

export const dynamic = "force-dynamic";

interface RawMatchRow {
  match_id: string;
  match_type: string | null;
  venue: string | null;
  team_1: string | null;
  team_2: string | null;
  toss_winner: string | null;
  toss_decision: string | null;
  winner: string | null;
  innings_summary: Array<{
    inning?: number;
    team?: string;
    runs?: number;
    wickets?: number;
    overs?: number;
    run_rate?: number;
  }> | null;
}

interface RawPlayerInning {
  player: string;
  match_id: string;
  match_date: string | null;
  venue: string | null;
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
}

function normalizeFormat(v: string | null | undefined): string {
  return (v || "").trim().toUpperCase();
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function computeSimilarity(
  target: PlayerBattingMetric,
  pool: PlayerBattingMetric[]
): Array<{
  player: string;
  similarityPct: number;
  runs: number;
  balls: number;
  sr: number | null;
  bpd: number | null;
  bpb: number | null;
  rotationIdx: number | null;
  dotPct: number | null;
}> {
  const features: Array<{
    key: keyof PlayerBattingMetric;
    weight: number;
  }> = [
    { key: "strike_rate", weight: 1.4 },
    { key: "bpd", weight: 1.0 },
    { key: "bpb", weight: 1.2 },
    { key: "dot_ball_pct", weight: 1.1 },
    { key: "boundary_pct", weight: 1.1 },
    { key: "rotation_index", weight: 1.2 },
    { key: "pp_sr", weight: 0.7 },
    { key: "mid_sr", weight: 0.8 },
    { key: "death_sr", weight: 0.7 },
  ];

  const stats = features.map((f) => {
    const vals = pool
      .map((p) => Number(p[f.key]))
      .filter((v) => Number.isFinite(v));
    const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    const variance = vals.length
      ? vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length
      : 1;
    const std = Math.sqrt(variance) || 1;
    return { ...f, mean, std };
  });

  const targetVec = stats.map((s) => {
    const raw = target[s.key];
    return raw !== null && raw !== undefined && Number.isFinite(Number(raw))
      ? (Number(raw) - s.mean) / s.std
      : 0;
  });

  const scored = pool
    .filter((p) => p.player !== target.player)
    .map((cand) => {
      let sumSq = 0;
      let totalW = 0;
      for (let i = 0; i < stats.length; i++) {
        const raw = cand[stats[i].key];
        if (raw === null || raw === undefined || !Number.isFinite(Number(raw))) continue;
        const z = (Number(raw) - stats[i].mean) / stats[i].std;
        sumSq += stats[i].weight * (targetVec[i] - z) ** 2;
        totalW += stats[i].weight;
      }
      const dist = totalW > 0 ? Math.sqrt(sumSq / totalW) : 99;
      // Convert standardized Euclidean distance to intuitive 0–100 similarity %
      const sim = Math.round(clamp(100 * Math.exp(-dist * 0.55), 0, 99.9));
      return {
        player: cand.player,
        similarityPct: sim,
        runs: cand.runs,
        balls: cand.balls,
        sr: cand.strike_rate,
        bpd: cand.bpd,
        bpb: cand.bpb,
        rotationIdx: cand.rotation_index,
        dotPct: cand.dot_ball_pct,
      };
    });

  scored.sort((a, b) => b.similarityPct - a.similarityPct);
  return scored.slice(0, 5);
}

export async function GET(request: NextRequest) {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode") || "overview";
  const format = normalizeFormat(searchParams.get("format") || "T20");
  const minBalls = Number(searchParams.get("minBalls") || (format === "TEST" ? 120 : 40));

  // 1) Overview: Scatter data (BPD vs BPB), Venue & Toss Bias Index, Context-Adjusted Impact top knocks
  if (mode === "overview") {
    const [batRes, biasRes, bowlerRes, matchesRes] = await Promise.all([
      supabase
        .from("player_batting_metrics")
        .select("*")
        .eq("format", format)
        .gte("balls", minBalls)
        .order("runs", { ascending: false })
        .limit(180),
      supabase
        .from("venue_bias_index")
        .select("*")
        .eq("format", format)
        .order("matches_played", { ascending: false })
        .limit(80),
      supabase
        .from("venue_bowler_type_stats")
        .select("*")
        .eq("format", format)
        .limit(400),
      supabase
        .from("cricsheet_matches")
        .select("match_id,match_type,venue,team_1,team_2,toss_winner,toss_decision,winner,innings_summary")
        .eq("match_type", format)
        .order("match_date", { ascending: false })
        .limit(350),
    ]);

    const batters = ((batRes.data as PlayerBattingMetric[]) || []).filter(
      (b) => b.bpd !== null && b.bpb !== null && Number(b.bpd) > 0 && Number(b.bpb) > 0
    );

    const biasMap = new Map<string, VenueBiasIndex>();
    for (const row of (biasRes.data as VenueBiasIndex[]) || []) {
      biasMap.set(row.venue, row);
    }

    const bowlerMap = new Map<string, { pace?: VenueBowlerTypeStat; spin?: VenueBowlerTypeStat }>();
    for (const row of (bowlerRes.data as VenueBowlerTypeStat[]) || []) {
      const entry = bowlerMap.get(row.venue) || {};
      if (row.bowler_type === "pace") entry.pace = row;
      if (row.bowler_type === "spin") entry.spin = row;
      bowlerMap.set(row.venue, entry);
    }

    // Compute Win % Batting First vs Chasing per venue from toss + winner columns
    const tossStats = new Map<string, { batFirstWins: number; chaseWins: number; decided: number }>();
    const matchParMap = new Map<string, { parRpo: number; parTotal: number; venue: string }>();

    for (const m of (matchesRes.data as RawMatchRow[]) || []) {
      const inns = Array.isArray(m.innings_summary) ? m.innings_summary : [];
      if (inns.length >= 1) {
        const totalRuns = inns.reduce((s, x) => s + Number(x.runs || 0), 0);
        const totalOvers = inns.reduce((s, x) => s + Number(x.overs || 0), 0);
        if (totalOvers > 0) {
          matchParMap.set(m.match_id, {
            parRpo: totalRuns / totalOvers,
            parTotal: totalRuns / inns.length,
            venue: m.venue || "Unknown",
          });
        }
      }

      if (!m.venue || !m.winner || !m.toss_winner || !m.toss_decision) continue;
      const t1 = m.toss_winner;
      const dec = m.toss_decision.toLowerCase();
      const batFirstTeam =
        dec === "bat" ? t1 : m.team_1 === t1 ? m.team_2 : m.team_1;
      if (!batFirstTeam) continue;

      const cur = tossStats.get(m.venue) || { batFirstWins: 0, chaseWins: 0, decided: 0 };
      cur.decided += 1;
      if (m.winner === batFirstTeam) {
        cur.batFirstWins += 1;
      } else {
        cur.chaseWins += 1;
      }
      tossStats.set(m.venue, cur);
    }

    const venues = Array.from(biasMap.values())
      .map((vb) => {
        const bw = bowlerMap.get(vb.venue);
        const ts = tossStats.get(vb.venue);
        return {
          venue: vb.venue,
          matchesPlayed: vb.matches_played,
          avgTotalRuns: vb.avg_total_runs,
          globalFormatAvgRuns: vb.global_format_avg_runs,
          venueBiasIndex: vb.venue_bias_index,
          paceRpo: bw?.pace?.runs_per_over ?? null,
          paceWktPct: bw?.pace?.wicket_pct ?? null,
          paceBalls: bw?.pace?.balls ?? 0,
          spinRpo: bw?.spin?.runs_per_over ?? null,
          spinWktPct: bw?.spin?.wicket_pct ?? null,
          spinBalls: bw?.spin?.balls ?? 0,
          batFirstWinPct:
            ts && ts.decided > 0 ? Math.round((ts.batFirstWins / ts.decided) * 100) : null,
          chaseWinPct:
            ts && ts.decided > 0 ? Math.round((ts.chaseWins / ts.decided) * 100) : null,
          decidedMatches: ts?.decided ?? 0,
        };
      })
      .sort((a, b) => b.matchesPlayed - a.matchesPlayed)
      .slice(0, 40);

    // Compute Context-Adjusted Impact Score (0–100) on recent knocks in this format
    const matchIds = Array.from(matchParMap.keys()).slice(0, 120);
    let impactKnocks: Array<{
      player: string;
      team: string;
      opponent: string;
      venue: string;
      matchDate: string | null;
      runs: number;
      balls: number;
      sr: number;
      matchParRpo: number;
      impactScore: number;
    }> = [];

    if (matchIds.length > 0) {
      const innRes = await supabase
        .from("cricsheet_player_innings")
        .select("player,match_id,match_date,venue,team,opponent,bat_runs,bat_balls")
        .in("match_id", matchIds)
        .gte("bat_balls", format === "TEST" ? 40 : 18)
        .order("bat_runs", { ascending: false })
        .limit(350);

      const scored = ((innRes.data as RawPlayerInning[]) || [])
        .map((row) => {
          const par = matchParMap.get(row.match_id);
          if (!par || par.parRpo <= 0 || row.bat_balls <= 0) return null;
          const parSr = (par.parRpo / 6) * 100;
          const sr = (row.bat_runs / row.bat_balls) * 100;
          const runShare = row.bat_runs / Math.max(par.parTotal, 40);
          const srRel = sr / Math.max(parSr, 40);
          // Blend share of team par + pace relative to pitch conditions into 0–100 score
          const rawScore = 58 * clamp(runShare / 0.45, 0, 1.35) + 42 * clamp(srRel / 1.35, 0, 1.3);
          const impactScore = Math.round(clamp(rawScore * 0.78, 10, 99));
          return {
            player: row.player,
            team: row.team,
            opponent: row.opponent,
            venue: row.venue || par.venue,
            matchDate: row.match_date,
            runs: row.bat_runs,
            balls: row.bat_balls,
            sr: Number(sr.toFixed(1)),
            matchParRpo: Number(par.parRpo.toFixed(2)),
            impactScore,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      scored.sort((a, b) => b.impactScore - a.impactScore || b.runs - a.runs);
      impactKnocks = scored.slice(0, 15);
    }

    return NextResponse.json({
      format,
      minBalls,
      scatter: batters,
      venues,
      impactKnocks,
    });
  }

  // 2) Player Deep Dive: Similarity Engine + Dismissal Breakdown + Rolling Form Sparkline
  if (mode === "player") {
    const player = (searchParams.get("player") || "").trim();
    if (!player) {
      return NextResponse.json({ error: "player parameter required" }, { status: 400 });
    }

    const [poolRes, inningsRes] = await Promise.all([
      supabase
        .from("player_batting_metrics")
        .select("*")
        .eq("format", format)
        .gte("balls", format === "TEST" ? 60 : 25)
        .order("runs", { ascending: false })
        .limit(400),
      supabase
        .from("cricsheet_player_innings")
        .select(
          "player,match_id,match_date,venue,team,opponent,bat_runs,bat_balls,fours,sixes,bat_dots,dismissal_kind,pp_runs,pp_balls,mid_runs,mid_balls,death_runs,death_balls"
        )
        .eq("player", player)
        .eq("match_type", format)
        .order("match_date", { ascending: false })
        .limit(30),
    ]);

    const pool = (poolRes.data as PlayerBattingMetric[]) || [];
    let target = pool.find((p) => p.player === player) || null;
    if (!target) {
      const single = await supabase
        .from("player_batting_metrics")
        .select("*")
        .eq("player", player)
        .eq("format", format)
        .limit(1);
      target = ((single.data as PlayerBattingMetric[]) || [])[0] || null;
    }

    const similar = target ? computeSimilarity(target, pool) : [];

    // Dismissal mode stacked bar breakdown
    const rawInns = ((inningsRes.data as RawPlayerInning[]) || []).filter(
      (r) => (r.bat_balls || 0) > 0 || r.dismissal_kind
    );
    const buckets: Record<string, number> = {
      Caught: 0,
      "Bowled / LBW": 0,
      "Run Out": 0,
      Stumped: 0,
      Other: 0,
    };
    let notOuts = 0;

    for (const r of rawInns) {
      const k = (r.dismissal_kind || "").trim().toLowerCase();
      if (!k || k === "not out" || k === "retired hurt") {
        notOuts += 1;
        continue;
      }
      if (k.includes("caught")) buckets.Caught += 1;
      else if (k.includes("bowled") || k.includes("lbw")) buckets["Bowled / LBW"] += 1;
      else if (k.includes("run out")) buckets["Run Out"] += 1;
      else if (k.includes("stumped")) buckets.Stumped += 1;
      else buckets.Other += 1;
    }

    const totalDismissals = Object.values(buckets).reduce((a, b) => a + b, 0);

    // Rolling form sparkline (chronological oldest -> newest for up to last 12 innings)
    const chrono = [...rawInns].reverse().slice(-12);
    const rollingForm = chrono.map((inn, idx) => {
      const windowSlice = chrono.slice(Math.max(0, idx - 4), idx + 1);
      const rollAvg =
        windowSlice.reduce((s, w) => s + (w.bat_runs || 0), 0) / windowSlice.length;
      const sr =
        (inn.bat_balls || 0) > 0
          ? Number((((inn.bat_runs || 0) / inn.bat_balls) * 100).toFixed(1))
          : 0;
      return {
        date: inn.match_date,
        opponent: inn.opponent,
        runs: inn.bat_runs || 0,
        balls: inn.bat_balls || 0,
        sr,
        rollingAvg: Number(rollAvg.toFixed(1)),
      };
    });

    return NextResponse.json({
      player,
      format,
      target,
      similar,
      dismissals: {
        buckets,
        totalDismissals,
        notOuts,
      },
      rollingForm,
    });
  }

  return NextResponse.json({ error: "Unsupported mode" }, { status: 400 });
}
