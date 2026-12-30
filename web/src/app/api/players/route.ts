import { NextRequest, NextResponse } from "next/server";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { PlayerInningRow } from "@/lib/analysis";

export const dynamic = "force-dynamic";

interface PlayerAgg {
  player: string;
  team: string;
  leagues: Set<string>;
  matchesSet: Set<string>;
  batInnings: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  dots: number;
  highScore: number;
  ppRuns: number;
  ppBalls: number;
  midRuns: number;
  midBalls: number;
  deathRuns: number;
  deathBalls: number;
  bowlBalls: number;
  bowlRuns: number;
  bowlWkts: number;
  bowlDots: number;
  bowlMaidens: number;
  bowlWides: number;
  bowlNoballs: number;
}

async function fetchAllPlayerRows(
  league: string,
  query: string
): Promise<{ rows: PlayerInningRow[]; error: string | null }> {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return { rows: [], error: "Database connection is not configured." };
  }

  const pageSize = 1000;
  const maxPages = 15; // Supports up to 15,000 rows cleanly without timeouts
  const collected: PlayerInningRow[] = [];

  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const to = from + pageSize - 1;

    let req = supabase
      .from("cricsheet_player_innings")
      .select("*")
      .order("match_date", { ascending: false })
      .range(from, to);

    if (league && league !== "all") {
      req = req.eq("league", league);
    }
    if (query) {
      req = req.or(`player.ilike.%${query}%,team.ilike.%${query}%`);
    }

    const { data, error } = await req;
    if (error) {
      return { rows: [], error: error.message };
    }
    const batch = (data as PlayerInningRow[]) || [];
    collected.push(...batch);
    if (batch.length < pageSize) {
      break;
    }
  }

  return { rows: collected, error: null };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const league = (searchParams.get("league") || "all").toLowerCase();
  const mode = searchParams.get("mode") === "bowling" ? "bowling" : "batting";
  const q = (searchParams.get("q") || "").trim();
  const detailPlayer = (searchParams.get("player") || "").trim();

  // Detail endpoint: return full match-by-match log for one specific player
  if (detailPlayer) {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      return NextResponse.json({ error: "Database not configured" }, { status: 500 });
    }
    let req = supabase
      .from("cricsheet_player_innings")
      .select("*")
      .eq("player", detailPlayer)
      .order("match_date", { ascending: false })
      .limit(100);
    if (league && league !== "all") {
      req = req.eq("league", league);
    }
    const { data, error } = await req;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ player: detailPlayer, rows: data || [] });
  }

  const { rows, error } = await fetchAllPlayerRows(league, q);
  if (error) {
    return NextResponse.json({ error }, { status: 500 });
  }

  const map = new Map<string, PlayerAgg>();
  const leaguesSet = new Set<string>();

  for (const r of rows) {
    leaguesSet.add(r.league);
    const cur = map.get(r.player) || {
      player: r.player,
      team: r.team,
      leagues: new Set<string>(),
      matchesSet: new Set<string>(),
      batInnings: 0,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      dots: 0,
      highScore: 0,
      ppRuns: 0,
      ppBalls: 0,
      midRuns: 0,
      midBalls: 0,
      deathRuns: 0,
      deathBalls: 0,
      bowlBalls: 0,
      bowlRuns: 0,
      bowlWkts: 0,
      bowlDots: 0,
      bowlMaidens: 0,
      bowlWides: 0,
      bowlNoballs: 0,
    };

    cur.team = cur.team || r.team;
    cur.leagues.add(r.league);
    cur.matchesSet.add(r.match_id);

    if ((r.bat_balls || 0) > 0 || (r.bat_runs || 0) > 0) {
      cur.batInnings += 1;
      if ((r.bat_runs || 0) > cur.highScore) cur.highScore = r.bat_runs || 0;
    }
    cur.runs += r.bat_runs || 0;
    cur.balls += r.bat_balls || 0;
    cur.fours += r.fours || 0;
    cur.sixes += r.sixes || 0;
    cur.dots += r.bat_dots || 0;
    cur.ppRuns += r.pp_runs || 0;
    cur.ppBalls += r.pp_balls || 0;
    cur.midRuns += r.mid_runs || 0;
    cur.midBalls += r.mid_balls || 0;
    cur.deathRuns += r.death_runs || 0;
    cur.deathBalls += r.death_balls || 0;
    cur.bowlBalls += r.bowl_balls || 0;
    cur.bowlRuns += r.bowl_runs || 0;
    cur.bowlWkts += r.bowl_wickets || 0;
    cur.bowlDots += r.bowl_dots || 0;
    cur.bowlMaidens += r.bowl_maidens || 0;
    cur.bowlWides += r.bowl_wides || 0;
    cur.bowlNoballs += r.bowl_noballs || 0;

    map.set(r.player, cur);
  }

  let players = Array.from(map.values()).map((p) => ({
    player: p.player,
    team: p.team,
    leagues: Array.from(p.leagues),
    matches: p.matchesSet.size,
    batInnings: p.batInnings,
    runs: p.runs,
    balls: p.balls,
    fours: p.fours,
    sixes: p.sixes,
    dots: p.dots,
    highScore: p.highScore,
    sr: p.balls > 0 ? Number(((p.runs / p.balls) * 100).toFixed(1)) : 0,
    ppSr: p.ppBalls > 0 ? Number(((p.ppRuns / p.ppBalls) * 100).toFixed(1)) : null,
    midSr: p.midBalls > 0 ? Number(((p.midRuns / p.midBalls) * 100).toFixed(1)) : null,
    deathSr:
      p.deathBalls > 0 ? Number(((p.deathRuns / p.deathBalls) * 100).toFixed(1)) : null,
    bowlBalls: p.bowlBalls,
    bowlOvers: `${Math.floor(p.bowlBalls / 6)}.${p.bowlBalls % 6}`,
    bowlRuns: p.bowlRuns,
    bowlWkts: p.bowlWkts,
    bowlDots: p.bowlDots,
    bowlMaidens: p.bowlMaidens,
    economy: p.bowlBalls > 0 ? Number((p.bowlRuns / (p.bowlBalls / 6)).toFixed(2)) : null,
    dotPct:
      p.bowlBalls > 0 ? Number(((p.bowlDots / p.bowlBalls) * 100).toFixed(1)) : null,
  }));

  if (mode === "batting") {
    players = players
      .filter((p) => (q ? true : p.balls > 0))
      .sort((a, b) => b.runs - a.runs || b.balls - a.balls);
  } else {
    players = players
      .filter((p) => (q ? true : p.bowlBalls > 0))
      .sort((a, b) => b.bowlWkts - a.bowlWkts || (a.economy ?? 99) - (b.economy ?? 99));
  }

  return NextResponse.json({
    totalRowsScanned: rows.length,
    totalPlayers: players.length,
    leagues: Array.from(leaguesSet).sort(),
    players: players.slice(0, q ? 100 : 60),
  });
}
