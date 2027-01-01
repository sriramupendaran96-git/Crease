import { canonicalizeTeam } from "@/lib/cricketPrediction/eloEngine";
import { loadSlimFormatMatches } from "@/lib/cricketPrediction/dataLoader";
import { RawPredMatch } from "@/lib/cricketPrediction/types";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import {
  DataScopeMeta,
  GenderScope,
  MatchGenderValue,
  StratBowlerOverRow,
  StratEntryPointRow,
  StratFormat,
  StratMatchupRow,
  StratPlayerInningRow,
} from "./types";

const CACHE_TTL_MS = 10 * 60 * 1000;
const MATCH_LOAD_CAP = 200; // newest N matches per team+gender+filter (chunked <= 35 ids/req -> zero silent row drop!)
const SQUAD_LITE_MATCH_CAP = 120; // fast /meta squad scan strictly inside gender scope!

const styleCache: { at: number; map: Map<string, "pace" | "spin"> } = { at: 0, map: new Map() };
let styleInFlight: Promise<Map<string, "pace" | "spin">> | null = null;

export interface MatchGenderRecord {
  match_id: string;
  gender: MatchGenderValue;
  match_date: string | null;
  team_1: string;
  team_2: string;
  league: string | null;
}

export interface MatchGenderIndex {
  byMatchId: Map<string, MatchGenderRecord>;
  availableByTeam: Map<string, Array<"male" | "female">>;
  matchesByTeam: Map<string, MatchGenderRecord[]>;
  unknownGenderCount: number;
}

const genderIndexCache = new Map<StratFormat, { at: number; idx: MatchGenderIndex }>();
const genderIndexInFlight = new Map<StratFormat, Promise<MatchGenderIndex>>();

export interface LoadedSquadLite {
  squad: Array<{ player: string; matches: number; batBalls: number; bowlBalls: number }>;
  dataScope: DataScopeMeta;
}

export interface LoadedTeamInnings {
  rows: StratPlayerInningRow[];
  dataScope: DataScopeMeta;
}

export interface LoadedEntryPoints {
  rows: StratEntryPointRow[];
  isTruncated: boolean;
}

const teamInningsCache = new Map<string, { at: number; value: LoadedTeamInnings }>();
const teamInningsInFlight = new Map<string, Promise<LoadedTeamInnings>>();
const squadLiteCache = new Map<string, { at: number; value: LoadedSquadLite }>();
const squadLiteInFlight = new Map<string, Promise<LoadedSquadLite>>();
const bowlerOversCache = new Map<StratFormat, { at: number; rows: StratBowlerOverRow[] }>();
const bowlerOversInFlight = new Map<StratFormat, Promise<StratBowlerOverRow[]>>();

type SB = NonNullable<ReturnType<typeof createBrowserSupabaseClient>>;
function getSb(): SB {
  const sb = createBrowserSupabaseClient();
  if (!sb) throw new Error("Analytics data service unavailable.");
  return sb;
}

export function parseStratFormat(raw: unknown): StratFormat {
  const up = String(raw || "T20").trim().toUpperCase();
  if (up === "ODI" || up === "TEST") return up;
  return "T20";
}

/**
 * Strict gender parser — returns null when supplied value is invalid so routes
 * can reject bad inputs cleanly with HTTP 400. Missing/empty returns null.
 */
export function parseGenderScopeStrict(raw: unknown): GenderScope | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const low = String(raw).trim().toLowerCase();
  if (low === "male" || low === "men" || low === "m") return "male";
  if (low === "female" || low === "women" || low === "w" || low === "f") return "female";
  if (low === "all" || low === "mixed") return "all";
  return null;
}

export function normalizeMatchGender(raw: unknown): MatchGenderValue {
  if (typeof raw !== "string") return "unknown";
  const low = raw.trim().toLowerCase();
  if (low === "male") return "male";
  if (low === "female") return "female";
  return "unknown"; // Never classify unknown/missing as male!
}

export function safeText(raw: unknown, maxLen = 80): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().slice(0, maxLen);
  return s.length > 0 ? s : null;
}

