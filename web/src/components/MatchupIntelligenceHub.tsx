"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  AlertCircle,
  ArrowDownUp,
  ChevronRight,
  Flame,
  Info,
  Layers,
  Loader2,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Swords,
  Target,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { useTelemetry } from "./TelemetryProvider";
import type {
  BowlingStyleLabel,
  EnrichedMatchupRow,
  MatchupEdge,
  SampleReliability,
  SituationBucket,
  StyleSplitRow,
} from "@/lib/matchupEngine";

type HubTab = "bowlers" | "duel" | "styles" | "situations";
type FormatFilter = "T20" | "ODI" | "TEST" | "ALL";
type StyleFilter = "all" | BowlingStyleLabel;
type SortKey = "balls" | "dismissals" | "strikeRate" | "dotPct" | "dominanceScore";

interface SearchPlayer {
  name: string;
  formats: string[];
  balls: number;
}

interface PhaseBar {
  label: string;
  runs: number;
  balls: number;
  sr: number | null;
}

interface BatterMatchupPayload {
  batter: string;
  effectiveFormat: string;
  availableFormats: string[];
  totalBallsFaced: number;
  styleCoveragePct: number;
  matchups: EnrichedMatchupRow[];
  nemesis: EnrichedMatchupRow[];
  favorable: EnrichedMatchupRow[];
  styleSplits: StyleSplitRow[];
  situations: {
    phases: PhaseBar[];
    entryBuckets: SituationBucket[];
    collapse: SituationBucket;
    normal: SituationBucket;
    wicketsAtEntry: SituationBucket[];
  };
  summary: {
    headline: string;
    findings: string[];
    plan: string[];
  };
}

interface BowlerPhaseDanger {
  label: string;
  balls: number;
  wickets: number;
  spells: number;
  economy: number | null;
}

interface H2hPayload {
  batter: string;
  bowler: string;
  style: BowlingStyleLabel;
  found: boolean;
  duels: EnrichedMatchupRow[];
  selected: EnrichedMatchupRow | null;
  bowlerPhases: BowlerPhaseDanger[];
}

interface AiBriefState {
  loading: boolean;
  text: string | null;
  aiStatus: "live" | "fallback" | null;
  error: string | null;
  scopeKey: string | null;
}

const STORAGE_KEY = "crease-matchups-state";
const FORMAT_OPTIONS: FormatFilter[] = ["T20", "ODI", "TEST", "ALL"];
const MIN_BALLS_OPTIONS = [6, 12, 18, 30];

const TAB_ITEMS: { id: HubTab; label: string; icon: typeof Swords }[] = [
  { id: "bowlers", label: "Individual Bowlers", icon: Target },
  { id: "duel", label: "Head-to-Head Duel", icon: Swords },
  { id: "styles", label: "Bowling Styles", icon: Layers },
  { id: "situations", label: "Match Situations", icon: Activity },
];

function fmtNum(val: number | null | undefined, suffix = ""): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  return `${val}${suffix}`;
}

function styleLabel(style: BowlingStyleLabel): string {
  if (style === "pace") return "Pace";
  if (style === "spin") return "Spin";
  return "Unknown";
}

function styleBadgeClass(style: BowlingStyleLabel): string {
  if (style === "pace") {
    return "border-[#0E7490]/30 bg-[#0E7490]/10 text-[#0E7490] dark:border-cyan-400/35 dark:bg-cyan-400/12 dark:text-[#22D3EE]";
  }
  if (style === "spin") {
    return "border-[#D97706]/35 bg-[#D97706]/10 text-[#B45309] dark:border-amber-400/35 dark:bg-amber-400/12 dark:text-[#FBBF24]";
  }
  return "border-[#CBD5E1] bg-[#EBF0F7] text-[#475569] dark:border-white/15 dark:bg-white/[0.06] dark:text-slate-300/75";
}

function edgeMeta(edge: MatchupEdge): { label: string; cls: string } {
  if (edge === "batter") {
    return {
      label: "Batter Edge",
      cls: "border-[#0E7490]/30 bg-[#0E7490]/10 text-[#0E7490] dark:border-cyan-400/35 dark:bg-cyan-400/15 dark:text-[#22D3EE]",
    };
  }
  if (edge === "bowler") {
    return {
      label: "Bowler Edge",
      cls: "border-[#E11D48]/30 bg-[#E11D48]/10 text-[#BE123C] dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-[#FB7185]",
    };
  }
  if (edge === "balanced") {
    return {
      label: "Balanced",
      cls: "border-[#D97706]/30 bg-[#D97706]/10 text-[#B45309] dark:border-amber-400/35 dark:bg-amber-400/15 dark:text-[#FBBF24]",
    };
  }
  return {
    label: "Low Sample",
    cls: "border-[#CBD5E1] bg-[#EBF0F7] text-[#64748B] dark:border-white/12 dark:bg-white/[0.05] dark:text-slate-300/65",
  };
}

function sampleBadge(tier: SampleReliability): { label: string; dot: string } {
  if (tier === "high") return { label: "High", dot: "bg-[#0E7490] dark:bg-[#22D3EE]" };
  if (tier === "moderate") return { label: "Mod", dot: "bg-[#D97706] dark:bg-[#FBBF24]" };
  return { label: "Small", dot: "bg-[#E11D48] dark:bg-[#FB7185]" };
}

function dominanceBarColor(score: number): string {
  if (score >= 60) return "bg-[#0E7490] dark:bg-[#22D3EE]";
  if (score <= 40) return "bg-[#E11D48] dark:bg-[#FB7185]";
  return "bg-[#D97706] dark:bg-[#FBBF24]";
}

function DominanceGauge({ score, edge }: { score: number; edge: MatchupEdge }) {
  const clamped = Math.max(0, Math.min(100, score));
  const r = 68;
  const cx = 92;
  const cy = 84;
  const circumference = Math.PI * r;
  const dashOffset = circumference * (1 - clamped / 100);
  const strokeColor =
    edge === "batter" ? "#22D3EE" : edge === "bowler" ? "#FB7185" : edge === "balanced" ? "#FBBF24" : "#94A3B8";
  const angleRad = Math.PI - (clamped / 100) * Math.PI;
  const needleX = cx + (r - 12) * Math.cos(angleRad);
  const needleY = cy - (r - 12) * Math.sin(angleRad);

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 184 100" className="h-[118px] w-[212px]" aria-label={`Dominance score ${clamped} out of 100`}>
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="12"
          strokeLinecap="round"
          className="text-[#DCE5F0] dark:text-white/10"
        />
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke={strokeColor}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: "stroke-dashoffset 450ms ease, stroke 300ms ease" }}
        />
        <line
          x1={cx}
          y1={cy}
          x2={needleX}
          y2={needleY}
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          className="text-[#0F172A] dark:text-cyan-50"
        />
        <circle cx={cx} cy={cy} r="4.5" className="fill-[#0F172A] dark:fill-cyan-50" />
        <text
          x={cx - r}
          y={cy + 15}
          textAnchor="middle"
          className="fill-[#BE123C] font-mono text-[9px] font-semibold dark:fill-[#FB7185]"
        >
          BOWLER
        </text>
        <text
          x={cx}
          y={cy - r - 6}
          textAnchor="middle"
          className="fill-[#64748B] font-mono text-[8.5px] dark:fill-slate-400"
        >
          50 EVEN
        </text>
        <text
          x={cx + r}
          y={cy + 15}
          textAnchor="middle"
          className="fill-[#0E7490] font-mono text-[9px] font-semibold dark:fill-[#22D3EE]"
        >
          BATTER
        </text>
      </svg>
      <div className="-mt-3 text-center">
        <span className="font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
          {clamped}
        </span>
        <span className="font-mono text-xs text-[#64748B] dark:text-slate-400"> / 100</span>
      </div>
    </div>
  );
}

interface SearchInputProps {
  label: string;
  role: "batter" | "bowler";
  format: FormatFilter;
  placeholder: string;
  selectedValue: string;
  onSelect: (name: string) => void;
  onClear?: () => void;
}

