"use client";

import { useCallback, useMemo, useState } from "react";
import {
  AlertTriangle,
  Database,
  RefreshCw,
  Search,
  Trophy,
  X,
} from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { MatchRecord } from "@/lib/types";
import { CreaseLogo } from "./CreaseLogo";
import { isLiveMatch, MatchCard } from "./MatchCard";
import { MatchDetailModal } from "./MatchDetailModal";
import { ThemeToggle } from "./ThemeToggle";

type TabKey = "all" | "live" | "recent" | "upcoming";

interface ScoreboardProps {
  initialMatches: MatchRecord[];
  initialError?: string | null;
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
    { key: "recent", label: "Recent Results", count: counts.recent },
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
      tone: "border-slate-200/90 bg-white/95 dark:border-white/10 dark:bg-[#0d1824]/85",
      valueTone: "text-slate-900 dark:text-white",
      ringTone: "ring-2 ring-emerald-500/60",
    },
    {
      key: "live",
      label: "Live Now",
      value: counts.live,
      tone: "border-rose-200/90 bg-white/95 dark:border-rose-400/25 dark:bg-rose-500/10",
      valueTone: "text-rose-600 dark:text-rose-300",
      ringTone: "ring-2 ring-rose-400/70",
    },
    {
      key: "recent",
      label: "Finished",
      value: counts.recent,
      tone: "border-emerald-200/90 bg-emerald-50/75 dark:border-emerald-400/25 dark:bg-emerald-500/10",
      valueTone: "text-emerald-700 dark:text-emerald-300",
      ringTone: "ring-2 ring-emerald-500/70",
    },
    {
      key: "upcoming",
      label: "Upcoming",
      value: counts.upcoming,
      tone: "border-amber-200/90 bg-amber-50/60 dark:border-amber-400/25 dark:bg-amber-500/10",
      valueTone: "text-amber-700 dark:text-amber-300",
      ringTone: "ring-2 ring-amber-400/70",
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
      {/* Top Broadcast Hero Header */}
      <header className="sheen-card mb-5 rounded-3xl border border-slate-200/90 bg-white/88 p-6 shadow-[0_18px_46px_-26px_rgba(15,23,42,0.28),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl dark:border-white/10 dark:bg-[#0d1824]/82">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <CreaseLogo className="h-14 w-14 shrink-0 drop-shadow-[0_8px_18px_rgba(5,150,105,0.32)] transition duration-200 hover:scale-105" />
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
                Crease{" "}
                <span className="bg-gradient-to-r from-emerald-600 via-teal-500 to-amber-500 bg-clip-text text-transparent dark:from-emerald-300 dark:via-teal-300 dark:to-amber-300">
                  Pulse
                </span>
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300/80">
                Every ball. Every innings. Live.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => void refreshMatches()}
              disabled={isRefreshing}
              className="key-pill key-pill-active inline-flex items-center gap-2 rounded-full bg-gradient-to-b from-emerald-500 to-emerald-700 px-4 py-2 text-xs font-semibold text-white transition hover:from-emerald-400 hover:to-emerald-600 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        <p className="mt-4 text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Updated {lastUpdated.toLocaleTimeString()} • Click Refresh anytime for the
          latest scores
        </p>
      </header>

      {/* Dynamic Scrolling Match Ticker */}
      {tickerItems.length > 0 && (
        <div className="ticker-wrap mb-6 overflow-hidden rounded-2xl border border-slate-200/80 bg-white/80 py-2.5 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-[#0b1520]/85">
          <div className="ticker-track items-center gap-3 px-3">
            {tickerItems.map((m, i) => (
              <button
                key={`${m.match_id}-${i}`}
                type="button"
                onClick={() => setSelectedMatch(m)}
                className="inline-flex shrink-0 items-center gap-2 rounded-full border border-slate-200/90 bg-slate-50/90 px-3 py-1 text-[11px] font-medium text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50 dark:border-white/10 dark:bg-slate-900/75 dark:text-slate-200 dark:hover:border-emerald-400/50 dark:hover:bg-emerald-500/10"
              >
                <Trophy className="h-3 w-3 text-amber-500" />
                <span className="font-bold text-slate-900 dark:text-white">
                  {m.localteam_code} vs {m.visitorteam_code}
                </span>
                <span className="max-w-[180px] truncate text-slate-500 dark:text-slate-400">
                  {m.note || (m.status === "NS" ? "Upcoming" : m.status)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Interactive Stats Keys */}
      <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {statCards.map((card) => {
          const isActive = activeTab === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setActiveTab(card.key)}
              className={`key-pill rounded-2xl border p-4 text-left ${card.tone} ${
                isActive ? card.ringTone : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {card.label}
                </p>
                {card.key === "live" && card.value > 0 && (
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500" />
                  </span>
                )}
              </div>
              <p
                className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${card.valueTone}`}
              >
                {card.value}
              </p>
            </button>
          );
        })}
      </section>

      {/* Error Notice */}
      {error && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 shadow-sm dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-100">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" />
          <div>
            <p className="font-semibold">Unable to load live matches right now</p>
            <p className="mt-1 text-xs opacity-90">{error}</p>
          </div>
        </div>
      )}

      {/* Search Bar */}
      <div className="mb-4">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search team, venue, league, or result..."
            className="w-full rounded-full border border-slate-200/90 bg-white/95 py-2.5 pl-10 pr-9 text-xs font-medium text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-300/40 dark:border-white/10 dark:bg-[#0d1824]/90 dark:text-white dark:placeholder:text-slate-400/70 dark:focus:border-emerald-400/60"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Tactile Tabs & League Filter Pills */}
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2">
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`key-pill inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold ${
                  active
                    ? "key-pill-active bg-gradient-to-b from-emerald-500 to-emerald-700 text-white"
                    : "border border-slate-200/90 bg-white text-slate-700 hover:border-emerald-400 dark:border-white/10 dark:bg-[#0d1824]/90 dark:text-slate-200 dark:hover:border-emerald-400/45"
                }`}
              >
                {tab.label}
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                    active
                      ? "bg-white/25 text-white"
                      : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-200"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {leagues.slice(0, 6).map((league) => {
            const selected = leagueFilter === league;
            return (
              <button
                key={league}
                type="button"
                onClick={() => setLeagueFilter(league)}
                className={`key-pill rounded-full px-3 py-1.5 text-[11px] font-semibold ${
                  selected
                    ? "border border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-400/50 dark:bg-amber-500/20 dark:text-amber-100"
                    : "border border-slate-200/80 bg-white/85 text-slate-600 hover:border-slate-300 hover:bg-white dark:border-white/10 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                {league}
              </button>
            );
          })}
        </div>
      </div>

      {/* Matches Grid */}
      {filteredMatches.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white/80 px-6 py-16 text-center shadow-sm dark:border-white/15 dark:bg-[#0d1824]/60">
          <Database className="mb-3 h-8 w-8 text-emerald-500" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            No matching fixtures found
          </p>
          <p className="mt-1.5 max-w-md text-xs text-slate-500 dark:text-slate-400">
            {searchQuery
              ? "Try clearing your search or switching league filters."
              : activeTab === "live"
                ? "No matches are currently in play. Check Upcoming or Recent Results."
                : "Try switching tabs or clicking Refresh."}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
    </div>
  );
}
