import { NextRequest, NextResponse } from "next/server";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import {
  activeAIProvider,
  buildMatchupReport,
  buildPlayerScoutingReport,
  MetricChip,
  PlayerBattingMetric,
  synthesizeWithLLM,
  TeamPhaseShiftMetric,
  VenueBiasIndex,
  VenueBowlerTypeStat,
} from "@/lib/tacticalEngine";

export const dynamic = "force-dynamic";

async function safeSelect<T>(
  queryPromise: PromiseLike<{ data: unknown; error: { message?: string } | null }>
): Promise<{ rows: T[]; missing: boolean; error: string | null }> {
  try {
    const { data, error } = await queryPromise;
    if (error) {
      const msg = error.message || "";
      const isMissing = msg.includes("schema cache") || msg.includes("does not exist");
      return { rows: [], missing: isMissing, error: msg };
    }
    return { rows: (data as T[]) || [], missing: false, error: null };
  } catch (err) {
    return { rows: [], missing: false, error: String(err) };
  }
}

export async function GET(request: NextRequest) {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Database connection is not configured." }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode") || "options";
  const format = (searchParams.get("format") || "T20").toUpperCase();

  // 1) Bootstrap dropdown options + live view status
  if (mode === "options") {
    const [playersRes, teamsRes, venueBowlerRes, venueBiasRes] = await Promise.all([
      safeSelect<{ player: string; format: string; runs: number; balls: number }>(
        supabase
          .from("player_batting_metrics")
          .select("player,format,runs,balls")
          .order("runs", { ascending: false })
          .limit(300)
      ),
      safeSelect<{ team: string; format: string; innings: number }>(
        supabase
          .from("team_phase_shift_metrics")
          .select("team,format,innings")
          .order("innings", { ascending: false })
          .limit(300)
      ),
      safeSelect<{ venue: string; format: string; balls: number }>(
        supabase
          .from("venue_bowler_type_stats")
          .select("venue,format,balls")
          .order("balls", { ascending: false })
          .limit(300)
      ),
      safeSelect<{ venue: string; format: string }>(
        supabase.from("venue_bias_index").select("venue,format").limit(5)
      ),
    ]);

    const formatSet = new Set<string>();
    playersRes.rows.forEach((r) => formatSet.add(r.format));
    teamsRes.rows.forEach((r) => formatSet.add(r.format));

    const uniquePlayers = Array.from(new Set(playersRes.rows.map((r) => r.player)));
    const uniqueTeams = Array.from(new Set(teamsRes.rows.map((r) => r.team))).sort();
    const uniqueVenues = Array.from(new Set(venueBowlerRes.rows.map((r) => r.venue))).sort();

    return NextResponse.json({
      players: uniquePlayers,
      teams: uniqueTeams,
      venues: uniqueVenues,
      formats: Array.from(formatSet).sort(),
      aiProvider: activeAIProvider(),
      viewsLive: {
        player_batting_metrics: !playersRes.missing && !playersRes.error,
        team_phase_shift_metrics: !teamsRes.missing && !teamsRes.error,
        venue_bowler_type_stats: !venueBowlerRes.missing && !venueBowlerRes.error,
        venue_bias_index: !venueBiasRes.missing && !venueBiasRes.error,
      },
    });
  }

  // 1b) Full-table server-side player search (no 300-row cutoff!)
  if (mode === "search") {
    const q = (searchParams.get("q") || "").trim();
    let req = supabase
      .from("player_batting_metrics")
      .select("player,format,runs,balls")
      .order("runs", { ascending: false })
      .limit(80);
    if (format && format !== "ALL") {
      req = req.eq("format", format);
    }
    if (q) {
      req = req.ilike("player", `%${q}%`);
    }
    const res = await safeSelect<{ player: string; format: string; runs: number; balls: number }>(req);
    // Fallback across all formats if empty within the selected format
    let rows = res.rows;
    if (rows.length === 0 && q) {
      const anyFmt = await safeSelect<{ player: string; format: string; runs: number; balls: number }>(
        supabase
          .from("player_batting_metrics")
          .select("player,format,runs,balls")
          .ilike("player", `%${q}%`)
          .order("runs", { ascending: false })
          .limit(80)
      );
      rows = anyFmt.rows;
    }
    return NextResponse.json({
      players: Array.from(new Set(rows.map((r) => r.player))),
    });
  }

  // 2) Player Scouting Report
  if (mode === "player") {
    const player = (searchParams.get("player") || "").trim();
    if (!player) {
      return NextResponse.json({ error: "player parameter is required" }, { status: 400 });
    }

    const res = await safeSelect<PlayerBattingMetric>(
      supabase
        .from("player_batting_metrics")
        .select("*")
        .eq("player", player)
        .eq("format", format)
        .limit(1)
    );

    let metric = res.rows[0] || null;
    if (!metric) {
      const fallback = await safeSelect<PlayerBattingMetric>(
        supabase
          .from("player_batting_metrics")
          .select("*")
          .eq("player", player)
          .order("balls", { ascending: false })
          .limit(1)
      );
      metric = fallback.rows[0] || null;
    }

    if (!metric) {
      return NextResponse.json({ error: `No batting metrics found for ${player}` }, { status: 404 });
    }

    const report = buildPlayerScoutingReport(metric);
    const llm = await synthesizeWithLLM(
      "You are Crease Pulse's elite cricket analyst. Write a sharp, concise 3-sentence plain-English scouting report using ONLY the exact pre-calculated JSON stats supplied. Never invent numbers.",
      JSON.stringify({ player: metric.player, format: metric.format, stats: metric, base: report })
    );

    return NextResponse.json({
      metric,
      report: llm ? { ...report, summary: llm.text } : report,
      engine: llm ? llm.provider : "engine",
    });
  }

  // 3) Head-to-Head Tactical Matchup
  if (mode === "matchup") {
    const teamAName = (searchParams.get("teamA") || "").trim();
    const teamBName = (searchParams.get("teamB") || "").trim();
    const venue = (searchParams.get("venue") || "").trim();

    const [teamRes, venueStatsRes, venueBiasRes] = await Promise.all([
      safeSelect<TeamPhaseShiftMetric>(
        supabase
          .from("team_phase_shift_metrics")
          .select("*")
          .eq("format", format)
          .in("team", [teamAName, teamBName].filter(Boolean))
      ),
      venue
        ? safeSelect<VenueBowlerTypeStat>(
            supabase
              .from("venue_bowler_type_stats")
              .select("*")
              .eq("venue", venue)
              .eq("format", format)
          )
        : Promise.resolve({ rows: [] as VenueBowlerTypeStat[], missing: false, error: null }),
      venue
        ? safeSelect<VenueBiasIndex>(
            supabase
              .from("venue_bias_index")
              .select("*")
              .eq("venue", venue)
              .eq("format", format)
              .limit(1)
          )
        : Promise.resolve({ rows: [] as VenueBiasIndex[], missing: false, error: null }),
    ]);

    const teamA = teamRes.rows.find((r) => r.team === teamAName) || null;
    const teamB = teamRes.rows.find((r) => r.team === teamBName) || null;
    const venueBias = venueBiasRes.rows[0] || null;

    const report = buildMatchupReport(teamA, teamB, venueStatsRes.rows, venueBias, format);
    const llm = await synthesizeWithLLM(
      "You are Crease Pulse's tactical match analyst. Write a sharp 3-sentence pre-match summary using ONLY the provided pre-calculated metrics. Never invent stats.",
      JSON.stringify({ format, teamA, teamB, venue, venueStats: venueStatsRes.rows, venueBias })
    );

    return NextResponse.json({
      teamA,
      teamB,
      venueStats: venueStatsRes.rows,
      venueBias,
      venueBiasLive: !venueBiasRes.missing,
      report: llm ? { ...report, summary: llm.text } : report,
      engine: llm ? llm.provider : "engine",
    });
  }

  return NextResponse.json({ error: "Unsupported mode" }, { status: 400 });
}