export function parseYearBound(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1995 || n > 2035) return null;
  return n;
}

/**
 * Resolves effective gender scope for a team given its verified available genders.
 * - Never classifies unknown-gender matches into male or female.
 * - If user explicitly chooses male/female, honors that choice (returning empty if 0 matches).
 * - If omitted: single-gender team uses its sole verified gender; mixed-gender team
 *   defaults to "male" (and exposes availableGenders: ["male","female"] so UI shows selector).
 */
export function resolveEffectiveGenderScope(
  requested: GenderScope | null,
  availableGenders: Array<"male" | "female">
): GenderScope {
  if (requested === "male" || requested === "female" || requested === "all") return requested;
  if (availableGenders.length === 1) return availableGenders[0];
  if (availableGenders.includes("male")) return "male";
  if (availableGenders.includes("female")) return "female";
  return "all";
}

function getTeamVariants(team: string): string[] {
  const canonTeam = canonicalizeTeam(team);
  const teamVariants = new Set<string>([team, canonTeam]);
  if (canonTeam === "Royal Challengers Bengaluru") teamVariants.add("Royal Challengers Bangalore");
  if (canonTeam === "Delhi Capitals") teamVariants.add("Delhi Daredevils");
  if (canonTeam === "Punjab Kings") teamVariants.add("Kings XI Punjab");
  if (canonTeam === "Rising Pune Supergiants") teamVariants.add("Rising Pune Supergiant");
  return Array.from(teamVariants);
}

/**
 * Independent read-only gender index sourced strictly from cricsheet_matches.gender
 * (does NOT modify Module 07's dataLoader). Caches per format with in-flight dedup.
 */
export async function loadMatchGenderIndex(format: StratFormat): Promise<MatchGenderIndex> {
  const hit = genderIndexCache.get(format);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.idx;

  let pending = genderIndexInFlight.get(format);
  if (!pending) {
    pending = (async () => {
      const sb = getSb();
      const { count, error: cErr } = await sb
        .from("cricsheet_matches")
        .select("match_id", { count: "exact", head: true })
        .eq("match_type", format);
      if (cErr || count === null) throw new Error("Failed reading match gender index.");

      const pageSize = 1000;
      const pages = await Promise.all(
        Array.from({ length: Math.ceil(count / pageSize) }, (_, i) =>
          sb
            .from("cricsheet_matches")
            .select("match_id,gender,match_date,team_1,team_2,league")
            .eq("match_type", format)
            .order("match_id", { ascending: true })
            .range(i * pageSize, i * pageSize + pageSize - 1)
        )
      );

      const byMatchId = new Map<string, MatchGenderRecord>();
      const genderSetByTeam = new Map<string, Set<"male" | "female">>();
      const matchesByTeam = new Map<string, MatchGenderRecord[]>();
      let unknownGenderCount = 0;

      for (const res of pages) {
        if (res.error || !res.data) continue;
        for (const r of res.data as Array<{
          match_id: string;
          gender: string | null;
          match_date: string | null;
          team_1: string;
          team_2: string;
          league: string | null;
        }>) {
          if (byMatchId.has(r.match_id)) continue;
          const g = normalizeMatchGender(r.gender);
          if (g === "unknown") unknownGenderCount += 1;
          const t1 = canonicalizeTeam(r.team_1);
          const t2 = canonicalizeTeam(r.team_2);
          const rec: MatchGenderRecord = {
            match_id: r.match_id,
            gender: g,
            match_date: r.match_date,
            team_1: t1,
            team_2: t2,
            league: r.league,
          };
          byMatchId.set(r.match_id, rec);

          for (const t of new Set([t1, t2])) {
            if (!t) continue;
            const list = matchesByTeam.get(t) || [];
            list.push(rec);
            matchesByTeam.set(t, list);
            if (g === "male" || g === "female") {
              const s = genderSetByTeam.get(t) || new Set<"male" | "female">();
              s.add(g);
              genderSetByTeam.set(t, s);
            }
          }
        }
      }

      // Sort each team's matches newest-first deterministically
      for (const list of matchesByTeam.values()) {
        list.sort((a, b) => (b.match_date || "").localeCompare(a.match_date || "") || b.match_id.localeCompare(a.match_id));
      }

      const availableByTeam = new Map<string, Array<"male" | "female">>();
      for (const [t, s] of genderSetByTeam.entries()) {
        const arr: Array<"male" | "female"> = [];
        if (s.has("male")) arr.push("male");
        if (s.has("female")) arr.push("female");
        availableByTeam.set(t, arr);
      }

      const idx: MatchGenderIndex = { byMatchId, availableByTeam, matchesByTeam, unknownGenderCount };
      genderIndexCache.set(format, { at: Date.now(), idx });
      return idx;
    })().finally(() => genderIndexInFlight.delete(format));
    genderIndexInFlight.set(format, pending);
  }
  return pending;
}

