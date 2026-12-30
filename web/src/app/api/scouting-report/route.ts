import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createBrowserSupabaseClient } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

interface SmoothedPlayerRow {
  player: string;
  format: string;
  matches_played: number;
  innings: number;
  runs: number;
  balls: number;
  dismissals: number;
  fours: number;
  sixes: number;
  dots: number;
  average: number | null;
  strike_rate: number | null;
  bpd: number | null;
  bpb: number | null;
  dot_ball_pct: number | null;
  boundary_pct: number | null;
  rotation_pct: number | null;
  rotation_index: number | null;
  pp_balls: number;
  pp_sr: number | null;
  mid_balls: number;
  mid_sr: number | null;
  death_balls: number;
  death_sr: number | null;
  phase_shift_mid_vs_pp: number | null;
  phase_shift_death_vs_mid: number | null;
  phase_shift_death_vs_pp: number | null;
  // v2 Bayesian columns (optional fallback if SQL migration hasn't run yet)
  adj_strike_rate?: number | null;
  adj_bpd?: number | null;
  adj_bpb?: number | null;
  adj_rotation_index?: number | null;
  adj_dot_ball_pct?: number | null;
  sample_tier?: "established" | "moderate" | "emerging";
  data_hash?: string;
}

export interface PrescriptiveReport {
  archetype: string;
  confidence: "high" | "moderate" | "directional";
  executiveSummary: string;
  matchupDirectives: string[];
  bowlingPlan: string[];
  battingLeverage: string[];
  watchouts: string[];
}

const PRESCRIPTIVE_SYSTEM_PROMPT = `You are a Principal Cricket Tactics Analyst generating actionable pre-match game plans.

STRICT RULES:
1. NO PASSIVE OBSERVATIONS. Never write vague statements like "struggles with spin" or "is an aggressive batter."
2. EVERY bullet MUST be an imperative tactical directive naming: (a) WHO/WHAT to deploy, (b) WHEN (exact over window or phase), and (c) WHY (exact stat from the JSON payload).
   Example GOOD: "Deploy defensive spin in overs 7–11 to exploit the -18.4 SR post-Powerplay drop and push dot % above 42%."
   Example BAD: "Scores slower in the middle overs."
3. Use Bayesian-smoothed metrics (adj_strike_rate, adj_bpd, adj_bpb, adj_rotation_index) when sample_tier is "emerging" or "moderate" — never over-index on raw small-sample spikes.
4. Return ONLY valid JSON matching this exact shape (no markdown fences, no prose outside JSON):
{
  "archetype": "2-4 word role label",
  "confidence": "high | moderate | directional",
  "executiveSummary": "2 crisp imperative sentences leading with how to beat or maximize this player.",
  "matchupDirectives": ["3 actionable matchup orders with over windows & stat backing"],
  "bowlingPlan": ["2-3 specific bowling lines/lengths/phase triggers"],
  "battingLeverage": ["2 ways the batting captain should deploy/protect this player"],
  "watchouts": ["1-2 concrete failure risks or sample-size caveats"]
}`;

function computeFallbackHash(m: SmoothedPlayerRow): string {
  const sig = [
    m.format,
    m.balls,
    m.runs,
    m.dismissals,
    m.fours,
    m.sixes,
    m.dots,
    m.pp_balls,
    m.mid_balls,
    m.death_balls,
  ].join("|");
  return crypto.createHash("md5").update(sig).digest("hex");
}

