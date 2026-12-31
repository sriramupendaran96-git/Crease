"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  AlertCircle,
  BarChart3,
  Coins,
  Flame,
  Info,
  Loader2,
  MapPin,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  X,
} from "lucide-react";
import { AppNavbar } from "./AppNavbar";
import { useTelemetry } from "./TelemetryProvider";
import type {
  VenueIntelligenceResult,
  VenueSampleTier,
  VenueStyleLabel,
} from "@/lib/venueEngine";

type VenueTab = "overview" | "batting" | "bowling" | "toss" | "chase";
type FormatFilter = "T20" | "ODI" | "TEST" | "ALL";

export interface DirectoryVenueCard {
  venue: string;
  format: string;
  matches_played: number;
  avg_total_runs: number | null;
  global_format_avg_runs: number | null;
  venue_bias_index: number | null;
  paceRpo: number | null;
  paceWktPct: number | null;
  spinRpo: number | null;
  spinWktPct: number | null;
}

interface SearchVenueItem {
  venue: string;
  city: string | null;
  matches: number;
  formats: string[];
  yearSpan: string | null;
}

interface AiVenueBriefState {
  loading: boolean;
  text: string | null;
  aiStatus: "live" | "fallback" | null;
  error: string | null;
  scopeKey: string | null;
}

const STORAGE_KEY = "crease-venues-state";
const FORMAT_OPTIONS: FormatFilter[] = ["T20", "ODI", "TEST", "ALL"];

const TAB_ITEMS: Array<{ id: VenueTab; label: string; icon: typeof MapPin }> = [
  { id: "overview", label: "Overview", icon: MapPin },
  { id: "batting", label: "Batting Conditions", icon: Flame },
  { id: "bowling", label: "Bowling Conditions", icon: Shield },
  { id: "toss", label: "Toss & Outcomes", icon: Coins },
  { id: "chase", label: "Innings & Chase", icon: Target },
];

function fmt(val: number | null | undefined, suffix = ""): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  return `${val}${suffix}`;
}

function sampleBadgeMeta(tier: VenueSampleTier): { cls: string; dot: string } {
  if (tier === "high") {
    return {
      cls: "border-[#0E7490]/30 bg-[#0E7490]/10 text-[#0E7490] dark:border-cyan-400/35 dark:bg-cyan-400/12 dark:text-[#22D3EE]",
      dot: "bg-[#0E7490] dark:bg-[#22D3EE]",
    };
  }
  if (tier === "moderate") {
    return {
      cls: "border-[#D97706]/35 bg-[#D97706]/10 text-[#B45309] dark:border-amber-400/35 dark:bg-amber-400/12 dark:text-[#FBBF24]",
      dot: "bg-[#D97706] dark:bg-[#FBBF24]",
    };
  }
  return {
    cls: "border-[#E11D48]/35 bg-[#E11D48]/10 text-[#BE123C] dark:border-rose-400/35 dark:bg-rose-500/12 dark:text-[#FB7185]",
    dot: "bg-[#E11D48] dark:bg-[#FB7185]",
  };
}

function styleLabel(st: VenueStyleLabel): string {
  if (st === "pace") return "Pace";
  if (st === "spin") return "Spin";
  return "Unknown";
}

function styleBadgeCls(st: VenueStyleLabel): string {
  if (st === "pace") {
    return "border-[#0E7490]/30 bg-[#0E7490]/10 text-[#0E7490] dark:border-cyan-400/35 dark:bg-cyan-400/12 dark:text-[#22D3EE]";
  }
  if (st === "spin") {
    return "border-[#D97706]/35 bg-[#D97706]/10 text-[#B45309] dark:border-amber-400/35 dark:bg-amber-400/12 dark:text-[#FBBF24]";
  }
  return "border-[#CBD5E1] bg-[#EBF0F7] text-[#475569] dark:border-white/15 dark:bg-white/[0.06] dark:text-slate-300/75";
}

function biasBadgeCls(idx: number | null, matches: number): string {
  if (matches < 4 || idx === null) {
    return "border-[#CBD5E1] bg-[#EBF0F7] text-[#475569] dark:border-white/15 dark:bg-white/[0.06] dark:text-slate-300";
  }
  if (idx >= 1.07) {
    return "border-[#0E7490]/35 bg-[#0E7490]/12 text-[#0E7490] dark:border-cyan-400/35 dark:bg-cyan-400/15 dark:text-[#22D3EE]";
  }
  if (idx <= 0.93) {
    return "border-[#E11D48]/35 bg-[#E11D48]/12 text-[#BE123C] dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-[#FB7185]";
  }
  return "border-[#D97706]/35 bg-[#D97706]/12 text-[#B45309] dark:border-amber-400/35 dark:bg-amber-400/15 dark:text-[#FBBF24]";
}

interface VenueIntelligenceHubProps {
  totalUniqueVenues: number;
  totalIndexedMatches: number;
  directoryCards: DirectoryVenueCard[];
}

