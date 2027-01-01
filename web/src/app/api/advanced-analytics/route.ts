import { NextRequest, NextResponse } from "next/server";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import {
  AdvFormat,
  buildTacticalInsights,
  computeBattingConsistency,
  computeBowlingConsistency,
  computeOppositionSplits,
  computePhasePerformers,
  computePlayerContributions,
  computeTeamTactical,
  ConsistencyConfig,
  defaultConfigForFormat,
  isRegularInning,
  RawAdvMatch,
  RawBowlerOver,
  RawPlayerInning,
} from "@/lib/advancedAnalyticsEngine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

type SupabaseClientType = NonNullable<ReturnType<typeof createBrowserSupabaseClient>>;

const VALID_FORMATS = new Set<AdvFormat>(["T20", "ODI", "TEST"]);

function parseFormat(raw: string | null): AdvFormat {
  const up = (raw || "T20").trim().toUpperCase();
  return VALID_FORMATS.has(up as AdvFormat) ? (up as AdvFormat) : "T20";
}

function parseIntClamped(raw: string | null, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function parseYear(raw: string | null): string | null {
  if (!raw) return null;
  const clean = raw.trim();
  if (clean.toUpperCase() === "ALL") return null;
  return /^\d{4}$/.test(clean) ? clean : null;
}

function safeToken(raw: string | null, maxLen = 80): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().slice(0, maxLen);
  if (!cleaned) return null;
  return cleaned;
}

interface FilterableQuery {
  eq(column: string, value: string): FilterableQuery;
  gte(column: string, value: string | number): FilterableQuery;
  lte(column: string, value: string | number): FilterableQuery;
  order(column: string, opts: { ascending: boolean }): FilterableQuery;
  range(from: number, to: number): PromiseLike<{ data: unknown; error: { message?: string } | null }>;
}

interface HeadCountQuery {
  eq(column: string, value: string): HeadCountQuery;
  gte(column: string, value: string | number): HeadCountQuery;
  lte(column: string, value: string | number): HeadCountQuery;
  then: PromiseLike<{ count: number | null; error: { message?: string } | null }>["then"];
}

/**
 * Robust parallel pagination against Supabase/PostgREST default 1,000-row cap.
 * - Uses deterministic ordering on unique `orderCol`
 * - Deduplicates by `id` key
 * - Validates total fetched rows against exact DB count
 */
async function fetchAllPaginated<T extends Record<string, unknown>>(params: {
  supabase: SupabaseClientType;
  table: string;
  select: string;
  orderCol: string;
  dedupKey: string;
  applyFilters: (q: FilterableQuery) => FilterableQuery;
  pageSize?: number;
  maxRows?: number;
}): Promise<{
  rows: T[];
  expectedCount: number;
  duplicateDropped: number;
  complete: boolean;
}> {
  const pageSize = params.pageSize ?? 1000;
  const maxRows = params.maxRows ?? 25000;

  // Step 1: exact count with same filters (head request — minimal payload)
  const rawCountQ = params.supabase
    .from(params.table)
    .select(params.dedupKey, { count: "exact", head: true }) as unknown as FilterableQuery;
  const { count, error: countErr } = await (params.applyFilters(rawCountQ) as unknown as HeadCountQuery);
  if (countErr || count === null) {
    throw new Error(`Failed counting ${params.table}`);
  }

  const expectedCount = Math.min(count, maxRows);
  if (expectedCount === 0) {
    return { rows: [], expectedCount: 0, duplicateDropped: 0, complete: true };
  }

  // Step 2: parallel page fetch with deterministic unique ordering
  const totalPages = Math.ceil(expectedCount / pageSize);
  const BATCH = 6;
  const rawCollected: T[] = [];

  for (let i = 0; i < totalPages; i += BATCH) {
    const batchPromises: Array<PromiseLike<{ data: unknown; error: { message?: string } | null }>> = [];
    for (let p = i; p < Math.min(i + BATCH, totalPages); p++) {
      const from = p * pageSize;
      const to = from + pageSize - 1;
      const q = params.supabase.from(params.table).select(params.select) as unknown as FilterableQuery;
      batchPromises.push(
        params.applyFilters(q).order(params.orderCol, { ascending: true }).range(from, to)
      );
    }
    const pages = await Promise.all(batchPromises);
    for (const pg of pages) {
      if (pg.error) {
        throw new Error(`Failed reading ${params.table}`);
      }
      if (Array.isArray(pg.data) && pg.data.length > 0) {
        rawCollected.push(...(pg.data as T[]));
      }
    }
  }

  // Step 3: deduplicate strictly by unique key
  const seen = new Set<string>();
  const rows: T[] = [];
  let duplicateDropped = 0;
  for (const r of rawCollected) {
    const k = String(r[params.dedupKey] ?? "");
    if (!k) continue;
    if (seen.has(k)) {
      duplicateDropped += 1;
      continue;
    }
    seen.add(k);
    rows.push(r);
  }

  return {
    rows,
    expectedCount: count,
    duplicateDropped,
    complete: rows.length === count,
  };
}