function buildPrescriptiveFallback(m: SmoothedPlayerRow): PrescriptiveReport {
  const isT20 = m.format === "T20" || m.format === "IT20";
  const isODI = m.format === "ODI" || m.format === "ODM";

  const tier = m.sample_tier || (m.balls >= 180 ? "established" : m.balls >= 60 ? "moderate" : "emerging");
  const confidence: PrescriptiveReport["confidence"] =
    tier === "established" ? "high" : tier === "moderate" ? "moderate" : "directional";

  const effSr = Number(m.adj_strike_rate ?? m.strike_rate ?? 0);
  const effBpd = Number(m.adj_bpd ?? m.bpd ?? 0);
  const effBpb = Number(m.adj_bpb ?? m.bpb ?? 0);
  const effRot = Number(m.adj_rotation_index ?? m.rotation_index ?? 0);
  const effDot = Number(m.adj_dot_ball_pct ?? m.dot_ball_pct ?? 0);

  const ppWindow = isT20 ? "overs 1–6" : isODI ? "overs 1–10" : "first 25 overs";
  const midWindow = isT20 ? "overs 7–15" : isODI ? "overs 11–40" : "overs 26–65";
  const deathWindow = isT20 ? "overs 16–20" : isODI ? "overs 41–50" : "overs 66+";

  let archetype = "Multi-Phase Batter";
  if (isT20 && effBpb > 0 && effBpb <= 5.2 && effSr >= 140) archetype = "Boundary Enforcer";
  else if (effRot >= 0.56 && effBpd >= 25) archetype = "Strike-Rotation Engine";
  else if (effBpd >= 30 && effSr < 130) archetype = "Anchor Stabilizer";

  const matchupDirectives: string[] = [];
  const bowlingPlan: string[] = [];
  const battingLeverage: string[] = [];
  const watchouts: string[] = [];

  if (m.phase_shift_mid_vs_pp !== null && m.mid_balls >= 18 && m.phase_shift_mid_vs_pp <= -10) {
    matchupDirectives.push(
      `Hold back boundary-riders and choke the crease during ${midWindow}: ${m.player}'s strike rate drops ${m.phase_shift_mid_vs_pp} (${m.pp_sr} → ${m.mid_sr}) immediately after the Powerplay.`
    );
  } else if (m.pp_sr !== null && m.mid_sr !== null && m.pp_balls >= 18 && m.pp_sr < m.mid_sr - 12) {
    matchupDirectives.push(
      `Attack relentlessly in ${ppWindow} with wicket-taking lengths: ${m.player} starts at ${m.pp_sr} SR before accelerating to ${m.mid_sr} SR in ${midWindow}.`
    );
  } else {
    matchupDirectives.push(
      `Target early breakthroughs before the ${Math.round(effBpd || 20)}-ball threshold to keep ${m.player} below their Bayesian-adjusted ${effSr.toFixed(1)} SR.`
    );
  }

  if (effDot >= 38) {
    matchupDirectives.push(
      `Stack consecutive dots early (${effDot.toFixed(1)}% adjusted dot rate) to trigger a low-percentage release shot before the strike-rotation rhythm settles.`
    );
  } else {
    matchupDirectives.push(
      `Cut off the single inside the ring during ${midWindow} — a ${effRot.toFixed(3)} adjusted Rotation Index means passive fields let ${m.player} control tempo effortlessly.`
    );
  }

  if (m.death_balls >= 12 && m.death_sr !== null && m.death_sr >= 160) {
    matchupDirectives.push(
      `Dismiss before ${deathWindow}; allowing ${m.player} into the closing phase exposes bowlers to ${m.death_sr} SR finishing pressure.`
    );
  }

  bowlingPlan.push(
    effBpb > 0 && effBpb <= 5.5
      ? `Deny arc and pull length back into the pitch to force BPB above ${(effBpb + 2.5).toFixed(1)} (currently ${effBpb.toFixed(1)} adjusted).`
      : `Attack the stumps and top-of-off channel to squeeze scoring zones and manufacture dot clusters.`
  );
  bowlingPlan.push(
    `Set tight ring fields for ${m.player}'s first 10 deliveries; force aerial shots rather than conceding easy ones and twos.`
  );

  battingLeverage.push(
    m.pp_sr !== null && m.pp_sr >= 135 && m.pp_balls >= 18
      ? `Promote into ${ppWindow} to maximize immediate boundary pressure (${m.pp_sr} PP SR).`
      : `Shield during tough new-ball movement and time entry for ${midWindow} where tempo stabilizes.`
  );
  battingLeverage.push(
    effRot >= 0.54
      ? `Pair with a boundary hitter — ${m.player}'s ${effRot.toFixed(3)} Rotation Index absorbs dot-ball pressure and feeds strike.`
      : `Pair with a high-rotation partner to prevent stagnant overs between boundaries.`
  );

  watchouts.push(
    tier !== "established"
      ? `Sample tier is "${tier}" (${m.balls} balls faced). Rely on Bayesian-adjusted metrics (adj SR ${effSr.toFixed(1)}, adj BPD ${effBpd.toFixed(1)}) rather than raw spikes.`
      : `Monitor live surface bias (venue_bias_index) before locking aggressive field placements.`
  );

  return {
    archetype,
    confidence,
    executiveSummary: `Treat ${m.player} (${m.format}) as a ${archetype} carrying a Bayesian-adjusted ${effSr.toFixed(1)} SR and ${effBpd.toFixed(1)} BPD. ${matchupDirectives[0]}`,
    matchupDirectives,
    bowlingPlan,
    battingLeverage,
    watchouts,
  };
}

