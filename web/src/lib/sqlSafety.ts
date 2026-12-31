export const ALLOWED_RELATIONS = new Set([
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

export const TEAM_ALIASES_HINT = `
Common Team Abbreviations -> Exact Cricsheet Names:
RCB = 'Royal Challengers Bengaluru' (older: 'Royal Challengers Bangalore')
CSK = 'Chennai Super Kings', MI = 'Mumbai Indians', KKR = 'Kolkata Knight Riders'
SRH = 'Sunrisers Hyderabad', RR = 'Rajasthan Royals', PBKS = 'Punjab Kings'
DC = 'Delhi Capitals', LSG = 'Lucknow Super Giants', GT = 'Gujarat Titans'
GG = 'Gujarat Giants', UPW = 'UP Warriorz'
IND = 'India', AUS = 'Australia', ENG = 'England', SA = 'South Africa', NZ = 'New Zealand'
PAK = 'Pakistan', SL = 'Sri Lanka', WI = 'West Indies', BAN = 'Bangladesh', AFG = 'Afghanistan'
ZIM = 'Zimbabwe', IRE = 'Ireland'
`.trim();

export const SCHEMA_CONTEXT = `
PostgreSQL (Supabase) Schema — public schema ONLY:

1. public.player_batting_metrics (VIEW — pre-calculated batter intent & phase metrics)
   Columns: player (text, Cricsheet format e.g. 'V Kohli', 'RG Sharma', 'SA Yadav', 'HH Pandya', 'Shubman Gill', 'KL Rahul', 'FH Allen'),
            format (text: 'T20', 'ODI', 'TEST'), matches_played (int), innings (int),
            runs (int), balls (int), dismissals (int), fours (int), sixes (int), dots (int),
            average (numeric), strike_rate (numeric), bpd (numeric, balls per dismissal),
            bpb (numeric, balls per boundary), dot_ball_pct (numeric), boundary_pct (numeric),
            rotation_pct (numeric), rotation_index (numeric 0..1),
            pp_balls (int), pp_sr (numeric), mid_balls (int), mid_sr (numeric),
            death_balls (int), death_sr (numeric),
            phase_shift_mid_vs_pp (numeric), phase_shift_death_vs_mid (numeric), phase_shift_death_vs_pp (numeric)

2. public.team_phase_shift_metrics (VIEW — pre-calculated team BATTING pacing by phase)
   Columns: team (text), format (text: 'T20', 'ODI', 'TEST'), innings (int),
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
   Columns: id (text), batter (text), bowler (text), format (text: 'T20', 'ODI', 'TEST'),
            runs (int), balls (int), dots (int), fours (int), sixes (int), dismissals (int)

6. public.cricsheet_entry_points (TABLE — batter innings entry over & collapse state)
   Columns: id (text), match_id (text), inning_number (int), batter (text), format (text),
            entry_over (int), entry_bucket (text: '1-3','4-10','11-15','16+' for T20; '1-10','11-25','26-40','41+' for ODI),
            wickets_at_entry (int), after_collapse (bool),
            bat_runs (int), bat_balls (int), fours (int), sixes (int), bat_dots (int), dismissal_kind (text)

7. public.cricsheet_bowler_overs (TABLE — bowling over-distribution heatmap, overs 1..50)
   Columns: id (text), bowler (text), format (text), over_number (int 1..50),
            balls (int), runs (int), wickets (int), dots (int), spells (int)
   Note: T20 death overs = over_number >= 16; ODI death overs = over_number >= 41.

8. public.player_bowling_styles (TABLE)
   Columns: player (text), bowler_type ('pace'|'spin')

9. public.cricsheet_matches (TABLE — match metadata, head-to-head results & JSON summaries)
   Columns: match_id (text), league (text, lowercase: 'ipl','wpl','bbl','psl','cpl','sat','ilt','hnd','sma','t20s','odis','tests'),
            match_type (text, uppercase: 'T20','ODI','TEST'), gender (text), season (text),
            event_name (text), match_date (date), venue (text), city (text),
            team_1 (text), team_2 (text), toss_winner (text), toss_decision (text),
            winner (text), result_text (text), overs_limit (int),
            innings_summary (jsonb array of {"inning":int,"team":text,"runs":int,"wickets":int,"overs":numeric,"extras":int,"run_rate":numeric}),
            phase_pacing (jsonb array of {"inning":int,"team":text,"phases":{"powerplay":{"runs":int,"balls":int,"wickets":int,"dots":int,"fours":int,"sixes":int,"run_rate":numeric},"middle":{...},"death":{...}}})
   CRITICAL: In phase_pacing, "team" is the BATTING team. To compute a team's BOWLING stats by phase (e.g. death-overs bowling economy), take the OTHER team (CASE WHEN p->>'team' = m.team_1 THEN m.team_2 ELSE m.team_1 END) using jsonb_array_elements(m.phase_pacing) AS p!

10. public.cricsheet_player_innings (TABLE — per-player per-inning batting & bowling stats)
    Columns: id (text), match_id (text), league (text), match_type (text), match_date (date),
             venue (text), inning_number (int), player (text), team (text), opponent (text),
             bat_runs (int), bat_balls (int), fours (int), sixes (int), bat_dots (int), dismissal_kind (text),
             pp_runs (int), pp_balls (int), mid_runs (int), mid_balls (int), death_runs (int), death_balls (int),
             bowl_balls (int), bowl_maidens (int), bowl_runs (int), bowl_wickets (int), bowl_dots (int)

11. public.matches (TABLE — live/upcoming/recent fixtures from Sportmonks/CricketData)
    Columns: match_id (bigint), league_name (text), match_type (text), status (text), note (text),
             starting_at (timestamptz), localteam_name (text), visitorteam_name (text), venue_name (text), venue_city (text)

${TEAM_ALIASES_HINT}
`.trim();

const SAFE_TABLE_FUNCS = new Set([
  "lateral",
  "unnest",
  "jsonb_array_elements",
  "jsonb_array_elements_text",
  "jsonb_to_recordset",
  "jsonb_each",
  "jsonb_object_keys",
  "generate_series",
]);

export function extractSqlFromLlm(raw: string): string {
  const fenced = raw.match(/```(?:sql)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  return raw.trim();
}

export function validateReadOnlySql(
  rawSql: string
): { ok: true; sql: string } | { ok: false; reason: string } {
  let sql = rawSql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ")
    .trim();

  if (!sql) {
    return { ok: false, reason: "LLM returned an empty SQL query." };
  }

  sql = sql.replace(/;+\s*$/, "").trim();

  if (sql.includes(";")) {
    return { ok: false, reason: "Multiple SQL statements are strictly forbidden." };
  }

  if (!/^(select|with)\s+/i.test(sql)) {
    return { ok: false, reason: "Only read-only SELECT queries are permitted." };
  }

  const forbiddenMatch = sql.match(FORBIDDEN_KEYWORD_RE);
  if (forbiddenMatch) {
    return {
      ok: false,
      reason: `Forbidden SQL keyword or schema detected: "${forbiddenMatch[0]}".`,
    };
  }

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
    if (SAFE_TABLE_FUNCS.has(token)) {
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

  if (!/\blimit\s+\d+\b/i.test(sql)) {
    sql = `${sql}\nLIMIT 100`;
  }

  return { ok: true, sql };
}

// Per-model in-memory cooldown when a Gemini model returns 429 (avoids hammering free-tier quota)
const MODEL_COOLDOWN_UNTIL = new Map<string, number>();
const RATE_LIMIT_COOLDOWN_MS = 60_000;

export function getGeminiModels(): string[] {
  const ordered = [
    process.env.GEMINI_MODEL || "",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3.8-flash",
  ].filter(Boolean);
  return Array.from(new Set(ordered));
}

export async function callLlmFast(opts: {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  jsonMode?: boolean;
}): Promise<
  | { ok: true; text: string; provider: "gemini" | "openai"; model: string }
  | { ok: false; error: string; status: number }
> {
  const {
    systemPrompt,
    userPrompt,
    temperature = 0.2,
    maxOutputTokens = 512,
    timeoutMs = 5500,
    jsonMode = false,
  } = opts;
  // Cap output tokens tightly to stay well inside free-tier TPM/RPD budgets
  const cappedMaxTokens = Math.min(Math.max(64, maxOutputTokens), 512);

  const geminiKey = process.env.GEMINI_API_KEY;
  let lastError = "";

  if (geminiKey) {
    const now = Date.now();
    for (const model of getGeminiModels()) {
      const cooldownEnd = MODEL_COOLDOWN_UNTIL.get(model) || 0;
      if (cooldownEnd > now) {
        lastError = `Gemini [${model}] cooling down after rate limit.`;
        continue;
      }

      const generationConfig: Record<string, unknown> = {
        temperature,
        maxOutputTokens: cappedMaxTokens,
      };
      if (jsonMode) {
        generationConfig.responseMimeType = "application/json";
      }
      // Keep reasoning lightweight so maxOutputTokens isn't spent on hidden thinking
      if (model.startsWith("gemini-3.5-flash-lite") || model.startsWith("gemini-3.1-flash-lite")) {
        generationConfig.thinkingConfig = { thinkingLevel: "MINIMAL" };
      } else if (model.startsWith("gemini-3")) {
        generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
      }

      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: AbortSignal.timeout(timeoutMs),
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: [{ role: "user", parts: [{ text: userPrompt }] }],
              generationConfig,
            }),
          }
        );

        if (resp.ok) {
          MODEL_COOLDOWN_UNTIL.delete(model);
          const json = await resp.json();
          const text = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (text) {
            return { ok: true, text, provider: "gemini", model };
          }
          lastError = `Gemini [${model}] returned an empty response.`;
          continue;
        }

        const errText = await resp.text();
        lastError = `Gemini API error (${resp.status}) [${model}]: ${errText.slice(0, 220)}`;
        console.error(`[Crease AI] ${lastError}`);

        if (resp.status === 429) {
          MODEL_COOLDOWN_UNTIL.set(model, Date.now() + RATE_LIMIT_COOLDOWN_MS);
          continue;
        }

        // If thinkingConfig isn't supported on this model variant, retry without it once
        if (resp.status === 400 && generationConfig.thinkingConfig) {
          delete generationConfig.thinkingConfig;
          const retryResp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: AbortSignal.timeout(timeoutMs),
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: systemPrompt }] },
                contents: [{ role: "user", parts: [{ text: userPrompt }] }],
                generationConfig,
              }),
            }
          );
          if (retryResp.ok) {
            const json = await retryResp.json();
            const text = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
            if (text) return { ok: true, text, provider: "gemini", model };
          }
          continue;
        }

        if (resp.status === 404 || resp.status === 503) {
          continue;
        }
      } catch (err) {
        lastError = `Gemini [${model}] failed/timed out: ${String(err)}`;
        console.error(`[Crease AI] ${lastError}`);
      }
    }
  }

  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    try {
      const body: Record<string, unknown> = {
        model: "gpt-4o-mini",
        temperature,
        max_tokens: maxOutputTokens,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      };
      if (jsonMode) {
        body.response_format = { type: "json_object" };
      }
      const resp = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify(body),
      });
      if (resp.ok) {
        const json = await resp.json();
        const text = json?.choices?.[0]?.message?.content?.trim();
        if (text) return { ok: true, text, provider: "openai", model: "gpt-4o-mini" };
      }
      const errText = await resp.text();
      lastError = `OpenAI API error (${resp.status}): ${errText.slice(0, 200)}`;
      console.error(`[Crease AI] ${lastError}`);
    } catch (err) {
      lastError = `OpenAI request failed: ${String(err)}`;
      console.error(`[Crease AI] ${lastError}`);
    }
  }

  return {
    ok: false,
    error:
      lastError ||
      "Missing GEMINI_API_KEY (or OPENAI_API_KEY) environment variable.",
    status: geminiKey || openaiKey ? 502 : 503,
  };
}