/** Filters match records strictly by verified gender (never puts unknown into male/female!). */
export function filterMatchesByGender(
  records: MatchGenderRecord[],
  genderScope: GenderScope
): { included: MatchGenderRecord[]; unknownExcluded: number } {
  let unknownExcluded = 0;
  const included: MatchGenderRecord[] = [];
  for (const r of records) {
    if (r.gender === "unknown") {
      if (genderScope === "male" || genderScope === "female") {
        unknownExcluded += 1;
        continue;
      }
      // For explicit "all" scope, retain neutral record without relabeling as male
      included.push(r);
      continue;
    }
    if (genderScope === "all" || r.gender === genderScope) {
      included.push(r);
    }
  }
  return { included, unknownExcluded };
}

export function filterPredMatchesByGender(
  matches: RawPredMatch[],
  genderIdx: MatchGenderIndex,
  genderScope: GenderScope
): RawPredMatch[] {
  if (genderScope === "all") return matches;
  return matches.filter((m) => genderIdx.byMatchId.get(m.match_id)?.gender === genderScope);
}

export async function loadBowlingStyleMap(): Promise<Map<string, "pace" | "spin">> {
  if (styleCache.at > 0 && Date.now() - styleCache.at < CACHE_TTL_MS) {
    return styleCache.map;
  }
  if (!styleInFlight) {
    styleInFlight = (async () => {
      const sb = getSb();
      const map = new Map<string, "pace" | "spin">();
      const { data, error } = await sb
        .from("player_bowling_styles")
        .select("player,bowler_type")
        .limit(2000);
      if (!error && data) {
        for (const r of data as Array<{ player: string; bowler_type: string }>) {
          const t = (r.bowler_type || "").trim().toLowerCase();
          if (t === "pace" || t === "spin") map.set(r.player, t);
        }
      }
      styleCache.at = Date.now();
      styleCache.map = map;
      return map;
    })().finally(() => {
      styleInFlight = null;
    });
  }
  return styleInFlight;
}

/** Reuses Module 07's cached slim match loader (zero duplicated DB fetch!). */
export async function loadStrategyMatches(format: StratFormat): Promise<RawPredMatch[]> {
  const { rows } = await loadSlimFormatMatches(format);
  return rows;
}

function buildDataScopeMeta(params: {
  genderScope: GenderScope;
  availableGenders: Array<"male" | "female">;
  matchesLoaded: number;
  totalMatchingMatches: number;
  rowsLoaded: number;
  matchCap: number;
  dateFrom: string | null;
  dateTo: string | null;
  unknownGenderExcludedCount: number;
}): DataScopeMeta {
  const isTruncated = params.matchesLoaded < params.totalMatchingMatches;
  const isMixed = params.availableGenders.length > 1;
  const notes: string[] = [];
  if (params.genderScope === "male") notes.push("Strictly verified Men's match IDs.");
  else if (params.genderScope === "female") notes.push("Strictly verified Women's match IDs.");
  else if (isMixed) notes.push("Combined Men's & Women's matches (explicitly selected).");
  else notes.push("Gender-neutral scope (single-gender or unlabelled dataset).");
  if (params.unknownGenderExcludedCount > 0) {
    notes.push(`${params.unknownGenderExcludedCount} unknown-gender match(es) excluded from Men's/Women's scope.`);
  }
  if (isTruncated) {
    notes.push(`Showing newest ${params.matchesLoaded}/${params.totalMatchingMatches} matching matches (${params.dateFrom || "—"} → ${params.dateTo || "—"}); apply Year From/To to inspect older eras.`);
  }
  return {
    genderScope: params.genderScope,
    availableGenders: params.availableGenders,
    isMixedGenderTeam: isMixed,
    matchesLoaded: params.matchesLoaded,
    totalMatchingMatches: params.totalMatchingMatches,
    rowsLoaded: params.rowsLoaded,
    isTruncated,
    matchCap: params.matchCap,
    dateFrom: params.dateFrom,
    dateTo: params.dateTo,
    unknownGenderExcludedCount: params.unknownGenderExcludedCount,
    note: notes.join(" "),
  };
}