function MatchupSearchInput({
  label,
  role,
  format,
  placeholder,
  selectedValue,
  onSelect,
  onClear,
}: SearchInputProps) {
  const [query, setQuery] = useState(selectedValue);
  const [results, setResults] = useState<SearchPlayer[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(selectedValue);
  }, [selectedValue]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 2 || q === selectedValue) {
      setResults([]);
      setLoading(false);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/matchup-intelligence?mode=search&role=${role}&format=${encodeURIComponent(
            format
          )}&q=${encodeURIComponent(q)}`
        );
        if (res.ok) {
          const json = (await res.json()) as { players?: SearchPlayer[] };
          setResults(json.players ?? []);
        }
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [query, role, format, open, selectedValue]);

  return (
    <div ref={containerRef} className="relative flex-1 min-w-[220px]">
      <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#64748B] dark:text-slate-300/65">
        {label}
      </label>
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#0E7490] dark:text-[#22D3EE]" />
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          className="h-10 w-full rounded-xl border border-[#CBD5E1] bg-white pl-9 pr-9 text-sm text-[#0F172A] outline-none transition placeholder:text-[#94A3B8] focus:border-[#0E7490] focus:ring-2 focus:ring-[#0E7490]/15 dark:border-white/15 dark:bg-[#11182C] dark:text-cyan-50 dark:placeholder:text-slate-400/55 dark:focus:border-[#22D3EE] dark:focus:ring-[#22D3EE]/20"
        />
        {loading && (
          <Loader2 className="absolute right-8 h-3.5 w-3.5 animate-spin text-[#0E7490] dark:text-[#22D3EE]" />
        )}
        {(query || selectedValue) && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setResults([]);
              setOpen(false);
              onClear?.();
            }}
            aria-label={`Clear ${label}`}
            className="absolute right-2.5 rounded-md p-0.5 text-[#64748B] transition hover:bg-[#EBF0F7] hover:text-[#0F172A] dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-cyan-50"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && query.trim().length >= 2 && query.trim() !== selectedValue && (
        <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-[290px] overflow-y-auto rounded-xl border border-[#CBD5E1] bg-white/98 p-1.5 shadow-xl backdrop-blur-md dark:border-white/15 dark:bg-[#11182C]/98">
          {loading ? (
            <div className="px-3 py-4 text-center font-mono text-xs text-[#64748B] dark:text-slate-400">
              Searching indexed matchups…
            </div>
          ) : results.length === 0 ? (
            <div className="px-3 py-4 text-center font-mono text-xs text-[#64748B] dark:text-slate-400">
              No matching {role}s found. Try a surname (e.g., Kohli, Zampa, Bumrah).
            </div>
          ) : (
            results.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => {
                  setQuery(p.name);
                  setOpen(false);
                  onSelect(p.name);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition hover:bg-[#EBF0F7] dark:hover:bg-white/[0.07]"
              >
                <span className="truncate text-sm font-medium text-[#0F172A] dark:text-cyan-50">
                  {p.name}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="rounded bg-[#EBF0F7] px-1.5 py-0.5 font-mono text-[9.5px] text-[#475569] dark:bg-white/[0.07] dark:text-slate-300/80">
                    {p.formats.join(" · ")}
                  </span>
                  <span className="font-mono text-[10.5px] tabular-nums text-[#0E7490] dark:text-[#22D3EE]">
                    {p.balls}b
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

interface MatchupIntelligenceHubProps {
  totalIndexedPairs: number;
  totalIndexedMatches: number;
}

export function MatchupIntelligenceHub({
  totalIndexedPairs,
  totalIndexedMatches,
}: MatchupIntelligenceHubProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { openAiWithPrompt } = useTelemetry();

  const [batter, setBatter] = useState("");
  const [bowler, setBowler] = useState("");
  const [format, setFormat] = useState<FormatFilter>("T20");
  const [activeTab, setActiveTab] = useState<HubTab>("bowlers");
  const [hydrated, setHydrated] = useState(false);

  // Table controls
  const [styleFilter, setStyleFilter] = useState<StyleFilter>("all");
  const [minBalls, setMinBalls] = useState<number>(12);
  const [sortKey, setSortKey] = useState<SortKey>("balls");
  const [sortDesc, setSortDesc] = useState(true);

  // Data state
  const [data, setData] = useState<BatterMatchupPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [h2h, setH2h] = useState<H2hPayload | null>(null);
  const [h2hLoading, setH2hLoading] = useState(false);
  const [h2hError, setH2hError] = useState<string | null>(null);

  const [aiBrief, setAiBrief] = useState<AiBriefState>({
    loading: false,
    text: null,
    aiStatus: null,
    error: null,
    scopeKey: null,
  });

  // Restore state from URL params first, else localStorage
  useEffect(() => {
    const urlBatter = searchParams.get("batter") || "";
    const urlBowler = searchParams.get("bowler") || "";
    const urlFormat = (searchParams.get("format") || "").toUpperCase() as FormatFilter;
    const urlTab = searchParams.get("tab") as HubTab;

    const validFormat = FORMAT_OPTIONS.includes(urlFormat) ? urlFormat : null;
    const validTab = TAB_ITEMS.some((t) => t.id === urlTab) ? urlTab : null;

    if (urlBatter || urlBowler || validFormat || validTab) {
      if (urlBatter) setBatter(urlBatter);
      if (urlBowler) setBowler(urlBowler);
      if (validFormat) setFormat(validFormat);
      if (validTab) setActiveTab(validTab);
      setHydrated(true);
      return;
    }

    try {
      const savedRaw = localStorage.getItem(STORAGE_KEY);
      if (savedRaw) {
        const saved = JSON.parse(savedRaw) as {
          batter?: string;
          bowler?: string;
          format?: FormatFilter;
          tab?: HubTab;
        };
        if (saved.batter) setBatter(saved.batter);
        if (saved.bowler) setBowler(saved.bowler);
        if (saved.format && FORMAT_OPTIONS.includes(saved.format)) setFormat(saved.format);
        if (saved.tab && TAB_ITEMS.some((t) => t.id === saved.tab)) setActiveTab(saved.tab);
      }
    } catch {
      // ignore invalid storage
    } finally {
      setHydrated(true);
    }
    // Run only once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist to URL + localStorage
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ batter, bowler, format, tab: activeTab })
      );
    } catch {
      // ignore quota errors
    }

    const params = new URLSearchParams();
    if (batter) params.set("batter", batter);
    if (bowler) params.set("bowler", bowler);
    if (format !== "T20") params.set("format", format);
    if (activeTab !== "bowlers") params.set("tab", activeTab);
    const qs = params.toString();
    router.replace(qs ? `/matchups?${qs}` : "/matchups", { scroll: false });
  }, [batter, bowler, format, activeTab, hydrated, router]);

  // Fetch Batter Matchup Intelligence
  const fetchBatter = useCallback(async (targetBatter: string, targetFormat: FormatFilter) => {
    if (!targetBatter) {
      setData(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/matchup-intelligence?mode=batter&batter=${encodeURIComponent(
          targetBatter
        )}&format=${encodeURIComponent(targetFormat)}`
      );
      const json = await res.json();
      if (!res.ok) {
        setData(null);
        setError(json.error || "Unable to load matchup breakdown.");
        return;
      }
      setData(json as BatterMatchupPayload);
    } catch {
      setData(null);
      setError("Connection issue while loading matchup breakdown. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    fetchBatter(batter, format);
  }, [hydrated, batter, format, fetchBatter]);

  // Fetch Head-to-Head Duel
  const fetchH2h = useCallback(
    async (targetBatter: string, targetBowler: string, targetFormat: string) => {
      if (!targetBatter || !targetBowler) {
        setH2h(null);
        setH2hError(null);
        return;
      }
      setH2hLoading(true);
      setH2hError(null);
      try {
        const res = await fetch(
          `/api/matchup-intelligence?mode=h2h&batter=${encodeURIComponent(
            targetBatter
          )}&bowler=${encodeURIComponent(targetBowler)}&format=${encodeURIComponent(
            targetFormat
          )}`
        );
        const json = await res.json();
        if (!res.ok) {
          setH2h(null);
          setH2hError(json.error || "Unable to load head-to-head duel.");
          return;
        }
        setH2h(json as H2hPayload);
      } catch {
        setH2h(null);
        setH2hError("Connection issue while loading duel stats. Please try again.");
      } finally {
        setH2hLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!hydrated || !batter || !bowler) {
      if (!bowler) setH2h(null);
      return;
    }
    const preferredFormat = format === "ALL" ? data?.effectiveFormat || "T20" : format;
    fetchH2h(batter, bowler, preferredFormat);
  }, [hydrated, batter, bowler, format, data?.effectiveFormat, fetchH2h]);

  const currentBriefKey = `${batter}|${bowler}|${data?.effectiveFormat || format}`;

  const generateAiBrief = async () => {
    if (!data) return;
    setAiBrief({
      loading: true,
      text: null,
      aiStatus: null,
      error: null,
      scopeKey: currentBriefKey,
    });
    try {
      const res = await fetch("/api/matchup-intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batter: data.batter,
          bowler:
            bowler && h2h?.found && h2h.selected?.format === data.effectiveFormat
              ? bowler
              : undefined,
          format: data.effectiveFormat,
          context: {
            styleCoveragePct: data.styleCoveragePct,
            styleSplits: data.styleSplits,
            topThreats: data.nemesis.slice(0, 3),
            favorableTargets: data.favorable.slice(0, 3),
            phases: data.situations.phases,
            entryBuckets: data.situations.entryBuckets,
            wicketsAtEntry: data.situations.wicketsAtEntry,
            collapse: data.situations.collapse,
            normal: data.situations.normal,
            h2hDuel:
              h2h?.found && h2h.selected?.format === data.effectiveFormat
                ? h2h.selected
                : null,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAiBrief({
          loading: false,
          text: null,
          aiStatus: "fallback",
          error: json.error || "Unable to generate AI brief right now.",
          scopeKey: currentBriefKey,
        });
        return;
      }
      setAiBrief({
        loading: false,
        text: json.brief || null,
        aiStatus: json.aiStatus === "live" ? "live" : "fallback",
        error: null,
        scopeKey: currentBriefKey,
      });
    } catch {
      setAiBrief({
        loading: false,
        text: null,
        aiStatus: "fallback",
        error: "Unable to reach the briefing service right now.",
        scopeKey: currentBriefKey,
      });
    }
  };

  // Filtered + sorted individual matchups
  const filteredMatchups = useMemo(() => {
    if (!data) return [];
    const base = data.matchups.filter((m) => {
      if (styleFilter !== "all" && m.style !== styleFilter) return false;
      if (m.balls < minBalls) return false;
      return true;
    });

    const valOf = (r: EnrichedMatchupRow): number => {
      switch (sortKey) {
        case "dismissals":
          return r.dismissals;
        case "strikeRate":
          return r.strikeRate ?? -1;
        case "dotPct":
          return r.dotPct ?? -1;
        case "dominanceScore":
          return r.dominanceScore;
        default:
          return r.balls;
      }
    };

    return [...base].sort((a, b) => {
      const av = valOf(a);
      const bv = valOf(b);
      if (av === bv) return b.balls - a.balls;
      return sortDesc ? bv - av : av - bv;
    });
  }, [data, styleFilter, minBalls, sortKey, sortDesc]);

  const handleSortClick = (key: SortKey) => {
    if (sortKey === key) {
      setSortDesc((d) => !d);
    } else {
      setSortKey(key);
      setSortDesc(key === "dominanceScore" ? false : true);
    }
  };

  const openDuelForBowler = (targetBowler: string) => {
    setBowler(targetBowler);
    setActiveTab("duel");
  };

  const resetAll = () => {
    setBatter("");
    setBowler("");
    setFormat("T20");
    setActiveTab("bowlers");
    setStyleFilter("all");
    setMinBalls(12);
    setData(null);
    setH2h(null);
    setError(null);
    setAiBrief({ loading: false, text: null, aiStatus: null, error: null, scopeKey: null });
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const activePace = data?.styleSplits.find((s) => s.style === "pace");
  const activeSpin = data?.styleSplits.find((s) => s.style === "spin");
  const collapseDelta =
    data?.situations.collapse.strikeRate !== null &&
    data?.situations.collapse.strikeRate !== undefined &&
    data?.situations.normal.strikeRate !== null &&
    data?.situations.normal.strikeRate !== undefined &&
    data.situations.collapse.balls >= 12 &&
    data.situations.normal.balls >= 12
      ? Number(
          (data.situations.collapse.strikeRate - data.situations.normal.strikeRate).toFixed(1)
        )
      : null;

  return (
    <main className="mx-auto max-w-[1440px] px-4 pb-20 pt-7 sm:px-6 lg:px-8">
      {/* Header & Search Bar Shell */}
      <section className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 shadow-sm backdrop-blur-md sm:p-6 dark:border-white/10 dark:bg-[#11182C]/86">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[#0E7490]/25 bg-[#0E7490]/8 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#0E7490] dark:border-cyan-400/30 dark:bg-cyan-400/10 dark:text-[#22D3EE]">
              <Swords className="h-3 w-3" />
              Matchup Intelligence Engine
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl dark:text-cyan-50">
              Head-to-Head, Style &amp; Situation Splits
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-[#475569] dark:text-slate-300/75">
              Search any batter to inspect individual bowler threats, pace vs spin tempo,
              and performance under collapse or phase pressure.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-lg border border-[#D3DCE8] bg-[#F4F7FB] px-3 py-1.5 font-mono text-[10.5px] tabular-nums text-[#475569] dark:border-white/10 dark:bg-[#0A0F1E]/75 dark:text-slate-300/80">
              {totalIndexedPairs.toLocaleString()} pairs · {totalIndexedMatches.toLocaleString()} matches
            </div>
            {(batter || bowler) && (
              <button
                type="button"
                onClick={resetAll}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#475569] transition hover:border-[#0E7490] hover:text-[#0F172A] dark:border-white/15 dark:bg-[#18223D] dark:text-slate-200 dark:hover:border-cyan-400/50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Search-First Controls */}
        <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-end">
          <MatchupSearchInput
            label="Batter Search"
            role="batter"
            format={format}
            placeholder="Search any batter (e.g., Kohli, Sharma, Root, Head)…"
            selectedValue={batter}
            onSelect={(name) => {
              setBatter(name);
              setBowler("");
              setAiBrief({ loading: false, text: null, aiStatus: null, error: null, scopeKey: null });
            }}
            onClear={() => {
              setBatter("");
              setBowler("");
              setData(null);
              setH2h(null);
            }}
          />

          <MatchupSearchInput
            label="Duel Bowler (Optional)"
            role="bowler"
            format={format}
            placeholder="Search bowler for exact duel (e.g., Zampa, Bumrah, Starc)…"
            selectedValue={bowler}
            onSelect={(name) => {
              setBowler(name);
              if (batter) setActiveTab("duel");
            }}
            onClear={() => {
              setBowler("");
              setH2h(null);
            }}
          />

          <div>
            <span className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#64748B] dark:text-slate-300/65">
              Format
            </span>
            <div className="inline-flex h-10 items-center gap-1 rounded-xl border border-[#CBD5E1] bg-[#F4F7FB] p-1 dark:border-white/12 dark:bg-[#0A0F1E]/85">
              {FORMAT_OPTIONS.map((f) => {
                const active = format === f;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFormat(f)}
                    className={`h-8 rounded-lg px-3 font-mono text-[11px] font-semibold transition ${
                      active
                        ? "glow-active bg-[#0E7490] text-white dark:bg-cyan-400 dark:text-[#0A0F1E]"
                        : "text-[#475569] hover:text-[#0F172A] dark:text-slate-300/70 dark:hover:text-cyan-50"
                    }`}
                  >
                    {f}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              openAiWithPrompt(
                batter
                  ? bowler
                    ? `Break down ${batter} vs ${bowler} in ${data?.effectiveFormat || format} and highlight tactical plans.`
                    : `Who is the toughest bowler for ${batter} in ${data?.effectiveFormat || format}, and how do they score vs pace vs spin?`
                  : "Which batters struggle most against spin in T20?"
              )
            }
            className="glow-active inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0E7490] px-4 text-xs font-semibold text-white transition hover:bg-[#155E75] dark:bg-cyan-400 dark:text-[#0A0F1E] dark:hover:bg-cyan-300"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Ask AI
          </button>
        </div>
      </section>

      {/* Initial Empty Search-First State */}
      {!batter && !loading && (
        <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: Target,
              title: "Individual Bowlers",
              desc: "Rank every bowler faced by dominance score, dismissal threat, dot %, strike rate, BPD, and BPB.",
            },
            {
              icon: Swords,
              title: "Head-to-Head Duels",
              desc: "Pick any batter and bowler pair for an exact edge gauge, multi-format table, and bowler phase danger.",
            },
            {
              icon: Layers,
              title: "Pace vs Spin Splits",
              desc: "Compare scoring tempo and wicket risk across classified styles with transparent coverage tracking.",
            },
            {
              icon: Activity,
              title: "Match Situations",
              desc: "Measure phase strike rates, entry-over buckets, collapse recoveries, and wickets-at-entry pressure.",
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="rounded-2xl border border-[#D3DCE8] bg-white/85 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/82"
              >
                <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#0E7490]/25 bg-[#0E7490]/10 text-[#0E7490] dark:border-cyan-400/30 dark:bg-cyan-400/12 dark:text-[#22D3EE]">
                  <Icon className="h-4 w-4" />
                </div>
                <h2 className="font-display text-base font-semibold text-[#0F172A] dark:text-cyan-50">
                  {card.title}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#475569] dark:text-slate-300/75">
                  {card.desc}
                </p>
              </div>
            );
          })}
        </section>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <section className="mt-6 space-y-4">
          <div className="skeleton-shimmer h-36 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
          <div className="grid gap-4 md:grid-cols-2">
            <div className="skeleton-shimmer h-40 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
            <div className="skeleton-shimmer h-40 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
          </div>
          <div className="skeleton-shimmer h-72 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
        </section>
      )}

      {/* Error State */}
      {!loading && error && (
        <section className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E11D48]/30 bg-[#FFF1F2]/90 p-5 text-[#9F1239] dark:border-rose-400/30 dark:bg-rose-500/10 dark:text-rose-200">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold">Matchup lookup failed</h3>
              <p className="mt-0.5 text-xs opacity-90">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => fetchBatter(batter, format)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-current/25 bg-white/80 px-3 text-xs font-semibold transition hover:bg-white dark:bg-white/10 dark:hover:bg-white/15"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry
          </button>
        </section>
      )}

      {/* Active Batter Matchup Workspace */}
      {!loading && data && (
        <div className="mt-6 space-y-5">
          {/* Batter Summary & Tactical Plan Strip */}
          <section className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DCE5F0] pb-4 dark:border-white/10">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-xl font-bold text-[#0F172A] sm:text-2xl dark:text-cyan-50">
                    {data.summary.headline}
                  </h2>
                  <span className="rounded-md border border-[#0E7490]/30 bg-[#0E7490]/10 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#0E7490] dark:border-cyan-400/35 dark:bg-cyan-400/12 dark:text-[#22D3EE]">
                    {data.effectiveFormat}
                  </span>
                  {format !== "ALL" && format !== data.effectiveFormat && (
                    <span className="rounded-md border border-[#D97706]/35 bg-[#D97706]/10 px-2 py-0.5 font-mono text-[10px] font-medium text-[#B45309] dark:border-amber-400/35 dark:bg-amber-400/12 dark:text-[#FBBF24]">
                      No {format} data — showing {data.effectiveFormat}
                    </span>
                  )}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums text-[#475569] dark:text-slate-300/75">
                  <span>{data.totalBallsFaced.toLocaleString()} indexed balls faced</span>
                  <span>·</span>
                  <span>{data.matchups.length} bowlers faced</span>
                  <span>·</span>
                  <span>Available formats: {data.availableFormats.join(" / ")}</span>
                </div>
              </div>

              <div className="flex flex-col items-end gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                    Style Coverage
                  </span>
                  <span className="font-mono text-xs font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                    {data.styleCoveragePct}%
                  </span>
                </div>
                <div className="h-2 w-44 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                  <div
                    className="h-full rounded-full bg-[#0E7490] transition-all duration-500 dark:bg-[#22D3EE]"
                    style={{ width: `${Math.min(100, data.styleCoveragePct)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-3">
              <div className="space-y-2 lg:col-span-2">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#0E7490] dark:text-[#22D3EE]">
                  Key Matchup Findings
                </div>
                <ul className="space-y-1.5 text-sm text-[#1E293B] dark:text-slate-100/90">
                  {data.summary.findings.map((line, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0E7490] dark:bg-[#22D3EE]" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 rounded-xl border border-[#0E7490]/20 bg-[#0E7490]/6 px-3.5 py-2.5 text-xs text-[#0F172A] dark:border-cyan-400/20 dark:bg-cyan-400/8 dark:text-cyan-50">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0E7490] dark:text-[#22D3EE]">
                    Tactical Plan:{" "}
                  </span>
                  {data.summary.plan.join(" ")}
                </div>
              </div>

              {/* On-Demand AI Brief Card */}
              <div className="flex flex-col justify-between rounded-xl border border-[#D3DCE8] bg-[#F4F7FB]/90 p-4 dark:border-white/10 dark:bg-[#0A0F1E]/70">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#0E7490] dark:text-[#22D3EE]">
                      <Sparkles className="h-3.5 w-3.5" />
                      AI Matchup Brief
                    </span>
                    {aiBrief.scopeKey === currentBriefKey && aiBrief.aiStatus && (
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
                      ? "Drafting a concise tactical briefing from exact matchup splits…"
                      : aiBrief.scopeKey === currentBriefKey && aiBrief.text
                      ? aiBrief.text
                      : aiBrief.scopeKey === currentBriefKey && aiBrief.error
                      ? aiBrief.error
                      : "Generate a concise 3–4 sentence tactical briefing strictly grounded in these verified numbers."}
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
                    : aiBrief.scopeKey === currentBriefKey && aiBrief.text
                    ? "Regenerate Brief"
                    : "Generate AI Brief"}
                </button>
              </div>
            </div>
          </section>

          {/* 4-Lens Segmented Tabs */}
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
                  {tab.id === "duel" && bowler && (
                    <span className="max-w-[110px] truncate rounded bg-black/15 px-1.5 py-0.5 font-mono text-[9.5px] dark:bg-black/20">
                      vs {bowler}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* TAB 1: INDIVIDUAL BOWLERS */}
          {activeTab === "bowlers" && (
            <section className="space-y-5">
              {/* Threat vs Favorable Highlight Cards */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-2xl border border-[#E11D48]/25 bg-white/88 p-5 backdrop-blur-md dark:border-rose-400/25 dark:bg-[#11182C]/86">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 text-[#E11D48] dark:text-[#FB7185]" />
                      <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                        Toughest Matchups (Min 12 balls)
                      </h3>
                    </div>
                    <span className="font-mono text-[10px] uppercase text-[#64748B] dark:text-slate-400">
                      Lowest Edge Score
                    </span>
                  </div>
                  {data.nemesis.length === 0 ? (
                    <p className="py-4 text-xs text-[#64748B] dark:text-slate-400">
                      No individual matchups with at least 12 balls faced in {data.effectiveFormat}.
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {data.nemesis.map((r) => (
                        <button
                          key={r.bowler}
                          type="button"
                          onClick={() => openDuelForBowler(r.bowler)}
                          className="group flex flex-col rounded-xl border border-[#E11D48]/20 bg-[#FFF1F2]/60 p-3 text-left transition hover:border-[#E11D48]/50 hover:shadow-sm dark:border-rose-400/20 dark:bg-rose-500/8 dark:hover:border-rose-400/45"
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="truncate text-sm font-semibold text-[#0F172A] dark:text-cyan-50">
                              {r.bowler}
                            </span>
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#E11D48] opacity-60 transition group-hover:translate-x-0.5 group-hover:opacity-100 dark:text-[#FB7185]" />
                          </div>
                          <div className="mt-1 flex items-center gap-1.5">
                            <span className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] ${styleBadgeClass(r.style)}`}>
                              {styleLabel(r.style)}
                            </span>
                            <span className="font-mono text-[10.5px] font-bold tabular-nums text-[#BE123C] dark:text-[#FB7185]">
                              Edge {r.dominanceScore}
                            </span>
                          </div>
                          <div className="mt-2 font-mono text-[11px] tabular-nums text-[#475569] dark:text-slate-300/85">
                            {r.dismissals} outs · {r.runs}r ({r.balls}b) · SR {fmtNum(r.strikeRate)} · Dot {fmtNum(r.dotPct, "%")}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-[#0E7490]/25 bg-white/88 p-5 backdrop-blur-md dark:border-cyan-400/25 dark:bg-[#11182C]/86">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Flame className="h-4 w-4 text-[#0E7490] dark:text-[#22D3EE]" />
                      <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                        Favorable Targets (Min 12 balls)
                      </h3>
                    </div>
                    <span className="font-mono text-[10px] uppercase text-[#64748B] dark:text-slate-400">
                      Highest Edge Score
                    </span>
                  </div>
                  {data.favorable.length === 0 ? (
                    <p className="py-4 text-xs text-[#64748B] dark:text-slate-400">
                      No individual matchups with at least 12 balls faced in {data.effectiveFormat}.
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {data.favorable.map((r) => (
                        <button
                          key={r.bowler}
                          type="button"
                          onClick={() => openDuelForBowler(r.bowler)}
                          className="group flex flex-col rounded-xl border border-[#0E7490]/20 bg-[#ECFEFF]/55 p-3 text-left transition hover:border-[#0E7490]/50 hover:shadow-sm dark:border-cyan-400/20 dark:bg-cyan-400/8 dark:hover:border-cyan-400/45"
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="truncate text-sm font-semibold text-[#0F172A] dark:text-cyan-50">
                              {r.bowler}
                            </span>
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#0E7490] opacity-60 transition group-hover:translate-x-0.5 group-hover:opacity-100 dark:text-[#22D3EE]" />
                          </div>
                          <div className="mt-1 flex items-center gap-1.5">
                            <span className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] ${styleBadgeClass(r.style)}`}>
                              {styleLabel(r.style)}
                            </span>
                            <span className="font-mono text-[10.5px] font-bold tabular-nums text-[#0E7490] dark:text-[#22D3EE]">
                              Edge {r.dominanceScore}
                            </span>
                          </div>
                          <div className="mt-2 font-mono text-[11px] tabular-nums text-[#475569] dark:text-slate-300/85">
                            {r.runs}r ({r.balls}b) · {r.dismissals} outs · SR {fmtNum(r.strikeRate)} · {r.fours}×4 {r.sixes}×6
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Filterable Sortable Table */}
              <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                      Style:
                    </span>
                    {(["all", "pace", "spin", "unclassified"] as StyleFilter[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStyleFilter(st)}
                        className={`h-7 rounded-md px-2.5 font-mono text-[10.5px] font-semibold transition ${
                          styleFilter === st
                            ? "glow-active bg-[#0E7490] text-white dark:bg-cyan-400 dark:text-[#0A0F1E]"
                            : "bg-[#EBF0F7] text-[#475569] hover:text-[#0F172A] dark:bg-white/[0.06] dark:text-slate-300/75"
                        }`}
                      >
                        {st === "all" ? "All" : styleLabel(st)}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                      Min Balls:
                    </span>
                    {MIN_BALLS_OPTIONS.map((mb) => (
                      <button
                        key={mb}
                        type="button"
                        onClick={() => setMinBalls(mb)}
                        className={`h-7 rounded-md px-2.5 font-mono text-[10.5px] font-semibold transition ${
                          minBalls === mb
                            ? "bg-[#D97706] text-white dark:bg-amber-400 dark:text-[#0A0F1E]"
                            : "bg-[#EBF0F7] text-[#475569] hover:text-[#0F172A] dark:bg-white/[0.06] dark:text-slate-300/75"
                        }`}
                      >
                        {mb}+
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE5F0] font-mono text-[10px] uppercase tracking-wider text-[#64748B] dark:border-white/10 dark:text-slate-400">
                        <th className="py-2.5 pr-3">Bowler</th>
                        <th className="px-2 py-2.5">Style</th>
                        {(
                          [
                            ["balls", "Balls"],
                            ["dismissals", "Outs"],
                            ["strikeRate", "SR"],
                            ["dotPct", "Dot%"],
                          ] as [SortKey, string][]
                        ).map(([k, lbl]) => (
                          <th key={k} className="px-2 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => handleSortClick(k)}
                              className={`inline-flex items-center gap-1 hover:text-[#0E7490] dark:hover:text-[#22D3EE] ${
                                sortKey === k ? "font-bold text-[#0E7490] dark:text-[#22D3EE]" : ""
                              }`}
                            >
                              {lbl}
                              <ArrowDownUp className="h-3 w-3" />
                            </button>
                          </th>
                        ))}
                        <th className="px-2 py-2.5 text-right">Runs</th>
                        <th className="px-2 py-2.5 text-right">Avg</th>
                        <th className="px-2 py-2.5 text-right">BPD</th>
                        <th className="px-2 py-2.5 text-right">BPB</th>
                        <th className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => handleSortClick("dominanceScore")}
                            className={`inline-flex items-center gap-1 hover:text-[#0E7490] dark:hover:text-[#22D3EE] ${
                              sortKey === "dominanceScore"
                                ? "font-bold text-[#0E7490] dark:text-[#22D3EE]"
                                : ""
                            }`}
                          >
                            Edge Score
                            <ArrowDownUp className="h-3 w-3" />
                          </button>
                        </th>
                        <th className="py-2.5 pl-2 text-right">Sample</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EBF0F7] dark:divide-white/[0.06]">
                      {filteredMatchups.length === 0 ? (
                        <tr>
                          <td
                            colSpan={12}
                            className="py-8 text-center font-mono text-xs text-[#64748B] dark:text-slate-400"
                          >
                            No bowlers match this filter. Try lowering Min Balls or selecting All styles.
                          </td>
                        </tr>
                      ) : (
                        filteredMatchups.map((row) => {
                          const em = edgeMeta(row.edge);
                          const sb = sampleBadge(row.sampleTier);
                          return (
                            <tr
                              key={row.bowler}
                              onClick={() => openDuelForBowler(row.bowler)}
                              className="cursor-pointer transition hover:bg-[#F4F7FB] dark:hover:bg-white/[0.04]"
                            >
                              <td className="py-2.5 pr-3 font-medium text-[#0F172A] dark:text-cyan-50">
                                {row.bowler}
                              </td>
                              <td className="px-2 py-2.5">
                                <span className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[9.5px] ${styleBadgeClass(row.style)}`}>
                                  {styleLabel(row.style)}
                                </span>
                              </td>
                              <td className="px-2 py-2.5 text-right font-mono tabular-nums text-[#334155] dark:text-slate-200">
                                {row.balls}
                              </td>
                              <td className="px-2 py-2.5 text-right font-mono font-semibold tabular-nums text-[#BE123C] dark:text-[#FB7185]">
                                {row.dismissals}
                              </td>
                              <td className="px-2 py-2.5 text-right font-mono font-semibold tabular-nums text-[#0F172A] dark:text-cyan-50">
                                {fmtNum(row.strikeRate)}
                              </td>
                              <td className="px-2 py-2.5 text-right font-mono tabular-nums text-[#475569] dark:text-slate-300">
                                {fmtNum(row.dotPct, "%")}
                              </td>
                              <td className="px-2 py-2.5 text-right font-mono tabular-nums text-[#475569] dark:text-slate-300">
                                {row.runs}
                              </td>
                              <td className="px-2 py-2.5 text-right font-mono tabular-nums text-[#475569] dark:text-slate-300">
                                {fmtNum(row.average)}
                              </td>
                              <td className="px-2 py-2.5 text-right font-mono tabular-nums text-[#475569] dark:text-slate-300">
                                {fmtNum(row.bpd)}
                              </td>
                              <td className="px-2 py-2.5 text-right font-mono tabular-nums text-[#475569] dark:text-slate-300">
                                {fmtNum(row.bpb)}
                              </td>
                              <td className="px-3 py-2.5">
                                <div className="flex items-center gap-2">
                                  <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                                    <div
                                      className={`h-full rounded-full ${dominanceBarColor(row.dominanceScore)}`}
                                      style={{ width: `${row.dominanceScore}%` }}
                                    />
                                  </div>
                                  <span className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ${em.cls}`}>
                                    {row.dominanceScore}
                                  </span>
                                </div>
                              </td>
                              <td className="py-2.5 pl-2 text-right">
                                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#475569] dark:text-slate-300/80">
                                  <span className={`h-1.5 w-1.5 rounded-full ${sb.dot}`} />
                                  {sb.label}
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 font-mono text-[10px] text-[#64748B] dark:text-slate-400">
                  Tip: Click any bowler row to open the full head-to-head duel, multi-format table, and bowler phase danger breakdown.
                </p>
              </div>
            </section>
          )}

          {/* TAB 2: HEAD-TO-HEAD DUEL */}
          {activeTab === "duel" && (
            <section className="space-y-5">
              {!bowler && (
                <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-8 text-center backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                  <Swords className="mx-auto h-8 w-8 text-[#0E7490] dark:text-[#22D3EE]" />
                  <h3 className="mt-3 font-display text-lg font-bold text-[#0F172A] dark:text-cyan-50">
                    Choose a bowler to launch a duel
                  </h3>
                  <p className="mx-auto mt-1 max-w-md text-xs text-[#475569] dark:text-slate-300/75">
                    Use the Duel Bowler search box above or click any bowler inside the Individual Bowlers tab.
                  </p>
                </div>
              )}

              {bowler && h2hLoading && (
                <div className="skeleton-shimmer h-64 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
              )}

              {bowler && !h2hLoading && h2hError && (
                <div className="rounded-2xl border border-[#E11D48]/30 bg-[#FFF1F2]/90 p-5 text-xs text-[#9F1239] dark:border-rose-400/30 dark:bg-rose-500/10 dark:text-rose-200">
                  {h2hError}
                </div>
              )}

              {bowler && !h2hLoading && h2h && !h2h.found && (
                <div className="rounded-2xl border border-[#D97706]/30 bg-[#FFFBEB]/85 p-6 text-center dark:border-amber-400/30 dark:bg-amber-400/8">
                  <h3 className="font-display text-base font-bold text-[#92400E] dark:text-[#FBBF24]">
                    No direct meetings recorded
                  </h3>
                  <p className="mt-1 text-xs text-[#78350F] dark:text-slate-300">
                    {h2h.batter} and {h2h.bowler} have no balls recorded against each other in the currently indexed match set.
                  </p>
                </div>
              )}

              {bowler && !h2hLoading && h2h && h2h.found && h2h.selected && (
                <div className="space-y-5">
                  {/* Duel Hero Banner */}
                  <div className="rounded-2xl border border-[#0E7490]/25 bg-white/90 p-6 backdrop-blur-md dark:border-cyan-400/25 dark:bg-[#11182C]/88">
                    <div className="grid items-center gap-6 lg:grid-cols-3">
                      <div>
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#0E7490] dark:text-[#22D3EE]">
                          Batter
                        </span>
                        <h3 className="mt-1 font-display text-2xl font-bold text-[#0F172A] dark:text-cyan-50">
                          {h2h.batter}
                        </h3>
                        <p className="mt-2 font-mono text-xs text-[#475569] dark:text-slate-300/80">
                          Format: <strong className="text-[#0F172A] dark:text-cyan-50">{h2h.selected.format}</strong>
                        </p>
                      </div>

                      <div className="flex flex-col items-center">
                        <DominanceGauge
                          score={h2h.selected.dominanceScore}
                          edge={h2h.selected.edge}
                        />
                        <div className="mt-2 flex items-center gap-2">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${edgeMeta(h2h.selected.edge).cls}`}
                          >
                            {edgeMeta(h2h.selected.edge).label}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#CBD5E1] px-2 py-0.5 font-mono text-[10px] text-[#475569] dark:border-white/15 dark:text-slate-300">
                            <span className={`h-1.5 w-1.5 rounded-full ${sampleBadge(h2h.selected.sampleTier).dot}`} />
                            {sampleBadge(h2h.selected.sampleTier).label} sample
                          </span>
                        </div>
                      </div>

                      <div className="lg:text-right">
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#E11D48] dark:text-[#FB7185]">
                          Bowler
                        </span>
                        <h3 className="mt-1 font-display text-2xl font-bold text-[#0F172A] dark:text-cyan-50">
                          {h2h.bowler}
                        </h3>
                        <div className="mt-2 flex lg:justify-end">
                          <span className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${styleBadgeClass(h2h.style)}`}>
                            Style: {styleLabel(h2h.style)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* KPI Tiles */}
                    <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
                      {[
                        { label: "Runs / Balls", value: `${h2h.selected.runs} / ${h2h.selected.balls}` },
                        { label: "Strike Rate", value: fmtNum(h2h.selected.strikeRate) },
                        { label: "Dismissals", value: String(h2h.selected.dismissals) },
                        { label: "Average", value: fmtNum(h2h.selected.average) },
                        { label: "Dot Ball %", value: fmtNum(h2h.selected.dotPct, "%") },
                        { label: "BPD", value: fmtNum(h2h.selected.bpd) },
                        { label: "BPB", value: fmtNum(h2h.selected.bpb) },
                        { label: "Boundary %", value: fmtNum(h2h.selected.boundaryPct, "%") },
                        { label: "Fours", value: String(h2h.selected.fours) },
                        { label: "Sixes", value: String(h2h.selected.sixes) },
                      ].map((kpi) => (
                        <div
                          key={kpi.label}
                          className="rounded-xl border border-[#DCE5F0] bg-[#F4F7FB]/85 p-3 dark:border-white/10 dark:bg-[#0A0F1E]/70"
                        >
                          <div className="font-mono text-[9.5px] uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                            {kpi.label}
                          </div>
                          <div className="mt-1 font-mono text-base font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                            {kpi.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Multi-Format Table + Bowler Phase Danger */}
                  <div className="grid gap-5 lg:grid-cols-2">
                    <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                      <h4 className="mb-3 font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                        Multi-Format Duel Breakdown
                      </h4>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#DCE5F0] font-mono text-[10px] uppercase text-[#64748B] dark:border-white/10 dark:text-slate-400">
                              <th className="py-2">Format</th>
                              <th className="px-2 py-2 text-right">R / B</th>
                              <th className="px-2 py-2 text-right">Outs</th>
                              <th className="px-2 py-2 text-right">SR</th>
                              <th className="px-2 py-2 text-right">Dot%</th>
                              <th className="py-2 pl-2 text-right">Edge</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EBF0F7] dark:divide-white/[0.06]">
                            {h2h.duels.map((d) => {
                              const activeRow = d.format === h2h.selected?.format;
                              return (
                                <tr
                                  key={d.format}
                                  onClick={() => fetchH2h(h2h.batter, h2h.bowler, d.format)}
                                  className={`cursor-pointer transition ${
                                    activeRow
                                      ? "bg-[#0E7490]/8 dark:bg-cyan-400/10"
                                      : "hover:bg-[#F4F7FB] dark:hover:bg-white/[0.04]"
                                  }`}
                                >
                                  <td className="py-2.5 font-mono font-bold text-[#0E7490] dark:text-[#22D3EE]">
                                    {d.format}
                                  </td>
                                  <td className="px-2 py-2.5 text-right font-mono tabular-nums text-[#0F172A] dark:text-cyan-50">
                                    {d.runs} / {d.balls}
                                  </td>
                                  <td className="px-2 py-2.5 text-right font-mono font-semibold tabular-nums text-[#BE123C] dark:text-[#FB7185]">
                                    {d.dismissals}
                                  </td>
                                  <td className="px-2 py-2.5 text-right font-mono tabular-nums text-[#334155] dark:text-slate-200">
                                    {fmtNum(d.strikeRate)}
                                  </td>
                                  <td className="px-2 py-2.5 text-right font-mono tabular-nums text-[#475569] dark:text-slate-300">
                                    {fmtNum(d.dotPct, "%")}
                                  </td>
                                  <td className="py-2.5 pl-2 text-right font-mono font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                                    {d.dominanceScore}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                      <h4 className="mb-1 font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                        {h2h.bowler} — Phase Danger Profile ({h2h.selected.format})
                      </h4>
                      <p className="mb-4 text-[11px] text-[#64748B] dark:text-slate-400">
                        Overall wickets and economy across match phases to identify optimal deployment windows.
                      </p>
                      <div className="space-y-3">
                        {h2h.bowlerPhases.map((p) => {
                          const maxW = Math.max(...h2h.bowlerPhases.map((x) => x.wickets), 1);
                          return (
                            <div
                              key={p.label}
                              className="rounded-xl border border-[#DCE5F0] bg-[#F4F7FB]/80 p-3 dark:border-white/10 dark:bg-[#0A0F1E]/65"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-[#0F172A] dark:text-cyan-50">
                                  {p.label}
                                </span>
                                <span className="font-mono tabular-nums text-[#475569] dark:text-slate-300">
                                  {p.wickets} wkts · Econ {fmtNum(p.economy)} · {p.balls}b
                                </span>
                              </div>
                              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                                <div
                                  className="h-full rounded-full bg-[#E11D48] transition-all duration-500 dark:bg-[#FB7185]"
                                  style={{ width: `${p.balls > 0 ? Math.max(4, (p.wickets / maxW) * 100) : 0}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* TAB 3: BOWLING STYLES (PACE vs SPIN + UNKNOWN) */}
          {activeTab === "styles" && (
            <section className="space-y-5">
              {/* Transparent Coverage Banner */}
              <div className="rounded-2xl border border-[#D97706]/25 bg-[#FFFBEB]/80 p-4 backdrop-blur-md dark:border-amber-400/25 dark:bg-amber-400/8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309] dark:text-[#FBBF24]" />
                    <div>
                      <div className="text-xs font-semibold text-[#92400E] dark:text-[#FBBF24]">
                        Style Classification Coverage: {data.styleCoveragePct}% classified
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#78350F] dark:text-slate-300/85">
                        Only bowlers with verified pace or spin classifications are grouped into Pace and Spin. Unclassified bowlers remain honestly labeled Unknown rather than guessed.
                      </p>
                    </div>
                  </div>
                  <div className="h-2.5 w-44 overflow-hidden rounded-full bg-[#FDE68A] dark:bg-white/10">
                    <div
                      className="h-full rounded-full bg-[#0E7490] dark:bg-[#22D3EE]"
                      style={{ width: `${Math.min(100, data.styleCoveragePct)}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Pace vs Spin Side-by-Side Comparison Bars */}
              {activePace && activeSpin && (
                <div className="grid gap-4 md:grid-cols-2">
                  {[
                    {
                      label: "Strike Rate",
                      paceVal: activePace.strikeRate,
                      spinVal: activeSpin.strikeRate,
                      max: Math.max(activePace.strikeRate ?? 0, activeSpin.strikeRate ?? 0, 120),
                      suffix: "",
                    },
                    {
                      label: "Dot Ball %",
                      paceVal: activePace.dotPct,
                      spinVal: activeSpin.dotPct,
                      max: 100,
                      suffix: "%",
                    },
                    {
                      label: "Boundary %",
                      paceVal: activePace.boundaryPct,
                      spinVal: activeSpin.boundaryPct,
                      max: Math.max(activePace.boundaryPct ?? 0, activeSpin.boundaryPct ?? 0, 25),
                      suffix: "%",
                    },
                    {
                      label: "Balls Per Dismissal (BPD)",
                      paceVal: activePace.bpd,
                      spinVal: activeSpin.bpd,
                      max: Math.max(activePace.bpd ?? 0, activeSpin.bpd ?? 0, 40),
                      suffix: "",
                    },
                  ].map((metric) => (
                    <div
                      key={metric.label}
                      className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86"
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                          {metric.label} (Classified Only)
                        </div>
                        {(activePace.balls < 18 || activeSpin.balls < 18) && (
                          <span className="rounded-full border border-[#D97706]/35 bg-[#D97706]/10 px-2 py-0.5 font-mono text-[9px] font-semibold text-[#B45309] dark:border-amber-400/35 dark:bg-amber-400/12 dark:text-[#FBBF24]">
                            Low sample (&lt;18b)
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
                              {fmtNum(metric.paceVal, metric.suffix)}
                            </span>
                          </div>
                          <div className="h-2.5 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                            <div
                              className="h-full rounded-full bg-[#0E7490] transition-all duration-500 dark:bg-[#22D3EE]"
                              style={{
                                width: `${metric.paceVal !== null ? Math.min(100, (metric.paceVal / metric.max) * 100) : 0}%`,
                              }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="mb-1 flex justify-between text-xs">
                            <span className="font-semibold text-[#B45309] dark:text-[#FBBF24]">
                              Spin ({activeSpin.balls}b)
                            </span>
                            <span className="font-mono font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                              {fmtNum(metric.spinVal, metric.suffix)}
                            </span>
                          </div>
                          <div className="h-2.5 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                            <div
                              className="h-full rounded-full bg-[#D97706] transition-all duration-500 dark:bg-[#FBBF24]"
                              style={{
                                width: `${metric.spinVal !== null ? Math.min(100, (metric.spinVal / metric.max) * 100) : 0}%`,
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Full 3-Row Style Table */}
              <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                <h3 className="mb-3 font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                  Complete Style Breakdown ({data.effectiveFormat})
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE5F0] font-mono text-[10px] uppercase tracking-wider text-[#64748B] dark:border-white/10 dark:text-slate-400">
                        <th className="py-2.5">Bowling Style</th>
                        <th className="px-2 py-2.5 text-right">Bowlers</th>
                        <th className="px-2 py-2.5 text-right">Balls</th>
                        <th className="px-2 py-2.5 text-right">Share</th>
                        <th className="px-2 py-2.5 text-right">Runs</th>
                        <th className="px-2 py-2.5 text-right">Outs</th>
                        <th className="px-2 py-2.5 text-right">Avg</th>
                        <th className="px-2 py-2.5 text-right">SR</th>
                        <th className="px-2 py-2.5 text-right">BPD</th>
                        <th className="px-2 py-2.5 text-right">BPB</th>
                        <th className="px-2 py-2.5 text-right">Dot%</th>
                        <th className="py-2.5 pl-2 text-right">Bnd%</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EBF0F7] dark:divide-white/[0.06]">
                      {data.styleSplits.map((s) => (
                        <tr key={s.style}>
                          <td className="py-3">
                            <span className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${styleBadgeClass(s.style)}`}>
                              {styleLabel(s.style)}
                            </span>
                          </td>
                          <td className="px-2 py-3 text-right font-mono tabular-nums text-[#334155] dark:text-slate-200">
                            {s.bowlers}
                          </td>
                          <td className="px-2 py-3 text-right font-mono tabular-nums text-[#0F172A] dark:text-cyan-50">
                            {s.balls}
                          </td>
                          <td className="px-2 py-3 text-right font-mono tabular-nums text-[#475569] dark:text-slate-300">
                            {s.ballSharePct}%
                          </td>
                          <td className="px-2 py-3 text-right font-mono tabular-nums text-[#334155] dark:text-slate-200">
                            {s.runs}
                          </td>
                          <td className="px-2 py-3 text-right font-mono font-semibold tabular-nums text-[#BE123C] dark:text-[#FB7185]">
                            {s.dismissals}
                          </td>
                          <td className="px-2 py-3 text-right font-mono tabular-nums text-[#334155] dark:text-slate-200">
                            {fmtNum(s.average)}
                          </td>
                          <td className="px-2 py-3 text-right font-mono font-semibold tabular-nums text-[#0F172A] dark:text-cyan-50">
                            {fmtNum(s.strikeRate)}
                          </td>
                          <td className="px-2 py-3 text-right font-mono tabular-nums text-[#475569] dark:text-slate-300">
                            {fmtNum(s.bpd)}
                          </td>
                          <td className="px-2 py-3 text-right font-mono tabular-nums text-[#475569] dark:text-slate-300">
                            {fmtNum(s.bpb)}
                          </td>
                          <td className="px-2 py-3 text-right font-mono tabular-nums text-[#475569] dark:text-slate-300">
                            {fmtNum(s.dotPct, "%")}
                          </td>
                          <td className="py-3 pl-2 text-right font-mono tabular-nums text-[#475569] dark:text-slate-300">
                            {fmtNum(s.boundaryPct, "%")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* TAB 4: MATCH SITUATIONS */}
          {activeTab === "situations" && (
            <section className="space-y-5">
              {/* Phase Strike Rate Bars */}
              <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                <h3 className="mb-4 font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                  Phase Tempo ({data.effectiveFormat})
                </h3>
                <div className="grid gap-4 md:grid-cols-3">
                  {data.situations.phases.map((p) => {
                    const maxSr = Math.max(...data.situations.phases.map((x) => x.sr ?? 0), 120);
                    return (
                      <div
                        key={p.label}
                        className="rounded-xl border border-[#DCE5F0] bg-[#F4F7FB]/80 p-4 dark:border-white/10 dark:bg-[#0A0F1E]/65"
                      >
                        <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                          {p.label}
                        </div>
                        <div className="mt-1 flex items-baseline justify-between gap-2">
                          <span className="font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                            {fmtNum(p.sr)}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-[#475569] dark:text-slate-300">
                            {p.runs}r ({p.balls}b)
                          </span>
                        </div>
                        <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                          <div
                            className="h-full rounded-full bg-[#0E7490] transition-all duration-500 dark:bg-[#22D3EE]"
                            style={{ width: `${p.sr !== null ? Math.min(100, (p.sr / maxSr) * 100) : 0}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Collapse vs Normal Entry Cards */}
              <div className="grid gap-4 lg:grid-cols-2">
                {[
                  { item: data.situations.collapse, accent: "border-[#E11D48]/30 dark:border-rose-400/25", badge: "Pressure Entry" },
                  { item: data.situations.normal, accent: "border-[#0E7490]/30 dark:border-cyan-400/25", badge: "Baseline Entry" },
                ].map(({ item, accent, badge }, idx) => (
                  <div
                    key={item.label}
                    className={`rounded-2xl border bg-white/88 p-5 backdrop-blur-md dark:bg-[#11182C]/86 ${accent}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                          {badge}
                        </span>
                        <h4 className="font-display text-base font-bold text-[#0F172A] dark:text-cyan-50">
                          {item.label}
                        </h4>
                      </div>
                      {idx === 0 && collapseDelta !== null && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                            collapseDelta <= -12
                              ? "border-[#E11D48]/30 bg-[#E11D48]/10 text-[#BE123C] dark:border-rose-400/35 dark:text-[#FB7185]"
                              : collapseDelta >= 12
                              ? "border-[#0E7490]/30 bg-[#0E7490]/10 text-[#0E7490] dark:border-cyan-400/35 dark:text-[#22D3EE]"
                              : "border-[#D97706]/30 bg-[#D97706]/10 text-[#B45309] dark:border-amber-400/35 dark:text-[#FBBF24]"
                          }`}
                        >
                          {collapseDelta < 0 ? (
                            <TrendingDown className="h-3 w-3" />
                          ) : (
                            <TrendingUp className="h-3 w-3" />
                          )}
                          {collapseDelta > 0 ? "+" : ""}
                          {collapseDelta} SR delta
                        </span>
                      )}
                      {idx === 0 && collapseDelta === null && item.balls > 0 && item.balls < 12 && (
                        <span className="inline-flex items-center rounded-full border border-[#CBD5E1] bg-[#EBF0F7] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#64748B] dark:border-white/15 dark:bg-white/[0.05] dark:text-slate-300/75">
                          Low sample (&lt;12b)
                        </span>
                      )}
                    </div>
                    <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-6">
                      {[
                        ["Inns", String(item.innings)],
                        ["Runs", String(item.runs)],
                        ["Balls", String(item.balls)],
                        ["Avg", fmtNum(item.average)],
                        ["SR", fmtNum(item.strikeRate)],
                        ["Dot%", fmtNum(item.dotPct, "%")],
                      ].map(([k, v]) => (
                        <div key={k} className="rounded-lg bg-[#F4F7FB] p-2.5 dark:bg-[#0A0F1E]/70">
                          <div className="font-mono text-[9.5px] uppercase text-[#64748B] dark:text-slate-400">
                            {k}
                          </div>
                          <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#0F172A] dark:text-cyan-50">
                            {v}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Entry-Over Buckets & Wickets-at-Entry Pressure */}
              <div className="grid gap-5 lg:grid-cols-2">
                <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                  <h4 className="mb-3 font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                    Entry-Over Buckets
                  </h4>
                  {data.situations.entryBuckets.length === 0 ? (
                    <p className="py-4 text-xs text-[#64748B] dark:text-slate-400">
                      No entry-point records available for {data.effectiveFormat}.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {data.situations.entryBuckets.map((b) => {
                        const maxSr = Math.max(
                          ...data.situations.entryBuckets.map((x) => x.strikeRate ?? 0),
                          120
                        );
                        return (
                          <div
                            key={b.label}
                            className="rounded-xl border border-[#DCE5F0] bg-[#F4F7FB]/80 p-3 dark:border-white/10 dark:bg-[#0A0F1E]/65"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-mono font-semibold text-[#0F172A] dark:text-cyan-50">
                                Overs {b.label} ({b.innings} inn)
                              </span>
                              <span className="font-mono tabular-nums text-[#475569] dark:text-slate-300">
                                SR {fmtNum(b.strikeRate)} · Avg {fmtNum(b.average)} · {b.runs}r/{b.balls}b
                              </span>
                            </div>
                            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                              <div
                                className="h-full rounded-full bg-[#D97706] transition-all duration-500 dark:bg-[#FBBF24]"
                                style={{
                                  width: `${b.strikeRate !== null ? Math.min(100, (b.strikeRate / maxSr) * 100) : 0}%`,
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/86">
                  <h4 className="mb-3 font-display text-sm font-bold text-[#0F172A] dark:text-cyan-50">
                    Wickets-at-Entry Pressure Tiers
                  </h4>
                  <div className="space-y-2.5">
                    {data.situations.wicketsAtEntry.map((w) => {
                      const maxSr = Math.max(
                        ...data.situations.wicketsAtEntry.map((x) => x.strikeRate ?? 0),
                        120
                      );
                      return (
                        <div
                          key={w.label}
                          className="rounded-xl border border-[#DCE5F0] bg-[#F4F7FB]/80 p-3 dark:border-white/10 dark:bg-[#0A0F1E]/65"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[#0F172A] dark:text-cyan-50">
                              {w.label}
                            </span>
                            <span className="font-mono tabular-nums text-[#475569] dark:text-slate-300">
                              {w.innings} inn · SR {fmtNum(w.strikeRate)} · Avg {fmtNum(w.average)}
                            </span>
                          </div>
                          <div className="mt-1 font-mono text-[10.5px] tabular-nums text-[#64748B] dark:text-slate-400">
                            {w.runs} runs · {w.balls} balls · Dot {fmtNum(w.dotPct, "%")} · Bnd {fmtNum(w.boundaryPct, "%")}
                          </div>
                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#DCE5F0] dark:bg-white/10">
                            <div
                              className="h-full rounded-full bg-[#0E7490] transition-all duration-500 dark:bg-[#22D3EE]"
                              style={{
                                width: `${w.strikeRate !== null ? Math.min(100, (w.strikeRate / maxSr) * 100) : 0}%`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Honest Data Scope Footer (Zero vendor/DB/table names) */}
      <footer className="mt-8 rounded-xl border border-[#D3DCE8] bg-white/75 px-4 py-3 text-[11px] text-[#475569] backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/65 dark:text-slate-300/70">
        Figures represent indexed international and franchise ball-by-ball match records rather than full global careers. Matchups with fewer than 18 balls carry low sample confidence, and bowlers without verified pace/spin data remain labeled Unknown.
      </footer>
    </main>
  );
}
