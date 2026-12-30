"use client";

import { useCallback, useMemo, useState } from "react";
import {
  AlertTriangle,
  Database,
  Search,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { MatchRecord, RunEntry } from "@/lib/types";
import { AppNavbar } from "./AppNavbar";
import { isLiveMatch, MatchCard } from "./MatchCard";
import { MatchDetailModal } from "./MatchDetailModal";

type TabKey = "all" | "live" | "recent" | "upcoming";

interface ScoreboardProps {
  initialMatches: MatchRecord[];
  initialError?: string | null;
}

function getScoreText(runs: RunEntry[] | null, teamId: number | null): string {
  if (!runs || !teamId) return "—";
  const r = runs.find((item) => item.team_id === teamId);
  if (!r || r.score === undefined) return "—";
  return `${r.score}/${r.wickets ?? 0}`;
}

export function Scoreboard({ initialMatches, initialError }: ScoreboardProps) {
  const [matches, setMatches] = useState<MatchRecord[]>(initialMatches);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [activeTab, setActiveTab] = useState<TabKey>("all");
  const [leagueFilter, setLeagueFilter] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedMatch, setSelectedMatch] = useState<MatchRecord | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());

  const refreshMatches = useCallback(async () => {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setError("Live feed connection is not configured yet.");
      return;
    }

    setIsRefreshing(true);
    try {
      const { data, error: queryError } = await supabase
        .from("matches")
        .select("*")
        .order("starting_at", { ascending: false })
        .limit(100);

      if (queryError) {
        setError(queryError.message);
      } else {
        setMatches((data as MatchRecord[]) || []);
        setError(null);
        setLastUpdated(new Date());
      }
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  const counts = useMemo(() => {
    const live = matches.filter((m) => isLiveMatch(m.status)).length;
    const recent = matches.filter((m) => m.status === "Finished").length;
    const upcoming = matches.filter((m) => m.status === "NS").length;
    return { all: matches.length, live, recent, upcoming };
  }, [matches]);

  // Featured match for the compact Spotlight banner above the fold
  const spotlightMatch = useMemo(() => {
    const live = matches.find((m) => isLiveMatch(m.status));
    if (live) return live;
    const withSc = matches.find(
      (m) => m.status === "Finished" && (m.raw_payload?.scorecard?.length || 0) > 0
    );
    return withSc || matches[0] || null;
  }, [matches]);

  const tickerItems = useMemo(() => {
    const featured = matches.slice(0, 12);
    return featured.length > 0 ? [...featured, ...featured] : [];
  }, [matches]);

  const leagues = useMemo(() => {
    const set = new Set<string>();
    for (const m of matches) {
      if (m.league_name) set.add(m.league_name);
    }
    return ["All", ...Array.from(set).sort()];
  }, [matches]);

  const filteredMatches = useMemo(() => {
    let list = matches;

    if (activeTab === "live") {
      list = list.filter((m) => isLiveMatch(m.status));
    } else if (activeTab === "recent") {
      list = list
        .filter((m) => m.status === "Finished")
        .sort(
          (a, b) =>
            new Date(b.starting_at || 0).getTime() -
            new Date(a.starting_at || 0).getTime()
        );
    } else if (activeTab === "upcoming") {
      list = list
        .filter((m) => m.status === "NS")
        .sort(
          (a, b) =>
            new Date(a.starting_at || 0).getTime() -
            new Date(b.starting_at || 0).getTime()
        );
    }

    if (leagueFilter !== "All") {
      list = list.filter((m) => m.league_name === leagueFilter);
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((m) => {
        const hay = [
          m.localteam_name,
          m.localteam_code,
          m.visitorteam_name,
          m.visitorteam_code,
          m.league_name,
          m.venue_name,
          m.venue_city,
          m.note,
          m.round,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
    }

    return list;
  }, [matches, activeTab, leagueFilter, searchQuery]);

  const tabs: { key: TabKey; label: string; count: number }[] = [
    { key: "all", label: "All Matches", count: counts.all },
    { key: "live", label: "Live", count: counts.live },
    { key: "recent", label: "Results", count: counts.recent },
    { key: "upcoming", label: "Upcoming", count: counts.upcoming },
  ];

  const statCards: {
    key: TabKey;
    label: string;
    value: number;
    tone: string;
    valueTone: string;
    ringTone: string;
  }[] = [
    {
      key: "all",
      label: "All Fixtures",
      value: counts.all,
      tone: "border-white/80 bg-white/85 dark:border-blue-300/15 dark:bg-[#0b1834]/78",
      valueTone: "text-blue-950 dark:text-white",
      ringTone: "ring-2 ring-blue-600/60",
    },
    {
      key: "live",
      label: "Live Now",
      value: counts.live,
      tone: "border-rose-200/90 bg-white/85 dark:border-rose-400/25 dark:bg-rose-500/12",
      valueTone: "text-rose-600 dark:text-rose-300",
      ringTone: "ring-2 ring-rose-400/70",
    },
    {
      key: "recent",
      label: "Finished",
      value: counts.recent,
      tone: "border-blue-200/90 bg-blue-50/80 dark:border-blue-400/25 dark:bg-blue-500/15",
      valueTone: "text-blue-800 dark:text-blue-200",
      ringTone: "ring-2 ring-blue-500/70",
    },
    {
      key: "upcoming",
      label: "Upcoming",
      value: counts.upcoming,
      tone: "border-amber-200/90 bg-amber-50/80 dark:border-amber-400/30 dark:bg-amber-500/12",
      valueTone: "text-amber-700 dark:text-amber-300",
      ringTone: "ring-2 ring-amber-400/75",
    },
  ];

  return (
    <>
      <AppNavbar
        onRefresh={() => void refreshMatches()}
        isRefreshing={isRefreshing}
        lastUpdated={lastUpdated}
      />

      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:px-8">
        {/* Compact Featured Match Spotlight */}
        {spotlightMatch && (
          <section className="sheen-card mb-4 overflow-hidden rounded-3xl border border-white/75 bg-gradient-to-r from-[#0b1d45]/92 via-[#122c63]/90 to-[#1e3a8a]/88 p-5 text-white shadow-[0_18px_40px_-20px_rgba(15,23,42,0.55)] backdrop-blur-xl dark:border-amber-400/25 dark:from-[#071127]/92 dark:via-[#0d214a]/90 dark:to-[#172f66]/85">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">
                  <Sparkles className="h-3 w-3" />
                  {isLiveMatch(spotlightMatch.status)
                    ? "Featured Live"
                    : "Match Spotlight"}{" "}
                  • {spotlightMatch.league_name}
                </div>
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <div className="flex items-baseline gap-2">
                    <span className="text-sm font-semibold text-blue-100">
                      {spotlightMatch.localteam_code}
                    </span>
                    <span className="font-mono text-2xl font-extrabold tabular-nums text-white sm:text-3xl">
                      {getScoreText(spotlightMatch.runs, spotlightMatch.localteam_id)}
                    </span>
                  </div>
                  <span className="text-xs font-bold uppercase text-amber-300/80">
                    vs
                  </span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-sm font-semibold text-blue-100">
                      {spotlightMatch.visitorteam_code}
                    </span>
                    <span className="font-mono text-2xl font-extrabold tabular-nums text-white sm:text-3xl">
                      {getScoreText(spotlightMatch.runs, spotlightMatch.visitorteam_id)}
                    </span>
                  </div>
                </div>
                <p className="mt-1 truncate text-xs font-medium text-amber-200">
                  {spotlightMatch.note || spotlightMatch.venue_name || "Tap to view details"}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedMatch(spotlightMatch)}
                className="key-pill shrink-0 rounded-full bg-gradient-to-b from-amber-300 to-amber-500 px-5 py-2.5 text-xs font-bold text-blue-950 transition hover:from-amber-200 hover:to-amber-400"
              >
                Open Scorecard →
              </button>
            </div>
          </section>
        )}

        {/* Dynamic Scrolling Match Ticker */}
        {tickerItems.length > 0 && (
          <div className="ticker-wrap mb-4 overflow-hidden rounded-2xl border border-white/75 bg-white/76 py-2 shadow-sm backdrop-blur-xl dark:border-blue-300/15 dark:bg-[#09142c]/78">
            <div className="ticker-track items-center gap-2.5 px-3">
              {tickerItems.map((m, i) => (
                <button
                  key={`${m.match_id}-${i}`}
                  type="button"
                  onClick={() => setSelectedMatch(m)}
                  className="inline-flex shrink-0 items-center gap-2 rounded-full border border-blue-200/80 bg-white/90 px-3 py-1 text-[11px] font-medium text-slate-700 transition hover:border-amber-400 hover:bg-amber-50 dark:border-blue-300/15 dark:bg-[#102248]/80 dark:text-blue-100 dark:hover:border-amber-400/55 dark:hover:bg-amber-400/15"
                >
                  <Trophy className="h-3 w-3 text-amber-500" />
                  <span className="font-bold text-blue-950 dark:text-white">
                    {m.localteam_code} vs {m.visitorteam_code}
                  </span>
                  <span className="max-w-[170px] truncate text-slate-500 dark:text-blue-200/70">
                    {m.note || (m.status === "NS" ? "Upcoming" : m.status)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Compact Interactive KPI Strip */}
        <section className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {statCards.map((card) => {
            const isActive = activeTab === card.key;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => setActiveTab(card.key)}
                className={`key-pill flex items-center justify-between rounded-2xl border px-4 py-3 text-left backdrop-blur-lg ${card.tone} ${
                  isActive ? card.ringTone : ""
                }`}
              >
                <div>
                  <p className="text-[11px] font-semibold text-slate-600 dark:text-blue-100/80">
                    {card.label}
                  </p>
                  <p
                    className={`mt-0.5 font-mono text-xl font-extrabold tabular-nums ${card.valueTone}`}
                  >
                    {card.value}
                  </p>
                </div>
                {card.key === "live" && card.value > 0 && (
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
                  </span>
                )}
              </button>
            );
          })}
        </section>

        {/* Error Notice */}
        {error && (
          <div className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 shadow-sm dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-100">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" />
            <div>
              <p className="font-semibold">Unable to load live matches right now</p>
              <p className="mt-1 text-xs opacity-90">{error}</p>
            </div>
          </div>
        )}

        {/* Unified Controls Row: Tabs + Search */}
        <div className="mb-3 flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {tabs.map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`key-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                    active
                      ? "key-pill-active bg-gradient-to-b from-blue-600 to-blue-900 text-white dark:from-amber-400 dark:to-amber-600 dark:text-blue-950"
                      : "border border-white/80 bg-white/88 text-blue-950 hover:border-blue-400 dark:border-blue-300/15 dark:bg-[#0b1834]/85 dark:text-blue-100 dark:hover:border-amber-400/50"
                  }`}
                >
                  {tab.label}
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                      active
                        ? "bg-white/25 text-white dark:bg-blue-950/20 dark:text-blue-950"
                        : "bg-blue-100 text-blue-800 dark:bg-blue-500/25 dark:text-blue-100"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:max-w-xs">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-blue-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search team, venue, league..."
              className="w-full rounded-full border border-white/80 bg-white/88 py-2 pl-9 pr-8 text-xs font-medium text-blue-950 shadow-sm backdrop-blur-md outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-amber-300/50 dark:border-blue-300/15 dark:bg-[#0b1834]/85 dark:text-white dark:placeholder:text-blue-200/50 dark:focus:border-amber-400/60"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-900"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* League Filter Pills */}
        <div className="mb-5 flex flex-wrap items-center gap-1.5">
          {leagues.slice(0, 7).map((league) => {
            const selected = leagueFilter === league;
            return (
              <button
                key={league}
                type="button"
                onClick={() => setLeagueFilter(league)}
                className={`key-pill rounded-full px-3 py-1 text-[11px] font-semibold ${
                  selected
                    ? "border border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-400/60 dark:bg-amber-400/20 dark:text-amber-200"
                    : "border border-white/75 bg-white/80 text-slate-700 hover:border-blue-300 hover:bg-white dark:border-blue-300/15 dark:bg-[#0b1834]/75 dark:text-blue-200 dark:hover:text-white"
                }`}
              >
                {league}
              </button>
            );
          })}
        </div>

        {/* Matches Grid */}
        {filteredMatches.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-blue-300 bg-white/78 px-6 py-14 text-center shadow-sm backdrop-blur-lg dark:border-blue-300/20 dark:bg-[#0b1834]/65">
            <Database className="mb-3 h-8 w-8 text-blue-600 dark:text-amber-400" />
            <p className="text-sm font-semibold text-blue-950 dark:text-white">
              No matching fixtures found
            </p>
            <p className="mt-1.5 max-w-md text-xs text-slate-600 dark:text-blue-200/75">
              {searchQuery
                ? "Try clearing your search or switching league filters."
                : activeTab === "live"
                  ? "No matches are currently in play. Check Upcoming or Results."
                  : "Try switching tabs or clicking Refresh."}
            </p>
          </div>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredMatches.map((match, idx) => (
              <MatchCard
                key={`${activeTab}-${leagueFilter}-${match.match_id}`}
                match={match}
                index={idx}
                onSelect={setSelectedMatch}
              />
            ))}
          </div>
        )}

        {/* Detail Modal */}
        {selectedMatch && (
          <MatchDetailModal
            match={selectedMatch}
            onClose={() => setSelectedMatch(null)}
          />
        )}
      </main>
    </>
  );
}