const TEAM_ALIASES: Record<string, string[]> = {
  rcb: ["Royal Challengers Bengaluru", "Royal Challengers Bangalore"],
  csk: ["Chennai Super Kings"],
  mi: ["Mumbai Indians"],
  kkr: ["Kolkata Knight Riders"],
  srh: ["Sunrisers Hyderabad"],
  rr: ["Rajasthan Royals"],
  pbks: ["Punjab Kings"],
  kxip: ["Punjab Kings", "Kings XI Punjab"],
  dc: ["Delhi Capitals"],
  lsg: ["Lucknow Super Giants"],
  gt: ["Gujarat Titans"],
  gg: ["Gujarat Giants"],
  upw: ["UP Warriorz"],
  ind: ["India"],
  aus: ["Australia"],
  eng: ["England"],
  sa: ["South Africa"],
  nz: ["New Zealand"],
  pak: ["Pakistan"],
  sl: ["Sri Lanka"],
  wi: ["West Indies"],
  ban: ["Bangladesh"],
  afg: ["Afghanistan"],
  zim: ["Zimbabwe"],
  ire: ["Ireland"],
};

function resolveTeamAliases(qLower: string, knownTeams: string[]): string[] {
  const hits = new Set<string>();
  for (const t of knownTeams) {
    if (qLower.includes(t.toLowerCase())) hits.add(t);
  }
  for (const [alias, fullNames] of Object.entries(TEAM_ALIASES)) {
    const re = new RegExp(`\\b${alias}\\b`, "i");
    if (re.test(qLower)) {
      for (const fn of fullNames) hits.add(fn);
    }
  }
  return Array.from(hits);
}

