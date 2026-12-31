import { NextRequest, NextResponse } from "next/server";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { callLlmFast } from "@/lib/sqlSafety";
import {
  computeVenueIntelligence,
  RawVenueBowlerInning,
  RawVenueMatch,
  VenueStyleLabel,
} from "@/lib/venueEngine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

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
  const format = (searchParams.get("format") || "ALL").toUpperCase();
  const year = (searchParams.get("year") || "ALL").trim();

  // 1) Server-side autocomplete search for venues
  if (mode === "search") {
    const q = (searchParams.get("q") || "").trim();
    if (!q) return NextResponse.json({ venues: [] });

    let req = supabase
      .from("cricsheet_matches")
      .select("venue,city,match_type,match_date")
      .ilike("venue", `%${q}%`)
      .limit(800);

    if (format !== "ALL") {
      req = req.eq("match_type", format);
    }

    const rows = await safeSelect<{
      venue: string | null;
      city: string | null;
      match_type: string | null;
      match_date: string | null;
    }>(req);

    const map = new Map<
      string,
      { venue: string; city: string | null; matches: number; formats: Set<string>; years: Set<string> }
    >();
    for (const r of rows) {
      if (!r.venue) continue;
      if (year !== "ALL" && !(r.match_date || "").startsWith(year)) continue;
      const cur = map.get(r.venue) || {
        venue: r.venue,
        city: r.city || null,
        matches: 0,
        formats: new Set<string>(),
        years: new Set<string>(),
      };
      cur.matches += 1;
      if (!cur.city && r.city) cur.city = r.city;
      if (r.match_type) cur.formats.add(r.match_type.toUpperCase());
      if (r.match_date && r.match_date.length >= 4) cur.years.add(r.match_date.slice(0, 4));
      map.set(r.venue, cur);
    }

    const venues = Array.from(map.values())
      .map((v) => ({
        venue: v.venue,
        city: v.city,
        matches: v.matches,
        formats: Array.from(v.formats).sort(),
        yearSpan:
          v.years.size > 0
            ? (() => {
                const sorted = Array.from(v.years).sort();
                return sorted[0] === sorted[sorted.length - 1]
                  ? sorted[0]
                  : `${sorted[0]}–${sorted[sorted.length - 1]}`;
              })()
            : null,
      }))
      .sort((a, b) => b.matches - a.matches || a.venue.localeCompare(b.venue))
      .slice(0, 20);

    return NextResponse.json({ venues });
  }

  // 2) Full Venue Intelligence breakdown
  if (mode === "venue") {
    const venue = (searchParams.get("venue") || "").trim();
    if (!venue) {
      return NextResponse.json({ error: "venue parameter is required." }, { status: 400 });
    }

    const [matchRows, globalBiasRows] = await Promise.all([
      safeSelect<RawVenueMatch>(
        supabase
          .from("cricsheet_matches")
          .select(
            "match_id,match_type,season,match_date,venue,city,team_1,team_2,toss_winner,toss_decision,winner,result_text,overs_limit,innings_summary,phase_pacing"
          )
          .eq("venue", venue)
          .order("match_date", { ascending: false })
          .limit(300)
      ),
      safeSelect<{ format: string; global_format_avg_runs: number }>(
        supabase.from("venue_bias_index").select("format,global_format_avg_runs").limit(250)
      ),
    ]);

    if (matchRows.length === 0) {
      return NextResponse.json(
        { error: `No indexed matches found for venue "${venue}".` },
        { status: 404 }
      );
    }

    const globalFormatAvgRunsMap = new Map<string, number>();
    for (const g of globalBiasRows) {
      if (g.format && Number.isFinite(Number(g.global_format_avg_runs))) {
        globalFormatAvgRunsMap.set(g.format.toUpperCase(), Number(g.global_format_avg_runs));
      }
    }

    // Fetch player-innings (batting + bowling) for matches at this venue (chunked at 20 matches < 1000 rows)
    const matchIds = matchRows.map((m) => m.match_id);
    const bowlerInnings: RawVenueBowlerInning[] = [];
    for (let i = 0; i < matchIds.length; i += 20) {
      const chunk = matchIds.slice(i, i + 20);
      const rows = await safeSelect<RawVenueBowlerInning>(
        supabase
          .from("cricsheet_player_innings")
          .select("match_id,match_type,player,bat_runs,bat_balls,bat_dots,bowl_balls,bowl_runs,bowl_wickets,bowl_dots")
          .in("match_id", chunk)
          .limit(1000)
      );
      bowlerInnings.push(...rows);
    }

    // Fetch verified pace/spin style classifications ONLY for bowlers who bowled here
    const bowlerNames = Array.from(
      new Set(bowlerInnings.filter((r) => Number(r.bowl_balls || 0) > 0).map((r) => r.player))
    );
    const styleMap = new Map<string, VenueStyleLabel>();
    for (let i = 0; i < bowlerNames.length; i += 100) {
      const chunk = bowlerNames.slice(i, i + 100);
      const sRows = await safeSelect<{ player: string; bowler_type: string }>(
        supabase.from("player_bowling_styles").select("player,bowler_type").in("player", chunk)
      );
      for (const s of sRows) {
        if (s.bowler_type === "pace" || s.bowler_type === "spin") {
          styleMap.set(s.player, s.bowler_type);
        }
      }
    }

    const result = computeVenueIntelligence({
      venue,
      allVenueMatches: matchRows,
      bowlerInnings,
      styleMap,
      selectedFormat: format,
      selectedYear: year,
      globalFormatAvgRunsMap,
    });

    return NextResponse.json(result);
  }

  return NextResponse.json({ error: "Unsupported mode" }, { status: 400 });
}

