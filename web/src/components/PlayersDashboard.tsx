"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { LEAGUE_LABELS, PlayerInningRow } from "@/lib/analysis";
import { AppNavbar } from "./AppNavbar";

interface AggregatedPlayer {
  player: string;
  team: string;
  leagues: string[];
  matches: number;
  batInnings: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  dots: number;
  highScore: number;
  sr: number;
  ppSr: number | null;
  midSr: number | null;
  deathSr: number | null;
  bowlBalls: number;
  bowlOvers: string;
  bowlRuns: number;
  bowlWkts: number;
  bowlDots: number;
  bowlMaidens: number;
  economy: number | null;
  dotPct: number | null;
}

interface ScoutingReport {
  role: string;
  strengths: string[];
  weaknesses: string[];
  topVenue: string | null;
  commonDismissal: string | null;
  bestBowling: string | null;
  ppSr: number | null;
  midSr: number | null;
  deathSr: number | null;
  boundaryPct: number | null;
  dotPct: number | null;
  economy: number | null;
}

function buildScoutingReport(rows: PlayerInningRow[]): ScoutingReport {
  let batRuns = 0;
  let batBalls = 0;
  let batDots = 0;
  let fours = 0;
  let sixes = 0;
  let ppRuns = 0;
  let ppBalls = 0;
  let midRuns = 0;
  let midBalls = 0;
  let deathRuns = 0;
  let deathBalls = 0;
  let batInns = 0;

  let bowlBalls = 0;
  let bowlRuns = 0;
  let bowlWkts = 0;
  let bowlDots = 0;
  let bowlWides = 0;
  let bowlNoballs = 0;
  let bestW = -1;
  let bestR = 9999;

  const dismissals = new Map<string, number>();
  const venueRuns = new Map<string, { runs: number; inns: number }>();

  for (const r of rows) {
    if ((r.bat_balls || 0) > 0 || (r.bat_runs || 0) > 0) {
      batInns += 1;
      batRuns += r.bat_runs || 0;
      batBalls += r.bat_balls || 0;
      batDots += r.bat_dots || 0;
      fours += r.fours || 0;
      sixes += r.sixes || 0;
      ppRuns += r.pp_runs || 0;
      ppBalls += r.pp_balls || 0;
      midRuns += r.mid_runs || 0;
      midBalls += r.mid_balls || 0;
      deathRuns += r.death_runs || 0;
      deathBalls += r.death_balls || 0;

      if (r.dismissal_kind) {
        dismissals.set(r.dismissal_kind, (dismissals.get(r.dismissal_kind) || 0) + 1);
      }
      if (r.venue) {
        const v = venueRuns.get(r.venue) || { runs: 0, inns: 0 };
        v.runs += r.bat_runs || 0;
        v.inns += 1;
        venueRuns.set(r.venue, v);
      }
    }

    if ((r.bowl_balls || 0) > 0) {
      bowlBalls += r.bowl_balls || 0;
      bowlRuns += r.bowl_runs || 0;
      bowlWkts += r.bowl_wickets || 0;
      bowlDots += r.bowl_dots || 0;
      bowlWides += r.bowl_wides || 0;
      bowlNoballs += r.bowl_noballs || 0;
      if (
        (r.bowl_wickets || 0) > bestW ||
        ((r.bowl_wickets || 0) === bestW && (r.bowl_runs || 0) < bestR)
      ) {
        bestW = r.bowl_wickets || 0;
        bestR = r.bowl_runs || 0;
      }
    }
  }

  const role =
    batBalls >= 12 && bowlBalls >= 18
      ? "All-rounder"
      : bowlBalls > batBalls
        ? "Bowler"
        : "Batter";

  const strengths: string[] = [];
  const weaknesses: string[] = [];

  const sr = (r: number, b: number) => (b > 0 ? Number(((r / b) * 100).toFixed(1)) : null);
  const ppSr = sr(ppRuns, ppBalls);
  const midSr = sr(midRuns, midBalls);
  const deathSr = sr(deathRuns, deathBalls);
  const boundaryPct =
    batBalls > 0 ? Number((((fours + sixes) / batBalls) * 100).toFixed(1)) : null;
  const batDotPct = batBalls > 0 ? Number(((batDots / batBalls) * 100).toFixed(1)) : null;
  const economy =
    bowlBalls > 0 ? Number((bowlRuns / (bowlBalls / 6)).toFixed(2)) : null;
  const dotPct =
    bowlBalls > 0 ? Number(((bowlDots / bowlBalls) * 100).toFixed(1)) : null;

  // Batting analysis
  if (batBalls >= 10) {
    if (ppSr !== null && ppSr >= 135) {
      strengths.push(`Fast Powerplay starter (${ppSr} SR across ${ppBalls} balls)`);
    } else if (ppSr !== null && ppBalls >= 12 && ppSr < 95) {
      weaknesses.push(`Slow Powerplay start (${ppSr} SR across ${ppBalls} balls)`);
    }

    if (midSr !== null && midSr >= 130) {
      strengths.push(`Controls middle overs well (${midSr} SR)`);
    } else if (midSr !== null && midBalls >= 18 && midSr < 95) {
      weaknesses.push(`Middle-overs scoring dip (${midSr} SR)`);
    }

    if (deathSr !== null && deathSr >= 155) {
      strengths.push(`Explosive Death finisher (${deathSr} SR in late overs)`);
    } else if (deathSr !== null && deathBalls >= 10 && deathSr < 115) {
      weaknesses.push(`Struggles to accelerate at the death (${deathSr} SR)`);
    }

    if (boundaryPct !== null && boundaryPct >= 18) {
      strengths.push(`High boundary hitter (${boundaryPct}% of balls go for 4 or 6)`);
    }
    if (batDotPct !== null && batDotPct >= 48) {
      weaknesses.push(`High dot-ball pressure (${batDotPct}% dots faced)`);
    }
    if (batInns >= 2) {
      const avg = (batRuns / batInns).toFixed(1);
      if (batRuns / batInns >= 32) {
        strengths.push(`Strong consistency (${avg} runs/innings across ${batInns} inns)`);
      }
    }
  }

  // Bowling analysis
  if (bowlBalls >= 12) {
    if (economy !== null && economy <= 6.8) {
      strengths.push(`Elite run containment (${economy} economy)`);
    } else if (economy !== null && economy >= 9.0) {
      weaknesses.push(`Expensive spell rate (${economy} economy)`);
    }

    if (dotPct !== null && dotPct >= 42) {
      strengths.push(`Builds dot-ball pressure (${dotPct}% dot deliveries)`);
    } else if (dotPct !== null && dotPct < 26) {
      weaknesses.push(`Low dot-ball control (${dotPct}% dots bowled)`);
    }

    if (bowlWkts > 0) {
      const bpw = (bowlBalls / bowlWkts).toFixed(1);
      if (bowlBalls / bowlWkts <= 16) {
        strengths.push(`Lethal wicket-taker (${bowlWkts} wkts, 1 every ${bpw} balls)`);
      }
    } else if (bowlBalls >= 24) {
      weaknesses.push(`Wicketless across ${Math.floor(bowlBalls / 6)}.${bowlBalls % 6} overs`);
    }

    const extras = bowlWides + bowlNoballs;
    if (extras >= 5 && extras / (bowlBalls / 6) >= 0.7) {
      weaknesses.push(`Extras concern (${bowlWides} wides, ${bowlNoballs} no-balls)`);
    }
  }

  const commonDismissalEntry = Array.from(dismissals.entries()).sort((a, b) => b[1] - a[1])[0];
  const commonDismissal = commonDismissalEntry
    ? `${commonDismissalEntry[0]} (${commonDismissalEntry[1]}×)`
    : null;
  if (commonDismissalEntry && commonDismissalEntry[1] >= 2) {
    weaknesses.push(`Recurring dismissal pattern: ${commonDismissalEntry[0]} (${commonDismissalEntry[1]} times)`);
  }

  const topVenueEntry = Array.from(venueRuns.entries()).sort(
    (a, b) => b[1].runs - a[1].runs
  )[0];
  const topVenue = topVenueEntry
    ? `${topVenueEntry[0]} (${topVenueEntry[1].runs} runs)`
    : null;

  if (strengths.length === 0) {
    strengths.push("Steady contributor — import more historical matches for deeper phase splits");
  }
  if (weaknesses.length === 0) {
    weaknesses.push("No major statistical red flags in the current sample");
  }

  return {
    role,
    strengths,
    weaknesses,
    topVenue,
    commonDismissal,
    bestBowling: bestW >= 0 ? `${bestW}/${bestR}` : null,
    ppSr,
    midSr,
    deathSr,
    boundaryPct,
    dotPct,
    economy,
  };
}