/** Chunk-safe fetch by verified match_id list so NO row is silently clipped by PostgREST 1,000-row cap. */
async function fetchPlayerInningsByMatchIds<T>(params: {
  sb: SB;
  format: StratFormat;
  variants: string[];
  matchIds: string[];
  selectCols: string;
  opposition?: string | null;
  chunkSize?: number;
}): Promise<T[]> {
  const { sb, format, variants, matchIds, selectCols, opposition, chunkSize = 35 } = params;
  if (matchIds.length === 0) return [];
  const chunks: string[][] = [];
  for (let i = 0; i < matchIds.length; i += chunkSize) {
    chunks.push(matchIds.slice(i, i + chunkSize));
  }
  const results = await Promise.all(
    chunks.map(async (chunk) => {
      const outChunk: T[] = [];
      for (let from = 0; from < 3000; from += 1000) {
        let q = sb
          .from("cricsheet_player_innings")
          .select(selectCols)
          .eq("match_type", format)
          .in("team", variants)
          .in("match_id", chunk)
          .range(from, from + 999);
        if (opposition) q = q.eq("opponent", opposition);
        const { data, error } = await q;
        if (error) throw new Error(`Failed reading team player innings: ${error.message}`);
        const pageRows = (data as T[]) || [];
        outChunk.push(...pageRows);
        if (pageRows.length < 1000) break;
      }
      return outChunk;
    })
  );
  return results.flat();
}

/** Lightweight cached squad loader strictly filtered by verified gender match IDs! */
export async function loadTeamSquadLite(
  team: string,
  format: StratFormat,
  requestedGender?: GenderScope | null
): Promise<LoadedSquadLite> {
  const canonTeam = canonicalizeTeam(team);
  const genderIdx = await loadMatchGenderIndex(format);
  const availableGenders = genderIdx.availableByTeam.get(canonTeam) || [];
  const genderScope = resolveEffectiveGenderScope(requestedGender ?? null, availableGenders);

  const key = `${format}||${canonTeam}||${genderScope}`;
  const hit = squadLiteCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;

  let pending = squadLiteInFlight.get(key);
  if (!pending) {
    pending = (async () => {
      const teamMatches = genderIdx.matchesByTeam.get(canonTeam) || [];
      const { included, unknownExcluded } = filterMatchesByGender(teamMatches, genderScope);
      const selectedMatches = included.slice(0, SQUAD_LITE_MATCH_CAP);
      const dateFrom = selectedMatches.length > 0 ? selectedMatches[selectedMatches.length - 1].match_date : null;
      const dateTo = selectedMatches.length > 0 ? selectedMatches[0].match_date : null;

      if (selectedMatches.length === 0) {
        const emptyVal: LoadedSquadLite = {
          squad: [],
          dataScope: buildDataScopeMeta({
            genderScope,
            availableGenders,
            matchesLoaded: 0,
            totalMatchingMatches: 0,
            rowsLoaded: 0,
            matchCap: SQUAD_LITE_MATCH_CAP,
            dateFrom: null,
            dateTo: null,
            unknownGenderExcludedCount: unknownExcluded,
          }),
        };
        squadLiteCache.set(key, { at: Date.now(), value: emptyVal });
        return emptyVal;
      }

      const sb = getSb();
      const variants = getTeamVariants(team);
      const rows = await fetchPlayerInningsByMatchIds<{
        match_id: string;
        player: string;
        bat_balls: number;
        bowl_balls: number;
      }>({
        sb,
        format,
        variants,
        matchIds: selectedMatches.map((m) => m.match_id),
        selectCols: "match_id,player,bat_balls,bowl_balls",
        chunkSize: 40,
      });

      const pMap = new Map<string, { matches: Set<string>; batBalls: number; bowlBalls: number }>();
      for (const r of rows) {
        const rec = pMap.get(r.player) || { matches: new Set<string>(), batBalls: 0, bowlBalls: 0 };
        rec.matches.add(r.match_id);
        rec.batBalls += Number(r.bat_balls || 0);
        rec.bowlBalls += Number(r.bowl_balls || 0);
        pMap.set(r.player, rec);
      }
      const squad = Array.from(pMap.entries())
        .map(([player, v]) => ({
          player,
          matches: v.matches.size,
          batBalls: v.batBalls,
          bowlBalls: v.bowlBalls,
        }))
        .sort((a, b) => b.matches - a.matches || b.batBalls + b.bowlBalls - (a.batBalls + a.bowlBalls))
        .slice(0, 45);

      const value: LoadedSquadLite = {
        squad,
        dataScope: buildDataScopeMeta({
          genderScope,
          availableGenders,
          matchesLoaded: selectedMatches.length,
          totalMatchingMatches: included.length,
          rowsLoaded: rows.length,
          matchCap: SQUAD_LITE_MATCH_CAP,
          dateFrom,
          dateTo,
          unknownGenderExcludedCount: unknownExcluded,
        }),
      };
      squadLiteCache.set(key, { at: Date.now(), value });
      return value;
    })().finally(() => squadLiteInFlight.delete(key));
    squadLiteInFlight.set(key, pending);
  }
  return pending;
}

