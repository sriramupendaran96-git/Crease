"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Database,
  Radio,
  RefreshCw,
  Search,
  Trophy,
  Users,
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
    <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
      {/* Top Broadcast Hero Header */}
      <header className="sheen-card mb-5 rounded-3xl border border-white/75 bg-white/80 p-6 shadow-[0_18px_46px_-26px_rgba(15,23,42,0.38),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl dark:border-blue-300/20 dark:bg-[#0b1834]/74">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <CreaseLogo className="h-14 w-14 shrink-0 drop-shadow-[0_8px_18px_rgba(30,58,138,0.4)] transition duration-200 hover:scale-105" />
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-blue-950 sm:text-4xl dark:text-white">
                Crease{" "}
                <span className="bg-gradient-to-r from-blue-800 via-blue-600 to-amber-500 bg-clip-text text-transparent dark:from-blue-300 dark:via-sky-300 dark:to-amber-300">
                  Pulse
                </span>
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-blue-100/80">
                Every ball. Every innings. Live.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="key-pill key-pill-active inline-flex items-center gap-1.5 rounded-full bg-gradient-to-b from-blue-600 to-blue-900 px-3.5 py-2 text-xs font-semibold text-white dark:from-amber-400 dark:to-amber-600 dark:text-blue-950">
              <Radio className="h-3.5 w-3.5" />
              Live Center
            </span>
            <Link
              href="/analysis"
              className="key-pill inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/90 px-3.5 py-2 text-xs font-semibold text-blue-950 dark:border-blue-300/20 dark:bg-blue-950/70 dark:text-blue-100"
            >
              <BarChart3 className="h-3.5 w-3.5 text-amber-500" />
              Pacing &amp; Teams
            </Link>
            <Link
              href="/players"
              className="key-pill inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/90 px-3.5 py-2 text-xs font-semibold text-blue-950 dark:border-blue-300/20 dark:bg-blue-950/70 dark:text-blue-100"
            >
              <Users className="h-3.5 w-3.5 text-blue-600 dark:text-blue-300" />
              Players
            </Link>
            <ThemeToggle />
            <button
              type="button"
              onClick={() => void refreshMatches()}
              disabled={isRefreshing}
              className="key-pill key-pill-active inline-flex items-center gap-2 rounded-full bg-gradient-to-b from-blue-600 to-blue-900 px-4 py-2 text-xs font-semibold text-white transition hover:from-blue-500 hover:to-blue-800 disabled:opacity-60 dark:from-amber-400 dark:to-amber-600 dark:text-blue-950 dark:hover:from-amber-300 dark:hover:to-amber-500"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        <p className="mt-4 text-[11px] font-medium text-slate-500 dark:text-blue-200/70">
          Updated {lastUpdated.toLocaleTimeString()} • Click Refresh anytime for the
          latest scores
        </p>
      </header>

      {/* Dynamic Scrolling Match Ticker */}
      {tickerItems.length > 0 && (
        <div className="ticker-wrap mb-6 overflow-hidden rounded-2xl border border-white/75 bg-white/78 py-2.5 shadow-sm backdrop-blur-xl dark:border-blue-300/15 dark:bg-[#09142c]/78">
          <div className="ticker-track items-center gap-3 px-3">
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
                <span className="max-w-[180px] truncate text-slate-500 dark:text-blue-200/70">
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
              className={`key-pill rounded-2xl border p-4 text-left backdrop-blur-lg ${card.tone} ${
                isActive ? card.ringTone : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-600 dark:text-blue-100/80">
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
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search team, venue, league, or result..."
            className="w-full rounded-full border border-white/80 bg-white/88 py-2.5 pl-10 pr-9 text-xs font-medium text-blue-950 shadow-sm backdrop-blur-md outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-amber-300/50 dark:border-blue-300/15 dark:bg-[#0b1834]/85 dark:text-white dark:placeholder:text-blue-200/50 dark:focus:border-amber-400/60"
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

      {/* Tactile Tabs & League Filter Pills */}
      <div className="mb-6 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`key-pill inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold ${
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
                    ? "border border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-400/60 dark:bg-amber-400/20 dark:text-amber-200"
                    : "border border-white/75 bg-white/82 text-slate-700 hover:border-blue-300 hover:bg-white dark:border-blue-300/15 dark:bg-[#0b1834]/75 dark:text-blue-200 dark:hover:text-white"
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
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-blue-300 bg-white/78 px-6 py-16 text-center shadow-sm backdrop-blur-lg dark:border-blue-300/20 dark:bg-[#0b1834]/65">
          <Database className="mb-3 h-8 w-8 text-blue-600 dark:text-amber-400" />
          <p className="text-sm font-semibold text-blue-950 dark:text-white">
            No matching fixtures found
          </p>
          <p className="mt-1.5 max-w-md text-xs text-slate-600 dark:text-blue-200/75">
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