interface PlayersDashboardProps {
  availableLeagues: string[];
  initialPlayers: AggregatedPlayer[];
  initialTotalRows: number;
  initialTotalPlayers: number;
  initialError?: string | null;
}

export function PlayersDashboard({
  availableLeagues,
  initialPlayers,
  initialTotalRows,
  initialTotalPlayers,
  initialError,
}: PlayersDashboardProps) {
  const [league, setLeague] = useState<string>("all");
  const [mode, setMode] = useState<"batting" | "bowling">("batting");
  const [query, setQuery] = useState<string>("");
  const [hydrated, setHydrated] = useState(false);
  const [splitView, setSplitView] = useState<"team" | "tournament">("team");
  const [players, setPlayers] = useState<AggregatedPlayer[]>(initialPlayers);
  const [totalRows, setTotalRows] = useState<number>(initialTotalRows);
  const [totalPlayers, setTotalPlayers] = useState<number>(initialTotalPlayers);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);

  const [detailName, setDetailName] = useState<string | null>(null);
  const [detailRows, setDetailRows] = useState<PlayerInningRow[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  // Restore filters from URL params first, falling back to localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const urlLeague = params.get("league");
    const urlMode = params.get("mode");
    const urlQ = params.get("q");

    if (urlLeague || urlMode || urlQ !== null) {
      if (urlLeague) setLeague(urlLeague);
      if (urlMode === "batting" || urlMode === "bowling") setMode(urlMode);
      if (urlQ !== null) setQuery(urlQ);
    } else {
      try {
        const saved = JSON.parse(localStorage.getItem("crease-players-state") || "{}");
        if (typeof saved.league === "string") setLeague(saved.league);
        if (saved.mode === "batting" || saved.mode === "bowling") setMode(saved.mode);
        if (typeof saved.q === "string") setQuery(saved.q);
      } catch {
        // Ignore malformed localStorage
      }
    }
    setHydrated(true);
  }, []);

  // Persist filters to URL query params + localStorage whenever they change
  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    const params = new URLSearchParams();
    if (league && league !== "all") params.set("league", league);
    if (mode !== "batting") params.set("mode", mode);
    if (query.trim()) params.set("q", query.trim());
    const qs = params.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    window.history.replaceState(null, "", nextUrl);
    try {
      localStorage.setItem(
        "crease-players-state",
        JSON.stringify({ league, mode, q: query })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [hydrated, league, mode, query]);

  const fetchPlayers = useCallback(
    async (nextLeague: string, nextMode: "batting" | "bowling", nextQ: string) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          league: nextLeague,
          mode: nextMode,
          q: nextQ.trim(),
        });
        const res = await fetch(`/api/players?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || "Unable to fetch player statistics");
        } else {
          setPlayers(json.players || []);
          setTotalRows(json.totalRowsScanned || 0);
          setTotalPlayers(json.totalPlayers || 0);
          setError(null);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Network error");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!hydrated) return;
    const timer = setTimeout(() => {
      void fetchPlayers(league, mode, query);
    }, 260);
    return () => clearTimeout(timer);
  }, [hydrated, league, mode, query, fetchPlayers]);

  const groupedSplits = useMemo(() => {
    const build = (by: "team" | "league") => {
      const map = new Map<
        string,
        {
          label: string;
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
      for (const r of detailRows) {
        const label =
          by === "team"
            ? r.team || "Unknown"
            : LEAGUE_LABELS[r.league] || r.league.toUpperCase();
        const fmt = (r.match_type || "T20").toUpperCase();
        const key = by === "team" ? `${label}|${fmt}` : label;
        const cur = map.get(key) || {
          label,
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
        map.set(key, cur);
      }
      return Array.from(map.values())
        .map((g) => ({
          label: g.label,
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
    return {
      byTeam: build("team"),
      byTournament: build("league"),
    };
  }, [detailRows]);

  const openPlayerModal = async (name: string) => {
    setDetailName(name);
    setDetailRows([]);
    setDetailLoading(true);
    try {
      const params = new URLSearchParams({ player: name, league });
      const res = await fetch(`/api/players?${params.toString()}`);
      const json = await res.json();
      setDetailRows((json.rows as PlayerInningRow[]) || []);
    } finally {
      setDetailLoading(false);
    }
  };

  const report = useMemo(
    () => (detailRows.length > 0 ? buildScoutingReport(detailRows) : null),
    [detailRows]
  );

  return (
    <>
      <AppNavbar />
      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:px-8">
        {/* Compact Title & League Filter Bar */}
        <header className="mb-5 flex flex-col gap-3 rounded-2xl border border-white/75 bg-white/80 p-4 shadow-sm backdrop-blur-xl dark:border-[#222732] dark:bg-[#161920]/85">
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-[#161920] dark:text-white">
              Player Stats &amp; Scouting Hub
            </h1>
            <p className="text-xs text-[#57534E] dark:text-[#D6CBB8]">
              Full-database player search, phase strike rates &amp; strengths/weaknesses analysis.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["all", ...availableLeagues].map((lg) => {
              const active = league === lg;
              return (
                <button
                  key={lg}
                  type="button"
                  onClick={() => setLeague(lg)}
                  className={`key-pill rounded-full px-3 py-1 text-[11px] font-semibold ${
                    active
                      ? "border glow-active border-[#B45309] bg-[#B45309]/14 text-[#B45309] dark:border-[#F59E0B]/60 dark:bg-[#F59E0B]/18 dark:text-[#F59E0B]"
                      : "border border-white/75 bg-white/82 text-slate-700 dark:border-[#222732] dark:bg-[#161920] dark:text-[#D6CBB8]"
                  }`}
                >
                  {LEAGUE_LABELS[lg] || lg.toUpperCase()}
                </button>
              );
            })}
          </div>
        </header>

      {error && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-[#0F766E]/35 bg-[#0F766E]/10 p-4 text-sm text-[#8a5a12] dark:border-[#fbbf24]/35 dark:bg-[#fbbf24]/10 dark:text-[#fbbf24]">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#0F766E] dark:text-[#fbbf24]" />
          <div>
            <p className="font-semibold">Unable to load player stats</p>
            <p className="mt-1 text-xs opacity-90">{error}</p>
          </div>
        </div>
      )}

      {/* Search + Mode Card */}
      <div className="rounded-3xl border border-white/80 bg-white/86 p-5 shadow-sm backdrop-blur-xl dark:border-[#222732] dark:bg-[#161920]/82">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative max-w-md flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#B45309] dark:text-[#F59E0B]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search any player or team across all matches..."
              className="w-full rounded-full border border-[#DFD6C7] bg-white py-2.5 pl-10 pr-9 text-xs font-medium text-[#161920] outline-none focus:border-[#B45309] dark:border-[#222732] dark:bg-[#161920] dark:text-white"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#78716C] hover:text-[#B45309]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#78716C] dark:text-[#D6CBB8]">
              {loading && <RefreshCw className="h-3 w-3 animate-spin text-[#B45309]" />}
              {totalPlayers.toLocaleString()} players • {totalRows.toLocaleString()} records
            </span>
            {(["batting", "bowling"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`key-pill rounded-full px-4 py-1.5 text-xs font-semibold capitalize ${
                  mode === m
                    ? "key-pill-active bg-gradient-to-b from-[#B45309] to-[#F59E0B] text-white dark:from-amber-500 dark:to-amber-600 dark:text-[#0F1115]"
                    : "border border-[#DFD6C7] bg-[#FAF8F4] text-[#B45309] dark:border-[#222732] dark:bg-[#161920] dark:text-[#FFFDF9]"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <p className="mb-3 flex items-center gap-1.5 text-[11px] text-[#B45309]/80 dark:text-[#F59E0B]/80">
          <Sparkles className="h-3.5 w-3.5" />
          Search by player or team, then click any match to open their full scouting breakdown.
        </p>

        <div className="overflow-x-auto">
          {!query.trim() ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#DFD6C7] bg-[#FAF8F4]/60 px-6 py-14 text-center dark:border-white/10 dark:bg-[#0F1115]/40">
              <Search className="mb-3 h-7 w-7 text-[#B45309] dark:text-[#F59E0B]" />
              <p className="text-sm font-semibold text-[#161920] dark:text-amber-50">
                Search any player to inspect their full profile
              </p>
              <p className="mt-1 max-w-md text-xs text-[#78716C] dark:text-[#D6CBB8]">
                Enter a surname or team above (e.g. Kohli, Bumrah, Sharma, Starc) to view phase rates, strengths &amp; watchouts, and match history.
              </p>
            </div>
          ) : players.length === 0 ? (
            <p className="py-12 text-center text-xs text-[#78716C] dark:text-[#D6CBB8]">
              {loading
                ? "Searching player records..."
                : "No players matched your search."}
            </p>
          ) : mode === "batting" ? (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#DFD6C7] text-[10.5px] uppercase tracking-wider text-slate-500 dark:border-[#222732] dark:text-[#D6CBB8]">
                <tr>
                  <th className="px-3 py-2">Player</th>
                  <th className="px-2 py-2 text-right">Mat</th>
                  <th className="px-2 py-2 text-right">Runs</th>
                  <th className="px-2 py-2 text-right">HS</th>
                  <th className="px-2 py-2 text-right">SR</th>
                  <th className="px-2 py-2 text-right">4s/6s</th>
                  <th className="px-2 py-2 text-right">PP SR</th>
                  <th className="px-2 py-2 text-right">Mid SR</th>
                  <th className="px-3 py-2 text-right">Death SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3EFE7] dark:divide-white/[0.06]">
                {players.map((p) => (
                  <tr
                    key={p.player}
                    onClick={() => void openPlayerModal(p.player)}
                    className="cursor-pointer transition hover:bg-[#FAF8F4] dark:hover:bg-[#F3EFE7]0/10"
                  >
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-[#161920] dark:text-white">
                        {p.player}
                      </p>
                      <p className="text-[10.5px] text-[#78716C] dark:text-[#D6CBB8]/60">
                        {p.team} •{" "}
                        {p.leagues.map((l) => LEAGUE_LABELS[l] || l.toUpperCase()).join(", ")}
                      </p>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-[#FFFDF9]">
                      {p.matches}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-bold text-[#161920] tabular-nums dark:text-[#F59E0B]">
                      {p.runs}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-[#FFFDF9]">
                      {p.highScore}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-700 tabular-nums dark:text-[#FFFDF9]">
                      {p.sr}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-[#FFFDF9]">
                      {p.fours}/{p.sixes}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[#B45309] tabular-nums dark:text-[#F59E0B]">
                      {p.ppSr ?? "—"}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-[#FFFDF9]">
                      {p.midSr ?? "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-[#ea580c] tabular-nums dark:text-[#F59E0B]">
                      {p.deathSr ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#DFD6C7] text-[10.5px] uppercase tracking-wider text-slate-500 dark:border-[#222732] dark:text-[#D6CBB8]">
                <tr>
                  <th className="px-3 py-2">Bowler</th>
                  <th className="px-2 py-2 text-right">Mat</th>
                  <th className="px-2 py-2 text-right">Overs</th>
                  <th className="px-2 py-2 text-right">Runs</th>
                  <th className="px-2 py-2 text-right">Wkts</th>
                  <th className="px-2 py-2 text-right">Econ</th>
                  <th className="px-2 py-2 text-right">Dot %</th>
                  <th className="px-3 py-2 text-right">Maidens</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3EFE7] dark:divide-white/[0.06]">
                {players.map((p) => (
                  <tr
                    key={p.player}
                    onClick={() => void openPlayerModal(p.player)}
                    className="cursor-pointer transition hover:bg-[#FAF8F4] dark:hover:bg-[#F3EFE7]0/10"
                  >
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-[#161920] dark:text-white">
                        {p.player}
                      </p>
                      <p className="text-[10.5px] text-[#78716C] dark:text-[#D6CBB8]/60">
                        {p.team} •{" "}
                        {p.leagues.map((l) => LEAGUE_LABELS[l] || l.toUpperCase()).join(", ")}
                      </p>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-[#FFFDF9]">
                      {p.matches}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-[#FFFDF9]">
                      {p.bowlOvers}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-[#FFFDF9]">
                      {p.bowlRuns}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-bold text-[#B45309] tabular-nums dark:text-[#F59E0B]">
                      {p.bowlWkts}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-700 tabular-nums dark:text-[#FFFDF9]">
                      {p.economy ?? "—"}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[#ea580c] tabular-nums dark:text-[#F59E0B]">
                      {p.dotPct !== null ? `${p.dotPct}%` : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-[#FFFDF9]">
                      {p.bowlMaidens}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Player Scouting Report + Match-by-Match Form Modal */}
      {detailName && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1115]/60 p-4 backdrop-blur-sm dark:bg-black/75"
          onClick={() => setDetailName(null)}
        >
          <div
            className="relative flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#DFD6C7] bg-white shadow-2xl dark:border-[#222732] dark:bg-[#161920]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-[#B45309] via-[#F59E0B] to-[#0F766E]" />
            <div className="relative border-b border-[#DFD6C7] px-6 py-4 dark:border-[#222732]">
              <button
                type="button"
                onClick={() => setDetailName(null)}
                className="absolute right-4 top-4 rounded-full border border-[#DFD6C7] bg-[#F3EFE7] p-1.5 text-[#B45309] dark:border-[#222732] dark:bg-[#161920] dark:text-[#D6CBB8]"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B45309] dark:text-[#F59E0B]">
                  Scouting Report
                </p>
                {report && (
                  <span className="rounded-full border border-[#DFD6C7] bg-[#F3EFE7] px-2 py-0.5 text-[10px] font-bold text-[#B45309] dark:border-[#F59E0B]/35 dark:bg-[#F59E0B]/15 dark:text-[#F59E0B]">
                    {report.role}
                  </span>
                )}
              </div>
              <h2 className="mt-0.5 text-xl font-bold text-[#161920] dark:text-white">
                {detailName}
              </h2>
            </div>

            <div className="overflow-y-auto px-6 py-5 space-y-5">
              {detailLoading ? (
                <p className="py-10 text-center text-xs text-[#78716C] dark:text-[#D6CBB8]">
                  Analyzing career records...
                </p>
              ) : (
                <>
                  {report && (
                    <>
                      {/* Quick Snapshot Pills */}
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 text-center text-xs">
                        {report.ppSr !== null && (
                          <div className="rounded-2xl bg-[#F3EFE7]/80 p-2.5 dark:bg-[#161920]">
                            <p className="text-[10px] text-[#78716C] dark:text-[#D6CBB8]">
                              Powerplay SR
                            </p>
                            <p className="font-mono text-sm font-bold text-[#161920] dark:text-white">
                              {report.ppSr}
                            </p>
                          </div>
                        )}
                        {report.deathSr !== null && (
                          <div className="rounded-2xl bg-[#B45309]/8 p-2.5 dark:bg-[#B45309]/12">
                            <p className="text-[10px] text-[#0F766E] dark:text-[#fbbf24]">
                              Death SR
                            </p>
                            <p className="font-mono text-sm font-bold text-[#B45309] dark:text-[#F59E0B]">
                              {report.deathSr}
                            </p>
                          </div>
                        )}
                        {report.bestBowling && (
                          <div className="rounded-2xl bg-[#F3EFE7]/80 p-2.5 dark:bg-[#161920]">
                            <p className="text-[10px] text-[#78716C] dark:text-[#D6CBB8]">
                              Best Bowling
                            </p>
                            <p className="font-mono text-sm font-bold text-[#161920] dark:text-[#F59E0B]">
                              {report.bestBowling}
                            </p>
                          </div>
                        )}
                        {report.topVenue && (
                          <div className="col-span-2 rounded-2xl border border-[#DFD6C7] bg-white px-3 py-2 text-left sm:col-span-3 dark:border-[#222732] dark:bg-[#161920]">
                            <span className="text-[10px] font-semibold uppercase text-[#78716C]">
                              Top Venue:
                            </span>{" "}
                            <span className="font-semibold text-[#161920] dark:text-white">
                              {report.topVenue}
                            </span>
                            {report.commonDismissal && (
                              <span className="ml-3 text-[10.5px] text-[#78716C] dark:text-[#D6CBB8]">
                                • Common dismissal: {report.commonDismissal}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Strengths & Weaknesses */}
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="rounded-2xl border border-[#DFD6C7] bg-[#F3EFE7]/80 p-4 dark:border-[#F59E0B]/25 dark:bg-[#161920]">
                          <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#B45309] dark:text-[#D6CBB8]">
                            <TrendingUp className="h-3.5 w-3.5 text-[#B45309] dark:text-[#F59E0B]" />
                            Strengths (Positives)
                          </h3>
                          <ul className="space-y-1.5 text-xs font-medium text-[#161920] dark:text-[#FFFDF9]">
                            {report.strengths.map((s) => (
                              <li key={s}>• {s}</li>
                            ))}
                          </ul>
                        </div>

                        <div className="rounded-2xl border border-[#B45309]/25 bg-[#B45309]/8 p-4 dark:border-[#0F766E]/30 dark:bg-[#B45309]/12">
                          <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0F766E] dark:text-[#fbbf24]">
                            <TrendingDown className="h-3.5 w-3.5 text-[#0F766E] dark:text-[#fbbf24]" />
                            Weaknesses (Watchouts)
                          </h3>
                          <ul className="space-y-1.5 text-xs font-medium text-[#161920] dark:text-[#F59E0B]">
                            {report.weaknesses.map((w) => (
                              <li key={w}>• {w}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </>
                  )}

                  {/* Multi-Format Adaptability Splits (By Team | By Tournament) */}
                  {detailRows.length > 0 && (
                    <div className="rounded-2xl border border-[#DFD6C7] bg-[#F3EFE7]/55 p-4 dark:border-[#222732] dark:bg-[#161920]">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#78716C] dark:text-[#D6CBB8]">
                          Multi-Format Adaptability Splits
                        </h3>
                        <div className="inline-flex rounded-lg border border-[#DFD6C7] bg-white p-0.5 dark:border-white/10 dark:bg-[#0F1115]">
                          {(["team", "tournament"] as const).map((k) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => setSplitView(k)}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold capitalize transition ${
                                splitView === k
                                  ? "bg-[#B45309] text-white dark:bg-[#F59E0B] dark:text-[#0F1115]"
                                  : "text-[#78716C] hover:text-[#161920] dark:text-[#D6CBB8]"
                              }`}
                            >
                              By {k}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[11.5px]">
                          <thead className="border-b border-[#DFD6C7] font-mono text-[9.5px] uppercase tracking-wider text-[#78716C] dark:border-white/10 dark:text-[#D6CBB8]">
                            <tr>
                              <th className="py-1.5 pr-3">{splitView === "team" ? "Team" : "Tournament"}</th>
                              <th className="px-2 py-1.5">Format</th>
                              <th className="px-2 py-1.5 text-right">Mat</th>
                              <th className="px-2 py-1.5 text-right">Runs</th>
                              <th className="px-2 py-1.5 text-right">SR</th>
                              <th className="px-2 py-1.5 text-right">4s/6s</th>
                              <th className="py-1.5 pl-2 text-right">Wkts (Econ)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#DFD6C7]/60 dark:divide-white/[0.06]">
                            {(splitView === "team" ? groupedSplits.byTeam : groupedSplits.byTournament).map((g) => (
                              <tr key={`${g.label}-${g.format}`}>
                                <td className="py-2 pr-3 font-semibold text-[#161920] dark:text-white">
                                  {g.label}
                                </td>
                                <td className="px-2 py-2">
                                  <span className="rounded bg-[#B45309]/12 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#B45309] dark:text-[#F59E0B]">
                                    {g.format}
                                  </span>
                                </td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">{g.matches}</td>
                                <td className="px-2 py-2 text-right font-mono font-semibold tabular-nums">{g.runs}</td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">{g.sr ?? "—"}</td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">{g.fours}/{g.sixes}</td>
                                <td className="py-2 pl-2 text-right font-mono tabular-nums">
                                  {g.bowlBalls > 0 ? `${g.wickets} (${g.economy ?? "—"})` : "—"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Match-by-Match Form Log */}
                  <div>
                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#78716C] dark:text-[#D6CBB8]">
                      Recent Match Log ({detailRows.length})
                    </h3>
                    {detailRows.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[#78716C] dark:text-[#D6CBB8]">
                        No individual innings records found.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {detailRows.map((r) => (
                          <div
                            key={r.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DFD6C7] bg-[#F3EFE7]/45 px-4 py-2.5 text-xs dark:border-[#222732] dark:bg-[#161920]"
                          >
                            <div>
                              <p className="font-semibold text-[#161920] dark:text-white">
                                vs {r.opponent}{" "}
                                <span className="font-normal text-[#78716C] dark:text-[#D6CBB8]/65">
                                  • {LEAGUE_LABELS[r.league] || r.league.toUpperCase()}
                                </span>
                              </p>
                              <p className="text-[10.5px] text-[#78716C] dark:text-[#D6CBB8]/65">
                                {r.match_date || "Date N/A"} • {r.venue || "Venue N/A"}
                              </p>
                            </div>
                            <div className="text-right font-mono tabular-nums">
                              {(r.bat_balls > 0 || r.bat_runs > 0) && (
                                <p className="font-bold text-[#161920] dark:text-[#F59E0B]">
                                  Bat: {r.bat_runs} ({r.bat_balls})
                                  {r.dismissal_kind ? "" : "*"}
                                </p>
                              )}
                              {r.bowl_balls > 0 && (
                                <p className="text-[#B45309] dark:text-[#F59E0B]">
                                  Bowl: {r.bowl_wickets}/{r.bowl_runs} (
                                  {Math.floor(r.bowl_balls / 6)}.{r.bowl_balls % 6})
                                </p>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      </main>
    </>
  );
}
