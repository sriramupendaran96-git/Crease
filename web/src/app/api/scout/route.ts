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
      "You are Crease Analytics' cricket analyst. Write a sharp, concise 3-sentence plain-English scouting report using ONLY the exact pre-calculated JSON stats supplied. Never invent numbers.",
      JSON.stringify({ player: metric.player, format: metric.format, stats: metric, base: report })
    );

    return NextResponse.json({
      metric,
      report: llm ? { ...report, summary: llm.text } : report,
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