export async function GET(request: NextRequest) {
  const started = Date.now();
  const sp = request.nextUrl.searchParams;

  const format = parseFormat(sp.get("format"));
  const yearFrom = parseYear(sp.get("yearFrom"));
  const yearTo = parseYear(sp.get("yearTo"));
  if (yearFrom && yearTo && yearFrom > yearTo) {
    return NextResponse.json(
      { error: "yearFrom must be less than or equal to yearTo." },
      { status: 400 }
    );
  }

  const defaults = defaultConfigForFormat(format);
  const cfg: ConsistencyConfig = {
    minBatInnings: parseIntClamped(sp.get("minBatInnings"), defaults.minBatInnings, 2, 40),
    minBatBalls: parseIntClamped(sp.get("minBatBalls"), defaults.minBatBalls, 12, 2000),
    minBowlInnings: parseIntClamped(sp.get("minBowlInnings"), defaults.minBowlInnings, 2, 40),
    minOversBowled: parseIntClamped(sp.get("minOvers"), defaults.minOversBowled, 2, 300),
    batThreshold: parseIntClamped(sp.get("threshold"), defaults.batThreshold, 5, 100),
  };

  const filterTeam = safeToken(sp.get("team"));
  const filterPlayer = safeToken(sp.get("player"));
  const oppPlayer = safeToken(sp.get("oppPlayer"));
  const teamA = safeToken(sp.get("teamA"));
  const teamB = safeToken(sp.get("teamB"));

  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Analytics service is temporarily unavailable." },
      { status: 500 }
    );
  }

  try {
    const startDate = yearFrom ? `${yearFrom}-01-01` : null;
    const endDate = yearTo ? `${yearTo}-12-31` : null;

    // Fetch exact, untruncated datasets in parallel (60k cap covers 25 years of history)
    const [piRes, matchRes, ovRes, styleRes] = await Promise.all([
      fetchAllPaginated<RawPlayerInning & Record<string, unknown>>({
        supabase,
        table: "cricsheet_player_innings",
        select:
          "id,match_id,league,match_type,match_date,venue,inning_number,player,team,opponent,bat_runs,bat_balls,fours,sixes,bat_dots,dismissal_kind,pp_runs,pp_balls,mid_runs,mid_balls,death_runs,death_balls,bowl_balls,bowl_maidens,bowl_runs,bowl_wickets,bowl_dots,bowl_wides,bowl_noballs",
        orderCol: "id",
        dedupKey: "id",
        applyFilters: (q) => {
          let fq = q.eq("match_type", format);
          if (startDate) fq = fq.gte("match_date", startDate);
          if (endDate) fq = fq.lte("match_date", endDate);
          return fq;
        },
        maxRows: 65000,
      }),
      fetchAllPaginated<RawAdvMatch & Record<string, unknown>>({
        supabase,
        table: "cricsheet_matches",
        select:
          "match_id,match_type,match_date,season,venue,team_1,team_2,toss_winner,toss_decision,winner,result_text,overs_limit,innings_summary,phase_pacing",
        orderCol: "match_id",
        dedupKey: "match_id",
        applyFilters: (q) => {
          let fq = q.eq("match_type", format);
          if (startDate) fq = fq.gte("match_date", startDate);
          if (endDate) fq = fq.lte("match_date", endDate);
          return fq;
        },
        maxRows: 5000,
      }),
      format === "TEST"
        ? Promise.resolve({ rows: [] as RawBowlerOver[], expectedCount: 0, duplicateDropped: 0, complete: true })
        : fetchAllPaginated<RawBowlerOver & Record<string, unknown>>({
            supabase,
            table: "cricsheet_bowler_overs",
            select: "id,bowler,format,over_number,balls,runs,wickets,dots,spells",
            orderCol: "id",
            dedupKey: "id",
            applyFilters: (q) => q.eq("format", format).gte("over_number", format === "ODI" ? 41 : 16),
            maxRows: 20000,
          }),
      fetchAllPaginated<{ player: string; bowler_type: string } & Record<string, unknown>>({
        supabase,
        table: "player_bowling_styles",
        select: "player,bowler_type",
        orderCol: "player",
        dedupKey: "player",
        applyFilters: (q) => q,
        maxRows: 5000,
      }),
    ]);

    const rawInningsRows = piRes.rows as RawPlayerInning[];
    // Exclude Super Over rows (LOI inning > 2, Test inning > 4) so career stats stay clean!
    const inningsRows = rawInningsRows.filter(isRegularInning);
    const superOverRowsExcluded = rawInningsRows.length - inningsRows.length;
    const matches = matchRes.rows as RawAdvMatch[];
    const bowlerOvers = ovRes.rows as RawBowlerOver[];

    const styleMap = new Map<string, "pace" | "spin">();
    for (const s of styleRes.rows) {
      if (s.bowler_type === "pace" || s.bowler_type === "spin") {
        styleMap.set(s.player, s.bowler_type);
      }
    }

    // Coverage metadata
    const dates = matches
      .map((m) => m.match_date)
      .filter((d): d is string => Boolean(d))
      .sort();
    const yearsSet = new Set(dates.map((d) => d.slice(0, 4)));
    const allPlayersSet = new Set(inningsRows.map((r) => r.player));
    const allTeamsSet = new Set<string>();
    for (const m of matches) {
      if (m.team_1) allTeamsSet.add(m.team_1);
      if (m.team_2) allTeamsSet.add(m.team_2);
    }

    const periodLabel =
      dates.length > 0 ? `${dates[0].slice(0, 4)}–${dates[dates.length - 1].slice(0, 4)}` : "N/A";

    // Filter rows only for player/team focus displays (keep full team-inning totals for Contribution!)
    const scopedInnings = inningsRows.filter((r) => {
      if (filterTeam && r.team !== filterTeam) return false;
      if (filterPlayer && !r.player.toLowerCase().includes(filterPlayer.toLowerCase())) return false;
      return true;
    });

    const scopedBowlerOvers = filterPlayer
      ? bowlerOvers.filter((o) => o.bowler.toLowerCase().includes(filterPlayer.toLowerCase()))
      : bowlerOvers;

    const battingConsistencyAll = computeBattingConsistency(scopedInnings, format, cfg);
    const bowlingConsistencyAll = computeBowlingConsistency(scopedInnings, styleMap, format, cfg);
    const phases = computePhasePerformers(
      scopedInnings,
      scopedBowlerOvers,
      format,
      Math.max(24, Math.min(cfg.minBatBalls, 60))
    );
    const teamsAll = computeTeamTactical(matches, 2);
    // Contribution uses full `inningsRows` so teammate-relative SR/Econ & share % stay exact
    const contributionsRaw = computePlayerContributions(inningsRows, format, cfg);
    const contributions = contributionsRaw.filter((c) => {
      if (filterTeam && c.team !== filterTeam) return false;
      if (filterPlayer && !c.player.toLowerCase().includes(filterPlayer.toLowerCase())) return false;
      return true;
    });

    // Opposition Intelligence (defaults to top active player in format if none selected)
    const availablePlayers = Array.from(allPlayersSet).sort((a, b) => a.localeCompare(b));
    const availableTeams = Array.from(allTeamsSet).sort((a, b) => a.localeCompare(b));
    const selectedOppPlayer =
      oppPlayer && allPlayersSet.has(oppPlayer)
        ? oppPlayer
        : battingConsistencyAll[0]?.player || availablePlayers[0] || "";
    const oppositionSplits = selectedOppPlayer
      ? computeOppositionSplits(inningsRows, selectedOppPlayer)
      : [];

    // Default team comparison pair
    const cmpA = teamA && teamsAll.some((t) => t.team === teamA) ? teamA : teamsAll[0]?.team || "";
    const cmpB =
      teamB && teamsAll.some((t) => t.team === teamB) && teamB !== cmpA
        ? teamB
        : teamsAll.find((t) => t.team !== cmpA)?.team || "";

    const insights = buildTacticalInsights({
      format,
      period: periodLabel,
      battingConsistency: battingConsistencyAll,
      bowlingConsistency: bowlingConsistencyAll,
      teams: teamsAll,
      phases,
    });

    const styleClassifiedInFormat = Array.from(allPlayersSet).filter((p) => styleMap.has(p)).length;

    return NextResponse.json({
      format,
      period: periodLabel,
      config: cfg,
      filters: {
        yearFrom,
        yearTo,
        team: filterTeam,
        player: filterPlayer,
        oppPlayer: selectedOppPlayer,
        teamA: cmpA,
        teamB: cmpB,
      },
      coverage: {
        indexedMatches: matches.length,
        playerInningsRows: inningsRows.length,
        superOverRowsExcluded,
        playersAnalysed: allPlayersSet.size,
        teamsAnalysed: allTeamsSet.size,
        availableFormats: ["T20", "ODI", "TEST"] as AdvFormat[],
        availableYears: Array.from(yearsSet).sort((a, b) => b.localeCompare(a)),
        dateFrom: dates[0] ?? null,
        dateTo: dates[dates.length - 1] ?? null,
        styleClassifiedCount: styleClassifiedInFormat,
        styleUnknownCount: Math.max(0, allPlayersSet.size - styleClassifiedInFormat),
        shortenedMatchesCount: matches.filter((m) => {
          if (format === "TEST") return false;
          const std = format === "ODI" ? 50 : 20;
          return Number.isFinite(Number(m.overs_limit)) && Number(m.overs_limit) > 0 && Number(m.overs_limit) < std;
        }).length,
      },
      pagination: {
        playerInnings: {
          expected: piRes.expectedCount,
          fetched: piRes.rows.length,
          complete: piRes.complete,
          duplicateDropped: piRes.duplicateDropped,
        },
        matches: {
          expected: matchRes.expectedCount,
          fetched: matchRes.rows.length,
          complete: matchRes.complete,
          duplicateDropped: matchRes.duplicateDropped,
        },
        bowlerOvers: {
          expected: ovRes.expectedCount,
          fetched: ovRes.rows.length,
          complete: ovRes.complete,
          duplicateDropped: ovRes.duplicateDropped,
        },
      },
      overview: {
        topConsistentBatters: battingConsistencyAll.slice(0, 8),
        topConsistentBowlers: bowlingConsistencyAll.slice(0, 8),
        powerplayBatters: phases.powerplayBatters,
        middleBatters: phases.middleBatters,
        deathBatters: phases.deathBatters,
        deathBowlers: phases.deathBowlers,
      },
      consistency: {
        batting: battingConsistencyAll.slice(0, 80),
        bowling: bowlingConsistencyAll.slice(0, 80),
        battingTotalEligible: battingConsistencyAll.length,
        bowlingTotalEligible: bowlingConsistencyAll.length,
      },
      opposition: {
        player: selectedOppPlayer,
        splits: oppositionSplits,
      },
      teams: {
        list: teamsAll,
        comparison: {
          teamA: teamsAll.find((t) => t.team === cmpA) || null,
          teamB: teamsAll.find((t) => t.team === cmpB) || null,
        },
      },
      contributions: {
        allRounders: contributions.filter((c) => c.combinedScore !== null).slice(0, 40),
        topBatters: [...contributions]
          .filter((c) => c.batImpactScore !== null)
          .sort((a, b) => (b.batImpactScore ?? 0) - (a.batImpactScore ?? 0))
          .slice(0, 40),
        topBowlers: [...contributions]
          .filter((c) => c.bowlImpactScore !== null)
          .sort((a, b) => (b.bowlImpactScore ?? 0) - (a.bowlImpactScore ?? 0))
          .slice(0, 40),
      },
      insights,
      options: {
        players: availablePlayers,
        teams: availableTeams,
      },
      limitations: [
        "Consistency Index measures repeatability and dispersion — it is not a direct ranking of overall player quality.",
        "Individual bowler boundaries conceded and per-inning bowling phase splits are not stored in indexed spell records; team phase-wise bowling uses exact opponent phase pacing totals.",
        "Death-over bowler economy rankings reflect complete aggregated overs across the selected format (not filtered by year or team).",
        "Player bowling-style classifications cover Pace vs Spin only; unclassified bowlers remain explicitly labeled Unknown.",
        "Combined all-round contribution score is a balanced 50/50 format-normalized heuristic and does not represent an official cricket value rating.",
      ],
      durationMs: Date.now() - started,
    });
  } catch (err) {
    console.error("[Advanced Analytics API]", err);
    return NextResponse.json(
      { error: "Unable to compute advanced analytics right now. Please try again." },
      { status: 500 }
    );
  }
}
