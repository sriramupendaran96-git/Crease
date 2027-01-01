import { createBrowserSupabaseClient } from "@/lib/supabase";
import { runHistoricalValidation } from "./historicalValidation";
import { PredFormat, RawPredMatch, RawPredPlayerInning, ValidationReport } from "./types";

const MATCH_CACHE_TTL_MS = 10 * 60 * 1000;
const VAL_CACHE_TTL_MS = 15 * 60 * 1000;

const slimCache = new Map<PredFormat, { at: number; rows: RawPredMatch[] }>();
const fullCache = new Map<PredFormat, { at: number; rows: RawPredMatch[] }>();
const validationCache = new Map<PredFormat, { at: number; report: ValidationReport }>();

// In-flight Promise deduplication prevents concurrent duplicate Supabase fetches & CPU work!
const slimInFlight = new Map<PredFormat, Promise<RawPredMatch[]>>();
const fullInFlight = new Map<PredFormat, Promise<RawPredMatch[]>>();
const validationInFlight = new Map<PredFormat, Promise<ValidationReport>>();

type SupabaseClientType = NonNullable<ReturnType<typeof createBrowserSupabaseClient>>;

function getSupabase(): SupabaseClientType {
  const sb = createBrowserSupabaseClient();
  if (!sb) throw new Error("Analytics data service unavailable.");
  return sb;
}

async function fetchMatchesByColumns(format: PredFormat, columns: string): Promise<RawPredMatch[]> {
  const sb = getSupabase();
  const { count, error: cErr } = await sb
    .from("cricsheet_matches")
    .select("match_id", { count: "exact", head: true })
    .eq("match_type", format);
  if (cErr || count === null) throw new Error("Failed reading match counts.");

  const pageSize = 1000;
  const pageCount = Math.ceil(count / pageSize);
  const pages = await Promise.all(
    Array.from({ length: pageCount }, (_, i) => {
      const from = i * pageSize;
      return sb
        .from("cricsheet_matches")
        .select(columns)
        .eq("match_type", format)
        .order("match_id", { ascending: true })
        .range(from, from + pageSize - 1);
    })
  );

  const out: RawPredMatch[] = [];
  const seen = new Set<string>();
  for (const res of pages) {
    if (res.error) throw new Error("Failed reading matches.");
    for (const r of (res.data as unknown as RawPredMatch[]) || []) {
      if (!seen.has(r.match_id)) {
        seen.add(r.match_id);
        out.push(r);
      }
    }
  }
  return out;
}

/** Lightweight fetch (omits heavy `phase_pacing` JSONB) for fast metadata & Elo predictions */
export async function loadSlimFormatMatches(format: PredFormat): Promise<{
  rows: RawPredMatch[];
  cacheStatus: "hit" | "miss";
}> {
  const cached = slimCache.get(format);
  if (cached && Date.now() - cached.at < MATCH_CACHE_TTL_MS) {
    return { rows: cached.rows, cacheStatus: "hit" };
  }
  const fullHit = fullCache.get(format);
  if (fullHit && Date.now() - fullHit.at < MATCH_CACHE_TTL_MS) {
    return { rows: fullHit.rows, cacheStatus: "hit" };
  }
  let p = slimInFlight.get(format);
  if (!p) {
    p = fetchMatchesByColumns(
      format,
      "match_id,match_type,match_date,venue,team_1,team_2,toss_winner,toss_decision,winner,result_text,overs_limit,innings_summary"
    )
      .then((rows) => {
        slimCache.set(format, { at: Date.now(), rows });
        return rows;
      })
      .finally(() => {
        slimInFlight.delete(format);
      });
    slimInFlight.set(format, p);
  }
  return { rows: await p, cacheStatus: "miss" };
}

/** Full fetch including `phase_pacing` JSONB (for simulator, chase backtest & score model) */
export async function loadFormatMatches(format: PredFormat): Promise<RawPredMatch[]> {
  const cached = fullCache.get(format);
  if (cached && Date.now() - cached.at < MATCH_CACHE_TTL_MS) {
    return cached.rows;
  }
  let p = fullInFlight.get(format);
  if (!p) {
    p = fetchMatchesByColumns(
      format,
      "match_id,match_type,match_date,venue,team_1,team_2,toss_winner,toss_decision,winner,result_text,overs_limit,innings_summary,phase_pacing"
    )
      .then((rows) => {
        fullCache.set(format, { at: Date.now(), rows });
        slimCache.set(format, { at: Date.now(), rows });
        return rows;
      })
      .finally(() => {
        fullInFlight.delete(format);
      });
    fullInFlight.set(format, p);
  }
  return p;
}

export async function loadPlayerInningsForFormat(
  player: string,
  format: PredFormat
): Promise<RawPredPlayerInning[]> {
  const sb = getSupabase();
  const out: RawPredPlayerInning[] = [];
  const seen = new Set<string>();
  const pageSize = 1000;
  for (let from = 0; from < 5000; from += pageSize) {
    const { data, error } = await sb
      .from("cricsheet_player_innings")
      .select(
        "id,match_id,match_type,match_date,venue,inning_number,player,team,opponent,bat_runs,bat_balls,fours,sixes,bat_dots,dismissal_kind,bowl_balls,bowl_runs,bowl_wickets,bowl_dots,bowl_wides,bowl_noballs"
      )
      .eq("match_type", format)
      .eq("player", player)
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error("Failed reading player innings.");
    for (const r of (data as RawPredPlayerInning[]) || []) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        out.push(r);
      }
    }
    if (!data || data.length < pageSize) break;
  }
  return out;
}

export async function loadFormatValidation(format: PredFormat): Promise<ValidationReport> {
  const cached = validationCache.get(format);
  if (cached && Date.now() - cached.at < VAL_CACHE_TTL_MS) {
    return { ...cached.report, cacheStatus: "hit" };
  }
  let p = validationInFlight.get(format);
  if (!p) {
    p = loadFormatMatches(format)
      .then((matches) => {
        const report = runHistoricalValidation(matches, format, { simulationRuns: 500 });
        validationCache.set(format, { at: Date.now(), report });
        return report;
      })
      .finally(() => {
        validationInFlight.delete(format);
      });
    validationInFlight.set(format, p);
  }
  const rep = await p;
  return { ...rep, cacheStatus: "miss" };
}

export function getCachedValidation(format: PredFormat): ValidationReport | null {
  const cached = validationCache.get(format);
  if (cached && Date.now() - cached.at < VAL_CACHE_TTL_MS) {
    return { ...cached.report, cacheStatus: "hit" };
  }
  return null;
}

export async function searchIndexedPlayers(format: PredFormat, q: string): Promise<string[]> {
  const clean = q.replace(/[%_,()"';\\]/g, "").trim().slice(0, 60);
  const sb = getSupabase();
  let query = sb
    .from("player_batting_metrics")
    .select("player,balls")
    .eq("format", format)
    .order("balls", { ascending: false })
    .limit(30);
  if (clean) query = query.ilike("player", `%${clean}%`);
  const { data } = await query;
  return Array.from(new Set(((data as Array<{ player: string }>) || []).map((r) => r.player))).slice(0, 25);
}

export function parsePredFormat(raw: unknown): PredFormat {
  const up = String(raw || "T20").trim().toUpperCase();
  if (up === "ODI" || up === "TEST") return up;
  return "T20";
}

export function safeName(raw: unknown, maxLen = 80): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().slice(0, maxLen);
  return s.length > 0 ? s : null;
}
