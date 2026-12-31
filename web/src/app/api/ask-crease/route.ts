import { NextRequest, NextResponse } from "next/server";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import {
  callLlmFast,
  extractSqlFromLlm,
  SCHEMA_CONTEXT,
  validateReadOnlySql,
} from "@/lib/sqlSafety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const SYSTEM_PROMPT = `You are a Principal PostgreSQL Engineer for Crease Analytics (a cricket analytics platform).
Translate the user's natural language question into a SINGLE, safe, read-only PostgreSQL SELECT query.

STRICT RULES:
1. Output ONLY the SQL query wrapped inside a \`\`\`sql ... \`\`\` code block. No prose, no explanation, no comments.
2. Strictly SELECT or WITH ... SELECT ONLY. NEVER generate INSERT, UPDATE, DELETE, DROP, ALTER, TRUNCATE, CREATE, GRANT, REVOKE, or multiple statements.
3. Only reference the exact tables, views, and column names provided below (public schema).
4. Prefer pre-calculated views (player_batting_metrics, team_phase_shift_metrics, venue_bias_index, venue_bowler_type_stats) whenever possible.
5. Cricsheet stores abbreviated player names like 'V Kohli', 'RG Sharma', 'JJ Bumrah', 'SA Yadav', 'HH Pandya'. Use ILIKE '%Surname%' for player name searches.
6. Format values are uppercase ('T20', 'ODI', 'TEST'). League values are lowercase ('ipl', 'wpl', 'bbl', 'psl', 'cpl', 'sat', 'ilt', 'hnd', 'sma', 't20s', 'odis', 'tests').
7. Always guard divisions with NULLIF(..., 0) and include a sensible LIMIT (<= 100).

${SCHEMA_CONTEXT}`;

export async function POST(request: NextRequest) {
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

  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Analytics service is temporarily unavailable." },
      { status: 500 }
    );
  }

  const llmRes = await callLlmFast({
    systemPrompt: SYSTEM_PROMPT,
    userPrompt: question,
    temperature: 0.0,
    maxOutputTokens: 512,
    timeoutMs: 6000,
  });

  if (!llmRes.ok) {
    return NextResponse.json(
      { error: "Query engine is temporarily busy. Please try again shortly." },
      { status: llmRes.status }
    );
  }

  const extracted = extractSqlFromLlm(llmRes.text);
  const validation = validateReadOnlySql(extracted);
  if (!validation.ok) {
    return NextResponse.json(
      { error: "Unable to run that query safely. Please try rephrasing." },
      { status: 422 }
    );
  }

  const { data, error } = await supabase.rpc("exec_readonly_sql", {
    query_text: validation.sql,
  });

  if (error) {
    return NextResponse.json(
      { error: "Could not complete that query. Please try rephrasing." },
      { status: 400 }
    );
  }

  const rows = Array.isArray(data) ? data : [];

  return NextResponse.json({
    question,
    engine: "crease-ai",
    rowCount: rows.length,
    rows,
  });
}
