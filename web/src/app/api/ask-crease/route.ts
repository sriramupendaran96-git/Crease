import { NextRequest, NextResponse } from "next/server";
import { createBrowserSupabaseClient } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const ALLOWED_RELATIONS = new Set([
  "matches",
  "cricsheet_matches",
  "cricsheet_player_innings",
  "player_bowling_styles",
  "cricsheet_matchups",
  "cricsheet_entry_points",
  "cricsheet_bowler_overs",
  "venue_bias_index",
  "venue_bowler_type_stats",
  "player_batting_metrics",
  "team_phase_shift_metrics",
]);

const FORBIDDEN_KEYWORD_RE =
  /\b(insert|update|delete|merge|drop|alter|truncate|create|grant|revoke|copy|execute|call|do|vacuum|analyze|reindex|cluster|comment|lock|listen|notify|prepare|deallocate|discard|reset|set|show|pg_sleep|pg_read_file|pg_write_file|pg_ls_dir|dblink|pg_catalog|information_schema|auth|storage|vault|supabase_functions)\b/i;

const SCHEMA_CONTEXT = `
PostgreSQL (Supabase) Schema — public schema ONLY:

1. public.player_batting_metrics (VIEW — pre-calculated batter intent & phase metrics)
   Columns: player (text, Cricsheet format e.g. 'V Kohli', 'RG Sharma', 'SA Yadav', 'HH Pandya', 'FH Allen'),
            format (text: 'T20', 'IT20', 'ODI', 'TEST'), matches_played (int), innings (int),
            runs (int), balls (int), dismissals (int), fours (int), sixes (int), dots (int),
            average (numeric), strike_rate (numeric), bpd (numeric, balls per dismissal),
            bpb (numeric, balls per boundary), dot_ball_pct (numeric), boundary_pct (numeric),
            rotation_pct (numeric), rotation_index (numeric 0..1),
            pp_balls (int), pp_sr (numeric), mid_balls (int), mid_sr (numeric),
            death_balls (int), death_sr (numeric),
            phase_shift_mid_vs_pp (numeric), phase_shift_death_vs_mid (numeric), phase_shift_death_vs_pp (numeric)

2. public.team_phase_shift_metrics (VIEW — pre-calculated team pacing by phase)
   Columns: team (text), format (text), innings (int),
            pp_rpo (numeric), pp_wkts_per_inn (numeric), pp_dot_pct (numeric),
            mid_rpo (numeric), mid_wkts_per_inn (numeric), mid_dot_pct (numeric),
            death_rpo (numeric), death_wkts_per_inn (numeric), death_dot_pct (numeric),
            phase_shift_mid_vs_pp (numeric), phase_shift_death_vs_mid (numeric), phase_shift_death_vs_pp (numeric)

3. public.venue_bias_index (VIEW — par scoring bias relative to global format average)
   Columns: venue (text), format (text), matches_played (int), avg_total_runs (numeric),
            global_format_avg_runs (numeric), venue_bias_index (numeric; 1.0 = par, >1 = batting-friendly)

4. public.venue_bowler_type_stats (VIEW — pace vs spin stats by venue)
   Columns: venue (text), format (text), bowler_type ('pace'|'spin'), matches_covered (int),
            balls (int), runs_conceded (int), wickets (int),
            runs_per_over (numeric), strike_rate (numeric, balls/wicket), wicket_pct (numeric)

5. public.cricsheet_matchups (TABLE — batter vs bowler head-to-head)
   Columns: id (text), batter (text), bowler (text), format (text),
            runs (int), balls (int), dots (int), fours (int), sixes (int), dismissals (int)

6. public.cricsheet_entry_points (TABLE — batter innings entry over & collapse state)
   Columns: id (text), match_id (text), inning_number (int), batter (text), format (text),
            entry_over (int), entry_bucket (text: '1-3','4-10','11-15','16+' for T20; '1-10','11-25','26-40','41+' for ODI),
            wickets_at_entry (int), after_collapse (bool),
            bat_runs (int), bat_balls (int), fours (int), sixes (int), bat_dots (int), dismissal_kind (text)

7. public.cricsheet_bowler_overs (TABLE — bowling over-distribution heatmap)
   Columns: id (text), bowler (text), format (text), over_number (int 1..50),
            balls (int), runs (int), wickets (int), dots (int), spells (int)

8. public.player_bowling_styles (TABLE)
   Columns: player (text), bowler_type ('pace'|'spin')

9. public.cricsheet_matches (TABLE — match metadata & JSON summaries)
   Columns: match_id (text), league (text), match_type (text), gender (text), season (text),
            event_name (text), match_date (date), venue (text), city (text),
            team_1 (text), team_2 (text), toss_winner (text), toss_decision (text),
            winner (text), result_text (text), overs_limit (int)

10. public.cricsheet_player_innings (TABLE — per-player per-inning stats)
    Columns: id (text), match_id (text), league (text), match_type (text), match_date (date),
             venue (text), inning_number (int), player (text), team (text), opponent (text),
             bat_runs (int), bat_balls (int), fours (int), sixes (int), bat_dots (int), dismissal_kind (text),
             pp_runs (int), pp_balls (int), mid_runs (int), mid_balls (int), death_runs (int), death_balls (int),
             bowl_balls (int), bowl_maidens (int), bowl_runs (int), bowl_wickets (int), bowl_dots (int)

11. public.matches (TABLE — live/upcoming/recent fixtures)
    Columns: match_id (bigint), league_name (text), match_type (text), status (text), note (text),
             starting_at (timestamptz), localteam_name (text), visitorteam_name (text), venue_name (text), venue_city (text)
`.trim();

