"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Flame,
  Info,
  Loader2,
  MapPin,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Users,
  X,
  Zap,
} from "lucide-react";
import { AppNavbar } from "./AppNavbar";
import { useTelemetry } from "./TelemetryProvider";
import type {
  OverDeltaPoint,
  ReconciliationCheck,
  ScorecardInning,
  TeamMatchComparison,
  TurningPointEvent,
} from "@/lib/matchEngine";
import type { EnrichedMatchupRow } from "@/lib/matchupEngine";
import type { VenueSampleTier, VenueStyleLabel, VenueStyleStats, VenuePhaseStats } from "@/lib/venueEngine";

type MatchTab = "overview" | "teams" | "players" | "matchups" | "venue" | "momentum" | "scorecard";
type FormatFilter = "ALL" | "T20" | "ODI" | "TEST";

export interface MatchListItem {
  matchId: string;
  league: string;
  format: string;
  eventName: string;
  season: string | null;
  matchDate: string | null;
  venue: string;
  city: string | null;
  team1: string;
  team2: string;
  winner: string | null;
  resultText: string;
  scores: Array<{ team: string; score: string; overs: number | null }>;
}

interface MatchPayload {
  match: {
    matchId: string;
    league: string;
    format: string;
    season: string | null;
    eventName: string;
    matchDate: string | null;
    venue: string;
    city: string | null;
    team1: string;
    team2: string;
    tossWinner: string | null;
    tossDecision: string | null;
    winner: string | null;
    resultText: string;
    oversLimit: number | null;
    statusLabel: string;
    isDls: boolean;
    hasSuperOver: boolean;
    inningsSummary: Array<{
      inning?: number;
      team?: string;
      runs?: number;
      wickets?: number;
      overs?: number;
      extras?: number;
      run_rate?: number;
    }>;
  };
  teams: TeamMatchComparison[];
  battingPlayers: Array<{
    player: string;
    team: string;
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    dots: number;
    dismissals: number;
    innings: number;
    sr: number | null;
    dotPct: number | null;
    historical: {
      matches: number;
      runs: number;
      average: number | null;
      sr: number | null;
      bpd: number | null;
      bpb: number | null;
      dotPct: number | null;
      recentRuns: number[];
    } | null;
  }>;
  bowlingPlayers: Array<{
    player: string;
    team: string;
    balls: number;
    maidens: number;
    runs: number;
    wickets: number;
    dots: number;
    wides: number;
    noballs: number;
    style: VenueStyleLabel;
    overs: string;
    economy: number | null;
    sr: number | null;
    dotPct: number | null;
    historical: {
      balls: number;
      wickets: number;
      economy: number | null;
      recentWickets: number[];
    } | null;
  }>;
  matchups: EnrichedMatchupRow[];
  venueIntel: {
    venue: string;
    city: string | null;
    format: string;
    indexedMatches: number;
    sampleTier: VenueSampleTier;
    sampleLabel: string;
    venueBiasIndex: number | null;
    groundProfile: string;
    avgFirstInnings: number | null;
    avgSecondInnings: number | null;
    battingSr: number | null;
    battingDotPct: number | null;
    battingBoundaryPct: number | null;
    styleCoveragePct: number;
    styles: VenueStyleStats[];
    phases: VenuePhaseStats[];
    tossWinnerWinPct: number | null;
    batFirstWinPct: number | null;
    chaseWinPct: number | null;
    chaseSuccessPct: number | null;
    chaseSupported: boolean;
    reconciledChases: number;
  } | null;
  overDeltas: Array<{ inning: number; team: string; points: OverDeltaPoint[] }>;
  turningPoints: TurningPointEvent[];
  reconciliation: ReconciliationCheck[];
  assessment: { observedFacts: string[]; interpretations: string[] };
  scorecard: ScorecardInning[];
}

const STORAGE_KEY = "crease-matches-state";
const FORMAT_OPTIONS: FormatFilter[] = ["ALL", "T20", "ODI", "TEST"];

const TAB_ITEMS: Array<{ id: MatchTab; label: string; icon: typeof Trophy }> = [
  { id: "overview", label: "Overview", icon: Trophy },
  { id: "teams", label: "Teams", icon: Shield },
  { id: "players", label: "Players", icon: Users },
  { id: "matchups", label: "Matchups", icon: Swords },
  { id: "venue", label: "Venue", icon: MapPin },
  { id: "momentum", label: "Phases & Momentum", icon: Activity },
  { id: "scorecard", label: "Scorecard", icon: ClipboardList },
];

const QUICK_AI_PROMPTS = [
  "Why did this team win?",
  "Which player made the biggest contribution?",
  "Which bowling spell changed the match?",
  "How did the venue influence scoring?",
  "Which phase had the biggest impact?",
];

function fmt(val: number | null | undefined, suffix = ""): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  return `${val}${suffix}`;
}

function styleLabel(st: VenueStyleLabel): string {
  if (st === "pace") return "Pace";
  if (st === "spin") return "Spin";
  return "Unknown";
}

function styleCls(st: VenueStyleLabel): string {
  if (st === "pace") {
    return "border-[#0E7490]/30 bg-[#0E7490]/10 text-[#0E7490] dark:border-cyan-400/35 dark:bg-cyan-400/12 dark:text-[#22D3EE]";
  }
  if (st === "spin") {
    return "border-[#D97706]/35 bg-[#D97706]/10 text-[#B45309] dark:border-amber-400/35 dark:bg-amber-400/12 dark:text-[#FBBF24]";
  }
  return "border-[#CBD5E1] bg-[#EBF0F7] text-[#475569] dark:border-white/15 dark:bg-white/[0.06] dark:text-slate-300/75";
}