/**
 * Gender-isolated, era-accurate team player innings loader.
 * Filters verified match_ids by gender, opposition, and year bounds BEFORE capping!
 */
export async function loadTeamPlayerInnings(params: {
  team: string;
  format: StratFormat;
  gender?: GenderScope | null;
  opposition?: string | null;
  yearFrom?: number | null;
  yearTo?: number | null;
}): Promise<LoadedTeamInnings> {
  const canonTeam = canonicalizeTeam(params.team);
  const canonOpp = params.opposition ? canonicalizeTeam(params.opposition) : null;
  const genderIdx = await loadMatchGenderIndex(params.format);
  const availableGenders = genderIdx.availableByTeam.get(canonTeam) || [];
  const genderScope = resolveEffectiveGenderScope(params.gender ?? null, availableGenders);

  const key = `${params.format}||${canonTeam}||${genderScope}||${canonOpp || ""}||${params.yearFrom || ""}||${params.yearTo || ""}`;
  const hit = teamInningsCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;

  let pending = teamInningsInFlight.get(key);
  if (!pending) {
    pending = (async () => {
      const teamMatches = genderIdx.matchesByTeam.get(canonTeam) || [];
      const { included: genderMatches, unknownExcluded } = filterMatchesByGender(teamMatches, genderScope);

      const filtered = genderMatches.filter((m) => {
        if (canonOpp && m.team_1 !== canonOpp && m.team_2 !== canonOpp) return false;
        if (params.yearFrom && (!m.match_date || m.match_date < `${params.yearFrom}-01-01`)) return false;
        if (params.yearTo && (!m.match_date || m.match_date > `${params.yearTo}-12-31`)) return false;
        return true;
      });

      const selectedMatches = filtered.slice(0, MATCH_LOAD_CAP);
      const dateFrom = selectedMatches.length > 0 ? selectedMatches[selectedMatches.length - 1].match_date : null;
      const dateTo = selectedMatches.length > 0 ? selectedMatches[0].match_date : null;

      if (selectedMatches.length === 0) {
        const emptyVal: LoadedTeamInnings = {
          rows: [],
          dataScope: buildDataScopeMeta({
            genderScope,
            availableGenders,
            matchesLoaded: 0,
            totalMatchingMatches: 0,
            rowsLoaded: 0,
            matchCap: MATCH_LOAD_CAP,
            dateFrom: null,
            dateTo: null,
            unknownGenderExcludedCount: unknownExcluded,
          }),
        };
        teamInningsCache.set(key, { at: Date.now(), value: emptyVal });
        return emptyVal;
      }

      const sb = getSb();
      const variants = getTeamVariants(params.team);
      const cols =
        "id,match_id,league,match_type,match_date,venue,inning_number,player,team,opponent,bat_runs,bat_balls,fours,sixes,bat_dots,dismissal_kind,pp_runs,pp_balls,mid_runs,mid_balls,death_runs,death_balls,bowl_balls,bowl_maidens,bowl_runs,bowl_wickets,bowl_dots,bowl_wides,bowl_noballs";

      const rawRows = await fetchPlayerInningsByMatchIds<StratPlayerInningRow>({
        sb,
        format: params.format,
        variants,
        matchIds: selectedMatches.map((m) => m.match_id),
        selectCols: cols,
        chunkSize: 35,
      });

      const seen = new Set<string>();
      const out: StratPlayerInningRow[] = [];
      for (const r of rawRows) {
        if (!seen.has(r.id)) {
          seen.add(r.id);
          out.push(r);
        }
      }

      const value: LoadedTeamInnings = {
        rows: out,
        dataScope: buildDataScopeMeta({
          genderScope,
          availableGenders,
          matchesLoaded: selectedMatches.length,
          totalMatchingMatches: filtered.length,
          rowsLoaded: out.length,
          matchCap: MATCH_LOAD_CAP,
          dateFrom,
          dateTo,
          unknownGenderExcludedCount: unknownExcluded,
        }),
      };
      teamInningsCache.set(key, { at: Date.now(), value });
      return value;
    })().finally(() => teamInningsInFlight.delete(key));
    teamInningsInFlight.set(key, pending);
  }
  return pending;
}

