"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, Database, RefreshCw } from "lucide-react";
import { createBrowserSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { MatchRecord } from "@/lib/types";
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
  const [selectedMatch, setSelectedMatch] = useState<MatchRecord | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());

  const refreshMatches = useCallback(async () => {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setError(
        "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY."
      );
      return;
    }

    setIsRefreshing(true);
    try {
      const { data, error: queryError } = await supabase
        .from("matches")
        .select("*")
        .order("starting_at", { ascending: false })
        .limit(50);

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

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const id = setInterval(() => {
      void refreshMatches();
    }, 60_000);
    return () => clearInterval(id);
  }, [refreshMatches]);

  const counts = useMemo(() => {
    const live = matches.filter((m) => isLiveMatch(m.status)).length;
    const recent = matches.filter((m) => m.status === "Finished").length;
    const upcoming = matches.filter((m) => m.status === "NS").length;
    return { all: matches.length, live, recent, upcoming };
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

    return list;
  }, [matches, activeTab, leagueFilter]);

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
      label: "Total Synced",
      value: counts.all,
      tone: "border-violet-200/90 bg-gradient-to-b from-white to-violet-50/70 dark:border-violet-400/20 dark:from-[#1f1535] dark:to-[#170f28]",
      valueTone: "text-violet-950 dark:text-white",
      ringTone: "ring-2 ring-violet-400/70",
    },
    {
      key: "live",
      label: "Live Now",
      value: counts.live,
      tone: "border-rose-200 bg-gradient-to-b from-white to-rose-50/70 dark:border-rose-400/25 dark:from-rose-500/15 dark:to-rose-500/5",
      valueTone: "text-rose-600 dark:text-rose-300",
      ringTone: "ring-2 ring-rose-400/70",
    },
    {
      key: "recent",
      label: "Finished",
      value: counts.recent,
      tone: "border-violet-300/80 bg-gradient-to-b from-violet-100/90 to-white dark:border-violet-400/30 dark:from-violet-500/25 dark:to-violet-950/60",
      valueTone: "text-violet-800 dark:text-violet-100",
      ringTone: "ring-2 ring-violet-500/70",
    },
    {
      key: "upcoming",
      label: "Upcoming",
      value: counts.upcoming,
      tone: "border-indigo-200 bg-gradient-to-b from-white to-indigo-50/70 dark:border-indigo-400/25 dark:from-indigo-500/15 dark:to-indigo-500/5",
      valueTone: "text-indigo-700 dark:text-indigo-200",
      ringTone: "ring-2 ring-indigo-400/70",
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Top Hero Card */}
      <header className="sheen-card mb-7 rounded-3xl border border-violet-200/90 bg-white/90 p-6 shadow-[0_18px_46px_-26px_rgba(109,40,217,0.45),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-md dark:border-violet-400/25 dark:bg-[#1a112b]/85">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="key-pill mb-2.5 inline-flex items-center gap-2 rounded-full border border-violet-200 bg-gradient-to-b from-white to-violet-100/90 px-3 py-1 text-xs font-semibold text-violet-800 dark:border-violet-400/30 dark:from-violet-500/25 dark:to-violet-950 dark:text-violet-200">
              <Activity className="h-3.5 w-3.5 text-violet-600 dark:text-violet-300" />
              Sportmonks × Supabase × Vercel
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-violet-950 sm:text-4xl dark:text-white">
              Crease{" "}
              <span className="bg-gradient-to-r from-violet-600 via-purple-500 to-indigo-500 bg-clip-text text-transparent dark:from-violet-300 dark:via-purple-300 dark:to-fuchsia-300">
                Live Center
              </span>
            </h1>
            <p className="mt-1.5 text-sm text-violet-800/75 dark:text-violet-200/75">
              Interactive cricket scoreboard in light lavender &amp; white, with seamless
              dark mode switching.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => void refreshMatches()}
              disabled={isRefreshing}
              className="key-pill key-pill-active inline-flex items-center gap-2 rounded-full bg-gradient-to-b from-violet-500 to-violet-700 px-4 py-2 text-xs font-semibold text-white transition hover:from-violet-400 hover:to-violet-600 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        <p className="mt-4 flex items-center gap-2 text-[11px] font-medium text-violet-500 dark:text-violet-300/70">
          <span className="h-1.5 w-1.5 rounded-full bg-violet-500 shadow-[0_0_8px_rgba(139,92,246,0.9)]" />
          Auto-refreshes every 60s • Last updated {lastUpdated.toLocaleTimeString()}
        </p>
      </header>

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
                <p className="text-xs font-semibold text-violet-700/85 dark:text-violet-200/80">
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

      {/* Error / RLS Notice */}
      {error && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 shadow-sm dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-100">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" />
          <div>
            <p className="font-semibold">Unable to load matches from Supabase</p>
            <p className="mt-1 text-xs opacity-90">{error}</p>
          </div>
        </div>
      )}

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
                    ? "key-pill-active bg-gradient-to-b from-violet-500 to-violet-700 text-white"
                    : "border border-violet-200/90 bg-gradient-to-b from-white to-violet-50 text-violet-800 hover:border-violet-400 dark:border-violet-400/20 dark:from-[#211636] dark:to-[#180f29] dark:text-violet-200 dark:hover:border-violet-300/45"
                }`}
              >
                {tab.label}
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                    active
                      ? "bg-white/25 text-white"
                      : "bg-violet-100 text-violet-700 dark:bg-violet-500/25 dark:text-violet-200"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {leagues.map((league) => {
            const selected = leagueFilter === league;
            return (
              <button
                key={league}
                type="button"
                onClick={() => setLeagueFilter(league)}
                className={`key-pill rounded-full px-3 py-1.5 text-[11px] font-semibold ${
                  selected
                    ? "border border-violet-400 bg-gradient-to-b from-violet-100 to-violet-200/90 text-violet-950 dark:border-violet-300/50 dark:from-violet-500/35 dark:to-violet-600/20 dark:text-white"
                    : "border border-violet-200/75 bg-white/85 text-violet-700 hover:border-violet-300 hover:bg-white dark:border-violet-400/15 dark:bg-violet-950/55 dark:text-violet-300 dark:hover:text-white"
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
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-violet-300 bg-white/80 px-6 py-16 text-center shadow-sm dark:border-violet-400/25 dark:bg-[#1a112b]/60">
          <Database className="mb-3 h-8 w-8 text-violet-400" />
          <p className="text-sm font-semibold text-violet-950 dark:text-white">
            No matches to show here yet
          </p>
          <p className="mt-1.5 max-w-md text-xs text-violet-700/80 dark:text-violet-300/75">
            {activeTab === "live"
              ? "There are no live fixtures synced right now. Run sync_cricket.py --mode livescores once a match begins."
              : "Run rls_read_policy.sql in Supabase SQL Editor if public read access hasn't been enabled yet, then click Refresh."}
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
