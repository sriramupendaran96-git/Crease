import { NextRequest, NextResponse } from "next/server";
import { createBrowserSupabaseClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

async function safeSelect<T>(
  promise: PromiseLike<{ data: unknown; error: { message?: string } | null }>
): Promise<{ rows: T[]; missing: boolean; error: string | null }> {
  try {
    const { data, error } = await promise;
    if (error) {
      const msg = error.message || "";
      const missing = msg.includes("schema cache") || msg.includes("does not exist");
      return { rows: [], missing, error: msg };
    }
    return { rows: (data as T[]) || [], missing: false, error: null };
  } catch (err) {
    return { rows: [], missing: false, error: String(err) };
  }
}

export async function GET(request: NextRequest) {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode") || "status";
  const format = (searchParams.get("format") || "T20").toUpperCase();
  const player = (searchParams.get("player") || "").trim();

  if (mode === "status") {
    const [m, e, b] = await Promise.all([
      safeSelect<{ id: string }>(supabase.from("cricsheet_matchups").select("id").limit(1)),
      safeSelect<{ id: string }>(supabase.from("cricsheet_entry_points").select("id").limit(1)),
      safeSelect<{ id: string }>(supabase.from("cricsheet_bowler_overs").select("id").limit(1)),
    ]);
    return NextResponse.json({
      live: {
        matchups: !m.missing && m.rows.length > 0,
        entryPoints: !e.missing && e.rows.length > 0,
        bowlerOvers: !b.missing && b.rows.length > 0,
      },
      tablesCreated: !m.missing && !e.missing && !b.missing,
    });
  }

  // 1) Individual Matchup Matrix: batter vs every bowler faced
  if (mode === "matchups") {
    if (!player) {
      const top = await safeSelect<{ batter: string; balls: number }>(
        supabase
          .from("cricsheet_matchups")
          .select("batter,balls")
          .eq("format", format)
          .order("balls", { ascending: false })
          .limit(200)
      );
      if (top.missing) return NextResponse.json({ missing: true, rows: [], suggested: [] });
      return NextResponse.json({
        missing: false,
        rows: [],
        suggested: Array.from(new Set(top.rows.map((r) => r.batter))).slice(0, 30),
      });
    }

    const res = await safeSelect<{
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
        .eq("format", format)
        .order("balls", { ascending: false })
        .limit(120)
    );
    if (res.missing) return NextResponse.json({ missing: true, rows: [] });

    const enriched = res.rows.map((r) => ({
      ...r,
      sr: r.balls > 0 ? Number(((r.runs / r.balls) * 100).toFixed(1)) : 0,
      dotPct: r.balls > 0 ? Number(((r.dots / r.balls) * 100).toFixed(1)) : 0,
    }));
    return NextResponse.json({ missing: false, player, format, rows: enriched });
  }

  // 2) Entry-Point Analysis: group batter's innings by entry over bucket & collapse state
  if (mode === "entry") {
    let req = supabase
      .from("cricsheet_entry_points")
      .select("batter,entry_bucket,after_collapse,bat_runs,bat_balls,fours,sixes,bat_dots,dismissal_kind")
      .eq("format", format)
      .limit(1000);
    if (player) {
      req = req.eq("batter", player);
    }

    const res = await safeSelect<{
      batter: string;
      entry_bucket: string;
      after_collapse: boolean;
      bat_runs: number;
      bat_balls: number;
      fours: number;
      sixes: number;
      bat_dots: number;
      dismissal_kind: string | null;
    }>(req);
    if (res.missing) return NextResponse.json({ missing: true, buckets: [], collapse: null });

    const bucketsMap = new Map<
      string,
      { inns: number; runs: number; balls: number; dots: number; bnds: number; outs: number }
    >();
    const collapseAgg = { inns: 0, runs: 0, balls: 0, outs: 0 };

    for (const r of res.rows) {
      const cur = bucketsMap.get(r.entry_bucket) || {
        inns: 0,
        runs: 0,
        balls: 0,
        dots: 0,
        bnds: 0,
        outs: 0,
      };
      const isOut =
        !!r.dismissal_kind &&
        !["not out", "retired hurt"].includes(r.dismissal_kind.toLowerCase());
      cur.inns += 1;
      cur.runs += r.bat_runs || 0;
      cur.balls += r.bat_balls || 0;
      cur.dots += r.bat_dots || 0;
      cur.bnds += (r.fours || 0) + (r.sixes || 0);
      if (isOut) cur.outs += 1;
      bucketsMap.set(r.entry_bucket, cur);

      if (r.after_collapse) {
        collapseAgg.inns += 1;
        collapseAgg.runs += r.bat_runs || 0;
        collapseAgg.balls += r.bat_balls || 0;
        if (isOut) collapseAgg.outs += 1;
      }
    }

    const order = ["1-3", "4-10", "11-15", "16+", "1-10", "11-25", "26-40", "41+", "1-20", "21-50", "51-80", "81+"];
    const buckets = Array.from(bucketsMap.entries())
      .map(([bucket, s]) => ({
        bucket,
        inns: s.inns,
        runs: s.runs,
        balls: s.balls,
        avg: s.outs > 0 ? Number((s.runs / s.outs).toFixed(1)) : null,
        sr: s.balls > 0 ? Number(((s.runs / s.balls) * 100).toFixed(1)) : 0,
        dotPct: s.balls > 0 ? Number(((s.dots / s.balls) * 100).toFixed(1)) : 0,
        bndPct: s.balls > 0 ? Number(((s.bnds / s.balls) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => order.indexOf(a.bucket) - order.indexOf(b.bucket));

    return NextResponse.json({
      missing: false,
      player: player || "All Batters",
      format,
      buckets,
      collapse: {
        ...collapseAgg,
        avg: collapseAgg.outs > 0 ? Number((collapseAgg.runs / collapseAgg.outs).toFixed(1)) : null,
        sr:
          collapseAgg.balls > 0
            ? Number(((collapseAgg.runs / collapseAgg.balls) * 100).toFixed(1))
            : 0,
      },
    });
  }

  // 3) Bowling Over-Distribution Heatmap (Overs 1..20 or 1..50)
  if (mode === "heatmap") {
    if (!player) {
      const top = await safeSelect<{ bowler: string; balls: number }>(
        supabase
          .from("cricsheet_bowler_overs")
          .select("bowler,balls")
          .eq("format", format)
          .order("balls", { ascending: false })
          .limit(200)
      );
      if (top.missing) return NextResponse.json({ missing: true, overs: [], suggested: [] });
      return NextResponse.json({
        missing: false,
        overs: [],
        suggested: Array.from(new Set(top.rows.map((r) => r.bowler))).slice(0, 30),
      });
    }

    const res = await safeSelect<{
      bowler: string;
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
        .select("*")
        .eq("bowler", player)
        .eq("format", format)
        .order("over_number", { ascending: true })
    );
    if (res.missing) return NextResponse.json({ missing: true, overs: [] });

    const maxOver =
      format === "T20" || format === "IT20"
        ? 20
        : format === "ODI" || format === "ODM"
        ? 50
        : Math.max(90, ...res.rows.map((r) => r.over_number || 0));
    const byOver = new Map(res.rows.map((r) => [r.over_number, r]));
    const overs = [];
    let ppBalls = 0;
    let midBalls = 0;
    let deathBalls = 0;

    for (let o = 1; o <= maxOver; o++) {
      const row = byOver.get(o);
      const balls = row?.balls ?? 0;
      const runs = row?.runs ?? 0;
      const wickets = row?.wickets ?? 0;
      if (format === "T20" || format === "IT20") {
        if (o <= 6) ppBalls += balls;
        else if (o <= 15) midBalls += balls;
        else deathBalls += balls;
      } else {
        if (o <= 10) ppBalls += balls;
        else if (o <= 40) midBalls += balls;
        else deathBalls += balls;
      }
      overs.push({
        over: o,
        balls,
        runs,
        wickets,
        spells: row?.spells ?? 0,
        economy: balls > 0 ? Number(((runs * 6) / balls).toFixed(2)) : null,
      });
    }

    let role = "Multi-Phase Bowler";
    const total = ppBalls + midBalls + deathBalls;
    if (total > 0) {
      if (ppBalls / total >= 0.48) role = "New Ball Enforcer";
      else if (deathBalls / total >= 0.35) role = "Death Specialist";
      else if (midBalls / total >= 0.55) role = "Middle-Over Container";
    }

    return NextResponse.json({ missing: false, bowler: player, format, role, overs });
  }

  return NextResponse.json({ error: "Unsupported mode" }, { status: 400 });
}