function WormSvg({
  overDeltas,
}: {
  overDeltas: Array<{ inning: number; team: string; points: OverDeltaPoint[] }>;
}) {
  const series = overDeltas.slice(0, 4).filter((s) => s.points.length > 0);
  if (series.length === 0) return null;

  const width = 760;
  const height = 220;
  const padL = 44;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxOver = Math.max(...series.flatMap((s) => s.points.map((p) => p.over)), 10);
  const maxRuns = Math.max(...series.flatMap((s) => s.points.map((p) => p.cumRuns)), 50);

  const x = (ov: number) => padL + (ov / maxOver) * innerW;
  const y = (rn: number) => padT + innerH - (rn / maxRuns) * innerH;
  const colors = ["#22D3EE", "#FBBF24", "#FB7185", "#A78BFA"];

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[220px] w-full min-w-[520px]">
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const val = Math.round(maxRuns * f);
          const gy = y(val);
          return (
            <g key={f}>
              <line
                x1={padL}
                y1={gy}
                x2={width - padR}
                y2={gy}
                stroke="currentColor"
                strokeOpacity="0.12"
                strokeDasharray="3 4"
                className="text-slate-500"
              />
              <text
                x={padL - 8}
                y={gy + 3}
                textAnchor="end"
                className="fill-[#64748B] font-mono text-[9.5px] dark:fill-slate-400"
              >
                {val}
              </text>
            </g>
          );
        })}

        {[1, Math.round(maxOver * 0.25), Math.round(maxOver * 0.5), Math.round(maxOver * 0.75), maxOver]
          .filter((v, i, a) => v > 0 && a.indexOf(v) === i)
          .map((ov) => (
            <text
              key={ov}
              x={x(ov)}
              y={height - 10}
              textAnchor="middle"
              className="fill-[#64748B] font-mono text-[9.5px] dark:fill-slate-400"
            >
              Ov {ov}
            </text>
          ))}

        {series.map((s, idx) => {
          const path = [`M ${x(0)} ${y(0)}`, ...s.points.map((p) => `L ${x(p.over)} ${y(p.cumRuns)}`)].join(" ");
          return (
            <g key={`${s.inning}-${s.team}`}>
              <path
                d={path}
                fill="none"
                stroke={colors[idx]}
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {s.points
                .filter((p) => p.overWickets > 0)
                .map((p) => (
                  <circle
                    key={`${s.inning}-w-${p.over}`}
                    cx={x(p.over)}
                    cy={y(p.cumRuns)}
                    r={p.overWickets >= 2 ? 5 : 3.5}
                    className="fill-[#E11D48] stroke-white dark:fill-[#FB7185] dark:stroke-[#0A0F1E]"
                    strokeWidth="1.2"
                  >
                    <title>{`${s.team} Ov ${p.over}: ${p.overWickets} wkt(s) (${p.cumRuns}/${p.cumWickets})`}</title>
                  </circle>
                ))}
            </g>
          );
        })}
      </svg>
      <div className="mt-2 flex flex-wrap items-center gap-4 font-mono text-[10.5px] text-[#475569] dark:text-slate-300">
        {series.map((s, idx) => (
          <span key={s.inning} className="inline-flex items-center gap-1.5">
            <span className="h-2 w-4 rounded-full" style={{ backgroundColor: colors[idx] }} />
            Inn {s.inning}: {s.team}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#E11D48] dark:bg-[#FB7185]" />
          Wicket over (larger = 2+)
        </span>
      </div>
    </div>
  );
}

interface MatchIntelligenceHubProps {
  totalIndexedMatches: number;
  initialMatches: MatchListItem[];
  availableYears: string[];
}

export function MatchIntelligenceHub({
  totalIndexedMatches,
  initialMatches,
  availableYears,
}: MatchIntelligenceHubProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { openAiWithPrompt } = useTelemetry();

  const [selectedId, setSelectedId] = useState("");
  const [activeTab, setActiveTab] = useState<MatchTab>("overview");
  const [hydrated, setHydrated] = useState(false);

  // Discovery filters
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState<FormatFilter>("ALL");
  const [year, setYear] = useState("ALL");
  const [list, setList] = useState<MatchListItem[]>(initialMatches);
  const [listLoading, setListLoading] = useState(false);

  // Active match detail
  const [data, setData] = useState<MatchPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // On-demand AI brief
  const [aiBrief, setAiBrief] = useState<{
    loading: boolean;
    text: string | null;
    aiStatus: "live" | "fallback" | null;
    matchId: string | null;
    question: string;
  }>({ loading: false, text: null, aiStatus: null, matchId: null, question: "" });

  // Restore URL -> localStorage
  useEffect(() => {
    const urlId = searchParams.get("id") || "";
    const urlTab = searchParams.get("tab") as MatchTab;
    const validTab = TAB_ITEMS.some((t) => t.id === urlTab) ? urlTab : null;
    if (urlId || validTab) {
      if (urlId) setSelectedId(urlId);
      if (validTab) setActiveTab(validTab);
      setHydrated(true);
      return;
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw) as { id?: string; tab?: MatchTab };
        if (s.id) setSelectedId(s.id);
        if (s.tab && TAB_ITEMS.some((t) => t.id === s.tab)) setActiveTab(s.tab);
      }
    } catch {
      // ignore
    } finally {
      setHydrated(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist URL + localStorage
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ id: selectedId, tab: activeTab }));
    } catch {
      // ignore
    }
    const params = new URLSearchParams();
    if (selectedId) params.set("id", selectedId);
    if (activeTab !== "overview") params.set("tab", activeTab);
    const qs = params.toString();
    router.replace(qs ? `/matches?${qs}` : "/matches", { scroll: false });
  }, [selectedId, activeTab, hydrated, router]);

  // Search matches server-side
  useEffect(() => {
    if (!hydrated || selectedId) return;
    const hasFilter = query.trim().length > 0 || format !== "ALL" || year !== "ALL";
    if (!hasFilter) {
      setList(initialMatches);
      return;
    }
    const timer = setTimeout(async () => {
      setListLoading(true);
      try {
        const res = await fetch(
          `/api/match-intelligence?mode=search&q=${encodeURIComponent(
            query.trim()
          )}&format=${encodeURIComponent(format)}&year=${encodeURIComponent(year)}`
        );
        if (res.ok) {
          const j = (await res.json()) as { matches?: MatchListItem[] };
          setList(j.matches ?? []);
        }
      } catch {
        setList([]);
      } finally {
        setListLoading(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query, format, year, hydrated, selectedId, initialMatches]);

  // Fetch full match intelligence
  const loadMatch = useCallback(async (id: string) => {
    if (!id) {
      setData(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/match-intelligence?mode=match&id=${encodeURIComponent(id)}`);
      const json = await res.json();
      if (!res.ok) {
        setData(null);
        setError(json.error || "Unable to load match intelligence.");
        return;
      }
      setData(json as MatchPayload);
    } catch {
      setData(null);
      setError("Connection issue while loading match intelligence. Please retry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    loadMatch(selectedId);
  }, [hydrated, selectedId, loadMatch]);

  const generateBrief = async (customQ?: string) => {
    if (!data) return;
    const q = (customQ ?? "").trim();
    setAiBrief({ loading: true, text: null, aiStatus: null, matchId: data.match.matchId, question: q });
    try {
      const res = await fetch("/api/match-intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matchId: data.match.matchId, question: q || undefined }),
      });
      const json = await res.json();
      setAiBrief({
        loading: false,
        text: json.brief || "Unable to generate brief right now.",
        aiStatus: json.aiStatus === "live" ? "live" : "fallback",
        matchId: data.match.matchId,
        question: q,
      });
    } catch {
      setAiBrief({
        loading: false,
        text: "Unable to reach briefing service right now.",
        aiStatus: "fallback",
        matchId: data.match.matchId,
        question: q,
      });
    }
  };

  const resetSelection = () => {
    setSelectedId("");
    setActiveTab("overview");
    setData(null);
    setError(null);
    setAiBrief({ loading: false, text: null, aiStatus: null, matchId: null, question: "" });
  };

  return (
    <div className="min-h-screen">
      <AppNavbar />
      <main className="mx-auto max-w-[1440px] px-4 pb-20 pt-6 sm:px-6 lg:px-8">
        {/* Header Shell */}
        <section className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 shadow-sm backdrop-blur-md sm:p-6 dark:border-white/10 dark:bg-[#11182C]/86">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[#0E7490]/25 bg-[#0E7490]/8 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#0E7490] dark:border-cyan-400/30 dark:bg-cyan-400/10 dark:text-[#22D3EE]">
                <Trophy className="h-3 w-3" />
                Match Intelligence Centre
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl dark:text-cyan-50">
                {selectedId && data
                  ? `${data.match.team1} vs ${data.match.team2}`
                  : "Complete Match, Team, Player & Venue Context"}
              </h1>
              <p className="mt-1 max-w-2xl text-sm text-[#475569] dark:text-slate-300/75">
                {selectedId && data
                  ? `${data.match.eventName} · ${data.match.venue}${data.match.city ? `, ${data.match.city}` : ""} · ${data.match.matchDate || ""}`
                  : "Search indexed matches by team, tournament, venue, format, or year to explore integrated player, matchup, venue, and momentum intelligence."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="rounded-lg border border-[#D3DCE8] bg-[#F4F7FB] px-3 py-1.5 font-mono text-[10.5px] tabular-nums text-[#475569] dark:border-white/10 dark:bg-[#0A0F1E]/75 dark:text-slate-300/80">
                {totalIndexedMatches.toLocaleString()} indexed matches
              </div>
              {selectedId && (
                <button
                  type="button"
                  onClick={resetSelection}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#475569] transition hover:border-[#0E7490] hover:text-[#0F172A] dark:border-white/15 dark:bg-[#18223D] dark:text-slate-200"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  All Matches
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  openAiWithPrompt(
                    data
                      ? `Explain the key turning points and contributions in ${data.match.team1} vs ${data.match.team2} (${data.match.format}, ${data.match.matchDate}).`
                      : "Summarize notable recent matches in our indexed dataset."
                  )
                }
                className="glow-active inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0E7490] px-3 text-xs font-semibold text-white transition hover:bg-[#155E75] dark:bg-cyan-400 dark:text-[#0A0F1E]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Ask AI
              </button>
            </div>
          </div>

          {/* Search & Filters (visible on discovery screen) */}
          {!selectedId && (
            <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-end">
              <div className="relative flex-1 min-w-[240px]">
                <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#64748B] dark:text-slate-300/65">
                  Search Team, Competition, or Venue
                </label>
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#0E7490] dark:text-[#22D3EE]" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="e.g., India, Australia, IPL, Wankhede, Big Bash…"
                    className="h-10 w-full rounded-xl border border-[#CBD5E1] bg-white pl-9 pr-9 text-sm text-[#0F172A] outline-none transition placeholder:text-[#94A3B8] focus:border-[#0E7490] focus:ring-2 focus:ring-[#0E7490]/15 dark:border-white/15 dark:bg-[#11182C] dark:text-cyan-50 dark:placeholder:text-slate-400/55 dark:focus:border-[#22D3EE]"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      aria-label="Clear match search"
                      className="absolute right-2.5 rounded-md p-0.5 text-[#64748B] hover:bg-[#EBF0F7] dark:text-slate-400 dark:hover:bg-white/10"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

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
                          : "text-[#475569] hover:text-[#0F172A] dark:text-slate-300/70"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#64748B] dark:text-slate-300/65">
                  Year
                </label>
                <select
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  className="h-10 rounded-xl border border-[#CBD5E1] bg-white px-3 font-mono text-xs text-[#0F172A] outline-none focus:border-[#0E7490] dark:border-white/15 dark:bg-[#11182C] dark:text-cyan-50"
                >
                  <option value="ALL">All Years</option>
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </section>

        {/* MATCH DISCOVERY GRID */}
        {!selectedId && (
          <section className="mt-6">
            {listLoading ? (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div key={i} className="skeleton-shimmer h-36 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
                ))}
              </div>
            ) : list.length === 0 ? (
              <div className="rounded-2xl border border-[#D3DCE8] bg-white/85 p-10 text-center dark:border-white/10 dark:bg-[#11182C]/82">
                <Search className="mx-auto h-7 w-7 text-[#64748B]" />
                <h2 className="mt-3 font-display text-base font-bold text-[#0F172A] dark:text-cyan-50">
                  No indexed matches match these filters
                </h2>
                <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400">
                  Try clearing your search or selecting ALL formats and years.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {list.map((m) => (
                  <button
                    key={m.matchId}
                    type="button"
                    onClick={() => setSelectedId(m.matchId)}
                    className="group flex flex-col justify-between rounded-2xl border border-[#D3DCE8] bg-white/86 p-4 text-left backdrop-blur-md transition hover:border-[#0E7490]/50 hover:shadow-md dark:border-white/10 dark:bg-[#11182C]/84 dark:hover:border-cyan-400/45"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                        <span className="truncate text-[#0E7490] dark:text-[#22D3EE]">{m.eventName}</span>
                        <span className="shrink-0 rounded border border-[#CBD5E1] px-1.5 py-0.5 text-[9.5px] dark:border-white/15">
                          {m.format}
                        </span>
                      </div>
                      <h3 className="mt-2 font-display text-[15px] font-bold text-[#0F172A] group-hover:text-[#0E7490] dark:text-cyan-50 dark:group-hover:text-[#22D3EE]">
                        {m.team1} vs {m.team2}
                      </h3>
                      <div className="mt-2 space-y-1 font-mono text-[11.5px] tabular-nums text-[#334155] dark:text-slate-200">
                        {m.scores.map((sc, i) => (
                          <div key={i} className="flex justify-between gap-2">
                            <span className="truncate text-[#475569] dark:text-slate-300/80">{sc.team}</span>
                            <span className="shrink-0 font-bold">
                              {sc.score}
                              {sc.overs !== null ? ` (${sc.overs})` : ""}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-3 border-t border-[#EBF0F7] pt-2.5 dark:border-white/[0.06]">
                      <div className="truncate text-[11.5px] font-semibold text-[#0E7490] dark:text-[#22D3EE]">
                        {m.resultText}
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2 font-mono text-[10px] text-[#64748B] dark:text-slate-400">
                        <span className="truncate">{m.venue}</span>
                        <span className="shrink-0">{m.matchDate || ""}</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* SELECTED MATCH LOADING */}
        {selectedId && loading && (
          <section className="mt-6 space-y-4">
            <div className="skeleton-shimmer h-36 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
            <div className="grid gap-4 md:grid-cols-2">
              <div className="skeleton-shimmer h-44 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
              <div className="skeleton-shimmer h-44 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
            </div>
          </section>
        )}

        {/* ERROR */}
        {selectedId && !loading && error && (
          <section className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E11D48]/30 bg-[#FFF1F2]/90 p-5 text-[#9F1239] dark:border-rose-400/30 dark:bg-rose-500/10 dark:text-rose-200">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold">Match lookup failed</h3>
                <p className="mt-0.5 text-xs">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => loadMatch(selectedId)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-current/25 bg-white/80 px-3 text-xs font-semibold"
            >
              Retry
            </button>
          </section>
        )}

        {/* SELECTED MATCH INTELLIGENCE WORKSPACE */}
        {selectedId && !loading && data && (
          <div className="mt-6 space-y-5">
            {/* Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto rounded-xl border border-[#D3DCE8] bg-white/85 p-1.5 backdrop-blur-md [scrollbar-width:none] dark:border-white/10 dark:bg-[#11182C]/85">
              {TAB_ITEMS.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition ${
                      active
                        ? "glow-active bg-[#0E7490] text-white dark:bg-cyan-400 dark:text-[#0A0F1E]"
                        : "text-[#475569] hover:bg-[#EBF0F7] hover:text-[#0F172A] dark:text-slate-300/75 dark:hover:bg-white/[0.06]"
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
                {/* Match Summary Banner */}
                <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                  <div className="mb-4 flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-[#D97706]/35 bg-[#D97706]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#B45309] dark:border-amber-400/35 dark:text-[#FBBF24]">
                      {data.match.statusLabel}
                    </span>
                    <span className="rounded-full border border-[#0E7490]/30 bg-[#0E7490]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#0E7490] dark:border-cyan-400/35 dark:text-[#22D3EE]">
                      {data.match.format}
                    </span>
                    {data.match.isDls && (
                      <span className="rounded-full border border-[#E11D48]/35 bg-[#E11D48]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#BE123C] dark:border-rose-400/35 dark:text-[#FB7185]">
                        Adjusted / DLS Result
                      </span>
                    )}
                    {data.match.hasSuperOver && (
                      <span className="rounded-full border border-[#D97706]/35 bg-[#D97706]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#B45309] dark:text-[#FBBF24]">
                        Includes Super Over
                      </span>
                    )}
                    {data.match.tossWinner && (
                      <span className="ml-auto font-mono text-[10.5px] text-[#64748B] dark:text-slate-400">
                        Toss: {data.match.tossWinner} chose {data.match.tossDecision}
                      </span>
                    )}
                  </div>

                  {/* Innings-by-innings tiles */}
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {data.match.inningsSummary.map((inn, i) => (
                      <div
                        key={i}
                        className="rounded-xl border border-[#DCE5F0] bg-[#F4F7FB]/85 p-3.5 dark:border-white/10 dark:bg-[#0A0F1E]/70"
                      >
                        <div className="font-mono text-[9.5px] uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                          Innings {inn.inning ?? i + 1} · {inn.team}
                        </div>
                        <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                          {inn.runs ?? 0}/{inn.wickets ?? 0}
                        </div>
                        <div className="mt-0.5 font-mono text-[10.5px] tabular-nums text-[#475569] dark:text-slate-300">
                          {inn.overs ?? "—"} ov · RR {inn.run_rate ?? "—"} · Extras {inn.extras ?? 0}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#0E7490]/25 bg-[#0E7490]/8 px-4 py-2.5 text-sm font-semibold text-[#0E7490] dark:border-cyan-400/25 dark:bg-cyan-400/10 dark:text-[#22D3EE]">
                    <span>{data.match.resultText}</span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {data.reconciliation.every((r) => r.reconciled)
                        ? "Innings Totals Reconciled"
                        : "Check Scorecard Reconciliation"}
                    </span>
                  </div>
                </div>

                {/* Deterministic Assessment + AI Brief */}
                <div className="grid gap-5 lg:grid-cols-3">
                  <div className="space-y-4 rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md lg:col-span-2 dark:border-white/10 dark:bg-[#11182C]/86">
                    <div>
                      <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#0E7490] dark:text-[#22D3EE]">
                        Observed Match Facts
                      </div>
                      <ul className="space-y-1.5 text-sm text-[#0F172A] dark:text-cyan-50">
                        {data.assessment.observedFacts.map((f, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0E7490] dark:bg-[#22D3EE]" />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="border-t border-[#DCE5F0] pt-4 dark:border-white/10">
                      <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#B45309] dark:text-[#FBBF24]">
                        Analytical Takeaways
                      </div>
                      <ul className="space-y-1.5 text-xs leading-relaxed text-[#475569] dark:text-slate-300">
                        {data.assessment.interpretations.map((f, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D97706] dark:bg-[#FBBF24]" />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* On-demand AI Match Brief */}
                  <div className="flex flex-col justify-between rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#0E7490] dark:text-[#22D3EE]">
                          <Sparkles className="h-3.5 w-3.5" />
                          AI Match Brief
                        </span>
                        {aiBrief.matchId === data.match.matchId && aiBrief.aiStatus && (
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase ${
                              aiBrief.aiStatus === "live"
                                ? "border border-[#0E7490]/30 bg-[#0E7490]/10 text-[#0E7490] dark:border-cyan-400/35 dark:text-[#22D3EE]"
                                : "border border-[#D97706]/30 bg-[#D97706]/10 text-[#B45309] dark:border-amber-400/35 dark:text-[#FBBF24]"
                            }`}
                          >
                            {aiBrief.aiStatus === "live" ? "Live AI" : "Structured Fallback"}
                          </span>
                        )}
                      </div>
                      <p className="mt-3 text-xs leading-relaxed text-[#475569] dark:text-slate-300">
                        {aiBrief.loading
                          ? "Generating verified match briefing…"
                          : aiBrief.matchId === data.match.matchId && aiBrief.text
                          ? aiBrief.text
                          : "Ask a match-specific question or generate a concise 4-sentence briefing grounded strictly in verified match records."}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {QUICK_AI_PROMPTS.slice(0, 3).map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => generateBrief(q)}
                            className="rounded-md border border-[#DCE5F0] bg-[#F4F7FB] px-2 py-1 text-[10px] text-[#475569] transition hover:border-[#0E7490] hover:text-[#0E7490] dark:border-white/10 dark:bg-[#0A0F1E]/70 dark:text-slate-300"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => generateBrief()}
                      disabled={aiBrief.loading}
                      className="glow-active mt-4 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#0E7490] text-xs font-semibold text-white transition hover:bg-[#155E75] disabled:opacity-60 dark:bg-cyan-400 dark:text-[#0A0F1E]"
                    >
                      {aiBrief.loading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {aiBrief.loading ? "Generating…" : "Generate Match Brief"}
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* TAB 2: TEAMS */}
            {activeTab === "teams" && (
              <section className="grid gap-5 lg:grid-cols-2">
                {data.teams.map((tm) => (
                  <div
                    key={tm.team}
                    className={`space-y-4 rounded-2xl border bg-white/88 p-5 backdrop-blur-md dark:bg-[#11182C]/86 ${
                      tm.isWinner
                        ? "border-[#0E7490]/40 dark:border-cyan-400/40"
                        : "border-[#D3DCE8] dark:border-white/10"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 border-b border-[#DCE5F0] pb-3 dark:border-white/10">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-cyan-50">
                            {tm.team}
                          </h3>
                          {tm.isWinner && (
                            <span className="rounded-full bg-[#0E7490]/12 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase text-[#0E7490] dark:bg-cyan-400/15 dark:text-[#22D3EE]">
                              Winner
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-xs tabular-nums text-[#475569] dark:text-slate-300">
                          {tm.totalRuns}/{tm.wicketsLost} ({fmt(tm.oversDisplay)} ov) · RR {fmt(tm.runRate)} · Extras {tm.extras}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5 text-center font-mono">
                      {[
                        ["Bat SR", fmt(tm.batStrikeRate)],
                        ["Bat Dot%", fmt(tm.batDotPct, "%")],
                        ["Team Bnd%", fmt(tm.teamBoundaryPct, "%")],
                        ["Bowl Wkts", String(tm.bowlWicketsTaken)],
                        ["Bowl Econ", fmt(tm.bowlEconomy)],
                        ["Bowl Dot%", fmt(tm.bowlDotPct, "%")],
                      ].map(([k, v]) => (
                        <div key={k} className="rounded-lg bg-[#F4F7FB] p-2.5 dark:bg-[#0A0F1E]/70">
                          <div className="text-[9px] uppercase text-[#64748B] dark:text-slate-400">{k}</div>
                          <div className="mt-0.5 text-sm font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                            {v}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Phase-wise splits */}
                    <div>
                      <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                        Batting Phases
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {tm.phases.map((p) => (
                          <div key={p.key} className="rounded-lg border border-[#DCE5F0] p-2.5 dark:border-white/10">
                            <div className="truncate font-mono text-[9.5px] text-[#64748B] dark:text-slate-400">
                              {p.label}
                            </div>
                            <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                              {p.runs}/{p.wickets}
                            </div>
                            <div className="font-mono text-[10px] tabular-nums text-[#0E7490] dark:text-[#22D3EE]">
                              RR {fmt(p.runRate)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Bowling style split */}
                    <div>
                      <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                        Bowling Style Split
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {tm.bowlStyles
                          .filter((s) => s.balls > 0)
                          .map((s) => (
                            <span
                              key={s.style}
                              className={`rounded-md border px-2 py-1 font-mono text-[10.5px] tabular-nums ${styleCls(s.style)}`}
                            >
                              {styleLabel(s.style)}: {s.wickets}w · {fmt(s.economy)} RPO ({s.ballSharePct}%)
                            </span>
                          ))}
                      </div>
                    </div>

                    {/* Historical bat first vs chase */}
                    {tm.historical.formatMatches > 0 && (
                      <div className="rounded-lg border border-[#DCE5F0] bg-[#F4F7FB]/80 px-3 py-2 font-mono text-[10.5px] text-[#475569] dark:border-white/10 dark:bg-[#0A0F1E]/65 dark:text-slate-300">
                        Indexed {data.match.format} History ({tm.historical.formatMatches}m): Bat 1st{" "}
                        <strong>{fmt(tm.historical.batFirstWinPct, "%")}</strong> ({tm.historical.batFirstWins}/{tm.historical.batFirstDecided}) · Chase{" "}
                        <strong>{fmt(tm.historical.chaseWinPct, "%")}</strong> ({tm.historical.chaseWins}/{tm.historical.chaseDecided})
                      </div>
                    )}

                    {(tm.strengths.length > 0 || tm.weaknesses.length > 0) && (
                      <div className="space-y-1 text-xs">
                        {tm.strengths.map((s, i) => (
                          <div key={i} className="text-[#0E7490] dark:text-[#22D3EE]">
                            + {s}
                          </div>
                        ))}
                        {tm.weaknesses.map((w, i) => (
                          <div key={i} className="text-[#BE123C] dark:text-[#FB7185]">
                            − {w}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </section>
            )}

            {/* TAB 3: PLAYERS (MATCH VS HISTORICAL) */}
            {activeTab === "players" && (
              <section className="space-y-5">
                <div className="rounded-xl border border-[#0E7490]/20 bg-[#ECFEFF]/55 px-4 py-2.5 text-xs text-[#0E7490] dark:border-cyan-400/20 dark:bg-cyan-400/8 dark:text-cyan-100">
                  <strong>Match vs Historical:</strong> Left columns show performance strictly in this match; shaded right columns show indexed {data.match.format} career averages and recent 5-match form. Click any player to open Player Intelligence.
                </div>

                {/* Batting */}
                <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                  <h3 className="mb-3 font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                    Batting Contributions
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[780px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#DCE5F0] font-mono text-[10px] uppercase text-[#64748B] dark:border-white/10 dark:text-slate-400">
                          <th className="py-2 pr-3">Player</th>
                          <th className="px-2 py-2 text-right">R (B)</th>
                          <th className="px-2 py-2 text-right">SR</th>
                          <th className="px-2 py-2 text-right">4s/6s</th>
                          <th className="px-2 py-2 text-right">Dot%</th>
                          <th className="px-2 py-2 text-right bg-[#0E7490]/5 dark:bg-cyan-400/5">Idx Avg</th>
                          <th className="px-2 py-2 text-right bg-[#0E7490]/5 dark:bg-cyan-400/5">Idx SR</th>
                          <th className="py-2 pl-2 text-right bg-[#0E7490]/5 dark:bg-cyan-400/5">Last 5 Inns (newest→)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EBF0F7] dark:divide-white/[0.06]">
                        {data.battingPlayers.map((b) => (
                          <tr key={`${b.player}-${b.team}`}>
                            <td className="py-2.5 pr-3">
                              <Link
                                href={`/players?player=${encodeURIComponent(b.player)}&format=${data.match.format}`}
                                className="inline-flex items-center gap-1 font-semibold text-[#0F172A] hover:text-[#0E7490] dark:text-cyan-50 dark:hover:text-[#22D3EE]"
                              >
                                {b.player}
                                <ArrowUpRight className="h-3 w-3 opacity-60" />
                              </Link>
                              <div className="font-mono text-[9.5px] text-[#64748B] dark:text-slate-400">
                                {b.team}
                              </div>
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono font-bold tabular-nums">
                              {b.runs} ({b.balls})
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmt(b.sr)}</td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                              {b.fours}/{b.sixes}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmt(b.dotPct, "%")}</td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums bg-[#0E7490]/5 dark:bg-cyan-400/5">
                              {fmt(b.historical?.average)}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums bg-[#0E7490]/5 dark:bg-cyan-400/5">
                              {fmt(b.historical?.sr)}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono text-[10.5px] tabular-nums bg-[#0E7490]/5 dark:bg-cyan-400/5">
                              {b.historical?.recentRuns.length ? b.historical.recentRuns.join(", ") : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Bowling */}
                <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                  <h3 className="mb-3 font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                    Bowling Contributions
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#DCE5F0] font-mono text-[10px] uppercase text-[#64748B] dark:border-white/10 dark:text-slate-400">
                          <th className="py-2 pr-3">Bowler</th>
                          <th className="px-2 py-2">Style</th>
                          <th className="px-2 py-2 text-right">O</th>
                          <th className="px-2 py-2 text-right">R</th>
                          <th className="px-2 py-2 text-right">W</th>
                          <th className="px-2 py-2 text-right">Econ</th>
                          <th className="px-2 py-2 text-right">SR</th>
                          <th className="px-2 py-2 text-right bg-[#0E7490]/5 dark:bg-cyan-400/5">Idx Econ</th>
                          <th className="py-2 pl-2 text-right bg-[#0E7490]/5 dark:bg-cyan-400/5">Idx Wkts</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EBF0F7] dark:divide-white/[0.06]">
                        {data.bowlingPlayers.map((bw) => (
                          <tr key={`${bw.player}-${bw.team}`}>
                            <td className="py-2.5 pr-3">
                              <Link
                                href={`/players?player=${encodeURIComponent(bw.player)}&format=${data.match.format}`}
                                className="inline-flex items-center gap-1 font-semibold text-[#0F172A] hover:text-[#0E7490] dark:text-cyan-50 dark:hover:text-[#22D3EE]"
                              >
                                {bw.player}
                                <ArrowUpRight className="h-3 w-3 opacity-60" />
                              </Link>
                              <div className="font-mono text-[9.5px] text-[#64748B] dark:text-slate-400">
                                {bw.team}
                              </div>
                            </td>
                            <td className="px-2 py-2.5">
                              <span className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] ${styleCls(bw.style)}`}>
                                {styleLabel(bw.style)}
                              </span>
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums">{bw.overs}</td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums">{bw.runs}</td>
                            <td className="px-2 py-2.5 text-right font-mono font-bold tabular-nums text-[#BE123C] dark:text-[#FB7185]">
                              {bw.wickets}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmt(bw.economy)}</td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmt(bw.sr)}</td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums bg-[#0E7490]/5 dark:bg-cyan-400/5">
                              {fmt(bw.historical?.economy)}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono tabular-nums bg-[#0E7490]/5 dark:bg-cyan-400/5">
                              {fmt(bw.historical?.wickets)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}

            {/* TAB 4: MATCHUPS */}
            {activeTab === "matchups" && (
              <section className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                      Historical Head-to-Head Matchups ({data.match.format})
                    </h3>
                    <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                      Indexed career meetings between players competing in this match. Historical edges do not guarantee future outcomes.
                    </p>
                  </div>
                  <Link
                    href={`/matchups?format=${data.match.format}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#0E7490]/30 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-[#0E7490] dark:border-cyan-400/35 dark:text-[#22D3EE]"
                  >
                    Open Matchup Engine
                    <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>

                {data.matchups.length === 0 ? (
                  <p className="py-6 text-center font-mono text-xs text-[#64748B]">
                    No opposing batter-bowler matchup records found in this format.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[740px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#DCE5F0] font-mono text-[10px] uppercase text-[#64748B] dark:border-white/10 dark:text-slate-400">
                          <th className="py-2 pr-3">Batter vs Bowler</th>
                          <th className="px-2 py-2">Style</th>
                          <th className="px-2 py-2 text-right">R / B</th>
                          <th className="px-2 py-2 text-right">Outs</th>
                          <th className="px-2 py-2 text-right">SR</th>
                          <th className="px-2 py-2 text-right">Dot%</th>
                          <th className="px-2 py-2 text-right">Bnd%</th>
                          <th className="px-2 py-2 text-right">Edge Score</th>
                          <th className="py-2 pl-2 text-right">Sample</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EBF0F7] dark:divide-white/[0.06]">
                        {data.matchups.slice(0, 40).map((m) => (
                          <tr key={`${m.batter}-${m.bowler}`}>
                            <td className="py-2.5 pr-3">
                              <Link
                                href={`/matchups?batter=${encodeURIComponent(m.batter)}&bowler=${encodeURIComponent(m.bowler)}&format=${m.format}&tab=duel`}
                                className="inline-flex items-center gap-1 font-medium text-[#0F172A] hover:text-[#0E7490] dark:text-cyan-50 dark:hover:text-[#22D3EE]"
                              >
                                {m.batter} <span className="text-[#64748B]">vs</span> {m.bowler}
                                <ArrowUpRight className="h-3 w-3 opacity-60" />
                              </Link>
                            </td>
                            <td className="px-2 py-2.5">
                              <span className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] ${styleCls(m.style)}`}>
                                {styleLabel(m.style)}
                              </span>
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                              {m.runs} / {m.balls}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono font-bold tabular-nums text-[#BE123C] dark:text-[#FB7185]">
                              {m.dismissals}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmt(m.strikeRate)}</td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmt(m.dotPct, "%")}</td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmt(m.boundaryPct, "%")}</td>
                            <td className="px-2 py-2.5 text-right font-mono font-bold tabular-nums text-[#0E7490] dark:text-[#22D3EE]">
                              {m.dominanceScore}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono text-[10px] capitalize text-[#64748B] dark:text-slate-400">
                              {m.sampleTier}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {/* TAB 5: VENUE (STRICT SAME FORMAT) */}
            {activeTab === "venue" && (
              <section className="space-y-5">
                {!data.venueIntel ? (
                  <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-8 text-center text-xs text-[#64748B] dark:border-white/10 dark:bg-[#11182C]/86">
                    No historical venue data available for {data.match.venue} ({data.match.format}).
                  </div>
                ) : (
                  <>
                    <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-cyan-50">
                            {data.venueIntel.venue} ({data.venueIntel.format} only)
                          </h3>
                          <p className="mt-0.5 font-mono text-[11px] text-[#64748B] dark:text-slate-400">
                            {data.venueIntel.indexedMatches} indexed {data.venueIntel.format} matches · {data.venueIntel.sampleLabel} · {data.venueIntel.groundProfile}
                          </p>
                        </div>
                        <Link
                          href={`/venues?venue=${encodeURIComponent(data.venueIntel.venue)}&format=${data.venueIntel.format}`}
                          className="glow-active inline-flex items-center gap-1.5 rounded-lg bg-[#0E7490] px-3 py-1.5 text-xs font-semibold text-white dark:bg-cyan-400 dark:text-[#0A0F1E]"
                        >
                          Full Venue Report
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {[
                          ["Venue Bias Index", data.venueIntel.venueBiasIndex !== null ? data.venueIntel.venueBiasIndex.toFixed(3) : "—"],
                          ["Avg 1st / 2nd Inn", `${fmt(data.venueIntel.avgFirstInnings)} / ${fmt(data.venueIntel.avgSecondInnings)}`],
                          ["Bat SR / Dot%", `${fmt(data.venueIntel.battingSr)} / ${fmt(data.venueIntel.battingDotPct, "%")}`],
                          ["Toss / Chase Win%", `${fmt(data.venueIntel.tossWinnerWinPct, "%")} / ${fmt(data.venueIntel.chaseWinPct, "%")}`],
                        ].map(([k, v]) => (
                          <div key={k} className="rounded-xl bg-[#F4F7FB] p-3 dark:bg-[#0A0F1E]/70">
                            <div className="font-mono text-[9.5px] uppercase text-[#64748B] dark:text-slate-400">{k}</div>
                            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">{v}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 dark:border-white/10 dark:bg-[#11182C]/86">
                        <div className="mb-3 flex items-center justify-between">
                          <h4 className="font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                            Historical Pace vs Spin
                          </h4>
                          <span className="font-mono text-[10px] text-[#64748B]">
                            {data.venueIntel.styleCoveragePct}% classified
                          </span>
                        </div>
                        <div className="space-y-2">
                          {data.venueIntel.styles.map((s) => (
                            <div key={s.style} className="flex items-center justify-between rounded-lg bg-[#F4F7FB] px-3 py-2 font-mono text-xs dark:bg-[#0A0F1E]/70">
                              <span className={`rounded border px-1.5 py-0.5 text-[10px] ${styleCls(s.style)}`}>
                                {styleLabel(s.style)}
                              </span>
                              <span className="tabular-nums text-[#334155] dark:text-slate-200">
                                {fmt(s.economy)} RPO · {s.wickets}w · {s.balls}b ({s.ballSharePct}%)
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 dark:border-white/10 dark:bg-[#11182C]/86">
                        <h4 className="mb-3 font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                          Historical Phase Scoring ({data.venueIntel.format})
                        </h4>
                        <div className="space-y-2">
                          {data.venueIntel.phases.map((p) => (
                            <div key={p.key} className="flex items-center justify-between rounded-lg bg-[#F4F7FB] px-3 py-2 font-mono text-xs dark:bg-[#0A0F1E]/70">
                              <span className="font-semibold text-[#0F172A] dark:text-cyan-50">{p.label}</span>
                              <span className="tabular-nums text-[#334155] dark:text-slate-200">
                                RR {fmt(p.runRate)} · {fmt(p.wicketsPerInning)} w/inn · {fmt(p.boundaryPct, "%")} bnd
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </section>
            )}

            {/* TAB 6: PHASES & MOMENTUM */}
            {activeTab === "momentum" && (
              <section className="space-y-5">
                <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                      Cumulative Scoring Progression (Recorded Over Totals)
                    </h3>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#64748B] dark:text-slate-400">
                      <Info className="h-3 w-3" /> No fabricated win probability
                    </span>
                  </div>
                  <WormSvg overDeltas={data.overDeltas} />
                </div>

                {/* Turning Points Timeline */}
                <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                  <div className="mb-3 flex items-center gap-2">
                    <Zap className="h-4 w-4 text-[#D97706] dark:text-[#FBBF24]" />
                    <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                      Recorded Momentum Swings &amp; Turning Points
                    </h3>
                  </div>
                  {data.turningPoints.length === 0 ? (
                    <p className="py-4 text-xs text-[#64748B]">
                      No major burst, wicket cluster, or sustained pressure events exceeded format thresholds.
                    </p>
                  ) : (
                    <div className="grid gap-3 md:grid-cols-2">
                      {data.turningPoints.map((tp, i) => (
                        <div
                          key={i}
                          className={`rounded-xl border p-3.5 ${
                            tp.type === "wicket_cluster"
                              ? "border-[#E11D48]/30 bg-[#FFF1F2]/60 dark:border-rose-400/25 dark:bg-rose-500/8"
                              : tp.type === "scoring_burst" || tp.type === "acceleration"
                              ? "border-[#0E7490]/30 bg-[#ECFEFF]/55 dark:border-cyan-400/25 dark:bg-cyan-400/8"
                              : "border-[#D97706]/30 bg-[#FFFBEB]/70 dark:border-amber-400/25 dark:bg-amber-400/8"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase">
                            <span className="font-bold text-[#0F172A] dark:text-cyan-50">
                              {tp.team} · {tp.overRange}
                            </span>
                            <span className="text-[#64748B] dark:text-slate-400">{tp.severity}</span>
                          </div>
                          <div className="mt-1 text-sm font-semibold text-[#0F172A] dark:text-cyan-50">
                            {tp.title}
                          </div>
                          <div className="mt-0.5 text-xs text-[#475569] dark:text-slate-300">{tp.detail}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="mt-3 font-mono text-[10px] text-[#64748B] dark:text-slate-400">
                    Note: Individual delivery-level partnership sequences and win probability curves are omitted where not reliably modeled in indexed records.
                  </p>
                </div>
              </section>
            )}

            {/* TAB 7: SCORECARD & RECONCILIATION */}
            {activeTab === "scorecard" && (
              <section className="space-y-5">
                {/* Reconciliation Strip */}
                <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-4 dark:border-white/10 dark:bg-[#11182C]/86">
                  <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                    Innings Total Reconciliation (Team Total = Batter Runs + Extras)
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {data.reconciliation.map((r) => (
                      <div
                        key={r.inning}
                        className="rounded-lg bg-[#F4F7FB] p-2.5 font-mono text-[11px] tabular-nums dark:bg-[#0A0F1E]/70"
                      >
                        <div className="flex justify-between font-bold text-[#0F172A] dark:text-cyan-50">
                          <span>Inn {r.inning} ({r.team})</span>
                          <span className={r.reconciled ? "text-[#0E7490] dark:text-[#22D3EE]" : "text-[#BE123C]"}>
                            {r.reconciled ? "OK" : `Δ ${r.diff}`}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[10px] text-[#64748B] dark:text-slate-400">
                          {r.inningsTotal} = {r.batterRuns} bat + {r.extras} ext
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {data.scorecard.map((sc, idx) => (
                  <div
                    key={idx}
                    className="overflow-hidden rounded-2xl border border-[#D3DCE8] bg-white/88 dark:border-white/10 dark:bg-[#11182C]/86"
                  >
                    <div className="flex items-center justify-between border-b border-[#DCE5F0] px-5 py-3 dark:border-white/10">
                      <span className="font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                        {sc.title || `Innings ${idx + 1}`}
                      </span>
                      <span className="font-mono text-sm font-bold tabular-nums text-[#0E7490] dark:text-[#22D3EE]">
                        {sc.score ?? 0}/{sc.wickets ?? 0} ({sc.overs ?? 0} ov)
                      </span>
                    </div>

                    {Array.isArray(sc.batting) && sc.batting.length > 0 && (
                      <div className="overflow-x-auto px-5 py-3">
                        <table className="w-full min-w-[540px] text-left text-xs">
                          <thead className="border-b border-[#DCE5F0] font-mono text-[10px] uppercase text-[#64748B] dark:border-white/10 dark:text-slate-400">
                            <tr>
                              <th className="py-2 pr-3">Batter</th>
                              <th className="px-2 py-2 text-right">R</th>
                              <th className="px-2 py-2 text-right">B</th>
                              <th className="px-2 py-2 text-right">4s</th>
                              <th className="px-2 py-2 text-right">6s</th>
                              <th className="py-2 pl-2 text-right">SR</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EBF0F7] dark:divide-white/[0.06]">
                            {sc.batting.map((b, bi) => (
                              <tr key={bi}>
                                <td className="py-2 pr-3">
                                  <div className="font-medium text-[#0F172A] dark:text-cyan-50">{b.name}</div>
                                  <div className="text-[10.5px] text-[#64748B] dark:text-slate-400">{b.dismissal}</div>
                                </td>
                                <td className="px-2 py-2 text-right font-mono font-bold tabular-nums">{b.runs ?? 0}</td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">{b.balls ?? 0}</td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">{b.fours ?? 0}</td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">{b.sixes ?? 0}</td>
                                <td className="py-2 pl-2 text-right font-mono tabular-nums text-[#0E7490] dark:text-[#22D3EE]">
                                  {fmt(b.sr)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {Array.isArray(sc.bowling) && sc.bowling.length > 0 && (
                      <div className="overflow-x-auto border-t border-[#DCE5F0] px-5 py-3 dark:border-white/10">
                        <table className="w-full min-w-[540px] text-left text-xs">
                          <thead className="border-b border-[#DCE5F0] font-mono text-[10px] uppercase text-[#64748B] dark:border-white/10 dark:text-slate-400">
                            <tr>
                              <th className="py-2 pr-3">Bowler</th>
                              <th className="px-2 py-2 text-right">O</th>
                              <th className="px-2 py-2 text-right">M</th>
                              <th className="px-2 py-2 text-right">R</th>
                              <th className="px-2 py-2 text-right">W</th>
                              <th className="px-2 py-2 text-right">Wd/Nb</th>
                              <th className="py-2 pl-2 text-right">Econ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EBF0F7] dark:divide-white/[0.06]">
                            {sc.bowling.map((bw, bwi) => (
                              <tr key={bwi}>
                                <td className="py-2 pr-3 font-medium text-[#0F172A] dark:text-cyan-50">{bw.name}</td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">{bw.overs ?? 0}</td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">{bw.maidens ?? 0}</td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">{bw.runs ?? 0}</td>
                                <td className="px-2 py-2 text-right font-mono font-bold tabular-nums text-[#BE123C] dark:text-[#FB7185]">
                                  {bw.wickets ?? 0}
                                </td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">
                                  {bw.wides ?? 0}/{bw.noballs ?? 0}
                                </td>
                                <td className="py-2 pl-2 text-right font-mono tabular-nums">{fmt(bw.economy)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ))}
              </section>
            )}
          </div>
        )}

        {/* Honest Footer (Zero vendor/DB/table names) */}
        <footer className="mt-8 rounded-xl border border-[#D3DCE8] bg-white/75 px-4 py-3 text-[11px] text-[#475569] backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/65 dark:text-slate-300/70">
          Historical match intelligence draws strictly from indexed match records and never fabricates live scores, win probabilities, or ball-tracking coordinates. Venue figures respect the selected match format, and bowlers without verified pace/spin data remain labeled Unknown.
        </footer>
      </main>
    </div>
  );
}