/**
 * Loads entry-point rows chunked at 2 players/query (max ~840 rows < 1,000 PostgREST cap)
 * so high-volume batters (e.g. V Kohli 390 T20, RG Sharma 421 T20) are never silently truncated.
 * Optionally filters strictly to verified gender match IDs.
 */
export async function loadEntryPointsForPlayersMeta(
  players: string[],
  format: StratFormat,
  genderIdx?: MatchGenderIndex | null,
  genderScope?: GenderScope | null
): Promise<LoadedEntryPoints> {
  const unique = Array.from(new Set(players.filter(Boolean))).slice(0, 40);
  if (unique.length === 0) return { rows: [], isTruncated: false };
  const sb = getSb();
  const out: StratEntryPointRow[] = [];
  let isTruncated = false;

  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 2) chunks.push(unique.slice(i, i + 2));
  const results = await Promise.all(
    chunks.map((chunk) =>
      sb
        .from("cricsheet_entry_points")
        .select(
          "match_id,inning_number,batter,format,entry_over,entry_bucket,wickets_at_entry,after_collapse,bat_runs,bat_balls,fours,sixes,bat_dots,dismissal_kind"
        )
        .eq("format", format)
        .in("batter", chunk)
        .limit(1000)
    )
  );
  for (const res of results) {
    if (!res.error && res.data) {
      if (res.data.length >= 1000) isTruncated = true;
      for (const r of res.data as StratEntryPointRow[]) {
        if (genderIdx && (genderScope === "male" || genderScope === "female")) {
          if (genderIdx.byMatchId.get(r.match_id)?.gender !== genderScope) continue;
        }
        out.push(r);
      }
    }
  }
  return { rows: out, isTruncated };
}

export async function loadEntryPointsForPlayers(
  players: string[],
  format: StratFormat
): Promise<StratEntryPointRow[]> {
  const { rows } = await loadEntryPointsForPlayersMeta(players, format);
  return rows;
}

