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
import { buildOverDeltas, detectTurningPoints, buildTeamComparisons, RawMatchDetail, RawMatchPlayerInning } from "@/lib/matchEngine";
import {
  buildSuggestedQuestions,
  CreaseAiResponse,
  CreaseConversationContext,
  CreaseEvidenceItem,
  CreaseFormat,
  CreaseModuleLink,
  parseCreaseQuery,
  parseLlmInterpretation,
  sanitizeContext,
} from "@/lib/creaseAiEngine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

// Known full-name -> Cricsheet initial-style aliases (strictly verified players in DB)
const PLAYER_ALIASES: Record<string, string> = {
  "virat kohli": "V Kohli",
  "rohit sharma": "RG Sharma",
  "jasprit bumrah": "JJ Bumrah",
  "hardik pandya": "HH Pandya",
  "ravindra jadeja": "RA Jadeja",
  "suryakumar yadav": "SA Yadav",
  "kl rahul": "KL Rahul",
  "rishabh pant": "RR Pant",
  "shreyas iyer": "SS Iyer",
  "shubman gill": "Shubman Gill",
  "ravichandran ashwin": "R Ashwin",
  "mohammed shami": "Mohammed Shami",
  "mohammed siraj": "Mohammed Siraj",
  "kuldeep yadav": "Kuldeep Yadav",
  "axar patel": "AR Patel",
  "smriti mandhana": "S Mandhana",
  "harmanpreet kaur": "H Kaur",
  "babar azam": "Babar Azam",
  "shaheen afridi": "Shaheen Shah Afridi",
  "mohammad rizwan": "Mohammad Rizwan",
  "pat cummins": "PJ Cummins",
  "mitchell starc": "MA Starc",
  "travis head": "TM Head",
  "steve smith": "SPD Smith",
  "adam zampa": "A Zampa",
  "josh hazlewood": "JR Hazlewood",
  "nathan lyon": "NM Lyon",
  "joe root": "JE Root",
  "ben stokes": "BA Stokes",
  "jos buttler": "JC Buttler",
  "kane williamson": "KS Williamson",
  "rashid khan": "Rashid Khan",
  "ms dhoni": "MS Dhoni",
  "mahendra singh dhoni": "MS Dhoni",
  "sachin tendulkar": "SR Tendulkar",
  "suresh raina": "SK Raina",
  "virender sehwag": "V Sehwag",
  "rahul dravid": "R Dravid",
  "yuvraj singh": "Yuvraj Singh",
  "sourav ganguly": "SC Ganguly",
  "zaheer khan": "Z Khan",
  "harbhajan singh": "Harbhajan Singh",
  "ab de villiers": "AB de Villiers",
  "chris gayle": "CH Gayle",
  "lasith malinga": "SL Malinga",
};

