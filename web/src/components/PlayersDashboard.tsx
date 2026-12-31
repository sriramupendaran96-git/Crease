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
  const [players, setPlayers] = useState<AggregatedPlayer[]>(initialPlayers);
  const [totalRows, setTotalRows] = useState<number>(initialTotalRows);
  const [totalPlayers, setTotalPlayers] = useState<number>(initialTotalPlayers);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);

  const [detailName, setDetailName] = useState<string | null>(null);
  const [detailRows, setDetailRows] = useState<PlayerInningRow[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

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
    const timer = setTimeout(() => {
      void fetchPlayers(league, mode, query);
    }, 260);
    return () => clearTimeout(timer);
  }, [league, mode, query, fetchPlayers]);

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
        <header className="mb-5 flex flex-col gap-3 rounded-2xl border border-white/75 bg-white/80 p-4 shadow-sm backdrop-blur-xl dark:border-[#1e2b26] dark:bg-[#131d19]/85">
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-[#111d18] dark:text-white">
              Player Stats &amp; Scouting Hub
            </h1>
            <p className="text-xs text-[#4f6159] dark:text-[#a7c4b5]">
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
                      ? "border glow-active border-[#1B5E3F] bg-[#1B5E3F]/14 text-[#1B5E3F] dark:border-[#34d399]/60 dark:bg-[#34d399]/18 dark:text-[#34d399]"
                      : "border border-white/75 bg-white/82 text-slate-700 dark:border-[#1e2b26] dark:bg-[#131d19] dark:text-[#a7c4b5]"
                  }`}
                >
                  {LEAGUE_LABELS[lg] || lg.toUpperCase()}
                </button>
              );
            })}
          </div>
        </header>

      {error && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-[#B7791F]/35 bg-[#B7791F]/10 p-4 text-sm text-[#8a5a12] dark:border-[#fbbf24]/35 dark:bg-[#fbbf24]/10 dark:text-[#fbbf24]">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B7791F] dark:text-[#fbbf24]" />
          <div>
            <p className="font-semibold">Unable to load player stats</p>
            <p className="mt-1 text-xs opacity-90">{error}</p>
          </div>
        </div>
      )}

      {/* Search + Mode Card */}
      <div className="rounded-3xl border border-white/80 bg-white/86 p-5 shadow-sm backdrop-blur-xl dark:border-[#1e2b26] dark:bg-[#131d19]/82">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative max-w-md flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#1B5E3F] dark:text-[#34d399]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search any player or team across all matches..."
              className="w-full rounded-full border border-[#d4ddd7] bg-white py-2.5 pl-10 pr-9 text-xs font-medium text-[#111d18] outline-none focus:border-[#1B5E3F] dark:border-[#1e2b26] dark:bg-[#131d19] dark:text-white"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5a6d64] hover:text-[#1B5E3F]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#5a6d64] dark:text-[#a7c4b5]">
              {loading && <RefreshCw className="h-3 w-3 animate-spin text-[#1B5E3F]" />}
              {totalPlayers.toLocaleString()} players • {totalRows.toLocaleString()} records
            </span>
            {(["batting", "bowling"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`key-pill rounded-full px-4 py-1.5 text-xs font-semibold capitalize ${
                  mode === m
                    ? "key-pill-active bg-gradient-to-b from-[#1B5E3F] to-[#2d7a55] text-white dark:from-emerald-500 dark:to-emerald-600 dark:text-[#0c1311]"
                    : "border border-[#d4ddd7] bg-[#f4f6f4] text-[#1B5E3F] dark:border-[#1e2b26] dark:bg-[#131d19] dark:text-[#f8fafc]"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <p className="mb-3 flex items-center gap-1.5 text-[11px] text-[#1B5E3F]/80 dark:text-[#34d399]/80">
          <Sparkles className="h-3.5 w-3.5" />
          Search by player or team, then click any match to open their full scouting breakdown.
        </p>

        <div className="overflow-x-auto">
          {!query.trim() ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#d4ddd7] bg-[#f4f6f4]/60 px-6 py-14 text-center dark:border-white/10 dark:bg-[#0c1311]/40">
              <Search className="mb-3 h-7 w-7 text-[#1B5E3F] dark:text-[#34d399]" />
              <p className="text-sm font-semibold text-[#111d18] dark:text-emerald-50">
                Search any player to inspect their full profile
              </p>
              <p className="mt-1 max-w-md text-xs text-[#5a6d64] dark:text-[#a7c4b5]">
                Enter a surname or team above (e.g. Kohli, Bumrah, Sharma, Starc) to view phase rates, strengths &amp; watchouts, and match history.
              </p>
            </div>
          ) : players.length === 0 ? (
            <p className="py-12 text-center text-xs text-[#5a6d64] dark:text-[#a7c4b5]">
              {loading
                ? "Searching player records..."
                : "No players matched your search."}
            </p>
          ) : mode === "batting" ? (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#d4ddd7] text-[10.5px] uppercase tracking-wider text-slate-500 dark:border-[#1e2b26] dark:text-[#a7c4b5]">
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
              <tbody className="divide-y divide-[#eaefea] dark:divide-white/[0.06]">
                {players.map((p) => (
                  <tr
                    key={p.player}
                    onClick={() => void openPlayerModal(p.player)}
                    className="cursor-pointer transition hover:bg-[#f4f6f4] dark:hover:bg-[#eaefea]0/10"
                  >
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-[#111d18] dark:text-white">
                        {p.player}
                      </p>
                      <p className="text-[10.5px] text-[#5a6d64] dark:text-[#a7c4b5]/60">
                        {p.team} •{" "}
                        {p.leagues.map((l) => LEAGUE_LABELS[l] || l.toUpperCase()).join(", ")}
                      </p>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-[#f8fafc]">
                      {p.matches}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-bold text-[#111d18] tabular-nums dark:text-[#34d399]">
                      {p.runs}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-[#f8fafc]">
                      {p.highScore}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-700 tabular-nums dark:text-[#f8fafc]">
                      {p.sr}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-[#f8fafc]">
                      {p.fours}/{p.sixes}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[#1B5E3F] tabular-nums dark:text-[#34d399]">
                      {p.ppSr ?? "—"}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-[#f8fafc]">
                      {p.midSr ?? "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-[#ea580c] tabular-nums dark:text-[#34d399]">
                      {p.deathSr ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#d4ddd7] text-[10.5px] uppercase tracking-wider text-slate-500 dark:border-[#1e2b26] dark:text-[#a7c4b5]">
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
              <tbody className="divide-y divide-[#eaefea] dark:divide-white/[0.06]">
                {players.map((p) => (
                  <tr
                    key={p.player}
                    onClick={() => void openPlayerModal(p.player)}
                    className="cursor-pointer transition hover:bg-[#f4f6f4] dark:hover:bg-[#eaefea]0/10"
                  >
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-[#111d18] dark:text-white">
                        {p.player}
                      </p>
                      <p className="text-[10.5px] text-[#5a6d64] dark:text-[#a7c4b5]/60">
                        {p.team} •{" "}
                        {p.leagues.map((l) => LEAGUE_LABELS[l] || l.toUpperCase()).join(", ")}
                      </p>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-[#f8fafc]">
                      {p.matches}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-[#f8fafc]">
                      {p.bowlOvers}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-[#f8fafc]">
                      {p.bowlRuns}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-bold text-[#1B5E3F] tabular-nums dark:text-[#34d399]">
                      {p.bowlWkts}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-700 tabular-nums dark:text-[#f8fafc]">
                      {p.economy ?? "—"}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[#ea580c] tabular-nums dark:text-[#34d399]">
                      {p.dotPct !== null ? `${p.dotPct}%` : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-[#f8fafc]">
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c1311]/60 p-4 backdrop-blur-sm dark:bg-black/75"
          onClick={() => setDetailName(null)}
        >
          <div
            className="relative flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#d4ddd7] bg-white shadow-2xl dark:border-[#1e2b26] dark:bg-[#131d19]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-[#1B5E3F] via-[#2d7a55] to-[#B7791F]" />
            <div className="relative border-b border-[#d4ddd7] px-6 py-4 dark:border-[#1e2b26]">
              <button
                type="button"
                onClick={() => setDetailName(null)}
                className="absolute right-4 top-4 rounded-full border border-[#d4ddd7] bg-[#eaefea] p-1.5 text-[#1B5E3F] dark:border-[#1e2b26] dark:bg-[#131d19] dark:text-[#a7c4b5]"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1B5E3F] dark:text-[#34d399]">
                  Scouting Report
                </p>
                {report && (
                  <span className="rounded-full border border-[#d4ddd7] bg-[#eaefea] px-2 py-0.5 text-[10px] font-bold text-[#1B5E3F] dark:border-[#34d399]/35 dark:bg-[#34d399]/15 dark:text-[#34d399]">
                    {report.role}
                  </span>
                )}
              </div>
              <h2 className="mt-0.5 text-xl font-bold text-[#111d18] dark:text-white">
                {detailName}
              </h2>
            </div>

            <div className="overflow-y-auto px-6 py-5 space-y-5">
              {detailLoading ? (
                <p className="py-10 text-center text-xs text-[#5a6d64] dark:text-[#a7c4b5]">
                  Analyzing career records...
                </p>
              ) : (
                <>
                  {report && (
                    <>
                      {/* Quick Snapshot Pills */}
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 text-center text-xs">
                        {report.ppSr !== null && (
                          <div className="rounded-2xl bg-[#eaefea]/80 p-2.5 dark:bg-[#131d19]">
                            <p className="text-[10px] text-[#5a6d64] dark:text-[#a7c4b5]">
                              Powerplay SR
                            </p>
                            <p className="font-mono text-sm font-bold text-[#111d18] dark:text-white">
                              {report.ppSr}
                            </p>
                          </div>
                        )}
                        {report.deathSr !== null && (
                          <div className="rounded-2xl bg-[#1B5E3F]/8 p-2.5 dark:bg-[#1B5E3F]/12">
                            <p className="text-[10px] text-[#B7791F] dark:text-[#fbbf24]">
                              Death SR
                            </p>
                            <p className="font-mono text-sm font-bold text-[#ea580c] dark:text-[#34d399]">
                              {report.deathSr}
                            </p>
                          </div>
                        )}
                        {report.bestBowling && (
                          <div className="rounded-2xl bg-[#eaefea]/80 p-2.5 dark:bg-[#131d19]">
                            <p className="text-[10px] text-[#5a6d64] dark:text-[#a7c4b5]">
                              Best Bowling
                            </p>
                            <p className="font-mono text-sm font-bold text-[#111d18] dark:text-[#34d399]">
                              {report.bestBowling}
                            </p>
                          </div>
                        )}
                        {report.topVenue && (
                          <div className="col-span-2 rounded-2xl border border-[#d4ddd7] bg-white px-3 py-2 text-left sm:col-span-3 dark:border-[#1e2b26] dark:bg-[#131d19]">
                            <span className="text-[10px] font-semibold uppercase text-[#5a6d64]">
                              Top Venue:
                            </span>{" "}
                            <span className="font-semibold text-[#111d18] dark:text-white">
                              {report.topVenue}
                            </span>
                            {report.commonDismissal && (
                              <span className="ml-3 text-[10.5px] text-[#5a6d64] dark:text-[#a7c4b5]">
                                • Common dismissal: {report.commonDismissal}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Strengths & Weaknesses */}
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="rounded-2xl border border-[#d4ddd7] bg-[#eaefea]/80 p-4 dark:border-[#34d399]/25 dark:bg-[#131d19]">
                          <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#1B5E3F] dark:text-[#a7c4b5]">
                            <TrendingUp className="h-3.5 w-3.5 text-[#1B5E3F] dark:text-[#34d399]" />
                            Strengths (Positives)
                          </h3>
                          <ul className="space-y-1.5 text-xs font-medium text-[#111d18] dark:text-[#f8fafc]">
                            {report.strengths.map((s) => (
                              <li key={s}>• {s}</li>
                            ))}
                          </ul>
                        </div>

                        <div className="rounded-2xl border border-[#1B5E3F]/25 bg-[#1B5E3F]/8 p-4 dark:border-[#B7791F]/30 dark:bg-[#1B5E3F]/12">
                          <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#B7791F] dark:text-[#fbbf24]">
                            <TrendingDown className="h-3.5 w-3.5 text-[#B7791F] dark:text-[#fbbf24]" />
                            Weaknesses (Watchouts)
                          </h3>
                          <ul className="space-y-1.5 text-xs font-medium text-[#111d18] dark:text-[#34d399]">
                            {report.weaknesses.map((w) => (
                              <li key={w}>• {w}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </>
                  )}

                  {/* Match-by-Match Form Log */}
                  <div>
                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#5a6d64] dark:text-[#a7c4b5]">
                      Recent Match Log ({detailRows.length})
                    </h3>
                    {detailRows.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[#5a6d64] dark:text-[#a7c4b5]">
                        No individual innings records found.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {detailRows.map((r) => (
                          <div
                            key={r.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d4ddd7] bg-[#eaefea]/45 px-4 py-2.5 text-xs dark:border-[#1e2b26] dark:bg-[#131d19]"
                          >
                            <div>
                              <p className="font-semibold text-[#111d18] dark:text-white">
                                vs {r.opponent}{" "}
                                <span className="font-normal text-[#5a6d64] dark:text-[#a7c4b5]/65">
                                  • {LEAGUE_LABELS[r.league] || r.league.toUpperCase()}
                                </span>
                              </p>
                              <p className="text-[10.5px] text-[#5a6d64] dark:text-[#a7c4b5]/65">
                                {r.match_date || "Date N/A"} • {r.venue || "Venue N/A"}
                              </p>
                            </div>
                            <div className="text-right font-mono tabular-nums">
                              {(r.bat_balls > 0 || r.bat_runs > 0) && (
                                <p className="font-bold text-[#111d18] dark:text-[#34d399]">
                                  Bat: {r.bat_runs} ({r.bat_balls})
                                  {r.dismissal_kind ? "" : "*"}
                                </p>
                              )}
                              {r.bowl_balls > 0 && (
                                <p className="text-[#1B5E3F] dark:text-[#34d399]">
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