export async function POST(request: NextRequest) {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Database connection is not configured." }, { status: 500 });
  }

  const body = await request.json().catch(() => ({}));
  const question = String(body?.question || "").trim();
  const dropdownFormat = String(body?.format || "T20").toUpperCase();

  if (!question) {
    return NextResponse.json({ error: "Please enter a cricket question." }, { status: 400 });
  }

  const qLower = question.toLowerCase();

  // Detect format, year, and league directly from the question text
  const format = /\btests?\b/.test(qLower)
    ? "TEST"
    : /\bodis?\b|one[- ]day/.test(qLower)
    ? "ODI"
    : /\b(t20s?|it20|ipl|wpl|bbl|psl|cpl|sat|ilt|hnd|sma|rcb|csk|kkr|srh|pbks|lsg|dc|gt)\b/.test(qLower)
    ? "T20"
    : dropdownFormat;

  const yearMatch = qLower.match(/\b(20[0-2]\d)\b/);
  const targetYear = yearMatch ? yearMatch[1] : null;
  const leagueHint = (["ipl", "wpl", "bbl", "psl", "cpl", "sat", "ilt", "hnd", "sma"] as const).find(
    (lg) => new RegExp(`\\b${lg}\\b`).test(qLower)
  );

  // Pull compact pre-calculated context from all 4 Supabase views
  const [playersRes, teamsRes, venueStatsRes, venueBiasRes] = await Promise.all([
    safeSelect<PlayerBattingMetric>(
      supabase
        .from("player_batting_metrics")
        .select("*")
        .eq("format", format)
        .gte("balls", 30)
        .order("runs", { ascending: false })
        .limit(120)
    ),
    safeSelect<TeamPhaseShiftMetric>(
      supabase
        .from("team_phase_shift_metrics")
        .select("*")
        .eq("format", format)
        .order("innings", { ascending: false })
        .limit(60)
    ),
    safeSelect<VenueBowlerTypeStat>(
      supabase
        .from("venue_bowler_type_stats")
        .select("*")
        .eq("format", format)
        .order("balls", { ascending: false })
        .limit(80)
    ),
    safeSelect<VenueBiasIndex>(
      supabase
        .from("venue_bias_index")
        .select("*")
        .eq("format", format)
        .order("venue_bias_index", { ascending: false })
        .limit(40)
    ),
  ]);

  const players = playersRes.rows;
  const teams = teamsRes.rows;
  const venueStats = venueStatsRes.rows;
  const venueBias = venueBiasRes.rows;

  // Match entities (supporting aliases like RCB, CSK, MI, IND, AUS, etc.)
  const resolvedTeamNames = resolveTeamAliases(
    qLower,
    teams.map((t) => t.team)
  );
  const matchedPlayers = players.filter((p) => {
    const tokens = p.player.toLowerCase().split(/\s+/).filter((t) => t.length >= 4);
    return qLower.includes(p.player.toLowerCase()) || tokens.some((t) => qLower.includes(t));
  });
  const matchedTeams = teams.filter((t) =>
    resolvedTeamNames.some((n) => n.toLowerCase() === t.team.toLowerCase())
  );
  const matchedVenues = Array.from(
    new Set(
      venueStats
        .filter((v) => {
          const vName = v.venue.toLowerCase();
          return (
            qLower.includes(vName) ||
            vName.split(/[,\s]+/).some((w) => w.length >= 5 && qLower.includes(w))
          );
        })
        .map((v) => v.venue)
    )
  );

  // Pull real head-to-head match results from cricsheet_matches when a team/year is mentioned
  interface TeamMatchRecord {
    team: string;
    totalMatches: number;
    wins: number;
    losses: number;
    opponents: Array<{
      opponent: string;
      league: string;
      played: number;
      wins: number;
      losses: number;
      results: string[];
    }>;
  }

  let teamHeadToHead: TeamMatchRecord | null = null;
  const primaryTeamName = matchedTeams[0]?.team || resolvedTeamNames[0] || null;
  if (primaryTeamName) {
    let mReq = supabase
      .from("cricsheet_matches")
      .select("match_date,league,team_1,team_2,winner,result_text")
      .or(`team_1.eq.${primaryTeamName},team_2.eq.${primaryTeamName}`)
      .order("match_date", { ascending: false })
      .limit(200);
    if (targetYear) {
      mReq = mReq.gte("match_date", `${targetYear}-01-01`).lte("match_date", `${targetYear}-12-31`);
    }
    if (leagueHint) {
      mReq = mReq.eq("league", leagueHint);
    }

    const mRes = await safeSelect<{
      match_date: string;
      league: string;
      team_1: string;
      team_2: string;
      winner: string | null;
      result_text: string | null;
    }>(mReq);

    if (mRes.rows.length > 0) {
      const oppMap = new Map<
        string,
        { opponent: string; league: string; played: number; wins: number; losses: number; results: string[] }
      >();
      let wins = 0;
      let losses = 0;
      for (const r of mRes.rows) {
        const opp = r.team_1 === primaryTeamName ? r.team_2 : r.team_1;
        const key = `${opp}|${r.league}`;
        const cur = oppMap.get(key) || {
          opponent: opp,
          league: r.league.toUpperCase(),
          played: 0,
          wins: 0,
          losses: 0,
          results: [],
        };
        cur.played += 1;
        if (r.winner === primaryTeamName) {
          cur.wins += 1;
          wins += 1;
        } else if (r.winner) {
          cur.losses += 1;
          losses += 1;
        }
        if (r.result_text) cur.results.push(`${r.match_date}: ${r.result_text}`);
        oppMap.set(key, cur);
      }
      const opponents = Array.from(oppMap.values()).sort(
        (a, b) => b.losses - a.losses || a.wins / Math.max(a.played, 1) - b.wins / Math.max(b.played, 1)
      );
      teamHeadToHead = {
        team: primaryTeamName,
        totalMatches: mRes.rows.length,
        wins,
        losses,
        opponents,
      };
    }
  }

  // Feed rich Supabase data into Gemini with universal cricket Q&A instructions
  const llmContext = {
    format,
    targetYear,
    leagueHint,
    matchedPlayers: matchedPlayers.slice(0, 6),
    matchedTeams: matchedTeams.slice(0, 4),
    teamHeadToHead,
    teamStandingsByScoring: teams.slice(0, 12),
    strugglingTeams: [...teams]
      .filter((t) => t.mid_rpo !== null && t.innings >= 2)
      .sort((a, b) => Number(a.mid_rpo ?? 99) - Number(b.mid_rpo ?? 99))
      .slice(0, 5),
    matchedVenueStats: venueStats.filter((v) => matchedVenues.includes(v.venue)).slice(0, 6),
    topRotators: [...players]
      .filter((p) => p.rotation_index !== null)
      .sort((a, b) => Number(b.rotation_index) - Number(a.rotation_index))
      .slice(0, 5),
    topFinishers: [...players]
      .filter((p) => p.death_sr !== null && p.death_balls >= 18)
      .sort((a, b) => Number(b.death_sr) - Number(a.death_sr))
      .slice(0, 5),
    venueBiasTop: venueBias.slice(0, 5),
  };

  const llm = await synthesizeWithLLM(
    `You are Crease Analytics AI Scout — a knowledgeable, concise cricket analyst powered by Gemini and live Supabase data.
RULES:
1. You can answer ANY cricket-related question: live DB stats, head-to-head match results, team struggles/strengths, player analysis, tactics, pitch conditions, rules, records, or cricket history.
2. FIRST check the provided Supabase JSON context (especially teamHeadToHead for "which opponent did team X struggle against", matchedPlayers, matchedTeams, matchedVenueStats, and leaderboards). Whenever relevant numbers exist in the JSON, cite those EXACT numbers accurately.
3. Keep answers concise (3–5 clear sentences). Note IPL vs WPL clearly if both appear in teamHeadToHead.
4. If the question falls outside the provided Supabase JSON slice, answer accurately from your general cricket knowledge and briefly note "(from general cricket knowledge)" so you never fabricate DB records.`,
    `Question: ${question}\n\nLive Supabase Context:\n${JSON.stringify(llmContext)}`
  );

  const metrics: MetricChip[] = [];
  const sources: string[] = [];

  if (llm) {
    if (teamHeadToHead) sources.push("cricsheet_matches");
    if (matchedPlayers.length) sources.push("player_batting_metrics");
    if (matchedTeams.length) sources.push("team_phase_shift_metrics");
    if (matchedVenues.length) sources.push("venue_bowler_type_stats");
    if (venueBias.length) sources.push("venue_bias_index");
    if (sources.length === 0) sources.push("gemini_cricket_knowledge");
    return NextResponse.json({ answer: llm.text, sources, metrics, engine: llm.provider });
  }

  // Built-in deterministic Q&A engine (runs if Gemini/OpenAI are temporarily unavailable)
  let answer = "";

  const asksAgainstOrStruggle = /\b(struggl|lost|lose|loss|losses|tough|hardest|beat|defeat|worst|opponent|against|vs)\b/.test(qLower);

  // Instant exact answer for "Which team did RCB struggle against in 2026?"
  if (teamHeadToHead && asksAgainstOrStruggle) {
    const lossOpps = teamHeadToHead.opponents.filter((o) => o.losses > 0);
    sources.push("cricsheet_matches");
    const scopeLabel = [leagueHint?.toUpperCase(), targetYear].filter(Boolean).join(" ") || format;
    if (lossOpps.length > 0) {
      answer =
        `${teamHeadToHead.team} (${scopeLabel}: ${teamHeadToHead.wins}W–${teamHeadToHead.losses}L across ${teamHeadToHead.totalMatches} matches in your DB) ` +
        `lost to: ${lossOpps
          .map(
            (o) =>
              `${o.opponent} (${o.league}: ${o.losses}L/${o.wins}W — ${o.results[0] || ""})`
          )
          .join(" • ")}.`;
      lossOpps.slice(0, 3).forEach((o) =>
        metrics.push({ label: `${o.opponent} (${o.league})`, value: `${o.losses}L · ${o.wins}W` })
      );
    } else {
      answer = `${teamHeadToHead.team} went undefeated (${teamHeadToHead.wins}W–0L) across ${teamHeadToHead.totalMatches} ${scopeLabel} matches in your database.`;
      metrics.push({ label: "Record", value: `${teamHeadToHead.wins}W–0L` });
    }
    return NextResponse.json({ answer, sources, metrics, engine: "engine" });
  }

  const asksForBatter = /\b(batters?|batsman|batsmen|batting|run[- ]?scorer|most runs|top runs|highest runs)\b/.test(qLower);
  const asksForBowler = /\b(bowlers?|bowling|wicket[- ]?taker|most wickets|top wickets|econ(?:omy)?)\b/.test(qLower);
  const asksForBestOrList = /\b(best|top|highest|most|leading|who|rank|number\s*1|#1)\b/.test(qLower);
  const asksForDeath = /\b(death|final overs?|last overs?|16[-–]20|16\+)\b/.test(qLower);

  // Bowler death-overs / general bowling leaderboard (no team required)
  if (asksForBowler && !asksForBatter && matchedTeams.length === 0) {
    if (asksForDeath) {
      const minOver = format === "ODI" ? 41 : 16;
      const boRes = await safeSelect<{
        bowler: string;
        over_number: number;
        balls: number;
        runs: number;
        wickets: number;
      }>(
        supabase
          .from("cricsheet_bowler_overs")
          .select("bowler,over_number,balls,runs,wickets")
          .eq("format", format)
          .gte("over_number", minOver)
          .limit(3000)
      );
      const agg = new Map<string, { balls: number; runs: number; wkts: number }>();
      for (const r of boRes.rows) {
        const cur = agg.get(r.bowler) || { balls: 0, runs: 0, wkts: 0 };
        cur.balls += r.balls || 0;
        cur.runs += r.runs || 0;
        cur.wkts += r.wickets || 0;
        agg.set(r.bowler, cur);
      }
      const top = Array.from(agg.entries())
        .filter(([, s]) => s.balls >= (format === "T20" ? 18 : 24))
        .map(([bowler, s]) => ({
          bowler,
          balls: s.balls,
          wkts: s.wkts,
          econ: Number(((s.runs * 6) / s.balls).toFixed(2)),
        }))
        .sort((a, b) => b.wkts - a.wkts || a.econ - b.econ)
        .slice(0, 5);

      if (top.length > 0) {
        sources.push("cricsheet_bowler_overs");
        answer = `Top ${format} death-overs bowlers (overs ${minOver}+): ${top
          .map((p, i) => `${i + 1}. ${p.bowler} (${p.wkts} wkts, econ ${p.econ}, ${p.balls}b)`)
          .join(" • ")}.`;
        top.slice(0, 3).forEach((p) => metrics.push({ label: p.bowler, value: `${p.wkts}w · ${p.econ}` }));
        return NextResponse.json({ answer, sources, metrics, engine: "engine" });
      }
    }

    // Overall bowlers leaderboard from cricsheet_player_innings
    const bRes = await safeSelect<{
      player: string;
      bowl_balls: number;
      bowl_runs: number;
      bowl_wickets: number;
    }>(
      supabase
        .from("cricsheet_player_innings")
        .select("player,bowl_balls,bowl_runs,bowl_wickets")
        .eq("match_type", format)
        .gt("bowl_balls", 0)
        .limit(5000)
    );
    const agg = new Map<string, { balls: number; runs: number; wkts: number }>();
    for (const r of bRes.rows) {
      const cur = agg.get(r.player) || { balls: 0, runs: 0, wkts: 0 };
      cur.balls += r.bowl_balls || 0;
      cur.runs += r.bowl_runs || 0;
      cur.wkts += r.bowl_wickets || 0;
      agg.set(r.player, cur);
    }
    const top = Array.from(agg.entries())
      .filter(([, s]) => s.balls >= 24)
      .map(([player, s]) => ({
        player,
        wkts: s.wkts,
        econ: Number(((s.runs * 6) / s.balls).toFixed(2)),
        sr: s.wkts > 0 ? Number((s.balls / s.wkts).toFixed(1)) : null,
      }))
      .sort((a, b) => b.wkts - a.wkts || a.econ - b.econ)
      .slice(0, 5);

    if (top.length > 0) {
      sources.push("cricsheet_player_innings");
      answer = `Top ${format} bowlers in your database: ${top
        .map((p, i) => `${i + 1}. ${p.player} (${p.wkts} wkts, econ ${p.econ}, SR ${p.sr ?? "—"})`)
        .join(" • ")}.`;
      top.slice(0, 3).forEach((p) => metrics.push({ label: p.player, value: `${p.wkts} wkts` }));
      return NextResponse.json({ answer, sources, metrics, engine: "engine" });
    }
  }

  if (matchedTeams.length === 1 && (asksForBatter || asksForBowler) && asksForBestOrList) {
    const teamName = matchedTeams[0].team;
    const rowsRes = await safeSelect<{
      player: string;
      bat_runs: number;
      bat_balls: number;
      dismissal_kind: string | null;
      bowl_balls: number;
      bowl_runs: number;
      bowl_wickets: number;
    }>(
      supabase
        .from("cricsheet_player_innings")
        .select("player,bat_runs,bat_balls,dismissal_kind,bowl_balls,bowl_runs,bowl_wickets")
        .eq("team", teamName)
        .eq("match_type", format)
        .limit(5000)
    );

    const map = new Map<
      string,
      { runs: number; balls: number; outs: number; bBalls: number; bRuns: number; bWkts: number }
    >();
    for (const r of rowsRes.rows) {
      const cur = map.get(r.player) || { runs: 0, balls: 0, outs: 0, bBalls: 0, bRuns: 0, bWkts: 0 };
      cur.runs += r.bat_runs || 0;
      cur.balls += r.bat_balls || 0;
      if (
        r.dismissal_kind &&
        !["not out", "retired hurt"].includes(r.dismissal_kind.trim().toLowerCase())
      ) {
        cur.outs += 1;
      }
      cur.bBalls += r.bowl_balls || 0;
      cur.bRuns += r.bowl_runs || 0;
      cur.bWkts += r.bowl_wickets || 0;
      map.set(r.player, cur);
    }

    sources.push("cricsheet_player_innings");
    if (asksForBowler && !asksForBatter) {
      const top = Array.from(map.entries())
        .filter(([, s]) => s.bBalls > 0)
        .map(([player, s]) => ({
          player,
          wkts: s.bWkts,
          econ: Number(((s.bRuns * 6) / s.bBalls).toFixed(2)),
          sr: s.bWkts > 0 ? Number((s.bBalls / s.bWkts).toFixed(1)) : null,
        }))
        .sort((a, b) => b.wkts - a.wkts || a.econ - b.econ)
        .slice(0, 5);

      if (top.length > 0) {
        answer = `Top ${teamName} ${format} bowlers in your database: ${top
          .map((p, i) => `${i + 1}. ${p.player} (${p.wkts} wkts, econ ${p.econ}, SR ${p.sr ?? "—"})`)
          .join(" • ")}.`;
        top.slice(0, 3).forEach((p) => metrics.push({ label: p.player, value: `${p.wkts} wkts` }));
      } else {
        answer = `No ${teamName} ${format} bowling records found in Supabase yet.`;
      }
    } else {
      const top = Array.from(map.entries())
        .filter(([, s]) => s.balls > 0)
        .map(([player, s]) => ({
          player,
          runs: s.runs,
          balls: s.balls,
          avg: s.outs > 0 ? Number((s.runs / s.outs).toFixed(1)) : null,
          sr: Number(((s.runs / s.balls) * 100).toFixed(1)),
        }))
        .sort((a, b) => b.runs - a.runs)
        .slice(0, 5);

      if (top.length > 0) {
        answer = `Top ${teamName} ${format} batters in your database: ${top
          .map((p, i) => `${i + 1}. ${p.player} (${p.runs} runs, avg ${p.avg ?? "—"}, SR ${p.sr})`)
          .join(" • ")}.`;
        top.slice(0, 3).forEach((p) => metrics.push({ label: p.player, value: `${p.runs} runs` }));
      } else {
        answer = `No ${teamName} ${format} batting records found in Supabase yet.`;
      }
    }
    return NextResponse.json({ answer, sources, metrics, engine: "engine" });
  }

  // Generic team-level fallback: struggling teams / strengths / weaknesses
  const asksStruggling = /\b(struggl|weak|worst|lowest|slowest|lack|problem|issue|poor)\b/.test(qLower);
  const asksStrength = /\b(strength|strongest|dominant|powerhouse|overview|best team)\b/.test(qLower);

  if (matchedTeams.length === 0 && (asksStruggling || asksStrength)) {
    const qualified = teams.filter((t) => t.innings >= 2 && t.mid_rpo !== null);
    if (qualified.length > 0) {
      sources.push("team_phase_shift_metrics");
      if (asksStruggling) {
        const worst = [...qualified]
          .sort((a, b) => Number(a.mid_rpo ?? 99) - Number(b.mid_rpo ?? 99))
          .slice(0, 4);
        answer = `Teams struggling most with scoring tempo in ${format} (min 2 innings, sorted by middle-overs RPO): ${worst
          .map(
            (t) =>
              `${t.team} (Mid ${t.mid_rpo} RPO, ${t.mid_dot_pct}% dots, PP ${t.pp_rpo} RPO, Death ${t.death_rpo ?? "—"} RPO)`
          )
          .join(" • ")}.`;
        worst.slice(0, 3).forEach((t) => metrics.push({ label: t.team, value: `${t.mid_rpo} Mid RPO` }));
      } else {
        const best = [...qualified]
          .sort((a, b) => Number(b.death_rpo ?? 0) + Number(b.pp_rpo ?? 0) - (Number(a.death_rpo ?? 0) + Number(a.pp_rpo ?? 0)))
          .slice(0, 4);
        answer = `Strongest ${format} teams by combined Powerplay + Death scoring (min 2 innings): ${best
          .map(
            (t) =>
              `${t.team} (PP ${t.pp_rpo}, Mid ${t.mid_rpo}, Death ${t.death_rpo ?? "—"} RPO; shift ${t.phase_shift_death_vs_pp ?? "—"})`
          )
          .join(" • ")}.`;
        best.slice(0, 3).forEach((t) => metrics.push({ label: t.team, value: `${t.death_rpo ?? t.mid_rpo} RPO` }));
      }
      return NextResponse.json({ answer, sources, metrics, engine: "engine" });
    }
  }

  if (matchedPlayers.length > 0 && matchedTeams.length === 0) {
    const p = matchedPlayers[0];
    const r = buildPlayerScoutingReport(p);
    sources.push("player_batting_metrics");
    answer = `${r.summary} ${r.strengths[0] || ""} Tactical note: ${r.tacticalPlan[0] || ""}`.trim();
    metrics.push(
      { label: "SR", value: `${p.strike_rate ?? "—"}` },
      { label: "BPD", value: `${p.bpd ?? "—"}` },
      { label: "BPB", value: `${p.bpb ?? "—"}` },
      { label: "Rotation", value: `${p.rotation_index ?? "—"}` },
      { label: "Phase Δ", value: `${p.phase_shift_death_vs_pp ?? p.phase_shift_mid_vs_pp ?? "—"}` }
    );
  } else if (matchedVenues.length > 0 || qLower.includes("pace") || qLower.includes("spin") || qLower.includes("venue")) {
    sources.push("venue_bowler_type_stats");
    const targetVenue = matchedVenues[0] || venueStats[0]?.venue;
    const rows = venueStats.filter((v) => v.venue === targetVenue);
    const pace = rows.find((r) => r.bowler_type === "pace");
    const spin = rows.find((r) => r.bowler_type === "spin");
    const bias = venueBias.find((b) => b.venue === targetVenue);
    if (bias) sources.push("venue_bias_index");

    if (pace && spin) {
      answer =
        `At ${targetVenue} (${format}), pacers go at ${pace.runs_per_over} RPO with a ${pace.wicket_pct}% wicket rate ` +
        `(SR ${pace.strike_rate ?? "—"} across ${pace.balls} balls), while spinners go at ${spin.runs_per_over} RPO with a ${spin.wicket_pct}% wicket rate ` +
        `(SR ${spin.strike_rate ?? "—"} across ${spin.balls} balls).`;
      if (bias && bias.venue_bias_index !== null) {
        answer += ` Venue Bias Index sits at ${bias.venue_bias_index}.`;
      }
      metrics.push(
        { label: "Pace RPO", value: `${pace.runs_per_over}` },
        { label: "Spin RPO", value: `${spin.runs_per_over}` },
        { label: "Pace Wkt%", value: `${pace.wicket_pct}%` },
        { label: "Spin Wkt%", value: `${spin.wicket_pct}%` }
      );
    } else if (rows.length > 0) {
      const only = rows[0];
      answer = `At ${targetVenue} (${format}), tagged ${only.bowler_type} bowlers have bowled ${only.balls} balls at ${only.runs_per_over} RPO (${only.wicket_pct}% wicket rate).`;
      metrics.push(
        { label: `${only.bowler_type} RPO`, value: `${only.runs_per_over}` },
        { label: "Wkt%", value: `${only.wicket_pct}%` }
      );
    } else {
      answer = `No tagged pace/spin bowling breakdown found for that venue in ${format} yet. Re-run classify_bowlers.py once your Sportmonks quota resets to widen venue coverage.`;
    }
  } else if (matchedTeams.length >= 2) {
    sources.push("team_phase_shift_metrics");
    const report = buildMatchupReport(matchedTeams[0], matchedTeams[1], [], null, format);
    answer = `${report.summary} ${report.edges.slice(0, 3).map((e) => `${e.label}: ${e.detail}.`).join(" ")}`;
    metrics.push(
      { label: `${matchedTeams[0].team} Death`, value: `${matchedTeams[0].death_rpo ?? "—"}` },
      { label: `${matchedTeams[1].team} Death`, value: `${matchedTeams[1].death_rpo ?? "—"}` }
    );
  } else if (qLower.includes("rotat")) {
    sources.push("player_batting_metrics");
    const top = [...players]
      .filter((p) => p.rotation_index !== null)
      .sort((a, b) => Number(b.rotation_index) - Number(a.rotation_index))
      .slice(0, 5);
    answer = `Top ${format} strike rotators (min 30 balls): ${top
      .map((p) => `${p.player} (${p.rotation_index} idx, ${p.dot_ball_pct}% dots)`)
      .join(", ")}.`;
    top.slice(0, 3).forEach((p) => metrics.push({ label: p.player, value: `${p.rotation_index}` }));
  } else if (qLower.includes("bpb") || qLower.includes("boundar") || qLower.includes("six")) {
    sources.push("player_batting_metrics");
    const top = [...players]
      .filter((p) => p.bpb !== null)
      .sort((a, b) => Number(a.bpb) - Number(b.bpb))
      .slice(0, 5);
    answer = `Fastest ${format} boundary hitters by Balls Per Boundary (lower is faster): ${top
      .map((p) => `${p.player} (${p.bpb} BPB, SR ${p.strike_rate})`)
      .join(", ")}.`;
    top.slice(0, 3).forEach((p) => metrics.push({ label: p.player, value: `${p.bpb} BPB` }));
  } else if (qLower.includes("bpd") || qLower.includes("anchor") || qLower.includes("dismiss") || qLower.includes("wicket")) {
    sources.push("player_batting_metrics");
    const top = [...players]
      .filter((p) => p.bpd !== null)
      .sort((a, b) => Number(b.bpd) - Number(a.bpd))
      .slice(0, 5);
    answer = `Hardest ${format} batters to dismiss by Balls Per Dismissal (min 30 balls): ${top
      .map((p) => `${p.player} (${p.bpd} BPD, avg ${p.average})`)
      .join(", ")}.`;
    top.slice(0, 3).forEach((p) => metrics.push({ label: p.player, value: `${p.bpd} BPD` }));
  } else if (qLower.includes("death") || qLower.includes("phase") || qLower.includes("pace") || qLower.includes("shift")) {
    sources.push("team_phase_shift_metrics");
    const top = [...teams]
      .filter((t) => t.death_rpo !== null)
      .sort((a, b) => Number(b.death_rpo) - Number(a.death_rpo))
      .slice(0, 5);
    answer = `Strongest ${format} death-overs finishing teams: ${top
      .map((t) => `${t.team} (${t.death_rpo} RPO, shift ${t.phase_shift_death_vs_mid ?? "—"})`)
      .join(", ")}.`;
    top.slice(0, 3).forEach((t) => metrics.push({ label: t.team, value: `${t.death_rpo} RPO` }));
  } else if (matchedTeams.length === 1) {
    sources.push("team_phase_shift_metrics");
    const t = matchedTeams[0];
    answer =
      `${t.team} in ${format} (${t.innings} innings): Powerplay ${t.pp_rpo} RPO (${t.pp_wkts_per_inn} wkts/inn), ` +
      `Middle ${t.mid_rpo} RPO (${t.mid_dot_pct}% dots), Death ${t.death_rpo} RPO. ` +
      `Overall Phase Shift (Death vs Powerplay): ${t.phase_shift_death_vs_pp ?? "—"} RPO.`;
    metrics.push(
      { label: "PP RPO", value: `${t.pp_rpo ?? "—"}` },
      { label: "Mid RPO", value: `${t.mid_rpo ?? "—"}` },
      { label: "Death RPO", value: `${t.death_rpo ?? "—"}` }
    );
  } else {
    sources.push("player_batting_metrics", "team_phase_shift_metrics");
    const topBat = players[0];
    const topTeam = [...teams].sort((a, b) => Number(b.death_rpo ?? 0) - Number(a.death_rpo ?? 0))[0];
    answer =
      `Try asking about a specific player (e.g. "${topBat?.player || "FH Allen"}"), ` +
      `a team (e.g. "${topTeam?.team || "India"}"), a venue pace-vs-spin split (e.g. "Pace vs spin at Adelaide Oval"), ` +
      `or leaderboards for Rotation Index, BPB, BPD, or Death Phase Shift in ${format}.`;
  }

  return NextResponse.json({ answer, sources, metrics, engine: "engine" });
}