// POST: On-demand AI Tactical Venue Brief (grounded strictly in server-computed venue stats!)
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const venue = String(body.venue || "").trim();
  const format = String(body.format || "ALL").toUpperCase();
  const year = String(body.year || "ALL").trim();

  if (!venue) {
    return NextResponse.json({ error: "venue is required." }, { status: 400 });
  }

  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Analytics service is temporarily unavailable." },
      { status: 500 }
    );
  }

  // Re-query server-side so AI prompt ONLY sees verified database facts
  const [matchRows, globalBiasRows] = await Promise.all([
    safeSelect<RawVenueMatch>(
      supabase
        .from("cricsheet_matches")
        .select(
          "match_id,match_type,season,match_date,venue,city,team_1,team_2,toss_winner,toss_decision,winner,result_text,overs_limit,innings_summary,phase_pacing"
        )
        .eq("venue", venue)
        .order("match_date", { ascending: false })
        .limit(300)
    ),
    safeSelect<{ format: string; global_format_avg_runs: number }>(
      supabase.from("venue_bias_index").select("format,global_format_avg_runs").limit(250)
    ),
  ]);

  if (matchRows.length === 0) {
    return NextResponse.json({ error: `No indexed matches for "${venue}".` }, { status: 404 });
  }

  const globalFormatAvgRunsMap = new Map<string, number>();
  for (const g of globalBiasRows) {
    if (g.format && Number.isFinite(Number(g.global_format_avg_runs))) {
      globalFormatAvgRunsMap.set(g.format.toUpperCase(), Number(g.global_format_avg_runs));
    }
  }

  const matchIds = matchRows.map((m) => m.match_id);
  const bowlerInnings: RawVenueBowlerInning[] = [];
  for (let i = 0; i < matchIds.length; i += 20) {
    const chunk = matchIds.slice(i, i + 20);
    const rows = await safeSelect<RawVenueBowlerInning>(
      supabase
        .from("cricsheet_player_innings")
        .select("match_id,match_type,player,bat_runs,bat_balls,bat_dots,bowl_balls,bowl_runs,bowl_wickets,bowl_dots")
        .in("match_id", chunk)
        .limit(1000)
    );
    bowlerInnings.push(...rows);
  }

  const bowlerNames = Array.from(
    new Set(bowlerInnings.filter((r) => Number(r.bowl_balls || 0) > 0).map((r) => r.player))
  );
  const styleMap = new Map<string, VenueStyleLabel>();
  for (let i = 0; i < bowlerNames.length; i += 100) {
    const chunk = bowlerNames.slice(i, i + 100);
    const sRows = await safeSelect<{ player: string; bowler_type: string }>(
      supabase.from("player_bowling_styles").select("player,bowler_type").in("player", chunk)
    );
    for (const s of sRows) {
      if (s.bowler_type === "pace" || s.bowler_type === "spin") {
        styleMap.set(s.player, s.bowler_type);
      }
    }
  }

  const intel = computeVenueIntelligence({
    venue,
    allVenueMatches: matchRows,
    bowlerInnings,
    styleMap,
    selectedFormat: format,
    selectedYear: year,
    globalFormatAvgRunsMap,
  });

  const systemPrompt = `You are Crease Analytics' Venue & Pitch Tactical Analyst.
Provide a concise 3–4 sentence tactical venue briefing strictly using the verified JSON data supplied.
STRICT RULES:
1. Never invent soil type, grass cover, pitch dimensions, boundary lengths, dew measurements, or ball-tracking facts.
2. Never present toss/outcome correlation as causation.
3. Never claim a bowler's success proves pitch assistance by itself.
4. Explicitly call out small samples (<4 matches) or low style-classification coverage when relevant.
5. Never mention databases, SQL, APIs, vendors, or AI model names.`;

  const llm = await callLlmFast({
    systemPrompt,
    userPrompt: JSON.stringify({
      venue: intel.venue,
      city: intel.city,
      format: intel.effectiveFormat,
      year: intel.selectedYear,
      sampleLabel: intel.sampleLabel,
      overview: intel.overview,
      batting: {
        avgRunsPerInnings: intel.batting.avgRunsPerInnings,
        strikeRate: intel.batting.strikeRate,
        boundaryPct: intel.batting.boundaryPct,
        dotPct: intel.batting.dotPct,
        firstInningsAvg: intel.batting.firstInningsAvg,
        secondInningsAvg: intel.batting.secondInningsAvg,
      },
      bowling: {
        styleCoveragePct: intel.bowling.styleCoveragePct,
        styles: intel.bowling.styles,
        phases: intel.bowling.phases,
      },
      toss: intel.toss,
      chase: {
        supported: intel.chase.supported,
        reconciledMatches: intel.chase.reconciledMatches,
        chaseSuccessPct: intel.chase.chaseSuccessPct,
        avgSuccessfulChase: intel.chase.avgSuccessfulChase,
        avgUnsuccessfulChase: intel.chase.avgUnsuccessfulChase,
        avgWicketsRemainingWon: intel.chase.avgWicketsRemainingWon,
      },
    }),
    temperature: 0.2,
    maxOutputTokens: 380,
    timeoutMs: 8000,
  });

  if (llm.ok) {
    return NextResponse.json({
      venue: intel.venue,
      format: intel.effectiveFormat,
      year: intel.selectedYear,
      aiStatus: "live",
      engine: "crease-ai",
      brief: llm.text,
    });
  }

  return NextResponse.json({
    venue: intel.venue,
    format: intel.effectiveFormat,
    year: intel.selectedYear,
    aiStatus: "fallback",
    engine: "crease-ai",
    brief:
      "AI briefing service is temporarily unavailable. Use the verified overview, batting, bowling, toss, and chase breakdowns above for grounded venue planning.",
  });
}