async function callPrescriptiveLlm(
  row: SmoothedPlayerRow
): Promise<{ report: PrescriptiveReport; provider: "gemini" | "openai" } | null> {
  const userPayload = JSON.stringify({
    player: row.player,
    format: row.format,
    sample_tier: row.sample_tier || "moderate",
    raw: {
      runs: row.runs,
      balls: row.balls,
      strike_rate: row.strike_rate,
      bpd: row.bpd,
      bpb: row.bpb,
      dot_ball_pct: row.dot_ball_pct,
      boundary_pct: row.boundary_pct,
      rotation_index: row.rotation_index,
      pp_balls: row.pp_balls,
      pp_sr: row.pp_sr,
      mid_balls: row.mid_balls,
      mid_sr: row.mid_sr,
      death_balls: row.death_balls,
      death_sr: row.death_sr,
      phase_shift_mid_vs_pp: row.phase_shift_mid_vs_pp,
      phase_shift_death_vs_mid: row.phase_shift_death_vs_mid,
    },
    bayesian_adjusted: {
      adj_strike_rate: row.adj_strike_rate ?? row.strike_rate,
      adj_bpd: row.adj_bpd ?? row.bpd,
      adj_bpb: row.adj_bpb ?? row.bpb,
      adj_rotation_index: row.adj_rotation_index ?? row.rotation_index,
      adj_dot_ball_pct: row.adj_dot_ball_pct ?? row.dot_ball_pct,
    },
  });

  const parseJsonReport = (raw: string): PrescriptiveReport | null => {
    const cleaned = raw.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
    try {
      const parsed = JSON.parse(cleaned) as PrescriptiveReport;
      if (parsed && parsed.executiveSummary && Array.isArray(parsed.matchupDirectives)) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  };

  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    const geminiModels = [
      process.env.GEMINI_MODEL || "gemini-3.8-flash",
      "gemini-2.5-flash",
    ];
    for (const model of geminiModels) {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: PRESCRIPTIVE_SYSTEM_PROMPT }] },
              contents: [{ role: "user", parts: [{ text: userPayload }] }],
              generationConfig: {
                temperature: 0.25,
                maxOutputTokens: 700,
                responseMimeType: "application/json",
              },
            }),
          }
        );
        if (resp.ok) {
          const j = await resp.json();
          const text = j?.candidates?.[0]?.content?.parts?.[0]?.text || "";
          const report = parseJsonReport(text);
          if (report) return { report, provider: "gemini" };
        } else if (resp.status !== 404 && resp.status !== 503 && resp.status !== 429) {
          break;
        }
      } catch {
        // Try next model or fall through cleanly
      }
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
          temperature: 0.25,
          max_tokens: 700,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: PRESCRIPTIVE_SYSTEM_PROMPT },
            { role: "user", content: userPayload },
          ],
        }),
      });
      if (resp.ok) {
        const j = await resp.json();
        const text = j?.choices?.[0]?.message?.content || "";
        const report = parseJsonReport(text);
        if (report) return { report, provider: "openai" };
      }
    } catch {
      // Fall through cleanly
    }
  }

  return null;
}