export function VenueIntelligenceHub({
  totalUniqueVenues,
  totalIndexedMatches,
  directoryCards,
}: VenueIntelligenceHubProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { openAiWithPrompt } = useTelemetry();

  const [venue, setVenue] = useState("");
  const [format, setFormat] = useState<FormatFilter>("T20");
  const [year, setYear] = useState<string>("ALL");
  const [activeTab, setActiveTab] = useState<VenueTab>("overview");
  const [hydrated, setHydrated] = useState(false);

  // Search box state
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchVenueItem[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  // Directory filter state (when no venue selected)
  const [dirFormat, setDirFormat] = useState<FormatFilter>("ALL");

  // Active venue payload
  const [data, setData] = useState<VenueIntelligenceResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [aiBrief, setAiBrief] = useState<AiVenueBriefState>({
    loading: false,
    text: null,
    aiStatus: null,
    error: null,
    scopeKey: null,
  });

  // Restore state from URL params first, else localStorage
  useEffect(() => {
    const urlVenue = searchParams.get("venue") || "";
    const urlFormat = (searchParams.get("format") || "").toUpperCase() as FormatFilter;
    const urlYear = searchParams.get("year") || "";
    const urlTab = searchParams.get("tab") as VenueTab;

    const validFormat = FORMAT_OPTIONS.includes(urlFormat) ? urlFormat : null;
    const validTab = TAB_ITEMS.some((t) => t.id === urlTab) ? urlTab : null;

    if (urlVenue || validFormat || urlYear || validTab) {
      if (urlVenue) {
        setVenue(urlVenue);
        setQuery(urlVenue);
      }
      if (validFormat) setFormat(validFormat);
      if (urlYear) setYear(urlYear);
      if (validTab) setActiveTab(validTab);
      setHydrated(true);
      return;
    }

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as {
          venue?: string;
          format?: FormatFilter;
          year?: string;
          tab?: VenueTab;
        };
        if (saved.venue) {
          setVenue(saved.venue);
          setQuery(saved.venue);
        }
        if (saved.format && FORMAT_OPTIONS.includes(saved.format)) setFormat(saved.format);
        if (saved.year) setYear(saved.year);
        if (saved.tab && TAB_ITEMS.some((t) => t.id === saved.tab)) setActiveTab(saved.tab);
      }
    } catch {
      // ignore invalid storage
    } finally {
      setHydrated(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist to URL + localStorage
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ venue, format, year, tab: activeTab })
      );
    } catch {
      // ignore
    }

    const params = new URLSearchParams();
    if (venue) params.set("venue", venue);
    if (format !== "T20") params.set("format", format);
    if (year !== "ALL") params.set("year", year);
    if (activeTab !== "overview") params.set("tab", activeTab);
    const qs = params.toString();
    router.replace(qs ? `/venues?${qs}` : "/venues", { scroll: false });
  }, [venue, format, year, activeTab, hydrated, router]);

  // Close autocomplete outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // Server-side autocomplete search
  useEffect(() => {
    const q = query.trim();
    if (!searchOpen || q.length < 2 || q === venue) {
      setSearchResults([]);
      setSearchLoading(false);
      return;
    }

    const timer = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const res = await fetch(
          `/api/venue-intelligence?mode=search&format=${encodeURIComponent(
            format
          )}&year=${encodeURIComponent(year)}&q=${encodeURIComponent(q)}`
        );
        if (res.ok) {
          const j = (await res.json()) as { venues?: SearchVenueItem[] };
          setSearchResults(j.venues ?? []);
        }
      } catch {
        setSearchResults([]);
      } finally {
        setSearchLoading(false);
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [query, format, year, searchOpen, venue]);

  // Fetch active venue intelligence
  const fetchVenue = useCallback(
    async (targetVenue: string, targetFormat: FormatFilter, targetYear: string) => {
      if (!targetVenue) {
        setData(null);
        setError(null);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/venue-intelligence?mode=venue&venue=${encodeURIComponent(
            targetVenue
          )}&format=${encodeURIComponent(targetFormat)}&year=${encodeURIComponent(targetYear)}`
        );
        const json = await res.json();
        if (!res.ok) {
          setData(null);
          setError(json.error || "Unable to load venue intelligence.");
          return;
        }
        setData(json as VenueIntelligenceResult);
      } catch {
        setData(null);
        setError("Connection issue while loading venue report. Please retry.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!hydrated) return;
    fetchVenue(venue, format, year);
  }, [hydrated, venue, format, year, fetchVenue]);

  const selectVenue = (targetVenue: string, targetFormat?: FormatFilter) => {
    setVenue(targetVenue);
    setQuery(targetVenue);
    setSearchOpen(false);
    setYear("ALL");
    if (targetFormat) setFormat(targetFormat);
    setAiBrief({ loading: false, text: null, aiStatus: null, error: null, scopeKey: null });
  };

  const resetAll = () => {
    setVenue("");
    setQuery("");
    setFormat("T20");
    setYear("ALL");
    setActiveTab("overview");
    setData(null);
    setError(null);
    setAiBrief({ loading: false, text: null, aiStatus: null, error: null, scopeKey: null });
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const briefKey = `${venue}|${data?.effectiveFormat || format}|${data?.selectedYear || year}`;

  const generateAiBrief = async () => {
    if (!data) return;
    setAiBrief({ loading: true, text: null, aiStatus: null, error: null, scopeKey: briefKey });
    try {
      const res = await fetch("/api/venue-intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venue: data.venue,
          format: data.effectiveFormat,
          year: data.selectedYear,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAiBrief({
          loading: false,
          text: null,
          aiStatus: "fallback",
          error: json.error || "Unable to generate venue briefing right now.",
          scopeKey: briefKey,
        });
        return;
      }
      setAiBrief({
        loading: false,
        text: json.brief || null,
        aiStatus: json.aiStatus === "live" ? "live" : "fallback",
        error: null,
        scopeKey: briefKey,
      });
    } catch {
      setAiBrief({
        loading: false,
        text: null,
        aiStatus: "fallback",
        error: "Unable to reach the briefing service right now.",
        scopeKey: briefKey,
      });
    }
  };

  const filteredDirectory = directoryCards
    .filter((c) => dirFormat === "ALL" || c.format === dirFormat)
    .slice(0, 18);

  const activePace = data?.bowling.styles.find((s) => s.style === "pace");
  const activeSpin = data?.bowling.styles.find((s) => s.style === "spin");

  return (
    <div className="min-h-screen">
      <AppNavbar />
      <main className="mx-auto max-w-[1440px] px-4 pb-20 pt-6 sm:px-6 lg:px-8">
        {/* Search-First Venue Discovery Header */}
        <section className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 shadow-sm backdrop-blur-md sm:p-6 dark:border-white/10 dark:bg-[#11182C]/86">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[#0E7490]/25 bg-[#0E7490]/8 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#0E7490] dark:border-cyan-400/30 dark:bg-cyan-400/10 dark:text-[#22D3EE]">
                <MapPin className="h-3 w-3" />
                Venue &amp; Pitch Intelligence
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl dark:text-cyan-50">
                Ground Conditions, Toss &amp; Chase Reports
              </h1>
              <p className="mt-1 max-w-2xl text-sm text-[#475569] dark:text-slate-300/75">
                Search any indexed ground to inspect scoring trends, pace vs spin bowling splits,
                toss vs outcome correlations, and reconciled chasing difficulty.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="rounded-lg border border-[#D3DCE8] bg-[#F4F7FB] px-3 py-1.5 font-mono text-[10.5px] tabular-nums text-[#475569] dark:border-white/10 dark:bg-[#0A0F1E]/75 dark:text-slate-300/80">
                {totalUniqueVenues.toLocaleString()} venues · {totalIndexedMatches.toLocaleString()} matches
              </div>
              {venue && (
                <button
                  type="button"
                  onClick={resetAll}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#475569] transition hover:border-[#0E7490] hover:text-[#0F172A] dark:border-white/15 dark:bg-[#18223D] dark:text-slate-200 dark:hover:border-cyan-400/50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  All Venues
                </button>
              )}
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-end">
            {/* Autocomplete Venue Search */}
            <div ref={searchRef} className="relative flex-1 min-w-[240px]">
              <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#64748B] dark:text-slate-300/65">
                Search Ground / Venue
              </label>
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#0E7490] dark:text-[#22D3EE]" />
                <input
                  type="text"
                  value={query}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder="Search cricket grounds (e.g., Wankhede, Adelaide, Dubai, Lord's)…"
                  className="h-10 w-full rounded-xl border border-[#CBD5E1] bg-white pl-9 pr-9 text-sm text-[#0F172A] outline-none transition placeholder:text-[#94A3B8] focus:border-[#0E7490] focus:ring-2 focus:ring-[#0E7490]/15 dark:border-white/15 dark:bg-[#11182C] dark:text-cyan-50 dark:placeholder:text-slate-400/55 dark:focus:border-[#22D3EE] dark:focus:ring-[#22D3EE]/20"
                />
                {searchLoading && (
                  <Loader2 className="absolute right-8 h-3.5 w-3.5 animate-spin text-[#0E7490] dark:text-[#22D3EE]" />
                )}
                {(query || venue) && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setSearchResults([]);
                      setSearchOpen(false);
                      if (venue) resetAll();
                    }}
                    aria-label="Clear venue search"
                    className="absolute right-2.5 rounded-md p-0.5 text-[#64748B] transition hover:bg-[#EBF0F7] hover:text-[#0F172A] dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-cyan-50"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {searchOpen && query.trim().length >= 2 && query.trim() !== venue && (
                <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-[300px] overflow-y-auto rounded-xl border border-[#CBD5E1] bg-white/98 p-1.5 shadow-xl backdrop-blur-md dark:border-white/15 dark:bg-[#11182C]/98">
                  {searchLoading ? (
                    <div className="px-3 py-4 text-center font-mono text-xs text-[#64748B] dark:text-slate-400">
                      Searching indexed venues…
                    </div>
                  ) : searchResults.length === 0 ? (
                    <div className="px-3 py-4 text-center font-mono text-xs text-[#64748B] dark:text-slate-400">
                      No matching grounds found. Try a shorter name (e.g., Eden, Mumbai, Oval).
                    </div>
                  ) : (
                    searchResults.map((v) => (
                      <button
                        key={v.venue}
                        type="button"
                        onClick={() => selectVenue(v.venue)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition hover:bg-[#EBF0F7] dark:hover:bg-white/[0.07]"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-[#0F172A] dark:text-cyan-50">
                            {v.venue}
                          </div>
                          <div className="font-mono text-[10px] text-[#64748B] dark:text-slate-400">
                            {v.city || "Location unavailable"}
                            {v.yearSpan ? ` · ${v.yearSpan}` : ""}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="rounded bg-[#EBF0F7] px-1.5 py-0.5 font-mono text-[9.5px] text-[#475569] dark:bg-white/[0.07] dark:text-slate-300/80">
                            {v.formats.join(" · ")}
                          </span>
                          <span className="font-mono text-[10.5px] tabular-nums text-[#0E7490] dark:text-[#22D3EE]">
                            {v.matches}m
                          </span>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Format Pills */}
            <div>
              <span className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#64748B] dark:text-slate-300/65">
                Format
              </span>
              <div className="inline-flex h-10 items-center gap-1 rounded-xl border border-[#CBD5E1] bg-[#F4F7FB] p-1 dark:border-white/12 dark:bg-[#0A0F1E]/85">
                {FORMAT_OPTIONS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFormat(f)}
                    className={`h-8 rounded-lg px-3 font-mono text-[11px] font-semibold transition ${
                      format === f
                        ? "glow-active bg-[#0E7490] text-white dark:bg-cyan-400 dark:text-[#0A0F1E]"
                        : "text-[#475569] hover:text-[#0F172A] dark:text-slate-300/70 dark:hover:text-cyan-50"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {/* Year Filter (populated when venue loaded) */}
            {data && data.availableYears.length > 0 && (
              <div>
                <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#64748B] dark:text-slate-300/65">
                  Year
                </label>
                <select
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  className="h-10 rounded-xl border border-[#CBD5E1] bg-white px-3 font-mono text-xs text-[#0F172A] outline-none transition focus:border-[#0E7490] dark:border-white/15 dark:bg-[#11182C] dark:text-cyan-50 dark:focus:border-[#22D3EE]"
                >
                  <option value="ALL">All Years</option>
                  {data.availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() =>
                openAiWithPrompt(
                  venue
                    ? `Analyze ${venue} in ${data?.effectiveFormat || format}: scoring conditions, pace vs spin, toss impact, and chasing difficulty.`
                    : "Which cricket grounds in our indexed data favor chasing in T20?"
                )
              }
              className="glow-active inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0E7490] px-4 text-xs font-semibold text-white transition hover:bg-[#155E75] dark:bg-cyan-400 dark:text-[#0A0F1E] dark:hover:bg-cyan-300"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Ask AI
            </button>
          </div>
        </section>

        {/* Initial Uncluttered Venue Bias Directory (preserves existing /venues Pitch Reports!) */}
        {!venue && !loading && (
          <section className="mt-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-cyan-50">
                  Most-Indexed Grounds — Quick Pitch Index
                </h2>
                <p className="text-xs text-[#475569] dark:text-slate-300/70">
                  Select any ground below (or search above) to open full batting, bowling, toss, and chase intelligence.
                </p>
              </div>
              <div className="inline-flex items-center gap-1 rounded-lg border border-[#D3DCE8] bg-white/85 p-1 dark:border-white/10 dark:bg-[#11182C]/80">
                {FORMAT_OPTIONS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setDirFormat(f)}
                    className={`rounded-md px-2.5 py-1 font-mono text-[10.5px] font-semibold transition ${
                      dirFormat === f
                        ? "bg-[#0E7490] text-white dark:bg-cyan-400 dark:text-[#0A0F1E]"
                        : "text-[#475569] hover:text-[#0F172A] dark:text-slate-300/70"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredDirectory.map((v) => {
                const idx = v.venue_bias_index !== null ? Number(v.venue_bias_index) : null;
                return (
                  <button
                    key={`${v.venue}-${v.format}`}
                    type="button"
                    onClick={() => selectVenue(v.venue, v.format as FormatFilter)}
                    className="group rounded-2xl border border-[#D3DCE8] bg-white/86 p-4 text-left backdrop-blur-md transition hover:border-[#0E7490]/50 hover:shadow-md dark:border-white/10 dark:bg-[#11182C]/84 dark:hover:border-cyan-400/45"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-[10px] uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                          {v.format} · {v.matches_played} matches
                        </div>
                        <h3 className="mt-0.5 truncate text-[15px] font-semibold text-[#0F172A] group-hover:text-[#0E7490] dark:text-cyan-50 dark:group-hover:text-[#22D3EE]">
                          {v.venue}
                        </h3>
                      </div>
                      <span
                        className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${biasBadgeCls(
                          idx,
                          v.matches_played
                        )}`}
                      >
                        {idx !== null ? idx.toFixed(3) : "—"}
                      </span>
                    </div>

                    <div className="mt-2 font-mono text-[11px] tabular-nums text-[#64748B] dark:text-slate-300/70">
                      Avg {fmt(v.avg_total_runs)} match runs vs par {fmt(v.global_format_avg_runs)}
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2.5">
                      <div className="rounded-xl border border-[#DCE5F0] bg-[#F4F7FB] p-2.5 dark:border-white/10 dark:bg-[#0A0F1E]/70">
                        <div className="font-mono text-[9.5px] uppercase text-[#0E7490] dark:text-[#22D3EE]">
                          Pace
                        </div>
                        <div className="font-mono text-[13px] font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                          {fmt(v.paceRpo)} RPO
                        </div>
                        <div className="font-mono text-[10px] text-[#64748B] dark:text-slate-400">
                          {fmt(v.paceWktPct, "%")} wkt
                        </div>
                      </div>
                      <div className="rounded-xl border border-[#DCE5F0] bg-[#F4F7FB] p-2.5 dark:border-white/10 dark:bg-[#0A0F1E]/70">
                        <div className="font-mono text-[9.5px] uppercase text-[#B45309] dark:text-[#FBBF24]">
                          Spin
                        </div>
                        <div className="font-mono text-[13px] font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                          {fmt(v.spinRpo)} RPO
                        </div>
                        <div className="font-mono text-[10px] text-[#64748B] dark:text-slate-400">
                          {fmt(v.spinWktPct, "%")} wkt
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Loading Skeleton */}
        {loading && (
          <section className="mt-6 space-y-4">
            <div className="skeleton-shimmer h-40 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
            <div className="grid gap-4 md:grid-cols-3">
              <div className="skeleton-shimmer h-28 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
              <div className="skeleton-shimmer h-28 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
              <div className="skeleton-shimmer h-28 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
            </div>
            <div className="skeleton-shimmer h-64 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
          </section>
        )}

        {/* Error State */}
        {!loading && error && (
          <section className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E11D48]/30 bg-[#FFF1F2]/90 p-5 text-[#9F1239] dark:border-rose-400/30 dark:bg-rose-500/10 dark:text-rose-200">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold">Venue lookup failed</h3>
                <p className="mt-0.5 text-xs opacity-90">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => fetchVenue(venue, format, year)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-current/25 bg-white/80 px-3 text-xs font-semibold transition hover:bg-white dark:bg-white/10"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry
            </button>
          </section>
        )}

        {/* Selected Venue Intelligence Workspace */}
        {!loading && data && (
          <div className="mt-6 space-y-5">
            {/* Hero Summary Strip */}
            <section className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DCE5F0] pb-4 dark:border-white/10">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-xl font-bold text-[#0F172A] sm:text-2xl dark:text-cyan-50">
                      {data.venue}
                    </h2>
                    <span
                      className={`rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-semibold ${biasBadgeCls(
                        data.overview.venueBiasIndex,
                        data.overview.indexedMatches
                      )}`}
                    >
                      {data.overview.groundProfile}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                        sampleBadgeMeta(data.sampleTier).cls
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${sampleBadgeMeta(data.sampleTier).dot}`} />
                      {data.sampleLabel} ({data.overview.indexedMatches}m)
                    </span>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[#475569] dark:text-slate-300/75">
                    <span>{data.city ? `Location: ${data.city}` : "City not recorded"}</span>
                    <span>·</span>
                    <span>
                      Format: <strong className="text-[#0F172A] dark:text-cyan-50">{data.effectiveFormat}</strong>
                    </span>
                    <span>·</span>
                    <span>Available: {data.availableFormats.join(" / ")}</span>
                    {data.matchDateRange.from && (
                      <>
                        <span>·</span>
                        <span>
                          Span: {data.matchDateRange.from.slice(0, 4)}
                          {data.matchDateRange.to &&
                          data.matchDateRange.to.slice(0, 4) !== data.matchDateRange.from.slice(0, 4)
                            ? `–${data.matchDateRange.to.slice(0, 4)}`
                            : ""}
                        </span>
                      </>
                    )}
                  </div>

                  {format !== "ALL" && format !== data.effectiveFormat && (
                    <p className="mt-2 inline-block rounded-md border border-[#D97706]/35 bg-[#D97706]/10 px-2.5 py-1 font-mono text-[10.5px] text-[#B45309] dark:border-amber-400/35 dark:bg-amber-400/12 dark:text-[#FBBF24]">
                      No indexed {format} matches at this venue — showing {data.effectiveFormat}.
                    </p>
                  )}
                </div>

                {data.overview.venueBiasIndex !== null && (
                  <div className="rounded-xl border border-[#DCE5F0] bg-[#F4F7FB] px-4 py-2.5 text-right dark:border-white/10 dark:bg-[#0A0F1E]/75">
                    <div className="font-mono text-[9.5px] uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                      Venue Bias Index
                    </div>
                    <div className="font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                      {data.overview.venueBiasIndex.toFixed(3)}
                    </div>
                    <div className="font-mono text-[10px] text-[#64748B] dark:text-slate-400">
                      {fmt(data.overview.avgMatchRuns)} vs {fmt(data.overview.globalParMatchRuns)} par
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-4 grid gap-4 lg:grid-cols-3">
                <div className="space-y-2 lg:col-span-2">
                  <p className="text-xs text-[#64748B] dark:text-slate-400">
                    {data.overview.groundProfileNote}
                  </p>
                  <ul className="space-y-1.5 text-sm text-[#1E293B] dark:text-slate-100/90">
                    {data.summary.findings.map((f, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0E7490] dark:bg-[#22D3EE]" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 rounded-xl border border-[#0E7490]/20 bg-[#0E7490]/6 px-3.5 py-2.5 text-xs text-[#0F172A] dark:border-cyan-400/20 dark:bg-cyan-400/8 dark:text-cyan-50">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0E7490] dark:text-[#22D3EE]">
                      Tactical Takeaway:{" "}
                    </span>
                    {data.summary.tacticalPlan.join(" ")}
                  </div>
                </div>

                {/* On-Demand AI Brief */}
                <div className="flex flex-col justify-between rounded-xl border border-[#D3DCE8] bg-[#F4F7FB]/90 p-4 dark:border-white/10 dark:bg-[#0A0F1E]/70">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#0E7490] dark:text-[#22D3EE]">
                        <Sparkles className="h-3.5 w-3.5" />
                        AI Ground Brief
                      </span>
                      {aiBrief.scopeKey === briefKey && aiBrief.aiStatus && (
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase ${
                            aiBrief.aiStatus === "live"
                              ? "border border-[#0E7490]/30 bg-[#0E7490]/10 text-[#0E7490] dark:border-cyan-400/35 dark:bg-cyan-400/15 dark:text-[#22D3EE]"
                              : "border border-[#D97706]/30 bg-[#D97706]/10 text-[#B45309] dark:border-amber-400/35 dark:bg-amber-400/15 dark:text-[#FBBF24]"
                          }`}
                        >
                          {aiBrief.aiStatus === "live" ? "Live AI" : "Structured Fallback"}
                        </span>
                      )}
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-[#475569] dark:text-slate-300/85">
                      {aiBrief.loading
                        ? "Synthesizing venue patterns from verified historical match records…"
                        : aiBrief.scopeKey === briefKey && aiBrief.text
                        ? aiBrief.text
                        : aiBrief.scopeKey === briefKey && aiBrief.error
                        ? aiBrief.error
                        : "Generate a concise tactical briefing strictly grounded in this venue's verified numbers."}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={generateAiBrief}
                    disabled={aiBrief.loading}
                    className="glow-active mt-3 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[#0E7490]/30 bg-white text-xs font-semibold text-[#0E7490] transition hover:bg-[#0E7490] hover:text-white disabled:opacity-60 dark:border-cyan-400/35 dark:bg-[#11182C] dark:text-[#22D3EE] dark:hover:bg-cyan-400 dark:hover:text-[#0A0F1E]"
                  >
                    {aiBrief.loading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    {aiBrief.loading
                      ? "Generating…"
                      : aiBrief.scopeKey === briefKey && aiBrief.text
                      ? "Regenerate Brief"
                      : "Generate AI Brief"}
                  </button>
                </div>
              </div>
            </section>

            {/* 5-Lens Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto rounded-xl border border-[#D3DCE8] bg-white/85 p-1.5 backdrop-blur-md [scrollbar-width:none] dark:border-white/10 dark:bg-[#11182C]/85">
              {TAB_ITEMS.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-4 text-xs font-semibold transition ${
                      active
                        ? "glow-active bg-[#0E7490] text-white dark:bg-cyan-400 dark:text-[#0A0F1E]"
                        : "text-[#475569] hover:bg-[#EBF0F7] hover:text-[#0F172A] dark:text-slate-300/75 dark:hover:bg-white/[0.06] dark:hover:text-cyan-50"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* TAB 1: OVERVIEW */}
            {activeTab === "overview" && (
              <section className="space-y-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    {
                      label: "Avg Innings Score",
                      value: fmt(data.overview.avgInningsRuns),
                      sub: `${data.batting.inningsCount} innings`,
                    },
                    {
                      label: "Avg 1st Innings",
                      value: fmt(data.overview.avgFirstInnings),
                      sub: "Setting total",
                    },
                    {
                      label: "Avg 2nd Innings",
                      value: fmt(data.overview.avgSecondInnings),
                      sub: "Responding total",
                    },
                    {
                      label: "Decided Matches",
                      value: `${data.overview.decidedMatches} / ${data.overview.indexedMatches}`,
                      sub: `${data.overview.outcomes.draws}D · ${data.overview.outcomes.ties}T · ${data.overview.outcomes.noResults}NR`,
                    },
                  ].map((tile) => (
                    <div
                      key={tile.label}
                      className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-4 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86"
                    >
                      <div className="font-mono text-[10px] uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                        {tile.label}
                      </div>
                      <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                        {tile.value}
                      </div>
                      <div className="mt-0.5 font-mono text-[10.5px] text-[#64748B] dark:text-slate-400">
                        {tile.sub}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Highest / Lowest Innings */}
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-2xl border border-[#0E7490]/25 bg-white/88 p-5 backdrop-blur-md dark:border-cyan-400/25 dark:bg-[#11182C]/86">
                    <div className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0E7490] dark:text-[#22D3EE]">
                      <Trophy className="h-3.5 w-3.5" />
                      Highest Recorded Team Innings
                    </div>
                    {data.overview.highestInnings ? (
                      <div className="mt-2">
                        <div className="font-mono text-3xl font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                          {data.overview.highestInnings.score}/{data.overview.highestInnings.wickets}
                        </div>
                        <div className="mt-1 text-xs text-[#475569] dark:text-slate-300">
                          {data.overview.highestInnings.team} · {data.overview.highestInnings.format}
                          {data.overview.highestInnings.overs !== null
                            ? ` · ${data.overview.highestInnings.overs} ov`
                            : ""}
                          {data.overview.highestInnings.date
                            ? ` · ${data.overview.highestInnings.date}`
                            : ""}
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-[#64748B]">—</p>
                    )}
                  </div>

                  <div className="rounded-2xl border border-[#E11D48]/25 bg-white/88 p-5 backdrop-blur-md dark:border-rose-400/25 dark:bg-[#11182C]/86">
                    <div className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#BE123C] dark:text-[#FB7185]">
                      <Activity className="h-3.5 w-3.5" />
                      Lowest Completed Team Innings
                    </div>
                    {data.overview.lowestInnings ? (
                      <div className="mt-2">
                        <div className="font-mono text-3xl font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                          {data.overview.lowestInnings.score}/{data.overview.lowestInnings.wickets}
                        </div>
                        <div className="mt-1 text-xs text-[#475569] dark:text-slate-300">
                          {data.overview.lowestInnings.team} · {data.overview.lowestInnings.format}
                          {data.overview.lowestInnings.overs !== null
                            ? ` · ${data.overview.lowestInnings.overs} ov`
                            : ""}
                          {data.overview.lowestInnings.date
                            ? ` · ${data.overview.lowestInnings.date}`
                            : ""}
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-[#64748B]">—</p>
                    )}
                  </div>
                </div>

                {/* Match Outcome Distribution Bar */}
                <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                  <h3 className="mb-3 font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                    Match Outcome Distribution ({data.overview.indexedMatches} matches)
                  </h3>
                  {(() => {
                    const o = data.overview.outcomes;
                    const tot = Math.max(data.overview.indexedMatches, 1);
                    const segs = [
                      { label: "Bat First Won", val: o.batFirstWins, cls: "bg-[#0E7490] dark:bg-[#22D3EE]" },
                      { label: "Chase Won", val: o.chaseWins, cls: "bg-[#D97706] dark:bg-[#FBBF24]" },
                      { label: "Draws", val: o.draws, cls: "bg-[#64748B] dark:bg-slate-400" },
                      { label: "Ties", val: o.ties, cls: "bg-[#E11D48] dark:bg-[#FB7185]" },
                      { label: "No Result", val: o.noResults, cls: "bg-[#94A3B8] dark:bg-slate-600" },
                    ].filter((s) => s.val > 0);
                    return (
                      <>
                        <div className="flex h-4 w-full overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                          {segs.map((s) => (
                            <div
                              key={s.label}
                              className={`h-full transition-all duration-500 ${s.cls}`}
                              style={{ width: `${(s.val / tot) * 100}%` }}
                              title={`${s.label}: ${s.val}`}
                            />
                          ))}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-4 font-mono text-[11px] tabular-nums">
                          {segs.map((s) => (
                            <span key={s.label} className="inline-flex items-center gap-1.5 text-[#334155] dark:text-slate-200">
                              <span className={`h-2.5 w-2.5 rounded-sm ${s.cls}`} />
                              {s.label}: <strong>{s.val}</strong> ({Math.round((s.val / tot) * 100)}%)
                            </span>
                          ))}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </section>
            )}

            {/* TAB 2: BATTING CONDITIONS */}
            {activeTab === "batting" && (
              <section className="space-y-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {[
                    ["Avg Runs / Inn", fmt(data.batting.avgRunsPerInnings)],
                    ["Avg Wkts Lost", fmt(data.batting.avgWicketsLost)],
                    ["Strike Rate", fmt(data.batting.strikeRate)],
                    ["Boundary %", fmt(data.batting.boundaryPct, "%")],
                    ["Dot Ball %", fmt(data.batting.dotPct, "%")],
                    ["4s / 6s", `${data.batting.fours} / ${data.batting.sixes}`],
                  ].map(([lbl, val]) => (
                    <div
                      key={lbl}
                      className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-4 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86"
                    >
                      <div className="font-mono text-[9.5px] uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                        {lbl}
                      </div>
                      <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                        {val}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  {/* 1st vs 2nd innings scoring */}
                  <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                        1st vs 2nd Innings Scoring
                      </h3>
                      <span className="rounded-full border border-[#0E7490]/25 bg-[#0E7490]/8 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#0E7490] dark:border-cyan-400/30 dark:text-[#22D3EE]">
                        {data.batting.tempoProfile}
                      </span>
                    </div>
                    <div className="mt-4 space-y-3">
                      {[
                        { label: "1st Innings Avg", val: data.batting.firstInningsAvg, cls: "bg-[#0E7490] dark:bg-[#22D3EE]" },
                        { label: "2nd Innings Avg", val: data.batting.secondInningsAvg, cls: "bg-[#D97706] dark:bg-[#FBBF24]" },
                      ].map((row) => {
                        const max = Math.max(
                          data.batting.firstInningsAvg ?? 0,
                          data.batting.secondInningsAvg ?? 0,
                          100
                        );
                        return (
                          <div key={row.label}>
                            <div className="mb-1 flex justify-between text-xs">
                              <span className="font-medium text-[#334155] dark:text-slate-200">
                                {row.label}
                              </span>
                              <span className="font-mono font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                                {fmt(row.val)}
                              </span>
                            </div>
                            <div className="h-3 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${row.cls}`}
                                style={{ width: `${row.val !== null ? Math.min(100, (row.val / max) * 100) : 0}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* High vs Low Scoring Frequency */}
                  <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                    <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                      High vs Low-Scoring Innings Frequency
                    </h3>
                    {data.batting.thresholds ? (
                      <div className="mt-4 space-y-3">
                        <div>
                          <div className="mb-1 flex justify-between text-xs">
                            <span className="font-medium text-[#0E7490] dark:text-[#22D3EE]">
                              High-Scoring (≥ {data.batting.thresholds.high} runs)
                            </span>
                            <span className="font-mono font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                              {fmt(data.batting.highScoringPct, "%")}
                            </span>
                          </div>
                          <div className="h-3 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                            <div
                              className="h-full rounded-full bg-[#0E7490] dark:bg-[#22D3EE]"
                              style={{ width: `${data.batting.highScoringPct ?? 0}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="mb-1 flex justify-between text-xs">
                            <span className="font-medium text-[#BE123C] dark:text-[#FB7185]">
                              Low-Scoring (≤ {data.batting.thresholds.low} runs)
                            </span>
                            <span className="font-mono font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                              {fmt(data.batting.lowScoringPct, "%")}
                            </span>
                          </div>
                          <div className="h-3 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                            <div
                              className="h-full rounded-full bg-[#E11D48] dark:bg-[#FB7185]"
                              style={{ width: `${data.batting.lowScoringPct ?? 0}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-[#64748B] dark:text-slate-400">
                        Select a single format (T20, ODI, or TEST) to apply format-specific high/low scoring thresholds.
                      </p>
                    )}
                  </div>
                </div>

                {/* Season / Year Scoring Trends */}
                <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                  <div className="mb-4 flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-[#0E7490] dark:text-[#22D3EE]" />
                    <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                      Scoring Trends Across Seasons
                    </h3>
                  </div>
                  {data.batting.seasonTrends.length === 0 ? (
                    <p className="py-4 text-xs text-[#64748B]">No season trend records available.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {data.batting.seasonTrends.map((s) => {
                        const max = Math.max(
                          ...data.batting.seasonTrends.map((x) => x.avgInningsRuns ?? 0),
                          120
                        );
                        return (
                          <div key={s.year} className="grid grid-cols-[64px_1fr_auto] items-center gap-3">
                            <span className="font-mono text-xs font-bold text-[#0F172A] dark:text-cyan-50">
                              {s.year}
                            </span>
                            <div className="h-3 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                              <div
                                className="h-full rounded-full bg-[#0E7490] transition-all duration-500 dark:bg-[#22D3EE]"
                                style={{
                                  width: `${s.avgInningsRuns !== null ? Math.min(100, (s.avgInningsRuns / max) * 100) : 0}%`,
                                }}
                              />
                            </div>
                            <span className="font-mono text-[11px] tabular-nums text-[#475569] dark:text-slate-300">
                              Avg {fmt(s.avgInningsRuns)} · RR {fmt(s.runRate)} ({s.matches}m)
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* TAB 3: BOWLING CONDITIONS */}
            {activeTab === "bowling" && (
              <section className="space-y-5">
                {/* Coverage & Non-Inference Banner */}
                <div className="rounded-2xl border border-[#D97706]/25 bg-[#FFFBEB]/80 p-4 backdrop-blur-md dark:border-amber-400/25 dark:bg-amber-400/8">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309] dark:text-[#FBBF24]" />
                      <div>
                        <div className="text-xs font-semibold text-[#92400E] dark:text-[#FBBF24]">
                          Bowling Style Coverage: {data.bowling.styleCoveragePct}% of balls classified
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#78350F] dark:text-slate-300/85">
                          Unknown bowlers are separated cleanly rather than guessed. Historical bowler success reflects team lineups and quality as well as conditions — do not infer pitch assistance solely from wickets or economy.
                        </p>
                      </div>
                    </div>
                    <div className="h-2.5 w-44 overflow-hidden rounded-full bg-[#FDE68A] dark:bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#0E7490] dark:bg-[#22D3EE]"
                        style={{ width: `${Math.min(100, data.bowling.styleCoveragePct)}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Pace vs Spin Comparison Bars (Classified Only) */}
                {activePace && activeSpin && (
                  <div className="grid gap-4 md:grid-cols-2">
                    {[
                      { label: "Economy (RPO)", pVal: activePace.economy, sVal: activeSpin.economy, max: Math.max(activePace.economy ?? 0, activeSpin.economy ?? 0, 8), suffix: "" },
                      { label: "Bowling Strike Rate (Balls/Wkt)", pVal: activePace.strikeRate, sVal: activeSpin.strikeRate, max: Math.max(activePace.strikeRate ?? 0, activeSpin.strikeRate ?? 0, 30), suffix: "" },
                      { label: "Dot Ball %", pVal: activePace.dotPct, sVal: activeSpin.dotPct, max: 100, suffix: "%" },
                      { label: "Bowling Average", pVal: activePace.average, sVal: activeSpin.average, max: Math.max(activePace.average ?? 0, activeSpin.average ?? 0, 35), suffix: "" },
                    ].map((m) => (
                      <div
                        key={m.label}
                        className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86"
                      >
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                            {m.label} (Classified Only)
                          </span>
                          {(activePace.balls < 60 || activeSpin.balls < 60) && (
                            <span className="rounded-full border border-[#D97706]/35 bg-[#D97706]/10 px-2 py-0.5 font-mono text-[9px] font-semibold text-[#B45309] dark:border-amber-400/35 dark:text-[#FBBF24]">
                              Low sample (&lt;60b)
                            </span>
                          )}
                        </div>
                        <div className="space-y-3">
                          <div>
                            <div className="mb-1 flex justify-between text-xs">
                              <span className="font-semibold text-[#0E7490] dark:text-[#22D3EE]">
                                Pace ({activePace.balls}b)
                              </span>
                              <span className="font-mono font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                                {fmt(m.pVal, m.suffix)}
                              </span>
                            </div>
                            <div className="h-2.5 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                              <div
                                className="h-full rounded-full bg-[#0E7490] dark:bg-[#22D3EE]"
                                style={{ width: `${m.pVal !== null ? Math.min(100, (m.pVal / m.max) * 100) : 0}%` }}
                              />
                            </div>
                          </div>
                          <div>
                            <div className="mb-1 flex justify-between text-xs">
                              <span className="font-semibold text-[#B45309] dark:text-[#FBBF24]">
                                Spin ({activeSpin.balls}b)
                              </span>
                              <span className="font-mono font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                                {fmt(m.sVal, m.suffix)}
                              </span>
                            </div>
                            <div className="h-2.5 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                              <div
                                className="h-full rounded-full bg-[#D97706] dark:bg-[#FBBF24]"
                                style={{ width: `${m.sVal !== null ? Math.min(100, (m.sVal / m.max) * 100) : 0}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Complete 3-Row Style Table */}
                <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                  <h3 className="mb-3 font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                    Pace, Spin &amp; Unknown Bowler Breakdown
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[740px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#DCE5F0] font-mono text-[10px] uppercase tracking-wider text-[#64748B] dark:border-white/10 dark:text-slate-400">
                          <th className="py-2.5">Style</th>
                          <th className="px-2 py-2.5 text-right">Bowlers</th>
                          <th className="px-2 py-2.5 text-right">Balls</th>
                          <th className="px-2 py-2.5 text-right">Share</th>
                          <th className="px-2 py-2.5 text-right">Wkts</th>
                          <th className="px-2 py-2.5 text-right">Wkts/Inn</th>
                          <th className="px-2 py-2.5 text-right">Econ</th>
                          <th className="px-2 py-2.5 text-right">Avg</th>
                          <th className="px-2 py-2.5 text-right">SR</th>
                          <th className="px-2 py-2.5 text-right">Dot%</th>
                          <th className="py-2.5 pl-2 text-right">Wkt%</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EBF0F7] dark:divide-white/[0.06]">
                        {data.bowling.styles.map((s) => (
                          <tr key={s.style}>
                            <td className="py-3">
                              <span className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${styleBadgeCls(s.style)}`}>
                                {styleLabel(s.style)}
                              </span>
                            </td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums">{s.bowlers}</td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums font-medium">{s.balls}</td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums">{s.ballSharePct}%</td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums font-semibold text-[#BE123C] dark:text-[#FB7185]">{s.wickets}</td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums">{fmt(s.wicketsPerInning)}</td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums font-semibold">{fmt(s.economy)}</td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums">{fmt(s.average)}</td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums">{fmt(s.strikeRate)}</td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums">{fmt(s.dotPct, "%")}</td>
                            <td className="py-3 pl-2 text-right font-mono tabular-nums">{fmt(s.wicketPct, "%")}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Phase Bowling & Team Boundary Concession */}
                <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                      Phase-Wise Bowling &amp; Scoring Pressure
                    </h3>
                    <span className="font-mono text-[10.5px] text-[#64748B] dark:text-slate-400">
                      Team Bnd Conceded: {fmt(data.bowling.teamBoundaryConcessionPct, "%")}
                    </span>
                  </div>
                  <p className="mb-4 text-[11px] text-[#64748B] dark:text-slate-400">
                    {data.bowling.boundaryConcessionNote}
                  </p>
                  <div className="grid gap-4 md:grid-cols-3">
                    {data.bowling.phases.map((p) => (
                      <div
                        key={p.key}
                        className="rounded-xl border border-[#DCE5F0] bg-[#F4F7FB]/80 p-4 dark:border-white/10 dark:bg-[#0A0F1E]/65"
                      >
                        <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0E7490] dark:text-[#22D3EE]">
                          {p.label}
                        </div>
                        <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                          {fmt(p.runRate)} <span className="text-xs font-normal text-[#64748B]">RPO</span>
                        </div>
                        <div className="mt-3 grid grid-cols-3 gap-2 text-center font-mono text-[10.5px] tabular-nums">
                          <div className="rounded-lg bg-white p-2 dark:bg-[#11182C]">
                            <div className="text-[9px] text-[#64748B]">WKTS/INN</div>
                            <div className="font-bold text-[#BE123C] dark:text-[#FB7185]">{fmt(p.wicketsPerInning)}</div>
                          </div>
                          <div className="rounded-lg bg-white p-2 dark:bg-[#11182C]">
                            <div className="text-[9px] text-[#64748B]">DOT%</div>
                            <div className="font-bold text-[#0F172A] dark:text-cyan-50">{fmt(p.dotPct, "%")}</div>
                          </div>
                          <div className="rounded-lg bg-white p-2 dark:bg-[#11182C]">
                            <div className="text-[9px] text-[#64748B]">BND%</div>
                            <div className="font-bold text-[#B45309] dark:text-[#FBBF24]">{fmt(p.boundaryPct, "%")}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {/* TAB 4: TOSS & OUTCOMES */}
            {activeTab === "toss" && (
              <section className="space-y-5">
                <div className="rounded-2xl border border-[#0E7490]/25 bg-[#ECFEFF]/60 p-4 text-xs text-[#0E7490] dark:border-cyan-400/25 dark:bg-cyan-400/8 dark:text-cyan-100">
                  <strong>Correlation, Not Causation:</strong> Winning the toss allows a team to choose bat or field, but match outcomes depend on team strength, conditions, dew, and execution. Percentages below show historical association only.
                </div>

                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  {[
                    ["Toss Winner Won Match", fmt(data.toss.tossWinnerWinPct, "%"), `${data.toss.tossWinnerWon} of ${data.toss.decidedMatches} decided`],
                    ["Batting First Won", fmt(data.toss.batFirstWinPct, "%"), `${data.toss.batFirstWins} wins`],
                    ["Chasing Won", fmt(data.toss.chaseWinPct, "%"), `${data.toss.chaseWins} wins`],
                    ["Chose Field / Bat", `${data.toss.choseField} / ${data.toss.choseBat}`, `${data.toss.totalMatches} total tosses`],
                  ].map(([lbl, val, sub]) => (
                    <div
                      key={lbl}
                      className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-4 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86"
                    >
                      <div className="font-mono text-[9.5px] uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                        {lbl}
                      </div>
                      <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                        {val}
                      </div>
                      <div className="mt-0.5 font-mono text-[10.5px] text-[#64748B] dark:text-slate-400">
                        {sub}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {[
                    {
                      label: "Win % After Choosing to Bat",
                      pct: data.toss.choseBatWinPct,
                      detail: `${data.toss.choseBatWins} won of ${data.toss.choseBatDecided} decided (${data.toss.choseBat} total chose bat)`,
                      cls: "bg-[#0E7490] dark:bg-[#22D3EE]",
                    },
                    {
                      label: "Win % After Choosing to Field",
                      pct: data.toss.choseFieldWinPct,
                      detail: `${data.toss.choseFieldWins} won of ${data.toss.choseFieldDecided} decided (${data.toss.choseField} total chose field)`,
                      cls: "bg-[#D97706] dark:bg-[#FBBF24]",
                    },
                  ].map((c) => (
                    <div
                      key={c.label}
                      className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="text-sm font-bold text-[#0F172A] dark:text-cyan-50">{c.label}</h3>
                        <span className="font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                          {fmt(c.pct, "%")}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-[#64748B] dark:text-slate-400">{c.detail}</p>
                      <div className="mt-3 h-3 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                        <div className={`h-full rounded-full ${c.cls}`} style={{ width: `${c.pct ?? 0}%` }} />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Format-Specific Toss Table */}
                <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                  <h3 className="mb-3 font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                    Format-Specific Toss Impact at {data.venue}
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#DCE5F0] font-mono text-[10px] uppercase tracking-wider text-[#64748B] dark:border-white/10 dark:text-slate-400">
                          <th className="py-2.5">Format</th>
                          <th className="px-2 py-2.5 text-right">Matches</th>
                          <th className="px-2 py-2.5 text-right">Decided</th>
                          <th className="px-2 py-2.5 text-right">Toss W Win%</th>
                          <th className="px-2 py-2.5 text-right">Chose Bat</th>
                          <th className="px-2 py-2.5 text-right">Chose Field</th>
                          <th className="px-2 py-2.5 text-right">Opt Bat Win%</th>
                          <th className="px-2 py-2.5 text-right">Opt Field Win%</th>
                          <th className="px-2 py-2.5 text-right">Bat 1st Win%</th>
                          <th className="py-2.5 pl-2 text-right">Chase Win%</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EBF0F7] dark:divide-white/[0.06]">
                        {data.toss.byFormat.map((row) => (
                          <tr key={row.format}>
                            <td className="py-3 font-mono font-bold text-[#0E7490] dark:text-[#22D3EE]">
                              {row.format}
                            </td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums">{row.matches}</td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums">{row.decided}</td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums font-semibold">{fmt(row.tossWinnerWinPct, "%")}</td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums">{row.choseBat}</td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums">{row.choseField}</td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums">{fmt(row.choseBatWinPct, "%")}</td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums">{fmt(row.choseFieldWinPct, "%")}</td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums">{fmt(row.batFirstWinPct, "%")}</td>
                            <td className="py-3 pl-2 text-right font-mono tabular-nums">{fmt(row.chaseWinPct, "%")}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}

            {/* TAB 5: INNINGS & CHASE */}
            {activeTab === "chase" && (
              <section className="space-y-5">
                {!data.chase.supported ? (
                  <div className="rounded-2xl border border-[#D97706]/30 bg-[#FFFBEB]/85 p-6 text-center dark:border-amber-400/30 dark:bg-amber-400/8">
                    <BarChart3 className="mx-auto h-7 w-7 text-[#B45309] dark:text-[#FBBF24]" />
                    <h3 className="mt-2 font-display text-base font-bold text-[#92400E] dark:text-[#FBBF24]">
                      Select T20 or ODI for Chase Intelligence
                    </h3>
                    <p className="mx-auto mt-1 max-w-lg text-xs text-[#78350F] dark:text-slate-300">
                      {data.chase.unsupportedReason}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                      {[
                        [
                          "Chase Success Rate",
                          fmt(data.chase.chaseSuccessPct, "%"),
                          `${data.chase.successfulChases}W – ${data.chase.unsuccessfulChases}L (${data.chase.reconciledMatches} reconciled)`,
                        ],
                        [
                          "Avg Successful Chase",
                          fmt(data.chase.avgSuccessfulChase),
                          data.chase.dlsOrAdjustedExcluded > 0
                            ? `${data.chase.dlsOrAdjustedExcluded} DLS/adjusted excluded`
                            : "Runs scored in won chases",
                        ],
                        ["Avg Failed Chase", fmt(data.chase.avgUnsuccessfulChase), "Runs scored in lost chases"],
                        ["Avg Wkts Left (Won)", fmt(data.chase.avgWicketsRemainingWon), "In hand on successful chase"],
                      ].map(([lbl, val, sub]) => (
                        <div
                          key={lbl}
                          className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-4 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86"
                        >
                          <div className="font-mono text-[9.5px] uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                            {lbl}
                          </div>
                          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                            {val}
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] text-[#64748B] dark:text-slate-400">
                            {sub}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="grid gap-5 lg:grid-cols-2">
                      {/* 1st vs 2nd Innings Score Distribution */}
                      <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                        <h3 className="mb-3 font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                          1st vs 2nd Innings Score Distribution
                        </h3>
                        <div className="space-y-3">
                          {data.chase.scoreDistribution.map((b) => {
                            const max = Math.max(
                              ...data.chase.scoreDistribution.flatMap((x) => [x.firstInnings, x.secondInnings]),
                              1
                            );
                            return (
                              <div key={b.label} className="space-y-1">
                                <div className="flex justify-between font-mono text-[11px]">
                                  <span className="font-semibold text-[#0F172A] dark:text-cyan-50">{b.label}</span>
                                  <span className="text-[#64748B] dark:text-slate-400">
                                    1st: {b.firstInnings} · 2nd: {b.secondInnings}
                                  </span>
                                </div>
                                <div className="grid gap-1">
                                  <div className="h-2 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                                    <div
                                      className="h-full rounded-full bg-[#0E7490] dark:bg-[#22D3EE]"
                                      style={{ width: `${(b.firstInnings / max) * 100}%` }}
                                    />
                                  </div>
                                  <div className="h-2 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                                    <div
                                      className="h-full rounded-full bg-[#D97706] dark:bg-[#FBBF24]"
                                      style={{ width: `${(b.secondInnings / max) * 100}%` }}
                                    />
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        <div className="mt-3 flex gap-4 font-mono text-[10px] text-[#64748B] dark:text-slate-400">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full bg-[#0E7490] dark:bg-[#22D3EE]" /> 1st Innings
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full bg-[#D97706] dark:bg-[#FBBF24]" /> 2nd Innings
                          </span>
                        </div>
                      </div>

                      {/* Target Range Difficulty */}
                      <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                        <h3 className="mb-3 font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                          Chasing Difficulty by Target Range
                        </h3>
                        <div className="space-y-3">
                          {data.chase.targetRanges.map((t) => (
                            <div
                              key={t.range}
                              className="rounded-xl border border-[#DCE5F0] bg-[#F4F7FB]/80 p-3 dark:border-white/10 dark:bg-[#0A0F1E]/65"
                            >
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-mono font-bold text-[#0F172A] dark:text-cyan-50">
                                  Target {t.range}
                                </span>
                                <span className="font-mono tabular-nums text-[#475569] dark:text-slate-300">
                                  {t.attempts > 0
                                    ? `${t.won}/${t.attempts} won (${fmt(t.successPct, "%")})`
                                    : "No attempts"}
                                </span>
                              </div>
                              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                                <div
                                  className="h-full rounded-full bg-[#0E7490] dark:bg-[#22D3EE]"
                                  style={{ width: `${t.successPct ?? 0}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Run-Rate Patterns: Successful vs Unsuccessful Chases */}
                    <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                      <h3 className="mb-3 font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                        Chase Phase Run-Rate Patterns (Won vs Lost Chases)
                      </h3>
                      <div className="grid gap-4 md:grid-cols-3">
                        {data.chase.phaseRunRates.map((p) => (
                          <div
                            key={p.label}
                            className="rounded-xl border border-[#DCE5F0] bg-[#F4F7FB]/80 p-4 dark:border-white/10 dark:bg-[#0A0F1E]/65"
                          >
                            <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                              {p.label}
                            </div>
                            <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                              <div className="rounded-lg bg-white p-2.5 dark:bg-[#11182C]">
                                <div className="text-[9px] uppercase text-[#0E7490] dark:text-[#22D3EE]">
                                  Won RR
                                </div>
                                <div className="mt-0.5 text-lg font-bold text-[#0F172A] dark:text-cyan-50">
                                  {fmt(p.wonRunRate)}
                                </div>
                              </div>
                              <div className="rounded-lg bg-white p-2.5 dark:bg-[#11182C]">
                                <div className="text-[9px] uppercase text-[#BE123C] dark:text-[#FB7185]">
                                  Lost RR
                                </div>
                                <div className="mt-0.5 text-lg font-bold text-[#0F172A] dark:text-cyan-50">
                                  {fmt(p.lostRunRate)}
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </section>
            )}
          </div>
        )}

        {/* Honest Data Scope Footer (Zero vendor/DB/table names) */}
        <footer className="mt-8 rounded-xl border border-[#D3DCE8] bg-white/75 px-4 py-3 text-[11px] text-[#475569] backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/65 dark:text-slate-300/70">
          Venue metrics reflect indexed international and franchise matches rather than complete ground histories. Country labels are omitted when not present in match metadata. Grounds with fewer than 4 indexed matches remain labeled Insufficient Sample, and bowlers without verified pace/spin data remain labeled Unknown.
        </footer>
      </main>
    </div>
  );
}