export async function loadBowlerOversForPlayers(
  bowlers: string[],
  format: StratFormat
): Promise<StratBowlerOverRow[]> {
  const unique = Array.from(new Set(bowlers.filter(Boolean))).slice(0, 30);
  if (unique.length === 0) return [];
  const sb = getSb();
  const out: StratBowlerOverRow[] = [];
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 8) chunks.push(unique.slice(i, i + 8));
  const results = await Promise.all(
    chunks.map((chunk) =>
      sb
        .from("cricsheet_bowler_overs")
        .select("bowler,format,over_number,balls,runs,wickets,dots,spells")
        .eq("format", format)
        .in("bowler", chunk)
        .limit(1000)
    )
  );
  for (const res of results) {
    if (!res.error && res.data) out.push(...(res.data as StratBowlerOverRow[]));
  }
  return out;
}

export async function loadAllBowlerOvers(format: StratFormat): Promise<StratBowlerOverRow[]> {
  const hit = bowlerOversCache.get(format);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.rows;
  let p = bowlerOversInFlight.get(format);
  if (!p) {
    p = (async () => {
      const sb = getSb();
      const { count } = await sb
        .from("cricsheet_bowler_overs")
        .select("id", { count: "exact", head: true })
        .eq("format", format);
      const total = Math.min(count || 0, 12000);
      const rows: StratBowlerOverRow[] = [];
      const pageSize = 1000;
      const pages = await Promise.all(
        Array.from({ length: Math.ceil(total / pageSize) }, (_, i) =>
          sb
            .from("cricsheet_bowler_overs")
            .select("bowler,format,over_number,balls,runs,wickets,dots,spells")
            .eq("format", format)
            .order("id", { ascending: true })
            .range(i * pageSize, i * pageSize + pageSize - 1)
        )
      );
      for (const res of pages) if (!res.error && res.data) rows.push(...(res.data as StratBowlerOverRow[]));
      bowlerOversCache.set(format, { at: Date.now(), rows });
      return rows;
    })().finally(() => bowlerOversInFlight.delete(format));
    bowlerOversInFlight.set(format, p);
  }
  return p;
}

export async function loadMatchupsForBatters(
  batters: string[],
  format: StratFormat
): Promise<StratMatchupRow[]> {
  const unique = Array.from(new Set(batters.filter(Boolean))).slice(0, 15);
  if (unique.length === 0) return [];
  const sb = getSb();
  const out: StratMatchupRow[] = [];
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 5) chunks.push(unique.slice(i, i + 5));
  const results = await Promise.all(
    chunks.map((chunk) =>
      sb
        .from("cricsheet_matchups")
        .select("batter,bowler,format,runs,balls,dots,fours,sixes,dismissals")
        .eq("format", format)
        .in("batter", chunk)
        .limit(1000)
    )
  );
  for (const res of results) {
    if (!res.error && res.data) out.push(...(res.data as StratMatchupRow[]));
  }
  return out;
}

export async function loadDirectMatchup(
  batter: string,
  bowler: string,
  format: StratFormat
): Promise<StratMatchupRow | null> {
  const sb = getSb();
  const { data, error } = await sb
    .from("cricsheet_matchups")
    .select("batter,bowler,format,runs,balls,dots,fours,sixes,dismissals")
    .eq("format", format)
    .eq("batter", batter)
    .eq("bowler", bowler)
    .limit(1);
  if (error || !data || data.length === 0) return null;
  return data[0] as StratMatchupRow;
}

export async function loadPlayerInningsSingle(
  player: string,
  format: StratFormat
): Promise<StratPlayerInningRow[]> {
  const sb = getSb();
  const { data, error } = await sb
    .from("cricsheet_player_innings")
    .select(
      "id,match_id,league,match_type,match_date,venue,inning_number,player,team,opponent,bat_runs,bat_balls,fours,sixes,bat_dots,dismissal_kind,pp_runs,pp_balls,mid_runs,mid_balls,death_runs,death_balls,bowl_balls,bowl_maidens,bowl_runs,bowl_wickets,bowl_dots,bowl_wides,bowl_noballs"
    )
    .eq("match_type", format)
    .eq("player", player)
    .order("id", { ascending: true })
    .limit(1000);
  if (error || !data) return [];
  return data as StratPlayerInningRow[];
}