async function handleRequest(player: string, format: string, force: boolean) {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase client is not configured." }, { status: 500 });
  }
  if (!player) {
    return NextResponse.json({ error: "Provide a 'player' parameter." }, { status: 400 });
  }

  // 1) Fetch Bayesian-smoothed metrics (works on both v1 and v2 views)
  const { data: rows, error: mErr } = await supabase
    .from("player_batting_metrics")
    .select("*")
    .eq("player", player)
    .eq("format", format)
    .limit(1);

  if (mErr) {
    return NextResponse.json({ error: mErr.message }, { status: 500 });
  }
  const metric = ((rows as SmoothedPlayerRow[]) || [])[0];
  if (!metric) {
    return NextResponse.json(
      { error: `No batting metrics found for "${player}" in ${format}.` },
      { status: 404 }
    );
  }

  const dataHash = metric.data_hash || computeFallbackHash(metric);
  const cacheKey = `${metric.player}|${metric.format}`;

  // 2) Check Supabase AI Scouting Cache BEFORE spending LLM tokens
  let cacheTableAvailable = true;
  if (!force) {
    const { data: cached, error: cErr } = await supabase
      .from("scouting_report_cache")
      .select("data_hash,provider,report_json,updated_at,balls_at_generation")
      .eq("cache_key", cacheKey)
      .maybeSingle();

    if (cErr && (cErr.message.includes("schema cache") || cErr.message.includes("does not exist"))) {
      cacheTableAvailable = false;
    } else if (cached && cached.data_hash === dataHash && cached.report_json) {
      return NextResponse.json({
        player: metric.player,
        format: metric.format,
        cached: true,
        cacheReason: "hash_match",
        cachedAt: cached.updated_at,
        provider: cached.provider,
        dataHash,
        sampleTier: metric.sample_tier || "moderate",
        metrics: metric,
        report: cached.report_json as PrescriptiveReport,
      });
    }
  }

  // 3) Cache miss or underlying ball data updated -> generate prescriptive report
  const llm = await callPrescriptiveLlm(metric);
  const provider: "gemini" | "openai" | "engine" = llm ? llm.provider : "engine";
  const report = llm ? llm.report : buildPrescriptiveFallback(metric);

  // 4) Persist to Supabase cache via narrow RPC (non-blocking if migration pending)
  let savedToCache = false;
  if (cacheTableAvailable) {
    const { error: upErr } = await supabase.rpc("upsert_scouting_report_cache", {
      p_player: metric.player,
      p_format: metric.format,
      p_data_hash: dataHash,
      p_provider: provider,
      p_report_json: report,
      p_balls: metric.balls,
    });
    if (!upErr) savedToCache = true;
  }

  return NextResponse.json({
    player: metric.player,
    format: metric.format,
    cached: false,
    cacheReason: force ? "forced_refresh" : savedToCache ? "generated_and_cached" : "cache_table_pending",
    savedToCache,
    provider,
    dataHash,
    sampleTier: metric.sample_tier || "moderate",
    metrics: metric,
    report,
  });
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const player = (searchParams.get("player") || "").trim();
  const format = (searchParams.get("format") || "T20").toUpperCase();
  const force = searchParams.get("force") === "true";
  return handleRequest(player, format, force);
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const player = String(body.player || "").trim();
  const format = String(body.format || "T20").toUpperCase();
  const force = Boolean(body.force);
  return handleRequest(player, format, force);
}
