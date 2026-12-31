"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Database, Radio, Search, X } from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { MatchRecord, RunEntry } from "@/lib/types";
import { AppNavbar } from "./AppNavbar";
import { isLiveMatch, MatchCard } from "./MatchCard";
import { MatchDetailModal } from "./MatchDetailModal";

type TabKey = "all" | "live" | "recent" | "upcoming";

interface ScoreboardProps {
  initialMatches: MatchRecord[];
  initialError?: string | null;
  heroContent?: React.ReactNode;
}

function getScoreText(runs: RunEntry[] | null, teamId: number | null): string {
  if (!runs || !teamId) return "—";
  const r = runs.find((item) => item.team_id === teamId);
  if (!r || r.score === undefined) return "—";
  return `${r.score}/${r.wickets ?? 0}`;
}

export function Scoreboard({ initialMatches, initialError, heroContent }: ScoreboardProps) {
  const [matches, setMatches] = useState<MatchRecord[]>(initialMatches);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [activeTab, setActiveTab] = useState<TabKey>("all");
  const [leagueFilter, setLeagueFilter] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedMatch, setSelectedMatch] = useState<MatchRecord | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [autoSync, setAutoSync] = useState(false);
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

  useEffect(() => {
    if (!autoSync) return;
    const id = setInterval(() => {
      void refreshMatches();
    }, 60_000);
    return () => clearInterval(id);
  }, [autoSync, refreshMatches]);

  const counts = useMemo(() => {
    const live = matches.filter((m) => isLiveMatch(m.status)).length;
    const recent = matches.filter((m) => m.status === "Finished").length;
    const upcoming = matches.filter((m) => m.status === "NS").length;
    return { all: matches.length, live, recent, upcoming };
  }, [matches]);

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

  const statCards: { key: TabKey; label: string; value: number; accent?: boolean }[] = [
    { key: "all", label: "All Fixtures", value: counts.all },
    { key: "live", label: "Live Now", value: counts.live, accent: true },
    { key: "recent", label: "Finished", value: counts.recent },
    { key: "upcoming", label: "Upcoming", value: counts.upcoming },
  ];

  return (
    <>
      <AppNavbar
        onRefresh={() => void refreshMatches()}
        isRefreshing={isRefreshing}
        lastUpdated={lastUpdated}
      />

      {heroContent}

      <main id="match-center" className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
        {/* Editorial Spotlight Banner */}
        {spotlightMatch && (
          <section className="glass sheen-card mb-5 rounded-[20px] p-5 sm:p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="mb-2 inline-flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.14em] text-[#1B5E3F]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#1B5E3F]" />
                  {isLiveMatch(spotlightMatch.status)
                    ? "Featured Live"
                    : "Match Spotlight"}{" "}
                  · {spotlightMatch.league_name}
                </div>

                <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-[14px] font-medium text-[var(--text-muted)]">
                      {spotlightMatch.localteam_code}
                    </span>
                    <span className="font-mono text-[28px] font-semibold leading-none tracking-[-0.03em] text-[var(--text)] tabular-nums sm:text-[34px]">
                      {getScoreText(spotlightMatch.runs, spotlightMatch.localteam_id)}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--text-faint)]">
                    vs
                  </span>
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-[14px] font-medium text-[var(--text-muted)]">
                      {spotlightMatch.visitorteam_code}
                    </span>
                    <span className="font-mono text-[28px] font-semibold leading-none tracking-[-0.03em] text-[var(--text)] tabular-nums sm:text-[34px]">
                      {getScoreText(spotlightMatch.runs, spotlightMatch.visitorteam_id)}
                    </span>
                  </div>
                </div>

                <p className="mt-2 truncate text-[13px] text-[var(--text-muted)]">
                  {spotlightMatch.note || spotlightMatch.venue_name || "View full match details"}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedMatch(spotlightMatch)}
                className="shrink-0 rounded-[12px] bg-[var(--text)] px-5 py-2.5 text-[12px] font-medium text-[var(--bg)] transition hover:opacity-85"
              >
                Open Scorecard →
              </button>
            </div>
          </section>
        )}

        {/* Crisp Ticker Strip */}
        {tickerItems.length > 0 && (
          <div className="ticker-wrap glass mb-5 overflow-hidden rounded-[14px] py-2">
            <div className="ticker-track items-center gap-2.5 px-3">
              {tickerItems.map((m, i) => (
                <button
                  key={`${m.match_id}-${i}`}
                  type="button"
                  onClick={() => setSelectedMatch(m)}
                  className="inline-flex shrink-0 items-center gap-2 rounded-[8px] border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1 text-[11px] transition hover:border-[var(--card-border-hover)]"
                >
                  <span className="font-mono font-semibold text-[var(--text)]">
                    {m.localteam_code}–{m.visitorteam_code}
                  </span>
                  <span className="max-w-[170px] truncate text-[var(--text-muted)]">
                    {m.note || (m.status === "NS" ? "Upcoming" : m.status)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Minimal KPI Strip */}
        <section className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {statCards.map((card) => {
            const active = activeTab === card.key;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => setActiveTab(card.key)}
                className={`glass rounded-[16px] p-4 text-left transition ${
                  active ? "border-[#1B5E3F]/60 bg-[var(--accent-soft)]" : "glass-hover"
                }`}
              >
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                    {card.label}
                  </p>
                  {card.accent && card.value > 0 && (
                    <span className="h-2 w-2 animate-pulse rounded-full bg-[#1B5E3F]" />
                  )}
                </div>
                <p className="mt-1.5 font-mono text-[26px] font-semibold leading-none tracking-[-0.03em] text-[var(--text)] tabular-nums">
                  {card.value}
                </p>
              </button>
            );
          })}
        </section>

        {/* Error Notice */}
        {error && (
          <div className="mb-5 flex items-start gap-3 rounded-[14px] border border-[#1B5E3F]/30 bg-[var(--accent-soft)] p-4 text-[13px] text-[var(--text)]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#1B5E3F]" />
            <div>
              <p className="font-semibold">Unable to load live matches right now</p>
              <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">{error}</p>
            </div>
          </div>
        )}

        {/* Segmented Tabs & Search */}
        <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-1 rounded-[12px] border border-[var(--card-border)] bg-[var(--card)] p-1">
            {tabs.map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-[9px] px-3.5 text-[12px] font-medium transition ${
                    active
                      ? "bg-[var(--text)] text-[var(--bg)]"
                      : "text-[var(--text-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--text)]"
                  }`}
                >
                  {tab.label}
                  <span
                    className={`font-mono text-[10px] ${
                      active ? "opacity-75" : "text-[var(--text-faint)]"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex w-full items-center gap-2 md:w-auto">
            <button
              type="button"
              onClick={() => setAutoSync((prev) => !prev)}
              className={`inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-[12px] border px-3 font-mono text-[10.5px] font-medium transition ${
                autoSync
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-500"
                  : "border-[var(--card-border)] bg-[var(--card-solid)] text-[var(--text-muted)] hover:border-emerald-500/40"
              }`}
              title="Toggle 60-second real-time score polling"
            >
              <Radio className={`h-3 w-3 ${autoSync ? "animate-pulse" : ""}`} />
              <span>{autoSync ? "Live 60s" : "Manual"}</span>
            </button>

            <div className="relative flex-1 md:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-faint)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search team, venue, league..."
                className="w-full rounded-[12px] border border-[var(--card-border)] bg-[var(--card-solid)] py-2 pl-9 pr-8 text-[12px] text-[var(--text)] outline-none transition placeholder:text-[var(--text-faint)] focus:border-emerald-500/60"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-faint)] hover:text-[var(--text)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* League Filter Pills */}
        <div className="mb-5 flex flex-wrap items-center gap-1.5">
          {leagues.slice(0, 8).map((league) => {
            const selected = leagueFilter === league;
            return (
              <button
                key={league}
                type="button"
                onClick={() => setLeagueFilter(league)}
                className={`rounded-[8px] border px-2.5 py-1 font-mono text-[10.5px] font-medium transition ${
                  selected
                    ? "border-[#1B5E3F]/50 bg-[var(--accent-soft)] text-[#1B5E3F]"
                    : "border-[var(--card-border)] bg-transparent text-[var(--text-muted)] hover:border-[var(--card-border-hover)] hover:text-[var(--text)]"
                }`}
              >
                {league}
              </button>
            );
          })}
        </div>

        {/* Matches Grid */}
        {filteredMatches.length === 0 ? (
          <div className="glass flex flex-col items-center justify-center rounded-[20px] px-6 py-14 text-center">
            <Database className="mb-3 h-7 w-7 text-[var(--text-faint)]" />
            <p className="text-[14px] font-semibold text-[var(--text)]">
              No matching fixtures found
            </p>
            <p className="mt-1 max-w-md text-[12px] text-[var(--text-muted)]">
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
