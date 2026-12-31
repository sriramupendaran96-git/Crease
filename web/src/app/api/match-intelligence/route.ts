import { NextRequest, NextResponse } from "next/server";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { callLlmFast } from "@/lib/sqlSafety";
import { enrichMatchupRow } from "@/lib/matchupEngine";
import {
  computeVenueIntelligence,
  RawVenueBowlerInning,
  RawVenueMatch,
  VenueStyleLabel,
} from "@/lib/venueEngine";
import {
  buildMatchAssessment,
  buildOverDeltas,
  buildReconciliation,
  buildTeamComparisons,
  detectDlsFlag,
  detectTurningPoints,
  RawMatchDetail,
  RawMatchPlayerInning,
} from "@/lib/matchEngine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

const NOT_OUT_KINDS = new Set(["", "not out", "retired hurt", "retired not out"]);

function isOut(kind: string | null | undefined): boolean {
  return !NOT_OUT_KINDS.has((kind || "").trim().toLowerCase());
}

function fmtOvers(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`;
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

async function buildFullMatchPayload(matchId: string) {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return { error: "Analytics service is temporarily unavailable.", status: 500 as const };

  const { data: rawMatch, error: matchErr } = await supabase
    .from("cricsheet_matches")
    .select("*")
    .eq("match_id", matchId)
    .maybeSingle();

  if (matchErr || !rawMatch) {
    return { error: `No indexed match found for "${matchId}".`, status: 404 as const };
  }

  const match = rawMatch as RawMatchDetail;
  const fmt = (match.match_type || "T20").toUpperCase();
  const venueName = match.venue || "";
  const teamsList = [match.team_1, match.team_2].filter((t): t is string => Boolean(t));

  // Parallel server fetches: match player rows, venue history (same format!), global format par
  const [matchPI, venueMatchesRaw, globalBiasRows, teamHistRows] = await Promise.all([
    safeSelect<RawMatchPlayerInning>(
      supabase
        .from("cricsheet_player_innings")
        .select(
          "match_id,inning_number,player,team,opponent,bat_runs,bat_balls,fours,sixes,bat_dots,dismissal_kind,pp_runs,pp_balls,mid_runs,mid_balls,death_runs,death_balls,bowl_balls,bowl_maidens,bowl_runs,bowl_wickets,bowl_dots,bowl_wides,bowl_noballs"
        )
        .eq("match_id", matchId)
    ),
    venueName
      ? safeSelect<RawVenueMatch>(
          supabase
            .from("cricsheet_matches")
            .select(
              "match_id,match_type,season,match_date,venue,city,team_1,team_2,toss_winner,toss_decision,winner,result_text,overs_limit,innings_summary,phase_pacing"
            )
            .eq("venue", venueName)
            .eq("match_type", fmt)
            .order("match_date", { ascending: false })
            .limit(200)
        )
      : Promise.resolve([]),
    safeSelect<{ format: string; global_format_avg_runs: number }>(
      supabase.from("venue_bias_index").select("format,global_format_avg_runs").limit(250)
    ),
    teamsList.length > 0
      ? safeSelect<{
          match_id: string;
          team_1: string | null;
          team_2: string | null;
          winner: string | null;
          toss_winner: string | null;
          toss_decision: string | null;
          innings_summary: Array<{ team?: string; inning?: number }> | null;
        }>(
          supabase
            .from("cricsheet_matches")
            .select("match_id,team_1,team_2,winner,toss_winner,toss_decision,innings_summary")
            .eq("match_type", fmt)
            .or(teamsList.map((t) => `team_1.eq."${t}",team_2.eq."${t}"`).join(","))
            .limit(400)
        )
      : Promise.resolve([]),
  ]);

  // All distinct players appearing in this match
  const allPlayers = Array.from(new Set(matchPI.map((p) => p.player)));
  const battersInMatch = Array.from(
    new Set(matchPI.filter((p) => Number(p.bat_balls || 0) > 0 || p.dismissal_kind).map((p) => p.player))
  );
  const bowlersInMatch = Array.from(
    new Set(matchPI.filter((p) => Number(p.bowl_balls || 0) > 0).map((p) => p.player))
  );

  // Venue player innings (chunked safely at 20 matches < 1000 rows)
  const venueMatchIds = venueMatchesRaw.map((m) => m.match_id);
  const venuePI: RawVenueBowlerInning[] = [];
  for (let i = 0; i < venueMatchIds.length; i += 20) {
    const chunk = venueMatchIds.slice(i, i + 20);
    const rows = await safeSelect<RawVenueBowlerInning>(
      supabase
        .from("cricsheet_player_innings")
        .select("match_id,match_type,player,bat_runs,bat_balls,bat_dots,bowl_balls,bowl_runs,bowl_wickets,bowl_dots")
        .in("match_id", chunk)
        .limit(1000)
    );
    venuePI.push(...rows);
  }

  // Styles for match bowlers + venue bowlers
  const styleQueryPlayers = Array.from(
    new Set([...bowlersInMatch, ...venuePI.filter((r) => Number(r.bowl_balls || 0) > 0).map((r) => r.player)])
  );
  const styleMap = new Map<string, VenueStyleLabel>();
  for (let i = 0; i < styleQueryPlayers.length; i += 100) {
    const chunk = styleQueryPlayers.slice(i, i + 100);
    const sRows = await safeSelect<{ player: string; bowler_type: string }>(
      supabase.from("player_bowling_styles").select("player,bowler_type").in("player", chunk)
    );
    for (const s of sRows) {
      if (s.bowler_type === "pace" || s.bowler_type === "spin") {
        styleMap.set(s.player, s.bowler_type);
      }
    }
  }

  // Fetch head-to-head matchups strictly for batters × bowlers in THIS match & format
  const matchupRaw: Array<{
    batter: string;
    bowler: string;
    format: string;
    runs: number;
    balls: number;
    dots: number;
    fours: number;
    sixes: number;
    dismissals: number;
  }> = [];
  if (battersInMatch.length > 0 && bowlersInMatch.length > 0) {
    const rows = await safeSelect<(typeof matchupRaw)[number]>(
      supabase
        .from("cricsheet_matchups")
        .select("batter,bowler,format,runs,balls,dots,fours,sixes,dismissals")
        .eq("format", fmt)
        .in("batter", battersInMatch)
        .in("bowler", bowlersInMatch)
        .limit(500)
    );
    matchupRaw.push(...rows);
  }

  // Fetch indexed historical stats (batting metrics + recent match logs) chunked by 4 players (< 1000 rows/chunk even for 22-player Tests!)
  const histBatMetrics: Array<{
    player: string;
    format: string;
    matches_played: number;
    runs: number;
    balls: number;
    average: number | null;
    strike_rate: number | null;
    bpd: number | null;
    bpb: number | null;
    dot_ball_pct: number | null;
  }> = [];
  const histRecentRows: Array<{
    player: string;
    match_id: string;
    match_date: string | null;
    bat_runs: number;
    bat_balls: number;
    bowl_balls: number;
    bowl_runs: number;
    bowl_wickets: number;
    dismissal_kind: string | null;
  }> = [];

  if (allPlayers.length > 0) {
    const batPromise = safeSelect<(typeof histBatMetrics)[number]>(
      supabase
        .from("player_batting_metrics")
        .select("player,format,matches_played,runs,balls,average,strike_rate,bpd,bpb,dot_ball_pct")
        .eq("format", fmt)
        .in("player", allPlayers)
    );
    const chunkPromises = [];
    for (let i = 0; i < allPlayers.length; i += 4) {
      const pChunk = allPlayers.slice(i, i + 4);
      chunkPromises.push(
        safeSelect<(typeof histRecentRows)[number]>(
          supabase
            .from("cricsheet_player_innings")
            .select(
              "player,match_id,match_date,bat_runs,bat_balls,bowl_balls,bowl_runs,bowl_wickets,dismissal_kind"
            )
            .eq("match_type", fmt)
            .in("player", pChunk)
            .order("match_date", { ascending: false })
            .limit(1000)
        )
      );
    }
    const [bRes, ...chunkResults] = await Promise.all([batPromise, ...chunkPromises]);
    histBatMetrics.push(...bRes);
    for (const cr of chunkResults) histRecentRows.push(...cr);
  }

  const histBatMap = new Map(histBatMetrics.map((m) => [m.player, m]));

  // Aggregate recent 5-match form & career bowling totals per player (same format)
  const playerHistBowl = new Map<
    string,
    { balls: number; runs: number; wickets: number; recentBat: number[]; recentWkts: number[] }
  >();
  for (const r of histRecentRows) {
    const cur = playerHistBowl.get(r.player) || {
      balls: 0,
      runs: 0,
      wickets: 0,
      recentBat: [],
      recentWkts: [],
    };
    cur.balls += Number(r.bowl_balls || 0);
    cur.runs += Number(r.bowl_runs || 0);
    cur.wickets += Number(r.bowl_wickets || 0);
    if (cur.recentBat.length < 5 && (Number(r.bat_balls || 0) > 0 || r.dismissal_kind)) {
      cur.recentBat.push(Number(r.bat_runs || 0));
    }
    if (cur.recentWkts.length < 5 && Number(r.bowl_balls || 0) > 0) {
      cur.recentWkts.push(Number(r.bowl_wickets || 0));
    }
    playerHistBowl.set(r.player, cur);
  }

  // Team historical bat-first vs chase record (strictly in this match's format)
  const teamHistoryMap = new Map<
    string,
    {
      formatMatches: number;
      batFirstWins: number;
      batFirstDecided: number;
      chaseWins: number;
      chaseDecided: number;
    }
  >();
  for (const tm of teamHistRows) {
    const inns = Array.isArray(tm.innings_summary) ? tm.innings_summary : [];
    const batFirst =
      inns[0]?.team ||
      (tm.toss_decision?.toLowerCase() === "bat"
        ? tm.toss_winner
        : tm.toss_winner === tm.team_1
        ? tm.team_2
        : tm.team_1);
    for (const t of [tm.team_1, tm.team_2]) {
      if (!t || !teamsList.includes(t)) continue;
      const cur = teamHistoryMap.get(t) || {
        formatMatches: 0,
        batFirstWins: 0,
        batFirstDecided: 0,
        chaseWins: 0,
        chaseDecided: 0,
      };
      cur.formatMatches += 1;
      if (tm.winner && batFirst) {
        if (t === batFirst) {
          cur.batFirstDecided += 1;
          if (tm.winner === t) cur.batFirstWins += 1;
        } else {
          cur.chaseDecided += 1;
          if (tm.winner === t) cur.chaseWins += 1;
        }
      }
      teamHistoryMap.set(t, cur);
    }
  }

  // Aggregate per-player match contribution (combining multiple innings in TEST matches!)
  const matchBatAgg = new Map<
    string,
    {
      player: string;
      team: string;
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
      dots: number;
      dismissals: number;
      innings: number;
    }
  >();
  const matchBowlAgg = new Map<
    string,
    {
      player: string;
      team: string;
      balls: number;
      maidens: number;
      runs: number;
      wickets: number;
      dots: number;
      wides: number;
      noballs: number;
    }
  >();
  for (const p of matchPI) {
    if (fmt !== "TEST" && Number(p.inning_number) > 2) continue;
    if (Number(p.bat_balls || 0) > 0 || p.dismissal_kind) {
      const b = matchBatAgg.get(p.player) || {
        player: p.player,
        team: p.team,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        dots: 0,
        dismissals: 0,
        innings: 0,
      };
      b.runs += Number(p.bat_runs || 0);
      b.balls += Number(p.bat_balls || 0);
      b.fours += Number(p.fours || 0);
      b.sixes += Number(p.sixes || 0);
      b.dots += Number(p.bat_dots || 0);
      if (isOut(p.dismissal_kind)) b.dismissals += 1;
      b.innings += 1;
      matchBatAgg.set(p.player, b);
    }
    if (Number(p.bowl_balls || 0) > 0) {
      const bw = matchBowlAgg.get(p.player) || {
        player: p.player,
        team: p.team,
        balls: 0,
        maidens: 0,
        runs: 0,
        wickets: 0,
        dots: 0,
        wides: 0,
        noballs: 0,
      };
      bw.balls += Number(p.bowl_balls || 0);
      bw.maidens += Number(p.bowl_maidens || 0);
      bw.runs += Number(p.bowl_runs || 0);
      bw.wickets += Number(p.bowl_wickets || 0);
      bw.dots += Number(p.bowl_dots || 0);
      bw.wides += Number(p.bowl_wides || 0);
      bw.noballs += Number(p.bowl_noballs || 0);
      matchBowlAgg.set(p.player, bw);
    }
  }

  const battingPlayers = Array.from(matchBatAgg.values())
    .map((b) => {
      const hm = histBatMap.get(b.player);
      const hb = playerHistBowl.get(b.player);
      const sr = b.balls > 0 ? Number(((b.runs / b.balls) * 100).toFixed(1)) : null;
      return {
        ...b,
        sr,
        dotPct: b.balls > 0 ? Number(((b.dots / b.balls) * 100).toFixed(1)) : null,
        historical: hm
          ? {
              matches: hm.matches_played,
              runs: hm.runs,
              average: hm.average,
              sr: hm.strike_rate,
              bpd: hm.bpd,
              bpb: hm.bpb,
              dotPct: hm.dot_ball_pct,
              recentRuns: hb?.recentBat || [],
            }
          : null,
      };
    })
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls);

  const bowlingPlayers = Array.from(matchBowlAgg.values())
    .map((bw) => {
      const hb = playerHistBowl.get(bw.player);
      return {
        ...bw,
        style: styleMap.get(bw.player) || ("unclassified" as VenueStyleLabel),
        overs: fmtOvers(bw.balls),
        economy: bw.balls > 0 ? Number(((bw.runs * 6) / bw.balls).toFixed(2)) : null,
        sr: bw.wickets > 0 ? Number((bw.balls / bw.wickets).toFixed(1)) : null,
        dotPct: bw.balls > 0 ? Number(((bw.dots / bw.balls) * 100).toFixed(1)) : null,
        historical: hb
          ? {
              balls: hb.balls,
              wickets: hb.wickets,
              economy: hb.balls > 0 ? Number(((hb.runs * 6) / hb.balls).toFixed(2)) : null,
              recentWickets: hb.recentWkts,
            }
          : null,
      };
    })
    .sort((a, b) => b.wickets - a.wickets || (a.economy ?? 99) - (b.economy ?? 99));

  // Filter matchups to opposing team pairs only
  const playerTeamMap = new Map<string, string>();
  for (const p of matchPI) playerTeamMap.set(p.player, p.team);

  const matchups = matchupRaw
    .filter((m) => {
      const bt = playerTeamMap.get(m.batter);
      const bwt = playerTeamMap.get(m.bowler);
      return bt && bwt && bt !== bwt;
    })
    .map((m) =>
      enrichMatchupRow({
        ...m,
        style: styleMap.get(m.bowler) || "unclassified",
      })
    )
    .sort((a, b) => b.balls - a.balls);

  // Venue intelligence (reusing Prompt 03 engine, strictly scoped to match format!)
  const globalFormatAvgRunsMap = new Map<string, number>();
  for (const g of globalBiasRows) {
    if (g.format && Number.isFinite(Number(g.global_format_avg_runs))) {
      globalFormatAvgRunsMap.set(g.format.toUpperCase(), Number(g.global_format_avg_runs));
    }
  }
  const venueIntel =
    venueName && venueMatchesRaw.length > 0
      ? computeVenueIntelligence({
          venue: venueName,
          allVenueMatches: venueMatchesRaw,
          bowlerInnings: venuePI,
          styleMap,
          selectedFormat: fmt,
          selectedYear: "ALL",
          globalFormatAvgRunsMap,
        })
      : null;

  // Build teams, over progression deltas, turning points, reconciliation & assessment
  const isDls = detectDlsFlag(match);
  const teams = buildTeamComparisons({
    match,
    playerInnings: matchPI,
    styleMap,
    teamHistoryMap,
  });
  const overDeltas = buildOverDeltas(match);
  const partialOversMap = new Map<number, boolean>();
  for (const inn of Array.isArray(match.innings_summary) ? match.innings_summary : []) {
    const ov = inn.overs !== undefined && inn.overs !== null ? Number(inn.overs) : null;
    if (ov !== null && Number.isFinite(ov) && ov !== Math.floor(ov)) {
      partialOversMap.set(Number(inn.inning ?? 0), true);
    }
  }
  const turningPoints = detectTurningPoints(fmt, overDeltas, teams, partialOversMap);
  const reconciliation = buildReconciliation(match, matchPI);
  const assessment = buildMatchAssessment({
    match,
    teams,
    topBatters: battingPlayers.slice(0, 3),
    topBowlers: bowlingPlayers.slice(0, 3),
    turningPoints,
    venueBiasIndex: venueIntel?.overview.venueBiasIndex ?? null,
    venueMatches: venueIntel?.overview.indexedMatches ?? 0,
    isDls,
  });

  const allInns = Array.isArray(match.innings_summary) ? match.innings_summary : [];
  const hasSuperOver = (fmt === "T20" || fmt === "ODI") && allInns.length > 2;

  return {
    status: 200 as const,
    data: {
      match: {
        matchId: match.match_id,
        league: match.league.toUpperCase(),
        format: fmt,
        season: match.season,
        eventName: match.event_name || match.league.toUpperCase(),
        matchDate: match.match_date,
        venue: match.venue || "Unknown Venue",
        city: match.city,
        team1: match.team_1 || "Team 1",
        team2: match.team_2 || "Team 2",
        tossWinner: match.toss_winner,
        tossDecision: match.toss_decision,
        winner: match.winner,
        resultText: match.result_text || "Result unavailable",
        oversLimit: match.overs_limit,
        statusLabel: "Indexed Historical Match",
        isDls,
        hasSuperOver,
        inningsSummary: allInns,
      },
      teams,
      battingPlayers,
      bowlingPlayers,
      matchups,
      venueIntel: venueIntel
        ? {
            venue: venueIntel.venue,
            city: venueIntel.city,
            format: venueIntel.effectiveFormat,
            indexedMatches: venueIntel.overview.indexedMatches,
            sampleTier: venueIntel.sampleTier,
            sampleLabel: venueIntel.sampleLabel,
            venueBiasIndex: venueIntel.overview.venueBiasIndex,
            groundProfile: venueIntel.overview.groundProfile,
            avgFirstInnings: venueIntel.overview.avgFirstInnings,
            avgSecondInnings: venueIntel.overview.avgSecondInnings,
            battingSr: venueIntel.batting.strikeRate,
            battingDotPct: venueIntel.batting.dotPct,
            battingBoundaryPct: venueIntel.batting.boundaryPct,
            styleCoveragePct: venueIntel.bowling.styleCoveragePct,
            styles: venueIntel.bowling.styles,
            phases: venueIntel.bowling.phases,
            tossWinnerWinPct: venueIntel.toss.tossWinnerWinPct,
            batFirstWinPct: venueIntel.toss.batFirstWinPct,
            chaseWinPct: venueIntel.toss.chaseWinPct,
            chaseSuccessPct: venueIntel.chase.chaseSuccessPct,
            chaseSupported: venueIntel.chase.supported,
            reconciledChases: venueIntel.chase.reconciledMatches,
          }
        : null,
      overDeltas,
      turningPoints,
      reconciliation,
      assessment,
      scorecard: Array.isArray(match.scorecard) ? match.scorecard : [],
    },
  };
}

export async function GET(request: NextRequest) {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Analytics service is temporarily unavailable." },
      { status: 500 }
    );
  }

  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode") || "search";

  // 1) Server-side match search
  if (mode === "search") {
    const q = (searchParams.get("q") || "").trim();
    const format = (searchParams.get("format") || "ALL").toUpperCase();
    const year = (searchParams.get("year") || "ALL").trim();

    let req = supabase
      .from("cricsheet_matches")
      .select(
        "match_id,league,match_type,season,event_name,match_date,venue,city,team_1,team_2,winner,result_text,innings_summary"
      )
      .order("match_date", { ascending: false })
      .limit(180);

    if (format !== "ALL") {
      req = req.eq("match_type", format);
    }
    if (year !== "ALL" && /^\d{4}$/.test(year)) {
      req = req.gte("match_date", `${year}-01-01`).lte("match_date", `${year}-12-31`);
    }
    if (q) {
      const safeQ = q.replace(/[,()]/g, " ").trim();
      if (safeQ) {
        req = req.or(
          `team_1.ilike.%${safeQ}%,team_2.ilike.%${safeQ}%,venue.ilike.%${safeQ}%,event_name.ilike.%${safeQ}%,city.ilike.%${safeQ}%`
        );
      }
    }

    const rows = await safeSelect<{
      match_id: string;
      league: string;
      match_type: string | null;
      season: string | null;
      event_name: string | null;
      match_date: string | null;
      venue: string | null;
      city: string | null;
      team_1: string | null;
      team_2: string | null;
      winner: string | null;
      result_text: string | null;
      innings_summary: Array<{ team?: string; runs?: number; wickets?: number; overs?: number; inning?: number }> | null;
    }>(req);

    const matches = rows.slice(0, 60).map((m) => {
      const inns = (Array.isArray(m.innings_summary) ? m.innings_summary : []).slice(0, 2);
      return {
        matchId: m.match_id,
        league: m.league.toUpperCase(),
        format: (m.match_type || "T20").toUpperCase(),
        eventName: m.event_name || m.league.toUpperCase(),
        season: m.season,
        matchDate: m.match_date,
        venue: m.venue || "Unknown Venue",
        city: m.city,
        team1: m.team_1 || "Team 1",
        team2: m.team_2 || "Team 2",
        winner: m.winner,
        resultText: m.result_text || "Result unavailable",
        scores: inns.map((x) => ({
          team: x.team || "",
          score: `${x.runs ?? 0}/${x.wickets ?? 0}`,
          overs: x.overs ?? null,
        })),
      };
    });

    return NextResponse.json({ matches, totalReturned: matches.length });
  }

  // 2) Full integrated Match Intelligence payload
  if (mode === "match") {
    const id = (searchParams.get("id") || "").trim();
    if (!id) {
      return NextResponse.json({ error: "id parameter is required." }, { status: 400 });
    }
    const res = await buildFullMatchPayload(id);
    if ("error" in res) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json(res.data);
  }

  return NextResponse.json({ error: "Unsupported mode" }, { status: 400 });
}

// POST: Server-verified AI Match Brief
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const id = String(body.matchId || body.id || "").trim();
  const question = String(body.question || "").trim();

  if (!id) {
    return NextResponse.json({ error: "matchId is required." }, { status: 400 });
  }

  const res = await buildFullMatchPayload(id);
  if ("error" in res) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }

  const d = res.data;
  const systemPrompt = `You are Crease Analytics' Match Intelligence Analyst.
Answer the match question or deliver a crisp 4-sentence tactical match brief strictly using ONLY the supplied verified JSON data.
STRICT RULES:
1. Clearly separate selected-match facts from historical venue/matchup context.
2. Never invent win probability, ball-tracking, pitch soil/dew, or partnership details.
3. Respect small-sample (<18 balls matchups, <4 venue matches) and Unknown style labels.
4. Never mention databases, SQL, APIs, vendors, or AI model names.`;

  const llm = await callLlmFast({
    systemPrompt,
    userPrompt: JSON.stringify({
      question: question || "Summarize why the winning team prevailed, key contributors, phase edges, matchups, and venue context.",
      match: d.match,
      teams: d.teams.map((t) => ({
        team: t.team,
        isWinner: t.isWinner,
        totalRuns: t.totalRuns,
        wicketsLost: t.wicketsLost,
        runRate: t.runRate,
        batStrikeRate: t.batStrikeRate,
        batDotPct: t.batDotPct,
        extras: t.extras,
        bowlWicketsTaken: t.bowlWicketsTaken,
        bowlEconomy: t.bowlEconomy,
        phases: t.phases,
      })),
      topBatters: d.battingPlayers.slice(0, 4).map((b) => ({
        player: b.player,
        team: b.team,
        runs: b.runs,
        balls: b.balls,
        sr: b.sr,
      })),
      topBowlers: d.bowlingPlayers.slice(0, 4).map((b) => ({
        player: b.player,
        team: b.team,
        wickets: b.wickets,
        runs: b.runs,
        overs: b.overs,
        economy: b.economy,
        style: b.style,
      })),
      keyMatchups: d.matchups.filter((m) => m.balls >= 12).slice(0, 5),
      turningPoints: d.turningPoints.slice(0, 5),
      venueHistorical: d.venueIntel
        ? {
            venue: d.venueIntel.venue,
            format: d.venueIntel.format,
            indexedMatches: d.venueIntel.indexedMatches,
            venueBiasIndex: d.venueIntel.venueBiasIndex,
            avgFirstInnings: d.venueIntel.avgFirstInnings,
            chaseSuccessPct: d.venueIntel.chaseSuccessPct,
          }
        : null,
    }),
    temperature: 0.2,
    maxOutputTokens: 420,
    timeoutMs: 8500,
  });

  if (llm.ok) {
    return NextResponse.json({
      matchId: id,
      aiStatus: "live",
      engine: "crease-ai",
      brief: llm.text,
    });
  }

  return NextResponse.json({
    matchId: id,
    aiStatus: "fallback",
    engine: "crease-ai",
    brief:
      "AI briefing service is temporarily unavailable. Use the verified Match Assessment, team comparison, phase progression, turning points, and matchup tabs below for grounded analysis.",
  });
}