function fmt(v: number | null | undefined, suffix = ""): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v}${suffix}`;
}

function sanitizeFilterToken(raw: string): string {
  return raw.replace(/[%_,()"';\\]/g, "").trim();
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

async function fetchAllRows<T>(
  buildPage: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message?: string } | null }>,
  pageSize = 1000,
  maxPages = 6
): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const rows = await safeSelect<T>(buildPage(from, from + pageSize - 1));
    out.push(...rows);
    if (rows.length < pageSize) break;
  }
  return out;
}

type SupabaseClientType = NonNullable<ReturnType<typeof createBrowserSupabaseClient>>;

async function resolvePlayer(
  supabase: SupabaseClientType,
  hint: string,
  format: CreaseFormat
): Promise<{ exact: string | null; ambiguous: string[]; missing: boolean }> {
  const clean = sanitizeFilterToken(hint.trim().replace(/['’]s$/i, ""));
  if (!clean) return { exact: null, ambiguous: [], missing: true };
  const alias = PLAYER_ALIASES[clean.toLowerCase()];
  if (alias) {
    const check = await safeSelect<{ player: string }>(
      supabase.from("player_batting_metrics").select("player").eq("player", alias).limit(1)
    );
    if (check.length > 0) return { exact: alias, ambiguous: [], missing: false };
    const muCheck = await safeSelect<{ batter: string }>(
      supabase.from("cricsheet_matchups").select("batter").eq("batter", alias).limit(1)
    );
    if (muCheck.length > 0) return { exact: alias, ambiguous: [], missing: false };
  }

  // Try exact match first
  const exactRows = await safeSelect<{ player: string; format: string; balls: number }>(
    supabase.from("player_batting_metrics").select("player,format,balls").ilike("player", clean).limit(5)
  );
  if (exactRows.length > 0) {
    return { exact: exactRows[0].player, ambiguous: [], missing: false };
  }

  // Surname/partial match (prefer last word if multi-word)
  const parts = clean.split(/\s+/);
  const token = sanitizeFilterToken(parts[parts.length - 1]);
  if (!token) return { exact: null, ambiguous: [], missing: true };
  const rows = await safeSelect<{ player: string; format: string; balls: number }>(
    supabase
      .from("player_batting_metrics")
      .select("player,format,balls")
      .ilike("player", `%${token}%`)
      .order("balls", { ascending: false })
      .limit(80)
  );

  // Also check bowlers who may have limited/no batting rows
  if (rows.length === 0) {
    const bowlRows = await safeSelect<{ bowler: string; balls: number }>(
      supabase
        .from("cricsheet_bowler_overs")
        .select("bowler,balls")
        .ilike("bowler", `%${token}%`)
        .limit(80)
    );
    const bSet = Array.from(new Set(bowlRows.map((r) => r.bowler)));
    if (bSet.length === 1) return { exact: bSet[0], ambiguous: [], missing: false };
    if (bSet.length >= 2 && parts.length === 1) {
      return { exact: null, ambiguous: bSet.slice(0, 5), missing: false };
    }
    if (bSet.length >= 1) return { exact: bSet[0], ambiguous: [], missing: false };
    return { exact: null, ambiguous: [], missing: true };
  }

  const agg = new Map<string, number>();
  for (const r of rows) {
    const w = r.format === format ? r.balls + 50 : r.balls;
    agg.set(r.player, (agg.get(r.player) || 0) + w);
  }
  const ranked = Array.from(agg.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name);

  if (ranked.length === 0) return { exact: null, ambiguous: [], missing: true };
  if (ranked.length === 1) return { exact: ranked[0], ambiguous: [], missing: false };

  // If user typed a multi-word name and one exact initial+surname matches, resolve cleanly
  if (parts.length >= 2) {
    const initial = parts[0][0].toLowerCase();
    const matched = ranked.find(
      (n) =>
        n.toLowerCase().startsWith(`${initial} `) &&
        n.toLowerCase().includes(token.toLowerCase())
    );
    if (matched) return { exact: matched, ambiguous: [], missing: false };
  }

  // Otherwise surface honest clarification if bare surname matches >= 3 significant players
  if (parts.length === 1 && ranked.length >= 3) {
    const topMatches = rows
      .filter((r) => r.balls >= 30)
      .map((r) => r.player);
    const uniqueTop = Array.from(new Set(topMatches)).slice(0, 5);
    if (uniqueTop.length >= 3) {
      return { exact: null, ambiguous: uniqueTop, missing: false };
    }
  }

  return { exact: ranked[0], ambiguous: [], missing: false };
}

async function resolveVenue(
  supabase: SupabaseClientType,
  hint: string,
  format: CreaseFormat
): Promise<{ exact: string | null; ambiguous: string[]; missing: boolean }> {
  const clean = sanitizeFilterToken(hint.trim());
  if (!clean) return { exact: null, ambiguous: [], missing: true };

  const rows = await safeSelect<{ venue: string; city: string | null; match_type: string }>(
    supabase
      .from("cricsheet_matches")
      .select("venue,city,match_type")
      .or(`venue.ilike.%${clean}%,city.ilike.%${clean}%`)
      .limit(200)
  );
  const counts = new Map<string, number>();
  const rawMatchCount = new Map<string, number>();
  for (const r of rows) {
    if (!r.venue) continue;
    rawMatchCount.set(r.venue, (rawMatchCount.get(r.venue) || 0) + 1);
    counts.set(r.venue, (counts.get(r.venue) || 0) + (r.match_type === format ? 2 : 1));
  }
  const ranked = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([v]) => v);

  if (ranked.length === 0) return { exact: null, ambiguous: [], missing: true };
  if (ranked.length === 1) return { exact: ranked[0], ambiguous: [], missing: false };

  const exactVenue = ranked.find((v) => v.toLowerCase() === clean.toLowerCase());
  if (exactVenue) return { exact: exactVenue, ambiguous: [], missing: false };

  // Generic / city queries matching multiple significant venues trigger honest clarification
  const lc = clean.toLowerCase();
  const significantVenues = ranked.filter((v) => (rawMatchCount.get(v) || 0) >= 2);
  if (
    significantVenues.length >= 2 &&
    (lc === "oval" || lc === "mumbai" || lc === "melbourne" || lc === "sydney" || lc === "kolkata")
  ) {
    return { exact: null, ambiguous: significantVenues.slice(0, 5), missing: false };
  }
  return { exact: ranked[0], ambiguous: [], missing: false };
}

async function fetchDirectH2H(
  supabase: SupabaseClientType,
  pA: string,
  pB: string,
  format: CreaseFormat
) {
  const rows = await safeSelect<{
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
      .select("batter,bowler,format,runs,balls,dots,fours,sixes,dismissals")
      .eq("format", format)
      .or(`and(batter.eq."${pA}",bowler.eq."${pB}"),and(batter.eq."${pB}",bowler.eq."${pA}")`)
      .limit(4)
  );
  return rows;
}

async function fetchPlayerVenueStats(
  supabase: SupabaseClientType,
  player: string,
  venue: string,
  format: CreaseFormat
) {
  const [overallRows, atVenueRows] = await Promise.all([
    safeSelect<{ matches_played: number; runs: number; balls: number; average: number | null; strike_rate: number | null }>(
      supabase
        .from("player_batting_metrics")
        .select("matches_played,runs,balls,average,strike_rate")
        .eq("player", player)
        .eq("format", format)
        .limit(1)
    ),
    safeSelect<{ bat_runs: number; bat_balls: number; bat_dots: number; dismissal_kind: string | null }>(
      supabase
        .from("cricsheet_player_innings")
        .select("bat_runs,bat_balls,bat_dots,dismissal_kind")
        .eq("player", player)
        .eq("venue", venue)
        .eq("match_type", format)
    ),
  ]);
  const ov = overallRows[0] ?? null;
  const vRuns = atVenueRows.reduce((s, r) => s + Number(r.bat_runs || 0), 0);
  const vBalls = atVenueRows.reduce((s, r) => s + Number(r.bat_balls || 0), 0);
  const vOuts = atVenueRows.filter((r) => {
    const k = (r.dismissal_kind || "").trim().toLowerCase();
    return k && k !== "not out" && k !== "retired hurt" && k !== "retired not out";
  }).length;
  return {
    ov,
    inns: atVenueRows.length,
    vRuns,
    vBalls,
    vOuts,
    vSr: vBalls > 0 ? Number(((vRuns / vBalls) * 100).toFixed(1)) : null,
    vAvg: vOuts > 0 ? Number((vRuns / vOuts).toFixed(1)) : null,
  };
}

async function fetchVenueSummary(
  supabase: SupabaseClientType,
  venue: string,
  format: CreaseFormat,
  year: string | null
) {
  const [matchRows, biasRows] = await Promise.all([
    safeSelect<RawVenueMatch>(
      supabase
        .from("cricsheet_matches")
        .select(
          "match_id,match_type,season,match_date,venue,city,team_1,team_2,toss_winner,toss_decision,winner,result_text,overs_limit,innings_summary,phase_pacing"
        )
        .eq("venue", venue)
        .limit(200)
    ),
    safeSelect<{ format: string; global_format_avg_runs: number }>(
      supabase.from("venue_bias_index").select("format,global_format_avg_runs").limit(250)
    ),
  ]);
  const matchIds = matchRows.map((m) => m.match_id);
  const bowlerInnings: RawVenueBowlerInning[] = [];
  for (let i = 0; i < matchIds.length; i += 20) {
    const rows = await safeSelect<RawVenueBowlerInning>(
      supabase
        .from("cricsheet_player_innings")
        .select("match_id,match_type,player,bat_runs,bat_balls,bat_dots,bowl_balls,bowl_runs,bowl_wickets,bowl_dots")
        .in("match_id", matchIds.slice(i, i + 20))
        .limit(1000)
    );
    bowlerInnings.push(...rows);
  }
  const names = Array.from(new Set(bowlerInnings.filter((r) => r.bowl_balls > 0).map((r) => r.player)));
  const styleMap = new Map<string, VenueStyleLabel>();
  for (let i = 0; i < names.length; i += 100) {
    const sRows = await safeSelect<{ player: string; bowler_type: string }>(
      supabase.from("player_bowling_styles").select("player,bowler_type").in("player", names.slice(i, i + 100))
    );
    for (const s of sRows) {
      if (s.bowler_type === "pace" || s.bowler_type === "spin") styleMap.set(s.player, s.bowler_type);
    }
  }
  const globalMap = new Map<string, number>();
  for (const g of biasRows) {
    if (g.format && Number.isFinite(Number(g.global_format_avg_runs))) {
      globalMap.set(g.format.toUpperCase(), Number(g.global_format_avg_runs));
    }
  }
  const vi = computeVenueIntelligence({
    venue,
    allVenueMatches: matchRows,
    bowlerInnings,
    styleMap,
    selectedFormat: format,
    selectedYear: year || "ALL",
    globalFormatAvgRunsMap: globalMap,
  });
  return { vi, bowlerInnings };
}

async function fetchStyleSplitsForBatter(
  supabase: SupabaseClientType,
  batter: string,
  format: CreaseFormat
) {
  const muRows = await safeSelect<{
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
      .select("batter,bowler,format,runs,balls,dots,fours,sixes,dismissals")
      .eq("batter", batter)
      .eq("format", format)
      .limit(400)
  );

  const bowlers = Array.from(new Set(muRows.map((m) => m.bowler)));
  const styleMap = new Map<string, VenueStyleLabel>();
  for (let i = 0; i < bowlers.length; i += 100) {
    const chunk = bowlers.slice(i, i + 100);
    const sRows = await safeSelect<{ player: string; bowler_type: string }>(
      supabase.from("player_bowling_styles").select("player,bowler_type").in("player", chunk)
    );
    for (const s of sRows) {
      if (s.bowler_type === "pace" || s.bowler_type === "spin") {
        styleMap.set(s.player, s.bowler_type);
      }
    }
  }

  const acc: Record<VenueStyleLabel, { runs: number; balls: number; dots: number; bnds: number; outs: number }> = {
    pace: { runs: 0, balls: 0, dots: 0, bnds: 0, outs: 0 },
    spin: { runs: 0, balls: 0, dots: 0, bnds: 0, outs: 0 },
    unclassified: { runs: 0, balls: 0, dots: 0, bnds: 0, outs: 0 },
  };
  for (const m of muRows) {
    const st = styleMap.get(m.bowler) || "unclassified";
    acc[st].runs += Number(m.runs || 0);
    acc[st].balls += Number(m.balls || 0);
    acc[st].dots += Number(m.dots || 0);
    acc[st].bnds += Number(m.fours || 0) + Number(m.sixes || 0);
    acc[st].outs += Number(m.dismissals || 0);
  }
  const totalBalls = acc.pace.balls + acc.spin.balls + acc.unclassified.balls;
  const classifiedPct =
    totalBalls > 0 ? Number((((acc.pace.balls + acc.spin.balls) / totalBalls) * 100).toFixed(1)) : 0;

  return {
    totalBalls,
    classifiedPct,
    muRows,
    styleMap,
    splits: (["pace", "spin", "unclassified"] as VenueStyleLabel[]).map((st) => {
      const a = acc[st];
      return {
        style: st,
        runs: a.runs,
        balls: a.balls,
        outs: a.outs,
        sr: a.balls > 0 ? Number(((a.runs / a.balls) * 100).toFixed(1)) : null,
        avg: a.outs > 0 ? Number((a.runs / a.outs).toFixed(1)) : null,
        bpd: a.outs > 0 ? Number((a.balls / a.outs).toFixed(1)) : null,
        dotPct: a.balls > 0 ? Number(((a.dots / a.balls) * 100).toFixed(1)) : null,
        bndPct: a.balls > 0 ? Number(((a.bnds / a.balls) * 100).toFixed(1)) : null,
      };
    }),
  };
}

export async function POST(request: NextRequest) {
  const started = Date.now();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;

  const rawQuestion = typeof body?.question === "string" ? body.question.trim() : "";
  if (!rawQuestion || rawQuestion.length < 2) {
    return NextResponse.json(
      { error: "Please enter a cricket question (at least 2 characters)." },
      { status: 400 }
    );
  }
  if (rawQuestion.length > 500) {
    return NextResponse.json(
      { error: "Please keep your question under 500 characters." },
      { status: 400 }
    );
  }

  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Analytics service is temporarily unavailable." },
      { status: 500 }
    );
  }

  const prevCtx = sanitizeContext(body?.context);
  const defaultFmtRaw = String(body?.format || prevCtx.format || "T20").toUpperCase();
  const fallbackFmt: CreaseFormat =
    defaultFmtRaw === "ODI" || defaultFmtRaw === "TEST" || defaultFmtRaw === "T20"
      ? defaultFmtRaw
      : "T20";

  const parsed = parseCreaseQuery(rawQuestion, body?.context ? prevCtx : null, fallbackFmt);
  const nextContext: CreaseConversationContext = {
    players: parsed.playerHints,
    teams: parsed.teamHints,
    venue: parsed.venueHint,
    matchId: parsed.matchIdHint,
    format: parsed.format,
    year: parsed.year,
    lastCategory: parsed.category,
  };

  // Immediate honest return for unsupported questions (never guess!)
  if (parsed.category === "unsupported") {
    const resp: CreaseAiResponse = {
      status: "unsupported",
      aiStatus: "deterministic",
      engine: "crease-ai",
      category: "unsupported",
      answer:
        parsed.unsupportedReason ||
        "I couldn't map that question to our verified indexed cricket datasets. Try asking about a player, team, venue, matchup (Pace vs Spin), death-over economy, or a specific match.",
      facts: [],
      interpretation: null,
      limitations: [
        parsed.unsupportedReason ||
          "Only verified indexed match, player, venue, and matchup records are supported.",
      ],
      evidence: [],
      links: [
        { label: "Player Intelligence", href: "/players", module: "players" },
        { label: "Matchups Engine", href: "/matchups", module: "matchups" },
        { label: "Venue Intelligence", href: "/venues", module: "venues" },
      ],
      clarification: null,
      suggestedFollowUps: buildSuggestedQuestions(nextContext),
      nextContext,
      durationMs: Date.now() - started,
    };
    return NextResponse.json(resp);
  }

  const facts: string[] = [];
  const limitations: string[] = [];
  const evidence: CreaseEvidenceItem[] = [];
  const links: CreaseModuleLink[] = [];
  let structuredAnswer = "";

  if (parsed.leagueHint) {
    limitations.push(
      `League-only filtering (${parsed.leagueHint}) is not supported in this conversational summary yet; displaying all indexed ${parsed.format} records instead.`
    );
  }

  // ------------------------------------------------------------------
  // ROUTE 1: PLAYER COMPARE (H2H duel, venue combo, or style follow-up!)
  // ------------------------------------------------------------------
  if (parsed.category === "player_compare") {
    const resolved: string[] = [];
    for (const h of parsed.playerHints.slice(0, 2)) {
      const r = await resolvePlayer(supabase, h, parsed.format);
      if (r.ambiguous.length > 0) {
        return NextResponse.json<CreaseAiResponse>({
          status: "clarification",
          aiStatus: "deterministic",
          engine: "crease-ai",
          category: "clarification",
          answer: `Multiple players match "${h}". Which player did you mean?`,
          facts: [],
          interpretation: null,
          limitations: [],
          evidence: [],
          links: [],
          clarification: { message: `Choose a player matching "${h}":`, options: r.ambiguous },
          suggestedFollowUps: r.ambiguous.map((p) => `Tell me about ${p} in ${parsed.format}`),
          nextContext: prevCtx,
          durationMs: Date.now() - started,
        });
      }
      if (r.exact) resolved.push(r.exact);
      else limitations.push(`No indexed records found for "${h}".`);
    }

    if (resolved.length < 2) {
      return NextResponse.json<CreaseAiResponse>({
        status: "unsupported",
        aiStatus: "deterministic",
        engine: "crease-ai",
        category: "player_compare",
        answer: "I need two players present in the indexed dataset to run a comparison.",
        facts: [],
        interpretation: null,
        limitations,
        evidence: [],
        links: [{ label: "Search Players", href: "/players", module: "players" }],
        clarification: null,
        suggestedFollowUps: buildSuggestedQuestions(prevCtx),
        nextContext,
        durationMs: Date.now() - started,
      });
    }

    nextContext.players = resolved;
    const [pA, pB] = resolved;

    // Check direct batter-vs-bowler H2H duel when phrased as "X vs Y"
    const h2hRows = parsed.isHeadToHeadSyntax
      ? await fetchDirectH2H(supabase, pA, pB, parsed.format)
      : [];

    if (h2hRows.length > 0) {
      for (const raw of h2hRows) {
        const en = enrichMatchupRow({ ...raw, style: "unclassified" });
        facts.push(
          `${en.batter} vs ${en.bowler} (${parsed.format}): ${en.runs} runs off ${en.balls} balls, ${en.dismissals} dismissal(s) — SR ${fmt(en.strikeRate)}, Avg ${fmt(en.average)}, Dots ${en.dots} (${fmt(en.dotPct, "%")}), ${en.fours}×4 / ${en.sixes}×6, Dominance Edge ${en.dominanceScore}.`
        );
        if (en.balls < 18) {
          limitations.push(`Small H2H sample (${en.balls} balls) for ${en.batter} vs ${en.bowler} — interpret cautiously.`);
        }
        evidence.push({
          metric: `${en.batter} vs ${en.bowler}`,
          value: `${en.runs}r/${en.balls}b, ${en.dismissals}w`,
          format: parsed.format,
          sample: `SR ${fmt(en.strikeRate)}, Edge ${en.dominanceScore}`,
          module: "Matchup Intelligence",
        });
      }
      const primary = enrichMatchupRow({ ...h2hRows[0], style: "unclassified" });
      structuredAnswer = `${primary.batter} vs ${primary.bowler} in ${parsed.format}: ${primary.runs} runs off ${primary.balls} balls, ${primary.dismissals} dismissal(s) (SR ${fmt(primary.strikeRate)}, Avg ${fmt(primary.average)}, Dominance Edge ${primary.dominanceScore}).`;
      links.push({
        label: `Open H2H Duel`,
        href: `/matchups?batter=${encodeURIComponent(primary.batter)}&bowler=${encodeURIComponent(primary.bowler)}&format=${parsed.format}`,
        module: "matchups",
      });
    } else if (parsed.requestedStyle) {
      const [sA, sB] = await Promise.all([
        fetchStyleSplitsForBatter(supabase, pA, parsed.format),
        fetchStyleSplitsForBatter(supabase, pB, parsed.format),
      ]);
      const st = parsed.requestedStyle;
      const a = sA.splits.find((x) => x.style === st)!;
      const b = sB.splits.find((x) => x.style === st)!;

      facts.push(
        `${pA} vs ${st} (${parsed.format}): ${a.runs} runs off ${a.balls} balls, ${a.outs} outs — SR ${fmt(a.sr)}, Avg ${fmt(a.avg)}, BPD ${fmt(a.bpd)}, Dot ${fmt(a.dotPct, "%")}.`
      );
      facts.push(
        `${pB} vs ${st} (${parsed.format}): ${b.runs} runs off ${b.balls} balls, ${b.outs} outs — SR ${fmt(b.sr)}, Avg ${fmt(b.avg)}, BPD ${fmt(b.bpd)}, Dot ${fmt(b.dotPct, "%")}.`
      );
      limitations.push(
        `Style classification coverage: ${pA} ${sA.classifiedPct}%, ${pB} ${sB.classifiedPct}% (unclassified bowlers remain labeled Unknown).`
      );
      if (a.balls < 18 || b.balls < 18) {
        limitations.push(`Small sample (<18 balls) detected for one or both players against ${st}.`);
      }

      evidence.push(
        { metric: `${pA} vs ${st} SR / Avg`, value: `${fmt(a.sr)} / ${fmt(a.avg)}`, format: parsed.format, sample: `${a.balls}b, ${a.outs} outs`, module: "Matchup Intelligence" },
        { metric: `${pB} vs ${st} SR / Avg`, value: `${fmt(b.sr)} / ${fmt(b.avg)}`, format: parsed.format, sample: `${b.balls}b, ${b.outs} outs`, module: "Matchup Intelligence" }
      );
      links.push(
        { label: `${pA} Matchups`, href: `/matchups?batter=${encodeURIComponent(pA)}&format=${parsed.format}&tab=styles`, module: "matchups" },
        { label: `${pB} Matchups`, href: `/matchups?batter=${encodeURIComponent(pB)}&format=${parsed.format}&tab=styles`, module: "matchups" }
      );
      structuredAnswer = `${pA} vs ${pB} against classified ${st} in ${parsed.format}: ${pA} has SR ${fmt(a.sr)} (Avg ${fmt(a.avg)}) vs ${pB}'s SR ${fmt(b.sr)} (Avg ${fmt(b.avg)}).`;
    } else {
      const mRows = await safeSelect<{
        player: string;
        matches_played: number;
        runs: number;
        balls: number;
        average: number | null;
        strike_rate: number | null;
        bpd: number | null;
        bpb: number | null;
        dot_ball_pct: number | null;
      }>(
        supabase
          .from("player_batting_metrics")
          .select("player,matches_played,runs,balls,average,strike_rate,bpd,bpb,dot_ball_pct")
          .eq("format", parsed.format)
          .in("player", [pA, pB])
      );
      const map = new Map(mRows.map((r) => [r.player, r]));
      const a = map.get(pA);
      const b = map.get(pB);

      if (!a && !b) {
        limitations.push(`Neither ${pA} nor ${pB} has indexed ${parsed.format} batting records.`);
        structuredAnswer = `No indexed ${parsed.format} batting records were found for ${pA} or ${pB}.`;
      } else {
        for (const [nm, row] of [[pA, a], [pB, b]] as const) {
          if (!row) {
            limitations.push(`${nm} has no indexed ${parsed.format} batting records.`);
            continue;
          }
          facts.push(
            `${nm} (${parsed.format}): ${row.runs} runs (${row.balls}b) across ${row.matches_played} matches — Avg ${fmt(row.average)}, SR ${fmt(row.strike_rate)}, BPD ${fmt(row.bpd)}, BPB ${fmt(row.bpb)}, Dot ${fmt(row.dot_ball_pct, "%")}.`
          );
          evidence.push({
            metric: `${nm} Runs / SR / Avg`,
            value: `${row.runs} / ${fmt(row.strike_rate)} / ${fmt(row.average)}`,
            format: parsed.format,
            sample: `${row.matches_played}m, ${row.balls}b`,
            module: "Player Intelligence",
          });
        }
        structuredAnswer =
          a && b
            ? `In indexed ${parsed.format} records, ${pA} averages ${fmt(a.average)} at SR ${fmt(a.strike_rate)} (${a.runs} runs), compared with ${pB}'s ${fmt(b.average)} at SR ${fmt(b.strike_rate)} (${b.runs} runs).`
            : facts[0];
      }

      // If venue was also requested ("Compare Kohli and Babar in T20 at Chennai"), include venue splits!
      if (parsed.venueHint) {
        const vRes = await resolveVenue(supabase, parsed.venueHint, parsed.format);
        if (vRes.exact) {
          nextContext.venue = vRes.exact;
          const [va, vb] = await Promise.all([
            fetchPlayerVenueStats(supabase, pA, vRes.exact, parsed.format),
            fetchPlayerVenueStats(supabase, pB, vRes.exact, parsed.format),
          ]);
          for (const [nm, vs] of [[pA, va], [pB, vb]] as const) {
            if (vs.inns === 0) {
              limitations.push(`${nm} has no indexed ${parsed.format} innings at ${vRes.exact}.`);
            } else {
              facts.push(
                `${nm} at ${vRes.exact} (${parsed.format}): ${vs.vRuns}r (${vs.vBalls}b) in ${vs.inns} inns — SR ${fmt(vs.vSr)}, Avg ${fmt(vs.vAvg)}.`
              );
              evidence.push({
                metric: `${nm} at ${vRes.exact}`,
                value: `${vs.vRuns}r, SR ${fmt(vs.vSr)}`,
                format: parsed.format,
                sample: `${vs.inns} inns`,
                module: "Venue Intelligence",
              });
            }
          }
          links.push({
            label: `${vRes.exact} Report`,
            href: `/venues?venue=${encodeURIComponent(vRes.exact)}&format=${parsed.format}`,
            module: "venues",
          });
        } else if (vRes.ambiguous.length > 0) {
          limitations.push(`Venue "${parsed.venueHint}" matches multiple grounds (${vRes.ambiguous.join(", ")}); showing overall ${parsed.format} comparison.`);
        }
      }

      links.push(
        { label: `Compare in Players`, href: `/players?player=${encodeURIComponent(pA)}&format=${parsed.format}`, module: "players" },
        { label: `${pB} Profile`, href: `/players?player=${encodeURIComponent(pB)}&format=${parsed.format}`, module: "players" }
      );
    }
  }

  // ------------------------------------------------------------------
  // ROUTE 2: PLAYER + VENUE (Supports 1 or 2 players + optional style note!)
  // ------------------------------------------------------------------
  else if (parsed.category === "player_venue") {
    const vRes = await resolveVenue(supabase, parsed.venueHint || "", parsed.format);
    if (vRes.ambiguous.length > 0) {
      return NextResponse.json<CreaseAiResponse>({
        status: "clarification",
        aiStatus: "deterministic",
        engine: "crease-ai",
        category: "clarification",
        answer: `Multiple grounds match "${parsed.venueHint}". Which venue did you mean?`,
        facts: [],
        interpretation: null,
        limitations: [],
        evidence: [],
        links: [],
        clarification: { message: "Select a ground:", options: vRes.ambiguous },
        suggestedFollowUps: vRes.ambiguous.map((v) => `How does ${parsed.playerHints[0]} perform at ${v} in ${parsed.format}?`),
        nextContext: prevCtx,
        durationMs: Date.now() - started,
      });
    }

    const resolvedPlayers: string[] = [];
    for (const h of parsed.playerHints.slice(0, 2)) {
      const pRes = await resolvePlayer(supabase, h, parsed.format);
      if (pRes.ambiguous.length > 0) {
        return NextResponse.json<CreaseAiResponse>({
          status: "clarification",
          aiStatus: "deterministic",
          engine: "crease-ai",
          category: "clarification",
          answer: `Multiple players match "${h}". Which player did you mean?`,
          facts: [],
          interpretation: null,
          limitations: [],
          evidence: [],
          links: [],
          clarification: { message: "Select a player:", options: pRes.ambiguous },
          suggestedFollowUps: pRes.ambiguous.map((p) => `How does ${p} perform at ${parsed.venueHint} in ${parsed.format}?`),
          nextContext: prevCtx,
          durationMs: Date.now() - started,
        });
      }
      if (pRes.exact) resolvedPlayers.push(pRes.exact);
      else limitations.push(`Player "${h}" was not found in indexed records.`);
    }

    if (resolvedPlayers.length === 0 || !vRes.exact) {
      if (!vRes.exact) limitations.push(`Venue "${parsed.venueHint}" was not found in indexed records.`);
      structuredAnswer = "Unable to combine player and venue records because one entity was not found in our indexed dataset.";
    } else {
      nextContext.players = resolvedPlayers;
      nextContext.venue = vRes.exact;
      const statsList = await Promise.all(
        resolvedPlayers.map((p) => fetchPlayerVenueStats(supabase, p, vRes.exact!, parsed.format))
      );

      for (let i = 0; i < resolvedPlayers.length; i++) {
        const name = resolvedPlayers[i];
        const st = statsList[i];
        if (st.inns === 0) {
          limitations.push(`${name} has no indexed ${parsed.format} innings at ${vRes.exact}.`);
        } else {
          facts.push(
            `${name} at ${vRes.exact} (${parsed.format}): ${st.vRuns} runs off ${st.vBalls} balls in ${st.inns} innings — SR ${fmt(st.vSr)}, Avg ${fmt(st.vAvg)} (${st.vOuts} outs).`
          );
          if (st.vBalls < 30) limitations.push(`Small venue sample for ${name} (${st.vBalls} balls) — interpret comparison cautiously.`);
          evidence.push({
            metric: `${name} at ${vRes.exact}`,
            value: `${st.vRuns}r (${st.vBalls}b), SR ${fmt(st.vSr)}`,
            format: parsed.format,
            sample: `${st.inns} inns`,
            module: "Venue Intelligence",
          });
        }
        if (st.ov) {
          facts.push(
            `${name} overall indexed ${parsed.format}: ${st.ov.runs} runs (${st.ov.balls}b) in ${st.ov.matches_played} matches — Avg ${fmt(st.ov.average)}, SR ${fmt(st.ov.strike_rate)}.`
          );
          evidence.push({
            metric: `${name} Overall`,
            value: `${st.ov.runs}r, Avg ${fmt(st.ov.average)}, SR ${fmt(st.ov.strike_rate)}`,
            format: parsed.format,
            sample: `${st.ov.matches_played}m, ${st.ov.balls}b`,
            module: "Player Intelligence",
          });
        }
        links.push({
          label: `${name} Profile`,
          href: `/players?player=${encodeURIComponent(name)}&format=${parsed.format}`,
          module: "players",
        });
      }

      // If user also requested Pace/Spin on a venue query, include format-wide style splits + clear caveat!
      if (parsed.requestedStyle) {
        limitations.push(
          `Pace vs Spin splits are indexed across all venues in ${parsed.format}, not filtered by individual ground — showing both venue batting and format-wide ${parsed.requestedStyle} records.`
        );
        const sp = await fetchStyleSplitsForBatter(supabase, resolvedPlayers[0], parsed.format);
        const focus = sp.splits.find((s) => s.style === parsed.requestedStyle);
        if (focus && focus.balls > 0) {
          facts.push(
            `${resolvedPlayers[0]} vs ${parsed.requestedStyle} (all ${parsed.format} venues): ${focus.runs}r off ${focus.balls}b, ${focus.outs} outs — SR ${fmt(focus.sr)}, Avg ${fmt(focus.avg)}, Dot ${fmt(focus.dotPct, "%")}.`
          );
          evidence.push({
            metric: `${resolvedPlayers[0]} vs ${parsed.requestedStyle} (All ${parsed.format})`,
            value: `SR ${fmt(focus.sr)}, Avg ${fmt(focus.avg)}`,
            format: parsed.format,
            sample: `${focus.balls}b, ${focus.outs} outs`,
            module: "Matchup Intelligence",
          });
        }
      }

      if (resolvedPlayers.length === 2) {
        const [s0, s1] = statsList;
        structuredAnswer = `${resolvedPlayers[0]} vs ${resolvedPlayers[1]} at ${vRes.exact} (${parsed.format}): ${resolvedPlayers[0]} ${s0.inns > 0 ? `${s0.vRuns}r (${s0.inns} inns, SR ${fmt(s0.vSr)})` : "no indexed innings"} vs ${resolvedPlayers[1]} ${s1.inns > 0 ? `${s1.vRuns}r (${s1.inns} inns, SR ${fmt(s1.vSr)})` : "no indexed innings"}.`;
      } else {
        const st = statsList[0];
        structuredAnswer =
          st.inns > 0 && st.ov
            ? `${resolvedPlayers[0]} at ${vRes.exact} (${parsed.format}) scores at SR ${fmt(st.vSr)} (${st.vRuns}r in ${st.inns} inns) versus overall indexed ${parsed.format} SR of ${fmt(st.ov.strike_rate)} (Avg ${fmt(st.ov.average)}).`
            : facts[0] || limitations[0];
      }
      links.push({
        label: `${vRes.exact} Report`,
        href: `/venues?venue=${encodeURIComponent(vRes.exact)}&format=${parsed.format}`,
        module: "venues",
      });
    }
  }

  // ------------------------------------------------------------------
  // ROUTE 3: PLAYER + MATCHUP (Pace/Spin or Individual Bowler)
  // ------------------------------------------------------------------
  else if (parsed.category === "player_matchup") {
    const pRes = await resolvePlayer(supabase, parsed.playerHints[0], parsed.format);
    if (pRes.ambiguous.length > 0) {
      return NextResponse.json<CreaseAiResponse>({
        status: "clarification",
        aiStatus: "deterministic",
        engine: "crease-ai",
        category: "clarification",
        answer: `Multiple players match "${parsed.playerHints[0]}". Which player did you mean?`,
        facts: [],
        interpretation: null,
        limitations: [],
        evidence: [],
        links: [],
        clarification: { message: "Select a player:", options: pRes.ambiguous },
        suggestedFollowUps: pRes.ambiguous.map((p) => `How does ${p} perform against ${parsed.requestedStyle || "spin"} in ${parsed.format}?`),
        nextContext: prevCtx,
        durationMs: Date.now() - started,
      });
    }
    if (!pRes.exact) {
      limitations.push(`Player "${parsed.playerHints[0]}" was not found in indexed records.`);
      structuredAnswer = `I couldn't find "${parsed.playerHints[0]}" in the indexed matchup dataset.`;
    } else {
      nextContext.players = [pRes.exact];
      const sp = await fetchStyleSplitsForBatter(supabase, pRes.exact, parsed.format);
      if (sp.totalBalls === 0) {
        limitations.push(`No indexed ${parsed.format} matchup records found for ${pRes.exact}.`);
        structuredAnswer = `No indexed ${parsed.format} matchup records found for ${pRes.exact}.`;
      } else {
        for (const s of sp.splits) {
          if (s.balls === 0) continue;
          const lbl = s.style === "pace" ? "Pace" : s.style === "spin" ? "Spin" : "Unknown";
          facts.push(
            `vs ${lbl} (${parsed.format}): ${s.runs}r off ${s.balls}b, ${s.outs} outs — SR ${fmt(s.sr)}, Avg ${fmt(s.avg)}, BPD ${fmt(s.bpd)}, Dot ${fmt(s.dotPct, "%")}.`
          );
          evidence.push({
            metric: `${pRes.exact} vs ${lbl}`,
            value: `SR ${fmt(s.sr)}, Avg ${fmt(s.avg)}`,
            format: parsed.format,
            sample: `${s.balls}b, ${s.outs} outs`,
            module: "Matchup Intelligence",
          });
        }
        const toughest = sp.muRows
          .map((m) => enrichMatchupRow({ ...m, style: sp.styleMap.get(m.bowler) || "unclassified" }))
          .filter((r) => r.balls >= 12)
          .sort((a, b) => a.dominanceScore - b.dominanceScore)[0];
        if (toughest) {
          facts.push(
            `Toughest matchup (min 12b): ${toughest.bowler} (${toughest.dismissals} outs in ${toughest.balls}b, SR ${fmt(toughest.strikeRate)}, Edge ${toughest.dominanceScore}).`
          );
        }
        limitations.push(
          `Style classification coverage for ${pRes.exact}: ${sp.classifiedPct}% (remaining bowlers are honestly labeled Unknown).`
        );
        const focus = parsed.requestedStyle ? sp.splits.find((x) => x.style === parsed.requestedStyle) : null;
        structuredAnswer = focus
          ? `${pRes.exact} vs classified ${parsed.requestedStyle} in ${parsed.format}: ${focus.runs} runs off ${focus.balls} balls, ${focus.outs} dismissals (SR ${fmt(focus.sr)}, Avg ${fmt(focus.avg)}, Dot ${fmt(focus.dotPct, "%")}).`
          : `${pRes.exact}'s ${parsed.format} matchup profile spans ${sp.totalBalls} indexed balls (${sp.classifiedPct}% classified as Pace or Spin).`;
        links.push({
          label: `Open ${pRes.exact} Matchups`,
          href: `/matchups?batter=${encodeURIComponent(pRes.exact)}&format=${parsed.format}&tab=styles`,
          module: "matchups",
        });
      }
    }
  }

  // ------------------------------------------------------------------
  // ROUTE 4: PLAYER PROFILE (Module 01)
  // ------------------------------------------------------------------
  else if (parsed.category === "player_profile") {
    const pRes = await resolvePlayer(supabase, parsed.playerHints[0], parsed.format);
    if (pRes.ambiguous.length > 0) {
      return NextResponse.json<CreaseAiResponse>({
        status: "clarification",
        aiStatus: "deterministic",
        engine: "crease-ai",
        category: "clarification",
        answer: `Multiple players match "${parsed.playerHints[0]}". Which player did you mean?`,
        facts: [],
        interpretation: null,
        limitations: [],
        evidence: [],
        links: [],
        clarification: { message: "Select a player:", options: pRes.ambiguous },
        suggestedFollowUps: pRes.ambiguous.map((p) => `Tell me about ${p} in ${parsed.format}`),
        nextContext: prevCtx,
        durationMs: Date.now() - started,
      });
    }
    if (!pRes.exact) {
      limitations.push(`No indexed player found matching "${parsed.playerHints[0]}".`);
      structuredAnswer = `I couldn't find "${parsed.playerHints[0]}" in our indexed dataset.`;
    } else {
      nextContext.players = [pRes.exact];
      const rows = await safeSelect<{
        matches_played: number;
        runs: number;
        balls: number;
        average: number | null;
        strike_rate: number | null;
        bpd: number | null;
        bpb: number | null;
        dot_ball_pct: number | null;
      }>(
        supabase
          .from("player_batting_metrics")
          .select("matches_played,runs,balls,average,strike_rate,bpd,bpb,dot_ball_pct")
          .eq("player", pRes.exact)
          .eq("format", parsed.format)
          .limit(1)
      );
      const r = rows[0];

      // Include verified bowling / death-over stats when asked about bowling or death overs!
      if (parsed.isBowlingQuery || parsed.phase === "death") {
        const overRows = await fetchAllRows<{ over_number: number; balls: number; runs: number; wickets: number }>(
          (from, to) =>
            supabase
              .from("cricsheet_bowler_overs")
              .select("over_number,balls,runs,wickets")
              .eq("bowler", pRes.exact!)
              .eq("format", parsed.format)
              .order("id", { ascending: true })
              .range(from, to)
        );
        if (overRows.length > 0) {
          const totB = overRows.reduce((s, x) => s + Number(x.balls || 0), 0);
          const totR = overRows.reduce((s, x) => s + Number(x.runs || 0), 0);
          const totW = overRows.reduce((s, x) => s + Number(x.wickets || 0), 0);
          const totEcon = totB > 0 ? Number(((totR * 6) / totB).toFixed(2)) : null;
          facts.push(
            `${pRes.exact} bowling (${parsed.format}): ${totW} wickets in ${totB} balls (${totR} runs) — Economy ${fmt(totEcon)} RPO.`
          );
          evidence.push({
            metric: `${pRes.exact} Bowling (${parsed.format})`,
            value: `${totW}w, ${fmt(totEcon)} RPO`,
            format: parsed.format,
            sample: `${totB} balls`,
            module: "Player Intelligence",
          });
          if (parsed.format !== "TEST") {
            const deathStart = parsed.format === "ODI" ? 41 : 16;
            const dRows = overRows.filter((x) => Number(x.over_number) >= deathStart);
            const dB = dRows.reduce((s, x) => s + Number(x.balls || 0), 0);
            const dR = dRows.reduce((s, x) => s + Number(x.runs || 0), 0);
            const dW = dRows.reduce((s, x) => s + Number(x.wickets || 0), 0);
            const dEcon = dB > 0 ? Number(((dR * 6) / dB).toFixed(2)) : null;
            if (dB > 0) {
              facts.push(
                `${pRes.exact} death overs (ov ${deathStart}+, ${parsed.format}): ${dW} wickets in ${dB} balls (${dR} runs) — Economy ${fmt(dEcon)} RPO.`
              );
              evidence.push({
                metric: `${pRes.exact} Death Overs (ov ${deathStart}+)`,
                value: `${dW}w, ${fmt(dEcon)} RPO`,
                format: parsed.format,
                sample: `${dB} balls`,
                module: "Matchup Intelligence",
              });
              structuredAnswer = `${pRes.exact} in ${parsed.format} death overs (ov ${deathStart}+): ${fmt(dEcon)} RPO with ${dW} wickets in ${dB} balls (all-phase: ${fmt(totEcon)} RPO, ${totW}w in ${totB}b).`;
            } else {
              structuredAnswer = `${pRes.exact} in ${parsed.format}: ${totW} wickets in ${totB} balls (${fmt(totEcon)} RPO); no indexed death overs (ov ${deathStart}+).`;
            }
          } else {
            structuredAnswer = `${pRes.exact} in TEST cricket: ${totW} wickets in ${totB} balls (${fmt(totEcon)} RPO).`;
          }
        } else {
          limitations.push(`${pRes.exact} has no indexed ${parsed.format} bowling spell records.`);
        }
      }

      if (!r && facts.length === 0) {
        limitations.push(`${pRes.exact} has no indexed ${parsed.format} batting records.`);
        structuredAnswer = `${pRes.exact} has no indexed ${parsed.format} records.`;
      } else if (r && (!structuredAnswer || !parsed.isBowlingQuery)) {
        facts.push(
          `${pRes.exact} (${parsed.format}): ${r.runs} runs off ${r.balls} balls across ${r.matches_played} matches — Avg ${fmt(r.average)}, SR ${fmt(r.strike_rate)}, BPD ${fmt(r.bpd)}, BPB ${fmt(r.bpb)}, Dot ${fmt(r.dot_ball_pct, "%")}.`
        );
        evidence.push({
          metric: `${pRes.exact} Indexed Career`,
          value: `${r.runs}r, Avg ${fmt(r.average)}, SR ${fmt(r.strike_rate)}`,
          format: parsed.format,
          sample: `${r.matches_played}m, ${r.balls}b`,
          module: "Player Intelligence",
        });
        if (!structuredAnswer) {
          structuredAnswer = `${pRes.exact} has ${r.runs} indexed ${parsed.format} runs across ${r.matches_played} matches (Avg ${fmt(r.average)}, SR ${fmt(r.strike_rate)}, BPD ${fmt(r.bpd)}).`;
        }
      }
      links.push({
        label: `Open ${pRes.exact} Intelligence`,
        href: `/players?player=${encodeURIComponent(pRes.exact)}&format=${parsed.format}`,
        module: "players",
      });
    }
  }

  // ------------------------------------------------------------------
  // ROUTE 4B: VENUE COMPARE (Side-by-side Module 03 comparison!)
  // ------------------------------------------------------------------
  else if (parsed.category === "venue_compare") {
    const hints = parsed.venueHints.slice(0, 2);
    const resolved: string[] = [];
    for (const vh of hints) {
      const vr = await resolveVenue(supabase, vh, parsed.format);
      if (vr.ambiguous.length > 0) {
        return NextResponse.json<CreaseAiResponse>({
          status: "clarification",
          aiStatus: "deterministic",
          engine: "crease-ai",
          category: "clarification",
          answer: `Multiple grounds match "${vh}". Which venue did you mean?`,
          facts: [],
          interpretation: null,
          limitations: [],
          evidence: [],
          links: [],
          clarification: { message: `Choose a venue matching "${vh}":`, options: vr.ambiguous },
          suggestedFollowUps: vr.ambiguous.map((v) => `Compare ${hints.find((x) => x !== vh) || "Adelaide Oval"} and ${v} in ${parsed.format}`),
          nextContext: prevCtx,
          durationMs: Date.now() - started,
        });
      }
      if (vr.exact) resolved.push(vr.exact);
      else limitations.push(`No indexed matches found for venue "${vh}".`);
    }
    if (resolved.length < 2) {
      structuredAnswer = "I need two indexed grounds to run a side-by-side venue comparison.";
    } else {
      const [sA, sB] = await Promise.all([
        fetchVenueSummary(supabase, resolved[0], parsed.format, parsed.year),
        fetchVenueSummary(supabase, resolved[1], parsed.format, parsed.year),
      ]);
      for (const { vi } of [sA, sB]) {
        facts.push(
          `${vi.venue} (${vi.effectiveFormat}, ${vi.overview.indexedMatches}m): ${vi.overview.groundProfile} — Avg 1st/2nd ${fmt(vi.overview.avgFirstInnings)} / ${fmt(vi.overview.avgSecondInnings)}, Bat SR ${fmt(vi.batting.strikeRate)}, Bias ${vi.overview.venueBiasIndex !== null ? vi.overview.venueBiasIndex.toFixed(3) : "—"}.`
        );
        evidence.push({
          metric: vi.venue,
          value: `Avg 1st ${fmt(vi.overview.avgFirstInnings)}, SR ${fmt(vi.batting.strikeRate)}`,
          format: vi.effectiveFormat,
          sample: `${vi.overview.indexedMatches}m`,
          module: "Venue Intelligence",
        });
        links.push({
          label: `Open ${vi.venue}`,
          href: `/venues?venue=${encodeURIComponent(vi.venue)}&format=${vi.effectiveFormat}`,
          module: "venues",
        });
      }
      structuredAnswer = `${sA.vi.venue} vs ${sB.vi.venue} (${parsed.format}): Avg 1st innings ${fmt(sA.vi.overview.avgFirstInnings)} vs ${fmt(sB.vi.overview.avgFirstInnings)}, Bat SR ${fmt(sA.vi.batting.strikeRate)} vs ${fmt(sB.vi.batting.strikeRate)}.`;
    }
  }

  // ------------------------------------------------------------------
  // ROUTE 5: VENUE REPORT / VENUE + MATCHUP (Module 03)
  // ------------------------------------------------------------------
  else if (parsed.category === "venue_report" || parsed.category === "matchup_style") {
    const vRes = await resolveVenue(supabase, parsed.venueHint || "", parsed.format);
    if (vRes.ambiguous.length > 0) {
      return NextResponse.json<CreaseAiResponse>({
        status: "clarification",
        aiStatus: "deterministic",
        engine: "crease-ai",
        category: "clarification",
        answer: `Multiple grounds match "${parsed.venueHint}". Which venue did you mean?`,
        facts: [],
        interpretation: null,
        limitations: [],
        evidence: [],
        links: [],
        clarification: { message: "Select a ground:", options: vRes.ambiguous },
        suggestedFollowUps: vRes.ambiguous.map((v) => `Analyze ${v} in ${parsed.format}`),
        nextContext: prevCtx,
        durationMs: Date.now() - started,
      });
    }
    if (!vRes.exact) {
      limitations.push(`No indexed matches found for venue "${parsed.venueHint}".`);
      structuredAnswer = `I couldn't find "${parsed.venueHint}" in the indexed venues.`;
    } else {
      nextContext.venue = vRes.exact;
      const { vi, bowlerInnings } = await fetchVenueSummary(supabase, vRes.exact, parsed.format, parsed.year);

      facts.push(
        `${vi.venue} (${vi.effectiveFormat}, ${vi.overview.indexedMatches}m): ${vi.overview.groundProfile} (Bias ${vi.overview.venueBiasIndex !== null ? vi.overview.venueBiasIndex.toFixed(3) : "—"}).`
      );
      facts.push(
        `Avg 1st / 2nd innings: ${fmt(vi.overview.avgFirstInnings)} / ${fmt(vi.overview.avgSecondInnings)} — True batter SR ${fmt(vi.batting.strikeRate)}, Dot ${fmt(vi.batting.dotPct, "%")}, Boundary ${fmt(vi.batting.boundaryPct, "%")}.`
      );
      for (const s of vi.bowling.styles) {
        if (s.balls === 0) continue;
        facts.push(
          `${s.style === "pace" ? "Pace" : s.style === "spin" ? "Spin" : "Unknown"} bowling: ${fmt(s.economy)} RPO, ${s.wickets} wkts, SR ${fmt(s.strikeRate)}, ${s.ballSharePct}% ball share.`
        );
      }
      if (vi.overview.indexedMatches < 4) {
        limitations.push(`Small sample (${vi.overview.indexedMatches} matches) — avoid strong generalizations.`);
      }
      if (vi.bowling.styleCoveragePct < 60) {
        limitations.push(`Only ${vi.bowling.styleCoveragePct}% of bowling balls are classified as Pace or Spin; remaining bowlers are labeled Unknown.`);
      }
      evidence.push(
        { metric: "Venue Bias Index", value: vi.overview.venueBiasIndex !== null ? vi.overview.venueBiasIndex.toFixed(3) : "—", format: vi.effectiveFormat, sample: `${vi.overview.indexedMatches}m`, module: "Venue Intelligence" },
        { metric: "Avg 1st / 2nd Innings", value: `${fmt(vi.overview.avgFirstInnings)} / ${fmt(vi.overview.avgSecondInnings)}`, format: vi.effectiveFormat, sample: `${vi.overview.indexedMatches}m`, module: "Venue Intelligence" }
      );

      // Top batter at this venue if user specifically asked for highest SR batter
      if (/highest strike rate|best batter|top batter/i.test(parsed.rawQuestion)) {
        const batAgg = new Map<string, { r: number; b: number }>();
        for (const r of bowlerInnings) {
          if ((r.match_type || "").toUpperCase() !== vi.effectiveFormat) continue;
          const cur = batAgg.get(r.player) || { r: 0, b: 0 };
          cur.r += Number(r.bat_runs || 0);
          cur.b += Number(r.bat_balls || 0);
          batAgg.set(r.player, cur);
        }
        const top = Array.from(batAgg.entries())
          .filter(([, x]) => x.b >= 30)
          .map(([p, x]) => ({ p, r: x.r, b: x.b, sr: Number(((x.r / x.b) * 100).toFixed(1)) }))
          .sort((a, b) => b.sr - a.sr)
          .slice(0, 3);
        if (top.length > 0) {
          facts.push(
            `Highest SR batters at ${vi.venue} (min 30b): ${top.map((t) => `${t.p} (${t.sr} SR, ${t.r}r/${t.b}b)`).join("; ")}.`
          );
        } else {
          limitations.push(`No batters have reached the 30-ball minimum at ${vi.venue} (${vi.effectiveFormat}).`);
        }
      }

      structuredAnswer = `${vi.venue} (${vi.effectiveFormat}): ${vi.overview.groundProfile} across ${vi.overview.indexedMatches} indexed matches (Avg 1st ${fmt(vi.overview.avgFirstInnings)}, Bat SR ${fmt(vi.batting.strikeRate)}).`;
      links.push({
        label: `Open ${vi.venue} Report`,
        href: `/venues?venue=${encodeURIComponent(vi.venue)}&format=${vi.effectiveFormat}`,
        module: "venues",
      });
    }
  }

  // ------------------------------------------------------------------
  // ROUTE 6: VENUE RANKING ("Which venue favours batting first?")
  // ------------------------------------------------------------------
  else if (parsed.category === "venue_ranking") {
    const wantChase = /\bchas/i.test(parsed.rawQuestion);
    const matches = await fetchAllRows<{
      venue: string | null;
      team_1: string | null;
      team_2: string | null;
      winner: string | null;
      toss_winner: string | null;
      toss_decision: string | null;
      innings_summary: Array<{ team?: string }> | null;
    }>((from, to) =>
      supabase
        .from("cricsheet_matches")
        .select("venue,team_1,team_2,winner,toss_winner,toss_decision,innings_summary")
        .eq("match_type", parsed.format)
        .not("winner", "is", null)
        .order("match_id", { ascending: true })
        .range(from, to)
    );
    const vAgg = new Map<string, { decided: number; batFirst: number; chase: number }>();
    for (const m of matches) {
      if (!m.venue || !m.winner) continue;
      const inns = Array.isArray(m.innings_summary) ? m.innings_summary : [];
      const batFirst =
        inns[0]?.team ||
        (m.toss_decision?.toLowerCase() === "bat"
          ? m.toss_winner
          : m.toss_winner === m.team_1
          ? m.team_2
          : m.team_1);
      if (!batFirst) continue;
      const cur = vAgg.get(m.venue) || { decided: 0, batFirst: 0, chase: 0 };
      cur.decided += 1;
      if (m.winner === batFirst) cur.batFirst += 1;
      else cur.chase += 1;
      vAgg.set(m.venue, cur);
    }
    const ranked = Array.from(vAgg.entries())
      .filter(([, x]) => x.decided >= 4)
      .map(([v, x]) => ({
        venue: v,
        decided: x.decided,
        batFirstPct: Number(((x.batFirst / x.decided) * 100).toFixed(1)),
        chasePct: Number(((x.chase / x.decided) * 100).toFixed(1)),
      }))
      .sort((a, b) => (wantChase ? b.chasePct - a.chasePct : b.batFirstPct - a.batFirstPct) || b.decided - a.decided)
      .slice(0, 5);

    if (ranked.length === 0) {
      limitations.push(`No ${parsed.format} venues have at least 4 decided matches yet.`);
      structuredAnswer = `Not enough decided ${parsed.format} matches per venue to rank reliably.`;
    } else {
      for (const r of ranked) {
        facts.push(
          `${r.venue}: Bat 1st ${r.batFirstPct}%, Chase ${r.chasePct}% (${r.decided} decided ${parsed.format} matches).`
        );
        evidence.push({
          metric: r.venue,
          value: wantChase ? `Chase ${r.chasePct}%` : `Bat 1st ${r.batFirstPct}%`,
          format: parsed.format,
          sample: `${r.decided} decided`,
          module: "Venue Intelligence",
        });
      }
      limitations.push("Historical outcome percentages show correlation, not causation — team strength and conditions matter.");
      structuredAnswer = wantChase
        ? `Top chasing-friendly ${parsed.format} grounds (min 4 decided): ${ranked[0].venue} leads at ${ranked[0].chasePct}% (${ranked[0].decided} matches).`
        : `Top batting-first ${parsed.format} grounds (min 4 decided): ${ranked[0].venue} leads at ${ranked[0].batFirstPct}% (${ranked[0].decided} matches).`;
      links.push({
        label: `Open ${ranked[0].venue}`,
        href: `/venues?venue=${encodeURIComponent(ranked[0].venue)}&format=${parsed.format}&tab=toss`,
        module: "venues",
      });
    }
  }

  // ------------------------------------------------------------------
  // ROUTE 7: TEAM PERFORMANCE (Last N matches + phase metrics)
  // ------------------------------------------------------------------
  else if (parsed.category === "team_performance") {
    const team = parsed.teamHints[0];
    const [mRows, phaseRows] = await Promise.all([
      safeSelect<{
        match_id: string;
        match_date: string | null;
        team_1: string | null;
        team_2: string | null;
        winner: string | null;
        result_text: string | null;
      }>(
        supabase
          .from("cricsheet_matches")
          .select("match_id,match_date,team_1,team_2,winner,result_text")
          .eq("match_type", parsed.format)
          .or(`team_1.eq."${team}",team_2.eq."${team}"`)
          .order("match_date", { ascending: false })
          .limit(parsed.limit)
      ),
      safeSelect<{
        innings: number;
        pp_rpo: number | null;
        pp_wkts_per_inn: number | null;
        pp_dot_pct: number | null;
        mid_rpo: number | null;
        death_rpo: number | null;
      }>(
        supabase
          .from("team_phase_shift_metrics")
          .select("innings,pp_rpo,pp_wkts_per_inn,pp_dot_pct,mid_rpo,death_rpo")
          .eq("team", team)
          .eq("format", parsed.format)
          .limit(1)
      ),
    ]);
    if (mRows.length === 0) {
      limitations.push(`No indexed ${parsed.format} matches found for ${team}.`);
      structuredAnswer = `No indexed ${parsed.format} matches found for ${team}.`;
    } else {
      const wins = mRows.filter((m) => m.winner === team).length;
      const decided = mRows.filter((m) => Boolean(m.winner)).length;
      const losses = decided - wins;
      facts.push(
        `${team} last ${mRows.length} indexed ${parsed.format} match(es): ${wins}W – ${losses}L (${mRows.length - decided} NR/Draw/Tie).`
      );
      evidence.push({
        metric: `${team} Recent Record`,
        value: `${wins}W – ${losses}L`,
        format: parsed.format,
        sample: `Last ${mRows.length} matches`,
        module: "Match Intelligence",
      });
      const ph = phaseRows[0];
      if (ph) {
        facts.push(
          `All-time indexed phase batting RPO (${ph.innings} inns): Powerplay ${fmt(ph.pp_rpo)} (${fmt(ph.pp_wkts_per_inn)} w/inn, ${fmt(ph.pp_dot_pct, "%")} dot) · Middle ${fmt(ph.mid_rpo)} · Death ${fmt(ph.death_rpo)}.`
        );
        if (ph.innings !== mRows.length) {
          limitations.push(
            `Recent W/L record covers the last ${mRows.length} indexed ${parsed.format} matches, while phase RPO spans all ${ph.innings} indexed ${parsed.format} innings for ${team}.`
          );
        }
        evidence.push({
          metric: `${team} Powerplay / Death RPO`,
          value: `${fmt(ph.pp_rpo)} / ${fmt(ph.death_rpo)}`,
          format: parsed.format,
          sample: `${ph.innings} inns (all indexed)`,
          module: "Match Intelligence",
        });
      }
      structuredAnswer =
        parsed.phase === "death" && ph
          ? `${team} in ${parsed.format} death overs averages ${fmt(ph.death_rpo)} RPO across ${ph.innings} indexed innings (recent ${mRows.length}m record: ${wins}W – ${losses}L).`
          : `${team} has won ${wins} and lost ${losses} in its last ${mRows.length} indexed ${parsed.format} matches${ph ? `, averaging ${fmt(ph.pp_rpo)} RPO in the powerplay and ${fmt(ph.death_rpo)} RPO at the death across ${ph.innings} indexed innings` : ""}.`;
      links.push({
        label: `Browse ${team} Matches`,
        href: `/matches`,
        module: "matches",
      });
    }
  }

  // ------------------------------------------------------------------
  // ROUTE 8: DEATH-OVER BOWLING LEADERBOARD (Paginated — zero truncation!)
  // ------------------------------------------------------------------
  else if (parsed.category === "death_bowling_leaderboard") {
    const deathStart = parsed.format === "ODI" ? 41 : 16;
    if (parsed.format === "TEST") {
      limitations.push("Death-over economy leaderboards apply to limited-overs T20 and ODI formats.");
      structuredAnswer = "Switch to T20 or ODI to rank death-over bowling economy.";
    } else {
      if (parsed.teamHints.length > 0) {
        limitations.push(
          `Team-filtered death-over rankings (${parsed.teamHints[0]}) are not yet supported here; showing all indexed ${parsed.format} bowlers.`
        );
      }
      const rows = await fetchAllRows<{ bowler: string; balls: number; runs: number; wickets: number }>(
        (from, to) =>
          supabase
            .from("cricsheet_bowler_overs")
            .select("bowler,balls,runs,wickets")
            .eq("format", parsed.format)
            .gte("over_number", deathStart)
            .order("id", { ascending: true })
            .range(from, to)
      );
      const agg = new Map<string, { b: number; r: number; w: number }>();
      for (const x of rows) {
        const cur = agg.get(x.bowler) || { b: 0, r: 0, w: 0 };
        cur.b += Number(x.balls || 0);
        cur.r += Number(x.runs || 0);
        cur.w += Number(x.wickets || 0);
        agg.set(x.bowler, cur);
      }
      const ranked = Array.from(agg.entries())
        .filter(([, x]) => x.b >= 36)
        .map(([bowler, x]) => ({
          bowler,
          balls: x.b,
          wkts: x.w,
          econ: Number(((x.r * 6) / x.b).toFixed(2)),
        }))
        .sort((a, b) => a.econ - b.econ)
        .slice(0, 6);

      for (const r of ranked) {
        facts.push(`${r.bowler}: ${r.econ} RPO in death overs (${r.wkts} wkts, ${r.balls} balls).`);
        evidence.push({
          metric: `${r.bowler} Death Economy`,
          value: `${r.econ} RPO`,
          format: parsed.format,
          sample: `${r.balls}b, ${r.wkts}w`,
          module: "Matchup Intelligence",
        });
      }
      structuredAnswer =
        ranked.length > 0
          ? `Best ${parsed.format} death-over economy (min 36 balls, overs ${deathStart}+): ${ranked[0].bowler} leads at ${ranked[0].econ} RPO (${ranked[0].wkts} wkts in ${ranked[0].balls}b).`
          : `No bowlers met the 36-ball death-over minimum in ${parsed.format}.`;
      links.push({ label: "Open Matchup Lab", href: "/lab", module: "matchups" });
    }
  }

  // ------------------------------------------------------------------
  // ROUTE 9: BATTING LEADERBOARD (BPD / Rotation / SR)
  // ------------------------------------------------------------------
  else if (parsed.category === "batting_leaderboard") {
    const orderCol = /rotat/i.test(parsed.rawQuestion)
      ? "rotation_index"
      : /bpd|consistent|hardest to dismiss/i.test(parsed.rawQuestion)
      ? "bpd"
      : "strike_rate";
    const minBalls = parsed.format === "TEST" ? 150 : 60;
    const rows = await safeSelect<{
      player: string;
      balls: number;
      runs: number;
      average: number | null;
      strike_rate: number | null;
      bpd: number | null;
      rotation_index: number | null;
    }>(
      supabase
        .from("player_batting_metrics")
        .select("player,balls,runs,average,strike_rate,bpd,rotation_index")
        .eq("format", parsed.format)
        .gte("balls", minBalls)
        .not(orderCol, "is", null)
        .order(orderCol, { ascending: false })
        .limit(5)
    );
    for (const r of rows) {
      facts.push(
        `${r.player}: ${orderCol === "bpd" ? `BPD ${fmt(r.bpd)}` : orderCol === "rotation_index" ? `Rotation ${fmt(r.rotation_index)}` : `SR ${fmt(r.strike_rate)}`} (${r.runs}r / ${r.balls}b, Avg ${fmt(r.average)}).`
      );
      evidence.push({
        metric: `${r.player} (${orderCol})`,
        value: fmt(r[orderCol]),
        format: parsed.format,
        sample: `${r.balls}b`,
        module: "Player Intelligence",
      });
    }
    structuredAnswer =
      rows.length > 0
        ? `Top indexed ${parsed.format} batters by ${orderCol.replace("_", " ")} (min ${minBalls}b): ${rows.map((r) => r.player).slice(0, 3).join(", ")}.`
        : `No ${parsed.format} batters met the ${minBalls}-ball threshold.`;
    links.push({ label: "Explore Players", href: "/players", module: "players" });
  }

  // ------------------------------------------------------------------
  // ROUTE 10: MATCH ANALYSIS (Module 04 Turning Points!)
  // ------------------------------------------------------------------
  else if (parsed.category === "match_analysis") {
    let targetMatchId = parsed.matchIdHint;
    if (!targetMatchId && parsed.teamHints.length >= 2) {
      const m = await safeSelect<{ match_id: string }>(
        supabase
          .from("cricsheet_matches")
          .select("match_id")
          .eq("match_type", parsed.format)
          .or(`and(team_1.eq."${parsed.teamHints[0]}",team_2.eq."${parsed.teamHints[1]}"),and(team_1.eq."${parsed.teamHints[1]}",team_2.eq."${parsed.teamHints[0]}")`)
          .order("match_date", { ascending: false })
          .limit(1)
      );
      targetMatchId = m[0]?.match_id || null;
    }
    if (!targetMatchId) {
      limitations.push("Specify a match ID (e.g., tests:1528712) or two teams to inspect match turning points.");
      structuredAnswer = "Open any match in the Match Intelligence Centre or share a match ID / pair of teams to inspect its turning points.";
      links.push({ label: "Open Match Centre", href: "/matches", module: "matches" });
    } else {
      nextContext.matchId = targetMatchId;
      const { data: rawMatch } = await supabase
        .from("cricsheet_matches")
        .select("*")
        .eq("match_id", targetMatchId)
        .maybeSingle();
      if (!rawMatch) {
        limitations.push(`No indexed match found with ID "${targetMatchId}".`);
        structuredAnswer = `Match "${targetMatchId}" was not found in indexed records.`;
      } else {
        const m = rawMatch as RawMatchDetail;
        const pi = await safeSelect<RawMatchPlayerInning>(
          supabase.from("cricsheet_player_innings").select("*").eq("match_id", targetMatchId)
        );
        const teams = buildTeamComparisons({
          match: m,
          playerInnings: pi,
          styleMap: new Map(),
          teamHistoryMap: new Map(),
        });
        const deltas = buildOverDeltas(m);
        const partialMap = new Map<number, boolean>();
        for (const inn of Array.isArray(m.innings_summary) ? m.innings_summary : []) {
          const ov = Number(inn.overs ?? 0);
          if (ov !== Math.floor(ov)) partialMap.set(Number(inn.inning ?? 0), true);
        }
        const tps = detectTurningPoints((m.match_type || "T20").toUpperCase(), deltas, teams, partialMap);
        facts.push(`${m.team_1} vs ${m.team_2} (${m.match_type}, ${m.match_date}): ${m.result_text || "No result"}.`);
        for (const tp of tps.slice(0, 4)) {
          facts.push(`${tp.team} (${tp.overRange}): ${tp.title} — ${tp.detail}`);
        }
        evidence.push({
          metric: `${m.team_1} vs ${m.team_2}`,
          value: m.result_text || "—",
          format: (m.match_type || "T20").toUpperCase(),
          sample: `${tps.length} detected swings`,
          period: m.match_date || undefined,
          module: "Match Intelligence",
        });
        structuredAnswer = `Key recorded turning points in ${m.team_1} vs ${m.team_2} (${m.match_date}): ${tps.slice(0, 2).map((x) => `${x.team} ${x.title} (${x.overRange})`).join("; ") || "No major bursts exceeded format thresholds."}`;
        links.push({
          label: `Open Match Centre`,
          href: `/matches?id=${encodeURIComponent(targetMatchId)}&tab=momentum`,
          module: "matches",
        });
      }
    }
  }

  // Generate grounded tactical interpretation via shared callLlmFast()
  let interpretation: string | null = null;
  let aiStatus: "live" | "fallback" | "deterministic" = "deterministic";

  if (facts.length > 0) {
    const llm = await callLlmFast({
      systemPrompt: `You are Crease AI, a grounded cricket analytics interpreter.
Interpret the verified facts below in 2–3 crisp tactical sentences.
STRICT RULES:
1. Never invent any new numbers, matches, bowling handedness, pitch grass/dew, or win probabilities.
2. Never present correlation as causation.
3. Explicitly note small-sample caveats when listed in limitations.
4. Never mention databases, SQL, APIs, vendors, or AI model names.`,
      userPrompt: JSON.stringify({
        question: parsed.rawQuestion,
        format: parsed.format,
        facts,
        limitations,
      }),
      temperature: 0.2,
      maxOutputTokens: 260,
      timeoutMs: 7000,
    });

    if (llm.ok) {
      const sanitized = parseLlmInterpretation(llm.text);
      if (sanitized) {
        interpretation = sanitized;
        aiStatus = "live";
      } else {
        aiStatus = "fallback";
      }
    } else {
      aiStatus = "fallback";
    }
  }

  const response: CreaseAiResponse = {
    status: facts.length > 0 || limitations.length === 0 ? "answered" : "unsupported",
    aiStatus,
    engine: "crease-ai",
    category: parsed.category,
    answer: structuredAnswer || limitations[0] || "No matching indexed data found.",
    facts,
    interpretation,
    limitations,
    evidence,
    links,
    clarification: null,
    suggestedFollowUps: buildSuggestedQuestions(nextContext),
    nextContext,
    durationMs: Date.now() - started,
  };

  return NextResponse.json(response);
}