const SYSTEM_PROMPT = `You are a Principal PostgreSQL Engineer for Crease Pulse (a cricket analytics platform).
Translate the user's natural language question into a SINGLE, safe, read-only PostgreSQL SELECT query.

STRICT RULES:
1. Output ONLY the SQL query wrapped inside a \`\`\`sql ... \`\`\` code block. No prose, no explanation, no comments.
2. Strictly SELECT or WITH ... SELECT ONLY. NEVER generate INSERT, UPDATE, DELETE, DROP, ALTER, TRUNCATE, CREATE, GRANT, REVOKE, or multiple statements.
3. Only reference the exact tables, views, and column names provided below (public schema).
4. Prefer pre-calculated views (player_batting_metrics, team_phase_shift_metrics, venue_bias_index, venue_bowler_type_stats) whenever possible.
5. Cricsheet stores abbreviated player names like 'V Kohli', 'RG Sharma', 'JJ Bumrah', 'SA Yadav', 'HH Pandya'. Use ILIKE '%Surname%' for player name searches.
6. Format values are uppercase ('T20', 'ODI', 'TEST', 'IT20'). Use UPPER(format) or ILIKE if unsure.
7. Always guard divisions with NULLIF(..., 0) and include a sensible LIMIT (<= 100).

${SCHEMA_CONTEXT}`;

