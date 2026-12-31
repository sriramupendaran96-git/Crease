import { NextRequest, NextResponse } from "next/server";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import {
  buildMatchupReport,
  buildPlayerScoutingReport,
  MetricChip,
  PlayerBattingMetric,
  synthesizeWithLLM,
  TeamPhaseShiftMetric,
  VenueBiasIndex,
  VenueBowlerTypeStat,
} from "@/lib/tacticalEngine";
import {
  callLlmFast,
  extractSqlFromLlm,
  SCHEMA_CONTEXT,
  validateReadOnlySql,
} from "@/lib/sqlSafety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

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
      aiProvider: "crease-ai",
      viewsLive: {
        player_batting_metrics: !playersRes.missing && !playersRes.error,
        team_phase_shift_metrics: !teamsRes.missing && !teamsRes.error,
        venue_bowler_type_stats: !venueBowlerRes.missing && !venueBowlerRes.error,
        venue_bias_index: !venueBiasRes.missing && !venueBiasRes.error,
      },
    });
  }

  // 1b) Full-table server-side player search across BOTH batters and bowlers
  if (mode === "search") {
    const q = (searchParams.get("q") || "").trim();
    let batReq = supabase
      .from("player_batting_metrics")
      .select("player,format,runs,balls")
      .order("runs", { ascending: false })
      .limit(60);
    let bowlReq = supabase
      .from("cricsheet_bowler_overs")
      .select("bowler,format,balls,wickets")
      .order("balls", { ascending: false })
      .limit(60);
    if (format && format !== "ALL") {
      batReq = batReq.eq("format", format);
      bowlReq = bowlReq.eq("format", format);
    }
    if (q) {
      batReq = batReq.ilike("player", `%${q}%`);
      bowlReq = bowlReq.ilike("bowler", `%${q}%`);
    }
    const [batRes, bowlRes] = await Promise.all([
      safeSelect<{ player: string; format: string; runs: number; balls: number }>(batReq),
      safeSelect<{ bowler: string; format: string; balls: number; wickets: number }>(bowlReq),
    ]);

    const nameSet = new Set<string>();
    batRes.rows.forEach((r) => nameSet.add(r.player));
    bowlRes.rows.forEach((r) => nameSet.add(r.bowler));

    // Fallback across all formats if empty in the selected format
    if (nameSet.size === 0 && q) {
      const [anyBat, anyBowl] = await Promise.all([
        safeSelect<{ player: string }>(
          supabase
            .from("player_batting_metrics")
            .select("player")
            .ilike("player", `%${q}%`)
            .order("runs", { ascending: false })
            .limit(40)
        ),
        safeSelect<{ bowler: string }>(
          supabase
            .from("cricsheet_bowler_overs")
            .select("bowler")
            .ilike("bowler", `%${q}%`)
            .order("balls", { ascending: false })
            .limit(40)
        ),
      ]);
      anyBat.rows.forEach((r) => nameSet.add(r.player));
      anyBowl.rows.forEach((r) => nameSet.add(r.bowler));
    }

    return NextResponse.json({
      players: Array.from(nameSet).slice(0, 60),
    });
  }

  // 2) Auto-Detected Player Scouting Report (Batter / Bowler / All-Rounder)
  if (mode === "player") {
    const player = (searchParams.get("player") || "").trim();
    if (!player) {
      return NextResponse.json({ error: "player parameter is required" }, { status: 400 });
    }

    const [batRes, bowlRes, styleRes] = await Promise.all([
      safeSelect<PlayerBattingMetric>(
        supabase
          .from("player_batting_metrics")
          .select("*")
          .eq("player", player)
          .eq("format", format)
          .limit(1)
      ),
      safeSelect<{
        over_number: number;
        balls: number;
        runs: number;
        wickets: number;
        dots: number;
        spells: number;
      }>(
        supabase
          .from("cricsheet_bowler_overs")
          .select("over_number,balls,runs,wickets,dots,spells")
          .eq("bowler", player)
          .eq("format", format)
          .order("over_number", { ascending: true })
      ),
      safeSelect<{ bowler_type: string }>(
        supabase
          .from("player_bowling_styles")
          .select("bowler_type")
          .eq("player", player)
          .limit(1)
      ),
    ]);

    let metric = batRes.rows[0] || null;
    let overRows = bowlRes.rows;
    let effectiveFormat = format;

    // Fallback to player's highest-volume format if missing in the selected format
    if (!metric && overRows.length === 0) {
      const [anyBat, anyBowl] = await Promise.all([
        safeSelect<PlayerBattingMetric>(
          supabase
            .from("player_batting_metrics")
            .select("*")
            .eq("player", player)
            .order("balls", { ascending: false })
            .limit(1)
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
            .limit(150)
        ),
      ]);
      metric = anyBat.rows[0] || null;
      if (metric) effectiveFormat = metric.format;
      else if (anyBowl.rows.length > 0) effectiveFormat = anyBowl.rows[0].format;
      overRows = anyBowl.rows.filter((r) => r.format === effectiveFormat);
    }

    if (!metric && overRows.length === 0) {
      return NextResponse.json({ error: `No stats found for ${player}` }, { status: 404 });
    }

    // Aggregate bowling stats & detect player role automatically
    const bowlBalls = overRows.reduce((s, r) => s + (r.balls || 0), 0);
    const bowlRuns = overRows.reduce((s, r) => s + (r.runs || 0), 0);
    const bowlWkts = overRows.reduce((s, r) => s + (r.wickets || 0), 0);
    const bowlDots = overRows.reduce((s, r) => s + (r.dots || 0), 0);
    const batBalls = metric?.balls || 0;

    let detectedRole: "batter" | "bowler" | "all-rounder" = "batter";
    if (!metric && bowlBalls > 0) {
      detectedRole = "bowler";
    } else if (bowlBalls >= 60 && batBalls >= 60) {
      detectedRole = bowlBalls >= batBalls * 2.2 ? "bowler" : batBalls >= bowlBalls * 2.5 ? "batter" : "all-rounder";
    } else if (bowlBalls >= 30 && bowlBalls > batBalls) {
      detectedRole = "bowler";
    } else if (bowlBalls >= 30 && batBalls >= 30) {
      detectedRole = "all-rounder";
    }

    const bowlerStyle = styleRes.rows[0]?.bowler_type || null;
    const isT20 = effectiveFormat === "T20" || effectiveFormat === "IT20";
    const maxOver = isT20 ? 20 : 50;
    const byOver = new Map(overRows.map((r) => [r.over_number, r]));
    const overCells = Array.from({ length: maxOver }, (_, idx) => {
      const o = idx + 1;
      const row = byOver.get(o);
      const b = row?.balls ?? 0;
      const rn = row?.runs ?? 0;
      const w = row?.wickets ?? 0;
      return {
        over: o,
        balls: b,
        runs: rn,
        wickets: w,
        spells: row?.spells ?? 0,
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
      const sl = overRows.filter((c) => c.over_number >= pr.lo && c.over_number <= pr.hi);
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
      };
    });

    const bowling =
      bowlBalls > 0
        ? {
            style: bowlerStyle,
            balls: bowlBalls,
            overs: `${Math.floor(bowlBalls / 6)}.${bowlBalls % 6}`,
            runs: bowlRuns,
            wickets: bowlWkts,
            dots: bowlDots,
            economy: Number(((bowlRuns * 6) / bowlBalls).toFixed(2)),
            strikeRate: bowlWkts > 0 ? Number((bowlBalls / bowlWkts).toFixed(1)) : null,
            dotPct: Number(((bowlDots / bowlBalls) * 100).toFixed(1)),
            phases: bowlPhases,
            overCells,
          }
        : null;

    const baseReport = metric ? buildPlayerScoutingReport(metric) : null;
    const promptPayload =
      detectedRole === "bowler" && bowling
        ? { player, format: effectiveFormat, role: detectedRole, bowling: { style: bowling.style, overs: bowling.overs, wickets: bowling.wickets, runs: bowling.runs, economy: bowling.economy, strikeRate: bowling.strikeRate, dotPct: bowling.dotPct, phases: bowling.phases } }
        : { player, format: effectiveFormat, role: detectedRole, batting: metric, bowling: bowling ? { style: bowling.style, overs: bowling.overs, wickets: bowling.wickets, economy: bowling.economy } : null };

    const llm = await synthesizeWithLLM(
      "You are Crease Analytics' cricket analyst. Write a sharp, concise 3-sentence plain-English scouting report using ONLY the exact JSON stats supplied. Never invent numbers and never mention databases, APIs, or AI models.",
      JSON.stringify(promptPayload)
    );

    const bowlerFallbackSummary = bowling
      ? `${player} profiles as a ${bowling.style ? `${bowling.style} ` : ""}bowler in ${effectiveFormat}, claiming ${bowling.wickets} wicket(s) across ${bowling.overs} overs at ${bowling.economy} economy (${bowling.dotPct}% dots).`
      : "";

    // Pull player's multi-format / multi-team / multi-tournament adaptability splits
    const splitRes = await safeSelect<{
      match_id: string;
      team: string | null;
      league: string | null;
      match_type: string | null;
      bat_runs: number;
      bat_balls: number;
      fours: number;
      sixes: number;
      bowl_balls: number;
      bowl_runs: number;
      bowl_wickets: number;
    }>(
      supabase
        .from("cricsheet_player_innings")
        .select("match_id,team,league,match_type,bat_runs,bat_balls,fours,sixes,bowl_balls,bowl_runs,bowl_wickets")
        .eq("player", player)
        .order("match_date", { ascending: false })
        .limit(500)
    );

    const buildSplit = (rows: typeof splitRes.rows, modeKey: "team" | "league") => {
      const map = new Map<
        string,
        {
          label: string;
          league: string;
          formats: Set<string>;
          matchIds: Set<string>;
          runs: number;
          balls: number;
          fours: number;
          sixes: number;
          bowlBalls: number;
          bowlRuns: number;
          wickets: number;
        }
      >();
      for (const r of rows) {
        const label =
          modeKey === "team"
            ? r.team || "Unknown"
            : (r.league || r.match_type || "Other").toUpperCase();
        const fmt = (r.match_type || "T20").toUpperCase();
        const k = modeKey === "team" ? `${label}|${fmt}` : label;
        const cur = map.get(k) || {
          label,
          league: (r.league || "").toLowerCase(),
          formats: new Set<string>(),
          matchIds: new Set<string>(),
          runs: 0,
          balls: 0,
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
        cur.fours += r.fours || 0;
        cur.sixes += r.sixes || 0;
        cur.bowlBalls += r.bowl_balls || 0;
        cur.bowlRuns += r.bowl_runs || 0;
        cur.wickets += r.bowl_wickets || 0;
        map.set(k, cur);
      }
      return Array.from(map.values())
        .map((g) => ({
          label: g.label,
          league: g.league,
          format: Array.from(g.formats).sort().join("/"),
          matches: g.matchIds.size,
          runs: g.runs,
          balls: g.balls,
          sr: g.balls > 0 ? Number(((g.runs / g.balls) * 100).toFixed(1)) : null,
          fours: g.fours,
          sixes: g.sixes,
          bowlBalls: g.bowlBalls,
          wickets: g.wickets,
          economy: g.bowlBalls > 0 ? Number(((g.bowlRuns * 6) / g.bowlBalls).toFixed(2)) : null,
        }))
        .sort((a, b) => b.matches - a.matches || b.runs - a.runs);
    };

    const splits = {
      byTeam: buildSplit(splitRes.rows, "team"),
      byTournament: buildSplit(splitRes.rows, "league"),
    };

    return NextResponse.json({
      player,
      format: effectiveFormat,
      role: detectedRole,
      metric,
      bowling,
      splits,
      report: baseReport
        ? llm
          ? { ...baseReport, summary: llm.text }
          : baseReport
        : {
            archetype: bowling?.style ? `${bowling.style.toUpperCase()} Bowler` : "Strike Bowler",
            summary: llm ? llm.text : bowlerFallbackSummary,
            strengths: [],
            weaknesses: [],
            tacticalPlan: [],
            sampleNote: null,
          },
      engine: "crease-ai",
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
      "You are Crease Analytics' tactical match analyst. Write a sharp 3-sentence pre-match summary using ONLY the provided pre-calculated metrics. Never invent stats.",
      JSON.stringify({ format, teamA, teamB, venue, venueStats: venueStatsRes.rows, venueBias })
    );

    return NextResponse.json({
      teamA,
      teamB,
      venueStats: venueStatsRes.rows,
      venueBias,
      venueBiasLive: !venueBiasRes.missing,
      report: llm ? { ...report, summary: llm.text } : report,
      engine: "crease-ai",
    });
  }

  return NextResponse.json({ error: "Unsupported mode" }, { status: 400 });
}

const PLAN_SQL_PROMPT = `You are the SQL Query Planner for Crease Analytics (a cricket analytics platform backed by PostgreSQL/Supabase).

Given the user's cricket question (and their currently selected UI format), decide:
- If the question asks for stats, records, rankings, comparisons, matchups, team performance, venue/pitch bias, bowling economy, death/powerplay/middle splits, win/loss records, head-to-head results, or live/upcoming fixtures → output a SINGLE safe, read-only PostgreSQL SELECT (or WITH ... SELECT) query inside a \`\`\`sql ... \`\`\` code block.
- ONLY if the question is purely general cricket knowledge that does NOT need database stats (e.g. rules, gripping a googly, history before 2015, coaching drills, definitions like "what is BPD?") → output EXACTLY: NO_SQL_NEEDED

STRICT SQL RULES:
1. Output ONLY the \`\`\`sql ... \`\`\` block OR the exact token NO_SQL_NEEDED. Zero prose or explanation.
2. Read-only SELECT or WITH ... SELECT ONLY. Never INSERT/UPDATE/DELETE/DDL.
3. Only query public tables/views listed below. Always guard divisions with NULLIF(..., 0). Always include LIMIT (<= 25 unless user asks for more).
4. Handle squashed league+year like "IPL2026" as league = 'ipl' AND match_date BETWEEN '2026-01-01' AND '2026-12-31'.
5. Player names in Cricsheet use initials + surname (e.g. 'V Kohli', 'RG Sharma', 'JJ Bumrah'). Use ILIKE '%Surname%'.
6. For team names, match both modern and legacy names when applicable (e.g. 'Royal Challengers Bengaluru' / 'Royal Challengers Bangalore').
7. For bowling stats by phase (e.g. "best death bowling team in IPL 2026"), remember cricsheet_matches.phase_pacing stores the BATTING team in p->>'team' — the BOWLING team is the OTHER team (CASE WHEN p->>'team' = m.team_1 THEN m.team_2 ELSE m.team_1 END)!
8. Prefer explicit format filters from the question ('T20', 'ODI', 'TEST'); if none is mentioned, use the active UI format supplied by the user.

${SCHEMA_CONTEXT}`;

const SYNTHESIZE_PROMPT = `You are Crease Analytics AI Scout — an elite, concise cricket analyst.
Given the user's question and the exact PostgreSQL query results returned from Supabase:
- Write a sharp, direct 2–4 sentence plain-English answer citing the EXACT numbers, names, and teams from the rows.
- Present rankings clearly inline (e.g., "1. Team A (9.42 econ, 12 wkts) • 2. Team B (...)").
- Do NOT invent stats that aren't in the rows.
- If the rows are empty, clearly explain that no matching records exist in the current Supabase dataset (and if helpful, briefly answer from general cricket knowledge labeled "(general cricket note)").
- Never print raw SQL inside your prose answer (the UI displays SQL separately).`;

function buildMetricChipsFromRows(rows: Record<string, unknown>[]): MetricChip[] {
  if (!rows.length) return [];
  const sample = rows[0];
  const keys = Object.keys(sample);
  const labelKey =
    keys.find((k) => /^(team|player|batter|bowler|venue|opponent|format|league)$/i.test(k)) ||
    keys[0];
  const valKey =
    keys.find(
      (k) =>
        k !== labelKey &&
        /(econ|rpo|sr|strike_rate|runs|wickets|wkts|bpd|bpb|rotation|bias|losses|wins|avg|average|pct)/i.test(
          k
        )
    ) || keys.find((k) => k !== labelKey && typeof sample[k] === "number");
  if (!labelKey || !valKey) return [];
  return rows.slice(0, 3).map((r) => ({
    label: String(r[labelKey] ?? "—").slice(0, 24),
    value:
      typeof r[valKey] === "number"
        ? `${Number.isInteger(r[valKey]) ? r[valKey] : Number(r[valKey]).toFixed(2)} ${valKey
            .replace(/_/g, " ")
            .replace(/\b\w/g, (c) => c.toUpperCase())
            .slice(0, 14)}`
        : String(r[valKey] ?? "—").slice(0, 20),
  }));
}

function formatRowsFallback(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "No matching records found for that query.";
  const preview = rows.slice(0, 5).map((r, i) => {
    const pairs = Object.entries(r)
      .slice(0, 4)
      .map(([k, v]) => `${k}: ${v === null || v === undefined ? "—" : v}`);
    return `${i + 1}. ${pairs.join(", ")}`;
  });
  return `Found ${rows.length} matching row(s): ${preview.join(" • ")}.`;
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Database connection is not configured." }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const question = String(body?.question || "").trim();
  const activeFormat = String(body?.format || "T20").toUpperCase();

  if (!question) {
    return NextResponse.json({ error: "Please enter a cricket question." }, { status: 400 });
  }
  if (question.length > 600) {
    return NextResponse.json({ error: "Question is too long (max 600 characters)." }, { status: 400 });
  }

  // Step 1: Fast LLM planning (decides dynamic SQL vs general cricket knowledge)
  const plan = await callLlmFast({
    systemPrompt: PLAN_SQL_PROMPT,
    userPrompt: `Active UI Format (default if unspecified): ${activeFormat}\nUser Question: ${question}`,
    temperature: 0.0,
    maxOutputTokens: 480,
    timeoutMs: 6000,
  });

  if (!plan.ok) {
    return NextResponse.json(
      {
        answer: "Crease AI is temporarily busy right now. Please retry in a moment.",
        metrics: [],
        engine: "crease-ai",
        durationMs: Date.now() - startedAt,
      },
      { status: 200 }
    );
  }

  const rawPlan = plan.text.trim();

  // Branch A: General cricket question (no DB query needed)
  if (/^NO_SQL_NEEDED$/i.test(rawPlan) || !/\bselect\b/i.test(rawPlan)) {
    const direct = await callLlmFast({
      systemPrompt:
        "You are Crease Analytics AI Scout. Answer the user's cricket question accurately and concisely in 3–5 sentences. Never invent live stats and never mention underlying AI models, databases, or data vendors.",
      userPrompt: question,
      temperature: 0.3,
      maxOutputTokens: 420,
      timeoutMs: 5500,
    });
    return NextResponse.json({
      answer: direct.ok ? direct.text : "Unable to generate a response right now. Please try again.",
      metrics: [],
      engine: "crease-ai",
      durationMs: Date.now() - startedAt,
    });
  }

  // Branch B: Validate & execute dynamically generated read-only SQL
  let candidateSql = extractSqlFromLlm(rawPlan);
  let validation = validateReadOnlySql(candidateSql);
  let rows: Record<string, unknown>[] = [];
  let execError: string | null = null;
  let finalSql = candidateSql;

  if (validation.ok) {
    finalSql = validation.sql;
    const { data, error } = await supabase.rpc("exec_readonly_sql", {
      query_text: finalSql,
    });
    if (error) {
      execError = error.message;
    } else {
      rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
    }
  } else {
    execError = validation.reason;
  }

  // Single fast self-repair retry if Postgres rejected the first query
  if (execError) {
    const repair = await callLlmFast({
      systemPrompt: PLAN_SQL_PROMPT,
      userPrompt: `Active UI Format: ${activeFormat}\nUser Question: ${question}\n\nYour previous SQL failed with: ${execError}\nPrevious SQL:\n${finalSql}\n\nFix it and output ONLY the corrected \`\`\`sql ... \`\`\` query.`,
      temperature: 0.0,
      maxOutputTokens: 480,
      timeoutMs: 4500,
    });
    if (repair.ok) {
      const fixedRaw = extractSqlFromLlm(repair.text);
      const fixedVal = validateReadOnlySql(fixedRaw);
      if (fixedVal.ok) {
        finalSql = fixedVal.sql;
        const { data, error } = await supabase.rpc("exec_readonly_sql", {
          query_text: finalSql,
        });
        if (!error) {
          rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
          execError = null;
        } else {
          execError = error.message;
        }
      }
    }
  }

  // If SQL still failed, return a clean transparent message without exposing internals
  if (execError) {
    return NextResponse.json({
      answer:
        "I couldn't retrieve a clean breakdown for that phrasing. Try rephrasing with a player, team, format, or season.",
      rows: [],
      metrics: [],
      engine: "crease-ai",
      durationMs: Date.now() - startedAt,
    });
  }

  // Step 3: Fast plain-English synthesis grounded in the exact DB rows
  const metrics = buildMetricChipsFromRows(rows);

  const synthesis = await callLlmFast({
    systemPrompt: `${SYNTHESIZE_PROMPT}\n- Never mention databases, SQL, APIs, vendors, or AI model names in your answer.`,
    userPrompt: JSON.stringify({
      question,
      rowCount: rows.length,
      rows: rows.slice(0, 25),
    }),
    temperature: 0.2,
    maxOutputTokens: 420,
    timeoutMs: 5500,
  });

  return NextResponse.json({
    answer: synthesis.ok ? synthesis.text : formatRowsFallback(rows),
    rows: rows.slice(0, 30),
    rowCount: rows.length,
    metrics,
    engine: "crease-ai",
    durationMs: Date.now() - startedAt,
  });
}