function extractSqlFromLlm(raw: string): string {
  const fenced = raw.match(/```(?:sql)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  return raw.trim();
}

function validateReadOnlySql(rawSql: string): { ok: true; sql: string } | { ok: false; reason: string } {
  // Strip SQL comments before checks
  let sql = rawSql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ")
    .trim();

  if (!sql) {
    return { ok: false, reason: "LLM returned an empty SQL query." };
  }

  // Strip trailing semicolon(s)
  sql = sql.replace(/;+\s*$/, "").trim();

  // Block stacked queries
  if (sql.includes(";")) {
    return { ok: false, reason: "Multiple SQL statements are strictly forbidden." };
  }

  // Must start with SELECT or WITH
  if (!/^(select|with)\s+/i.test(sql)) {
    return { ok: false, reason: "Only read-only SELECT queries are permitted." };
  }

  // Keyword blocklist
  const forbiddenMatch = sql.match(FORBIDDEN_KEYWORD_RE);
  if (forbiddenMatch) {
    return {
      ok: false,
      reason: `Forbidden SQL keyword or schema detected: "${forbiddenMatch[0]}".`,
    };
  }

  // Verify every FROM / JOIN target is either a CTE defined in WITH or an allowlisted table/view
  const cteNames = new Set<string>();
  const cteRegex = /(?:with|,)\s*([a-z_][a-z0-9_]*)\s+as\s*\(/gi;
  let cteMatch: RegExpExecArray | null;
  while ((cteMatch = cteRegex.exec(sql)) !== null) {
    cteNames.add(cteMatch[1].toLowerCase());
  }

  const refRegex = /\b(?:from|join)\s+([a-z_][a-z0-9_]*(?:\.[a-z_][a-z0-9_]*)?)/gi;
  let refMatch: RegExpExecArray | null;
  while ((refMatch = refRegex.exec(sql)) !== null) {
    const token = refMatch[1].toLowerCase();
    // Skip function/subquery noise handled elsewhere
    if (token === "lateral" || token === "unnest" || token === "jsonb_array_elements") {
      continue;
    }
    const [schemaPart, tablePart] = token.includes(".") ? token.split(".") : ["public", token];
    if (schemaPart !== "public") {
      return { ok: false, reason: `Schema "${schemaPart}" is not allowed.` };
    }
    if (!ALLOWED_RELATIONS.has(tablePart) && !cteNames.has(tablePart)) {
      return {
        ok: false,
        reason: `Table or view "${tablePart}" is not in the read-only allowlist.`,
      };
    }
  }

  // Enforce LIMIT <= 100
  if (!/\blimit\s+\d+\b/i.test(sql)) {
    sql = `${sql}\nLIMIT 100`;
  }

  return { ok: true, sql };
}

async function generateSqlWithLlm(
  question: string
): Promise<{ text: string; provider: "gemini" | "openai" } | { error: string; status: number }> {
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    const geminiModels = [
      process.env.GEMINI_MODEL || "gemini-3.8-flash",
      "gemini-2.5-flash",
    ];
    let lastError = "";
    for (const model of geminiModels) {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
              contents: [{ role: "user", parts: [{ text: question }] }],
              generationConfig: { temperature: 0.0, maxOutputTokens: 512 },
            }),
          }
        );
        if (!resp.ok) {
          const errText = await resp.text();
          lastError = `Gemini API error (${resp.status}) [${model}]: ${errText.slice(0, 220)}`;
          if (resp.status === 404 || resp.status === 503 || resp.status === 429) continue;
          return { error: lastError, status: 502 };
        }
        const json = await resp.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) {
          lastError = `Gemini [${model}] returned an empty response.`;
          continue;
        }
        return { text, provider: "gemini" };
      } catch (err) {
        lastError = `Failed to reach Gemini API [${model}]: ${String(err)}`;
      }
    }
    if (lastError) {
      return { error: lastError, status: 502 };
    }
  }

  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    try {
      const resp = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.0,
          max_tokens: 512,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: question },
          ],
        }),
      });
      if (!resp.ok) {
        const errText = await resp.text();
        return { error: `OpenAI API error (${resp.status}): ${errText.slice(0, 200)}`, status: 502 };
      }
      const json = await resp.json();
      const text = json?.choices?.[0]?.message?.content;
      if (!text) {
        return { error: "OpenAI returned an empty response.", status: 502 };
      }
      return { text, provider: "openai" };
    } catch (err) {
      return { error: `Failed to reach OpenAI API: ${String(err)}`, status: 502 };
    }
  }

  return {
    error:
      "Missing GEMINI_API_KEY (or OPENAI_API_KEY) environment variable. Add it in Vercel Project Settings -> Environment Variables (and web/.env.local for local dev).",
    status: 503,
  };
}

export async function POST(request: NextRequest) {
  // 1) Parse and validate request body
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const question = String(body.question ?? body.query ?? "").trim();
  if (!question) {
    return NextResponse.json(
      { error: "Please provide a natural language 'question' in the JSON body." },
      { status: 400 }
    );
  }
  if (question.length > 500) {
    return NextResponse.json(
      { error: "Question is too long (max 500 characters)." },
      { status: 400 }
    );
  }

  // 2) Confirm Supabase client is configured
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase environment variables are not configured." },
      { status: 500 }
    );
  }

  // 3) Translate natural language -> SQL via LLM
  const llmRes = await generateSqlWithLlm(question);
  if ("error" in llmRes) {
    return NextResponse.json({ error: llmRes.error }, { status: llmRes.status });
  }

  const extracted = extractSqlFromLlm(llmRes.text);
  const validation = validateReadOnlySql(extracted);
  if (!validation.ok) {
    return NextResponse.json(
      {
        error: `Generated SQL rejected for safety: ${validation.reason}`,
        provider: llmRes.provider,
      },
      { status: 422 }
    );
  }

  // 4) Execute safely via PostgreSQL read-only RPC
  const { data, error } = await supabase.rpc("exec_readonly_sql", {
    query_text: validation.sql,
  });

  if (error) {
    const isMissingRpc =
      error.message.includes("exec_readonly_sql") &&
      (error.message.includes("schema cache") || error.message.includes("does not exist"));

    return NextResponse.json(
      {
        error: isMissingRpc
          ? "Database RPC public.exec_readonly_sql is missing. Run ask_crease_rpc.sql in Supabase Dashboard -> SQL Editor first."
          : `Query execution failed: ${error.message}`,
        sql: validation.sql,
        provider: llmRes.provider,
      },
      { status: isMissingRpc ? 503 : 400 }
    );
  }

  const rows = Array.isArray(data) ? data : [];

  // 5) Return JSON rows
  return NextResponse.json({
    question,
    provider: llmRes.provider,
    sql: validation.sql,
    rowCount: rows.length,
    rows,
  });
}
