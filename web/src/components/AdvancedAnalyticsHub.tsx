"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Compass,
  Info,
  Lightbulb,
  Scale,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { AppNavbar } from "./AppNavbar";
import { useTelemetry } from "./TelemetryProvider";
import type {
  AdvFormat,
  BattingConsistencyRow,
  BowlingConsistencyRow,
  OppositionSplitRow,
  PhasePerformerRow,
  PlayerContributionRow,
  TacticalInsight,
  TeamTacticalRow,
  VolatilityLabel,
} from "@/lib/advancedAnalyticsEngine";

type AdvTab =
  | "overview"
  | "consistency"
  | "opposition"
  | "teams"
  | "contribution"
  | "insights";

interface PaginationStat {
  expected: number;
  fetched: number;
  complete: boolean;
  duplicateDropped: number;
}

interface AdvApiResponse {
  format: AdvFormat;
  period: string;
  config: {
    minBatInnings: number;
    minBatBalls: number;
    minBowlInnings: number;
    minOversBowled: number;
    batThreshold: number;
  };
  filters: {
    yearFrom: string | null;
    yearTo: string | null;
    team: string | null;
    player: string | null;
    oppPlayer: string;
    teamA: string;
    teamB: string;
  };
  coverage: {
    indexedMatches: number;
    playerInningsRows: number;
    superOverRowsExcluded?: number;
    playersAnalysed: number;
    teamsAnalysed: number;
    availableFormats: AdvFormat[];
    availableYears: string[];
    dateFrom: string | null;
    dateTo: string | null;
    styleClassifiedCount: number;
    styleUnknownCount: number;
    shortenedMatchesCount: number;
  };
  pagination: {
    playerInnings: PaginationStat;
    matches: PaginationStat;
    bowlerOvers: PaginationStat;
  };
  overview: {
    topConsistentBatters: BattingConsistencyRow[];
    topConsistentBowlers: BowlingConsistencyRow[];
    powerplayBatters: PhasePerformerRow[];
    middleBatters: PhasePerformerRow[];
    deathBatters: PhasePerformerRow[];
    deathBowlers: PhasePerformerRow[];
  };
  consistency: {
    batting: BattingConsistencyRow[];
    bowling: BowlingConsistencyRow[];
    battingTotalEligible: number;
    bowlingTotalEligible: number;
  };
  opposition: {
    player: string;
    splits: OppositionSplitRow[];
  };
  teams: {
    list: TeamTacticalRow[];
    comparison: {
      teamA: TeamTacticalRow | null;
      teamB: TeamTacticalRow | null;
    };
  };
  contributions: {
    allRounders: PlayerContributionRow[];
    topBatters: PlayerContributionRow[];
    topBowlers: PlayerContributionRow[];
  };
  insights: TacticalInsight[];
  options: {
    players: string[];
    teams: string[];
  };
  limitations: string[];
  durationMs: number;
}

const STORAGE_KEY = "crease-advanced-analytics-state";

const TABS: Array<{ id: AdvTab; label: string; icon: typeof Compass }> = [
  { id: "overview", label: "Overview", icon: Compass },
  { id: "consistency", label: "Consistency", icon: Activity },
  { id: "opposition", label: "Opposition", icon: Swords },
  { id: "teams", label: "Team Tactics", icon: BarChart3 },
  { id: "contribution", label: "Contribution", icon: Scale },
  { id: "insights", label: "Insights", icon: Lightbulb },
];

function fmt(v: number | null | undefined, suffix = ""): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v}${suffix}`;
}

function volatilityColor(v: VolatilityLabel): string {
  if (v === "Consistent") return "#22D3EE";
  if (v === "High-Impact Volatile") return "#FBBF24";
  if (v === "Volatile") return "#FB7185";
  return "#94A3B8";
}

function volatilityBadgeClass(v: VolatilityLabel): string {
  if (v === "Consistent")
    return "border-[#0E7490]/40 bg-[#0E7490]/10 text-[#0E7490] dark:border-cyan-400/40 dark:text-[#22D3EE]";
  if (v === "High-Impact Volatile")
    return "border-[#D97706]/40 bg-[#D97706]/10 text-[#B45309] dark:border-amber-400/40 dark:text-[#FBBF24]";
  if (v === "Volatile")
    return "border-[#E11D48]/40 bg-[#E11D48]/10 text-[#BE123C] dark:border-rose-400/40 dark:text-[#FB7185]";
  return "border-[var(--card-border)] bg-[var(--bg)] text-[var(--text-muted)]";
}

function MiniSparkline({ values, color = "#22D3EE" }: { values: number[]; color?: string }) {
  if (values.length < 2) return <span className="text-[11px] text-[var(--text-faint)]">—</span>;
  const rev = [...values].reverse(); // oldest -> newest
  const max = Math.max(...rev, 1);
  const min = Math.min(...rev, 0);
  const span = Math.max(max - min, 1);
  const w = 68;
  const h = 22;
  const pts = rev
    .map((v, i) => {
      const x = (i / (rev.length - 1)) * (w - 4) + 2;
      const y = h - 3 - ((v - min) / span) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible">
      <polyline fill="none" stroke={color} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" points={pts} />
      {rev.map((v, i) => {
        const x = (i / (rev.length - 1)) * (w - 4) + 2;
        const y = h - 3 - ((v - min) / span) * (h - 6);
        return <circle key={i} cx={x} cy={y} r={i === rev.length - 1 ? 2.5 : 1.5} fill={color} />;
      })}
    </svg>
  );
}

function VolatilityScatter({
  rows,
  mode,
  format,
}: {
  rows: Array<{ label: string; x: number; y: number; size: number; vol: VolatilityLabel; index: number }>;
  mode: "batting" | "bowling";
  format: AdvFormat;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (rows.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-[var(--card-border)] text-sm text-[var(--text-faint)]">
        No players meet the current minimum sample threshold.
      </div>
    );
  }
  const w = 560;
  const h = 260;
  const padL = 48;
  const padR = 20;
  const padT = 18;
  const padB = 34;

  const xs = rows.map((r) => r.x);
  const ys = rows.map((r) => r.y);
  const xMin = 0;
  const xMax = Math.max(...xs, mode === "batting" ? 1.4 : 0.65) * 1.08;
  const yMin = Math.min(...ys, 0) * 0.9;
  const yMax = Math.max(...ys, 1) * 1.12;

  const sx = (x: number) => padL + ((x - xMin) / Math.max(xMax - xMin, 0.01)) * (w - padL - padR);
  const sy = (y: number) => h - padB - ((y - yMin) / Math.max(yMax - yMin, 0.01)) * (h - padT - padB);
  const hovered = hoverIdx !== null ? rows[hoverIdx] : null;

  return (
    <div className="relative">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
        <span className="font-mono uppercase tracking-wider">
          {mode === "batting"
            ? `Mean Runs vs Dispersion CV (${format})`
            : `Avg Wickets/Inn vs Econ CV (${format})`}
        </span>
        <div className="flex flex-wrap items-center gap-3 text-[10px]">
          {(["Consistent", "High-Impact Volatile", "Volatile", "Steady"] as VolatilityLabel[]).map((lbl) => (
            <span key={lbl} className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: volatilityColor(lbl) }} />
              {lbl}
            </span>
          ))}
        </div>
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/40">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const gy = padT + t * (h - padT - padB);
          const val = yMax - t * (yMax - yMin);
          return (
            <g key={t}>
              <line x1={padL} y1={gy} x2={w - padR} y2={gy} stroke="currentColor" strokeOpacity="0.08" strokeDasharray="3 3" />
              <text x={padL - 8} y={gy + 3} textAnchor="end" fontSize="9.5" fill="currentColor" opacity="0.55">
                {val.toFixed(mode === "batting" ? 0 : 1)}
              </text>
            </g>
          );
        })}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const gx = padL + t * (w - padL - padR);
          const val = xMin + t * (xMax - xMin);
          return (
            <text key={t} x={gx} y={h - 12} textAnchor="middle" fontSize="9.5" fill="currentColor" opacity="0.55">
              {val.toFixed(2)}
            </text>
          );
        })}
        <text x={(padL + w - padR) / 2} y={h - 1} textAnchor="middle" fontSize="9" fill="currentColor" opacity="0.5">
          {mode === "batting" ? "Runs CV (lower = steadier)" : "Economy CV (lower = steadier)"}
        </text>
        {rows.slice(0, 50).map((r, i) => (
          <circle
            key={r.label}
            cx={sx(r.x)}
            cy={sy(r.y)}
            r={Math.max(4, Math.min(9, Math.sqrt(r.size) * 1.4))}
            fill={volatilityColor(r.vol)}
            fillOpacity={hoverIdx === i ? 0.98 : 0.72}
            stroke="#0A0F1E"
            strokeWidth={hoverIdx === i ? 2 : 0.8}
            tabIndex={0}
            role="button"
            aria-label={`${r.label}: Index ${r.index}, CV ${r.x}, ${r.size} innings, ${r.vol}`}
            className="cursor-pointer outline-none transition-all focus:stroke-[#22D3EE]"
            onMouseEnter={() => setHoverIdx(i)}
            onMouseLeave={() => setHoverIdx(null)}
            onFocus={() => setHoverIdx(i)}
            onBlur={() => setHoverIdx(null)}
            onClick={() => setHoverIdx((cur) => (cur === i ? null : i))}
          />
        ))}
      </svg>

      {hovered && (
        <div className="pointer-events-none mt-2 rounded-lg border border-[#0E7490]/40 bg-[var(--card)] px-3 py-1.5 text-[11.5px] shadow-sm dark:border-cyan-400/40">
          <span className="font-semibold text-[var(--text)]">{hovered.label}</span>{" "}
          <span className="font-mono text-[#0E7490] dark:text-[#22D3EE]">Index {hovered.index}</span> ·{" "}
          <span>
            {mode === "batting" ? "Mean Runs" : "Wkts/Inn"}: <strong>{hovered.y}</strong>
          </span>{" "}
          · <span>CV: <strong>{hovered.x}</strong></span> · <span>{hovered.size} inns</span> ·{" "}
          <span className="text-[var(--text-muted)]">{hovered.vol}</span>
        </div>
      )}
    </div>
  );
}

function PhaseCompareChart({
  teamA,
  teamB,
  kind,
  format,
}: {
  teamA: TeamTacticalRow;
  teamB: TeamTacticalRow;
  kind: "batting" | "bowling";
  format: AdvFormat;
}) {
  const phases: Array<{ key: "powerplay" | "middle" | "death"; label: string }> = [
    { key: "powerplay", label: format === "ODI" ? "PP (1–10)" : "PP (1–6)" },
    { key: "middle", label: format === "ODI" ? "Mid (11–40)" : "Mid (7–15)" },
    { key: "death", label: format === "ODI" ? "Death (41–50)" : "Death (16–20)" },
  ];
  const srcA = kind === "batting" ? teamA.battingPhases : teamA.bowlingPhases;
  const srcB = kind === "batting" ? teamB.battingPhases : teamB.bowlingPhases;
  const maxVal = Math.max(
    ...phases.flatMap((p) => [srcA[p.key].rpo ?? 0, srcB[p.key].rpo ?? 0]),
    10
  );

  return (
    <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/40 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {kind === "batting" ? "Batting RPO by Phase" : "Bowling Economy by Phase"} ({format})
        </span>
        <div className="flex items-center gap-3 text-[11px]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#22D3EE]" /> {teamA.team}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#FBBF24]" /> {teamB.team}
          </span>
        </div>
      </div>
      <div className="space-y-3">
        {phases.map((p) => {
          const va = srcA[p.key].rpo ?? 0;
          const vb = srcB[p.key].rpo ?? 0;
          return (
            <div key={p.key} className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-[var(--text)]">{p.label}</span>
                <span className="font-mono text-[var(--text-muted)]">
                  {srcA[p.key].innings} vs {srcB[p.key].innings} inns
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-3 flex-1 overflow-hidden rounded-full bg-[var(--bg-elev)]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#0E7490] to-[#22D3EE] transition-all duration-500"
                    style={{ width: `${Math.min(100, (va / maxVal) * 100)}%` }}
                  />
                </div>
                <span className="w-12 text-right font-mono text-[11px] font-semibold tabular-nums text-[#0E7490] dark:text-[#22D3EE]">
                  {fmt(srcA[p.key].rpo)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-3 flex-1 overflow-hidden rounded-full bg-[var(--bg-elev)]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#D97706] to-[#FBBF24] transition-all duration-500"
                    style={{ width: `${Math.min(100, (vb / maxVal) * 100)}%` }}
                  />
                </div>
                <span className="w-12 text-right font-mono text-[11px] font-semibold tabular-nums text-[#B45309] dark:text-[#FBBF24]">
                  {fmt(srcB[p.key].rpo)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AdvancedAnalyticsHub() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { openAiWithPrompt } = useTelemetry();

  const [activeTab, setActiveTab] = useState<AdvTab>("overview");
  const [format, setFormat] = useState<AdvFormat>("T20");
  const [yearFrom, setYearFrom] = useState("");
  const [yearTo, setYearTo] = useState("");
  const [filterTeam, setFilterTeam] = useState("");
  const [filterPlayer, setFilterPlayer] = useState("");
  const [oppPlayer, setOppPlayer] = useState("");
  const [teamA, setTeamA] = useState("");
  const [teamB, setTeamB] = useState("");
  const [minBatInnings, setMinBatInnings] = useState("");
  const [minOvers, setMinOvers] = useState("");
  const [threshold, setThreshold] = useState("");
  const [consistencyMode, setConsistencyMode] = useState<"batting" | "bowling">("batting");
  const [contribMode, setContribMode] = useState<"allround" | "batting" | "bowling">("allround");
  const [insightFilter, setInsightFilter] = useState<"all" | "batting" | "bowling" | "team">("all");
  const [hydrated, setHydrated] = useState(false);

  const [data, setData] = useState<AdvApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Hydrate ALL filters from URL params or localStorage once
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      const urlFmt = (searchParams.get("format") || saved.format || "T20").toUpperCase();
      if (urlFmt === "T20" || urlFmt === "ODI" || urlFmt === "TEST") setFormat(urlFmt);
      const urlTab = searchParams.get("tab") || saved.tab || "overview";
      if (TABS.some((t) => t.id === urlTab)) setActiveTab(urlTab as AdvTab);
      setYearFrom(searchParams.get("yearFrom") || saved.yearFrom || "");
      setYearTo(searchParams.get("yearTo") || saved.yearTo || "");
      setFilterTeam(searchParams.get("team") || saved.team || "");
      setFilterPlayer(searchParams.get("player") || saved.player || "");
      setOppPlayer(searchParams.get("oppPlayer") || saved.oppPlayer || "");
      setTeamA(searchParams.get("teamA") || saved.teamA || "");
      setTeamB(searchParams.get("teamB") || saved.teamB || "");
      setMinBatInnings(searchParams.get("minBatInnings") || saved.minBatInnings || "");
      setMinOvers(searchParams.get("minOvers") || saved.minOvers || "");
      setThreshold(searchParams.get("threshold") || saved.threshold || "");
    } catch {
      // Ignore storage errors
    }
    setHydrated(true);
  }, [searchParams]);

  // Persist ALL filters to localStorage and keep key params synced in URL
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          format,
          tab: activeTab,
          yearFrom,
          yearTo,
          team: filterTeam,
          player: filterPlayer,
          oppPlayer,
          teamA,
          teamB,
          minBatInnings,
          minOvers,
          threshold,
        })
      );
    } catch {
      // Ignore storage errors
    }
  }, [hydrated, format, activeTab, yearFrom, yearTo, filterTeam, filterPlayer, oppPlayer, teamA, teamB, minBatInnings, minOvers, threshold]);

  const resetFilters = () => {
    setYearFrom("");
    setYearTo("");
    setFilterTeam("");
    setFilterPlayer("");
    setMinBatInnings("");
    setMinOvers("");
    setThreshold("");
    router.replace(`/analytics?format=${format}&tab=${activeTab}`, { scroll: false });
  };

  const fetchData = useCallback(async () => {
    if (!hydrated) return;
    setLoading(true);
    setError(null);
    const qs = new URLSearchParams();
    qs.set("format", format);
    if (yearFrom) qs.set("yearFrom", yearFrom);
    if (yearTo) qs.set("yearTo", yearTo);
    if (filterTeam) qs.set("team", filterTeam);
    if (filterPlayer.trim()) qs.set("player", filterPlayer.trim());
    if (oppPlayer) qs.set("oppPlayer", oppPlayer);
    if (teamA) qs.set("teamA", teamA);
    if (teamB) qs.set("teamB", teamB);
    if (minBatInnings) qs.set("minBatInnings", minBatInnings);
    if (minOvers) qs.set("minOvers", minOvers);
    if (threshold) qs.set("threshold", threshold);

    try {
      const resp = await fetch(`/api/advanced-analytics?${qs.toString()}`);
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json || json.error) {
        setError(json?.error || "Unable to load advanced analytics right now.");
        return;
      }
      setData(json as AdvApiResponse);
      if (!oppPlayer && json.opposition?.player) setOppPlayer(json.opposition.player);
      if (!teamA && json.filters?.teamA) setTeamA(json.filters.teamA);
      if (!teamB && json.filters?.teamB) setTeamB(json.filters.teamB);
    } catch {
      setError("Network error loading advanced analytics.");
    } finally {
      setLoading(false);
    }
  }, [hydrated, format, yearFrom, yearTo, filterTeam, filterPlayer, oppPlayer, teamA, teamB, minBatInnings, minOvers, threshold]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const scatterRows = useMemo(() => {
    if (!data) return [];
    if (consistencyMode === "batting") {
      return data.consistency.batting
        .filter((r) => r.cvRuns !== null)
        .map((r) => ({
          label: r.player,
          x: r.cvRuns as number,
          y: r.meanRuns,
          size: r.innings,
          vol: r.volatilityLabel,
          index: r.consistencyIndex,
        }));
    }
    return data.consistency.bowling
      .filter((r) => r.econCv !== null)
      .map((r) => ({
        label: r.player,
        x: r.econCv as number,
        y: r.avgWktsPerInn,
        size: r.innings,
        vol: r.volatilityLabel,
        index: r.consistencyIndex,
      }));
  }, [data, consistencyMode]);

  const filteredInsights = useMemo(() => {
    if (!data) return [];
    if (insightFilter === "all") return data.insights;
    return data.insights.filter((i) => i.category === insightFilter);
  }, [data, insightFilter]);

  const allComplete =
    data &&
    data.pagination.playerInnings.complete &&
    data.pagination.matches.complete &&
    data.pagination.bowlerOvers.complete;

  return (
    <div className="min-h-screen pb-20">
      <AppNavbar onRefresh={() => void fetchData()} isRefreshing={loading} />

      <main className="mx-auto max-w-[1440px] space-y-5 px-4 pt-6 sm:px-6 lg:px-8">
        {/* Header Hero */}
        <section className="glass rounded-2xl p-5 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#0E7490] dark:text-[#22D3EE]">
                <Target className="h-3.5 w-3.5" />
                <span>Module 06 · Performance &amp; Tactical Intelligence</span>
              </div>
              <h1 className="mt-1 text-[26px] font-bold tracking-[-0.02em] text-[var(--text)] sm:text-[32px]">
                Advanced Analytics Centre
              </h1>
              <p className="mt-1 max-w-2xl text-[13.5px] text-[var(--text-muted)]">
                Consistency &amp; volatility indices, opposition-specific splits, phase-wise team tactics, teammate-relative contribution metrics, and deterministic evidence-backed insights.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(["T20", "ODI", "TEST"] as AdvFormat[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => {
                    setFormat(f);
                    setMinBatInnings("");
                    setMinOvers("");
                    setThreshold("");
                    setFilterTeam("");
                    setOppPlayer("");
                    setTeamA("");
                    setTeamB("");
                    router.replace(`/analytics?format=${f}&tab=${activeTab}`, { scroll: false });
                  }}
                  className={`rounded-xl border px-3.5 py-2 font-mono text-[12px] font-semibold transition ${
                    format === f
                      ? "key-pill-active border-[#0E7490] bg-[#0E7490]/14 text-[#0E7490] dark:border-[#22D3EE] dark:text-[#22D3EE]"
                      : "border-[var(--card-border)] bg-[var(--card)] text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {f}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  openAiWithPrompt(`Who are the most consistent ${format} batters?`)
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0E7490] to-[#0891B2] px-3.5 py-2 text-[12px] font-semibold text-white transition hover:opacity-95 dark:from-[#D97706] dark:to-[#22D3EE] dark:text-[#0A0F1E]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Ask Crease AI
              </button>
            </div>
          </div>

          {/* Filters Row */}
          <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[var(--card-border)]/70 pt-4 sm:grid-cols-3 lg:grid-cols-6">
            <label className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-wider text-[var(--text-faint)]">
              Year From
              <select
                value={yearFrom}
                onChange={(e) => setYearFrom(e.target.value)}
                className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-1.5 text-[12px] font-sans text-[var(--text)]"
              >
                <option value="">All Years</option>
                {(data?.coverage.availableYears || []).map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-wider text-[var(--text-faint)]">
              Year To
              <select
                value={yearTo}
                onChange={(e) => setYearTo(e.target.value)}
                className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-1.5 text-[12px] font-sans text-[var(--text)]"
              >
                <option value="">Latest</option>
                {(data?.coverage.availableYears || []).map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-wider text-[var(--text-faint)]">
              Team Scope
              <select
                value={filterTeam}
                onChange={(e) => setFilterTeam(e.target.value)}
                className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-1.5 text-[12px] font-sans text-[var(--text)]"
              >
                <option value="">All Teams</option>
                {(data?.options.teams || []).map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-wider text-[var(--text-faint)]">
              Player Filter
              <input
                type="text"
                value={filterPlayer}
                onChange={(e) => setFilterPlayer(e.target.value)}
                placeholder="e.g. Kohli"
                className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-1.5 text-[12px] font-sans text-[var(--text)] placeholder:text-[var(--text-faint)]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-wider text-[var(--text-faint)]">
              Min Bat Inns
              <input
                type="number"
                min={2}
                max={40}
                value={minBatInnings}
                onChange={(e) => setMinBatInnings(e.target.value)}
                placeholder={String(data?.config.minBatInnings ?? 5)}
                className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-1.5 text-[12px] font-mono text-[var(--text)]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[10px] font-mono uppercase tracking-wider text-[var(--text-faint)]">
              Min Overs / Thr
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min={2}
                  max={200}
                  value={minOvers}
                  onChange={(e) => setMinOvers(e.target.value)}
                  placeholder={`${data?.config.minOversBowled ?? 10}ov`}
                  className="w-1/2 rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2 py-1.5 text-[11.5px] font-mono text-[var(--text)]"
                />
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  placeholder={`${data?.config.batThreshold ?? 20}r`}
                  className="w-1/2 rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2 py-1.5 text-[11.5px] font-mono text-[var(--text)]"
                />
              </div>
            </label>
          </div>
          {(yearFrom || yearTo || filterTeam || filterPlayer || minBatInnings || minOvers || threshold) && (
            <div className="mt-2.5 flex justify-end">
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-1 font-mono text-[10px] font-semibold text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                Reset Filters
              </button>
            </div>
          )}
        </section>

        {/* Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-1 [scrollbar-width:none]">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(t.id);
                    router.replace(`/analytics?format=${format}&tab=${t.id}`, { scroll: false });
                  }}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-[12px] font-semibold transition ${
                    active
                      ? "glow-active bg-[#0E7490]/14 text-[#0E7490] dark:text-[#22D3EE]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {data && (
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--card-border)] bg-[var(--card)] px-3 py-1 font-mono text-[10.5px] text-[var(--text-muted)]">
              <ShieldCheck className={`h-3.5 w-3.5 ${allComplete ? "text-[#0E7490] dark:text-[#22D3EE]" : "text-amber-500"}`} />
              <span>
                {data.pagination.playerInnings.fetched.toLocaleString()} / {data.pagination.playerInnings.expected.toLocaleString()} rows
                {data.coverage.superOverRowsExcluded ? ` (${data.coverage.superOverRowsExcluded} Super Over excl.)` : ""} ·{" "}
                {allComplete ? "Complete" : "Partial"} · {(data.durationMs / 1000).toFixed(1)}s
              </span>
            </div>
          )}
        </div>

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E11D48]/35 bg-[#E11D48]/10 px-4 py-3 text-sm text-[#BE123C] dark:text-[#FB7185]">
            <span>
              <AlertTriangle className="mr-2 inline h-4 w-4" />
              {error}
            </span>
            <button
              type="button"
              onClick={() => void fetchData()}
              className="rounded-lg border border-[#E11D48]/40 bg-[#E11D48]/15 px-3 py-1 text-[12px] font-semibold hover:bg-[#E11D48]/25"
            >
              Click to Retry
            </button>
          </div>
        )}

        {loading && !data && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {[1, 2, 3].map((k) => (
              <div key={k} className="skeleton-shimmer h-36 rounded-2xl border border-[var(--card-border)]" />
            ))}
          </div>
        )}

        {/* TAB 1: PERFORMANCE OVERVIEW */}
        {data && activeTab === "overview" && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {[
                { label: "Indexed Matches", value: data.coverage.indexedMatches, sub: `${format} (${data.coverage.shortenedMatchesCount} shortened)` },
                { label: "Players Analysed", value: data.coverage.playersAnalysed, sub: `${data.coverage.styleClassifiedCount} style-classified` },
                { label: "Teams Analysed", value: data.coverage.teamsAnalysed, sub: `${data.teams.list.length} w/ >=2 matches` },
                { label: "Available Formats", value: data.coverage.availableFormats.join(" · "), sub: `Active: ${format}` },
                { label: "Coverage Period", value: data.period, sub: `${data.coverage.dateFrom || "—"} → ${data.coverage.dateTo || "—"}` },
              ].map((card) => (
                <div key={card.label} className="glass rounded-2xl p-4">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-faint)]">
                    {card.label}
                  </div>
                  <div className="mt-1 font-display text-[22px] font-bold tabular-nums text-[var(--text)]">
                    {card.value}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">{card.sub}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="glass rounded-2xl p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-[16px] font-semibold">Top Consistent Batters ({format})</h2>
                  <span className="font-mono text-[10px] text-[var(--text-faint)]">
                    min {data.config.minBatInnings} inns · {data.config.minBatBalls}b · thr {data.config.batThreshold}r
                  </span>
                </div>
                <div className="space-y-2.5">
                  {data.overview.topConsistentBatters.slice(0, 6).map((b, i) => (
                    <div key={b.player} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--card-border)]/70 bg-[var(--bg)]/45 px-3 py-2">
                      <div className="min-w-0">
                        <Link href={`/players?player=${encodeURIComponent(b.player)}&format=${format}`} className="font-semibold text-[var(--text)] hover:text-[#0E7490] dark:hover:text-[#22D3EE]">
                          {i + 1}. {b.player}
                        </Link>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {b.team} · {b.innings} inns · Mean {b.meanRuns} · CV {fmt(b.cvRuns)}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <MiniSparkline values={b.recentRuns} color="#22D3EE" />
                        <div className="w-12 text-right font-mono text-[14px] font-bold text-[#0E7490] dark:text-[#22D3EE]">
                          {b.consistencyIndex}
                        </div>
                      </div>
                    </div>
                  ))}
                  {data.overview.topConsistentBatters.length === 0 && (
                    <p className="text-sm text-[var(--text-faint)]">No batters meet the current threshold.</p>
                  )}
                </div>
              </div>

              <div className="glass rounded-2xl p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-[16px] font-semibold">Top Consistent Bowlers ({format})</h2>
                  <span className="font-mono text-[10px] text-[var(--text-faint)]">
                    min {data.config.minBowlInnings} inns · {data.config.minOversBowled} ov
                  </span>
                </div>
                <div className="space-y-2.5">
                  {data.overview.topConsistentBowlers.slice(0, 6).map((b, i) => (
                    <div key={b.player} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--card-border)]/70 bg-[var(--bg)]/45 px-3 py-2">
                      <div className="min-w-0">
                        <Link href={`/players?player=${encodeURIComponent(b.player)}&format=${format}`} className="font-semibold text-[var(--text)] hover:text-[#0E7490] dark:hover:text-[#22D3EE]">
                          {i + 1}. {b.player}
                        </Link>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {b.team} · {b.totalOvers} ov · Econ {fmt(b.economy)} · 1+w {b.pctOnePlusWkt}%
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <MiniSparkline values={b.recentEcon} color="#FBBF24" />
                        <div className="w-12 text-right font-mono text-[14px] font-bold text-[#B45309] dark:text-[#FBBF24]">
                          {b.consistencyIndex}
                        </div>
                      </div>
                    </div>
                  ))}
                  {data.overview.topConsistentBowlers.length === 0 && (
                    <p className="text-sm text-[var(--text-faint)]">No bowlers meet the current threshold.</p>
                  )}
                </div>
              </div>
            </div>

            {format !== "TEST" ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                {[
                  { title: "Best Powerplay Batters", rows: data.overview.powerplayBatters, unit: "SR", note: null },
                  { title: "Best Middle-Over Batters", rows: data.overview.middleBatters, unit: "SR", note: null },
                  { title: "Best Death-Over Batters", rows: data.overview.deathBatters, unit: "SR", note: null },
                  { title: "Best Death-Over Bowlers", rows: data.overview.deathBowlers, unit: "RPO", note: "Format-wide (excl. year/team)" },
                ].map((blk) => (
                  <div key={blk.title} className="glass rounded-2xl p-4">
                    <div className="mb-2.5">
                      <h3 className="text-[13.5px] font-semibold text-[var(--text)]">{blk.title}</h3>
                      {blk.note && <div className="font-mono text-[9.5px] text-[var(--text-faint)]">{blk.note}</div>}
                    </div>
                    <div className="space-y-1.5">
                      {blk.rows.slice(0, 5).map((r) => (
                        <div key={r.player} className="flex items-center justify-between text-[12px]">
                          <div className="min-w-0 truncate">
                            <span className="font-medium text-[var(--text)]">{r.player}</span>
                            <span className="ml-1.5 font-mono text-[10px] text-[var(--text-faint)]">{r.balls}b</span>
                          </div>
                          <span className="font-mono font-bold tabular-nums text-[#0E7490] dark:text-[#22D3EE]">
                            {blk.unit === "RPO" ? `${fmt(r.economy)}` : `${r.strikeRate}`}
                          </span>
                        </div>
                      ))}
                      {blk.rows.length === 0 && <p className="text-[12px] text-[var(--text-faint)]">Insufficient sample.</p>}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="glass rounded-2xl p-4 text-[12.5px] text-[var(--text-muted)]">
                <Info className="mr-1.5 inline h-4 w-4 text-[#0E7490] dark:text-[#22D3EE]" />
                Powerplay / Middle / Death over splits apply strictly to limited-overs formats (T20 &amp; ODI) and are intentionally omitted for Test cricket.
              </div>
            )}
          </div>
        )}

        {/* TAB 2: PLAYER CONSISTENCY INTELLIGENCE */}
        {data && activeTab === "consistency" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-1">
                {(["batting", "bowling"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setConsistencyMode(m)}
                    className={`rounded-lg px-4 py-1.5 text-[12px] font-semibold capitalize transition ${
                      consistencyMode === m
                        ? "bg-[#0E7490]/16 text-[#0E7490] dark:text-[#22D3EE]"
                        : "text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    {m} Consistency ({m === "batting" ? data.consistency.battingTotalEligible : data.consistency.bowlingTotalEligible})
                  </button>
                ))}
              </div>
              <div className="rounded-xl border border-[#D97706]/30 bg-[#FFFBEB]/80 px-3 py-1.5 text-[11px] text-[#78350F] dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100">
                <Info className="mr-1 inline h-3.5 w-3.5 text-[#D97706]" />
                Consistency measures repeatability — <strong>not</strong> overall player quality.
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
              <div className="glass rounded-2xl p-5 xl:col-span-3">
                <VolatilityScatter rows={scatterRows} mode={consistencyMode} format={format} />
              </div>
              <div className="glass rounded-2xl p-5 xl:col-span-2">
                <h3 className="text-[14px] font-semibold">Index Formula (0–100)</h3>
                {consistencyMode === "batting" ? (
                  <ul className="mt-2.5 space-y-2 text-[12px] text-[var(--text-muted)]">
                    <li><strong className="text-[var(--text)]">35% Reliability:</strong> % of innings ≥ {data.config.batThreshold} runs.</li>
                    <li><strong className="text-[var(--text)]">30% Low Dispersion (CV):</strong> Sample SD ÷ Mean runs (capped at 1.8).</li>
                    <li><strong className="text-[var(--text)]">20% Duck Avoidance:</strong> 100 at 0% ducks → 0 at ≥50% ducks.</li>
                    <li><strong className="text-[var(--text)]">15% SR Stability:</strong> CV of innings SR (min 6 balls/inn).</li>
                    <li className="border-t border-[var(--card-border)]/70 pt-2 text-[11px]">
                      <strong>Thresholds:</strong> ≥{data.config.minBatInnings} inns &amp; {data.config.minBatBalls} balls. Retired hurt/not out excluded from dismissals.
                    </li>
                  </ul>
                ) : (
                  <ul className="mt-2.5 space-y-2 text-[12px] text-[var(--text-muted)]">
                    <li><strong className="text-[var(--text)]">35% Economy Stability:</strong> Sample SD ÷ Mean spell economy (spells ≥6 balls).</li>
                    <li><strong className="text-[var(--text)]">30% Wicket Frequency:</strong> % of bowling innings with ≥1 wicket.</li>
                    <li><strong className="text-[var(--text)]">20% Dot-Ball Control:</strong> Normalized to format benchmark (T20 40%, ODI 55%, TEST 75%).</li>
                    <li><strong className="text-[var(--text)]">15% Runs Stability:</strong> CV of runs conceded per spell.</li>
                    <li className="border-t border-[var(--card-border)]/70 pt-2 text-[11px]">
                      <strong>Thresholds:</strong> ≥{data.config.minBowlInnings} inns &amp; {data.config.minOversBowled} overs. Per-player boundaries conceded unavailable.
                    </li>
                  </ul>
                )}
              </div>
            </div>

            <div className="glass overflow-hidden rounded-2xl">
              <div className="overflow-x-auto">
                {consistencyMode === "batting" ? (
                  <table className="w-full text-left text-[12px]">
                    <thead className="border-b border-[var(--card-border)] bg-[var(--bg)]/50 font-mono text-[10px] uppercase text-[var(--text-faint)]">
                      <tr>
                        <th className="px-4 py-2.5">Player</th>
                        <th className="px-2 py-2.5">Inns</th>
                        <th className="px-2 py-2.5">Avg</th>
                        <th className="px-2 py-2.5">Mean / Med</th>
                        <th className="px-2 py-2.5">SD / CV</th>
                        <th className="px-2 py-2.5">≥{data.config.batThreshold}%</th>
                        <th className="px-2 py-2.5">30+/50+</th>
                        <th className="px-2 py-2.5">Duck%</th>
                        <th className="px-2 py-2.5">SR (SD)</th>
                        <th className="px-2 py-2.5">Profile</th>
                        <th className="px-2 py-2.5">Trend</th>
                        <th className="px-3 py-2.5 text-right">Index</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--card-border)]/50">
                      {data.consistency.batting.map((r) => (
                        <tr key={r.player} className="hover:bg-[var(--card-hover)]/40">
                          <td className="px-4 py-2.5">
                            <Link href={`/players?player=${encodeURIComponent(r.player)}&format=${format}`} className="font-semibold hover:text-[#0E7490] dark:hover:text-[#22D3EE]">
                              {r.player}
                            </Link>
                            <div className="text-[10.5px] text-[var(--text-faint)]">{r.team}</div>
                          </td>
                          <td className="px-2 py-2.5 font-mono">
                            {r.innings}
                            {r.lowSample && <span className="ml-1 rounded bg-amber-500/15 px-1 text-[9px] text-amber-500">Low</span>}
                          </td>
                          <td className="px-2 py-2.5 font-mono">{fmt(r.average)}</td>
                          <td className="px-2 py-2.5 font-mono">{r.meanRuns} / {r.medianRuns}</td>
                          <td className="px-2 py-2.5 font-mono">{r.stdDevRuns} / {fmt(r.cvRuns)}</td>
                          <td className="px-2 py-2.5 font-mono">{r.pctAboveThreshold}%</td>
                          <td className="px-2 py-2.5 font-mono">{r.pct30Plus}% / {r.pct50Plus}%</td>
                          <td className="px-2 py-2.5 font-mono">{r.duckPct}%</td>
                          <td className="px-2 py-2.5 font-mono">{fmt(r.strikeRate)} ({fmt(r.srStdDev)})</td>
                          <td className="px-2 py-2.5">
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${volatilityBadgeClass(r.volatilityLabel)}`}>
                              {r.volatilityLabel}
                            </span>
                          </td>
                          <td className="px-2 py-2.5 text-[11px]">
                            {r.trendLabel === "Improving" && <TrendingUp className="mr-1 inline h-3.5 w-3.5 text-cyan-400" />}
                            {r.trendLabel === "Declining" && <TrendingDown className="mr-1 inline h-3.5 w-3.5 text-rose-400" />}
                            {r.trendLabel}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[13px] font-bold text-[#0E7490] dark:text-[#22D3EE]">
                            {r.consistencyIndex}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-left text-[12px]">
                    <thead className="border-b border-[var(--card-border)] bg-[var(--bg)]/50 font-mono text-[10px] uppercase text-[var(--text-faint)]">
                      <tr>
                        <th className="px-4 py-2.5">Bowler</th>
                        <th className="px-2 py-2.5">Style</th>
                        <th className="px-2 py-2.5">Inns / Ov</th>
                        <th className="px-2 py-2.5">Econ (SD / CV)</th>
                        <th className="px-2 py-2.5">Wkts (Avg/Inn)</th>
                        <th className="px-2 py-2.5">1+w / 2+w</th>
                        <th className="px-2 py-2.5">Dot%</th>
                        <th className="px-2 py-2.5">Runs SD</th>
                        <th className="px-2 py-2.5">Profile</th>
                        <th className="px-2 py-2.5">Trend</th>
                        <th className="px-3 py-2.5 text-right">Index</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--card-border)]/50">
                      {data.consistency.bowling.map((r) => (
                        <tr key={r.player} className="hover:bg-[var(--card-hover)]/40">
                          <td className="px-4 py-2.5">
                            <Link href={`/players?player=${encodeURIComponent(r.player)}&format=${format}`} className="font-semibold hover:text-[#0E7490] dark:hover:text-[#22D3EE]">
                              {r.player}
                            </Link>
                            <div className="text-[10.5px] text-[var(--text-faint)]">{r.team}</div>
                          </td>
                          <td className="px-2 py-2.5 capitalize text-[11px] text-[var(--text-muted)]">{r.bowlStyle}</td>
                          <td className="px-2 py-2.5 font-mono">{r.innings} / {r.totalOvers}</td>
                          <td className="px-2 py-2.5 font-mono">{fmt(r.economy)} ({fmt(r.econStdDev)} / {fmt(r.econCv)})</td>
                          <td className="px-2 py-2.5 font-mono">{r.totalWickets} ({r.avgWktsPerInn})</td>
                          <td className="px-2 py-2.5 font-mono">{r.pctOnePlusWkt}% / {r.pctTwoPlusWkt}%</td>
                          <td className="px-2 py-2.5 font-mono">{fmt(r.dotPct, "%")}</td>
                          <td className="px-2 py-2.5 font-mono">{r.stdDevRuns}</td>
                          <td className="px-2 py-2.5">
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${volatilityBadgeClass(r.volatilityLabel)}`}>
                              {r.volatilityLabel}
                            </span>
                          </td>
                          <td className="px-2 py-2.5 text-[11px]">
                            {r.trendLabel === "Improving" && <TrendingUp className="mr-1 inline h-3.5 w-3.5 text-cyan-400" />}
                            {r.trendLabel === "Declining" && <TrendingDown className="mr-1 inline h-3.5 w-3.5 text-rose-400" />}
                            {r.trendLabel}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[13px] font-bold text-[#B45309] dark:text-[#FBBF24]">
                            {r.consistencyIndex}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: OPPOSITION INTELLIGENCE */}
        {data && activeTab === "opposition" && (
          <div className="space-y-5">
            <div className="glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
              <div>
                <h2 className="text-[16px] font-semibold">Opposition-Specific Performance ({format})</h2>
                <p className="text-[12px] text-[var(--text-muted)]">
                  Compare batting and bowling records against each opponent. Small samples (&lt;3 inns or &lt;30 balls) are explicitly flagged.
                </p>
              </div>
              <select
                value={oppPlayer}
                onChange={(e) => setOppPlayer(e.target.value)}
                className="min-w-[220px] rounded-xl border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 text-[13px] text-[var(--text)]"
              >
                {data.options.players.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>

            {(() => {
              const eligibleBat = data.opposition.splits.filter((s) => !s.lowSampleBat && s.batSr !== null);
              if (eligibleBat.length < 2) return null;
              const best = [...eligibleBat].sort((a, b) => (b.batAvg ?? b.batSr ?? 0) - (a.batAvg ?? a.batSr ?? 0))[0];
              const toughest = [...eligibleBat].sort((a, b) => (a.batAvg ?? a.batSr ?? 999) - (b.batAvg ?? b.batSr ?? 999))[0];
              return (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="glass rounded-2xl border-[#0E7490]/35 p-4 dark:border-cyan-400/35">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0E7490] dark:text-[#22D3EE]">
                      Strongest Qualifying Opposition (≥3 inns, ≥30b)
                    </div>
                    <div className="mt-1 text-[16px] font-semibold">{best.opponent}</div>
                    <div className="font-mono text-[12px] text-[var(--text-muted)]">
                      {best.batRuns}r ({best.batBalls}b) · Avg {fmt(best.batAvg)} · SR {fmt(best.batSr)} · {best.batInnings} inns
                    </div>
                  </div>
                  <div className="glass rounded-2xl border-[#E11D48]/35 p-4 dark:border-rose-400/35">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#BE123C] dark:text-[#FB7185]">
                      Toughest Qualifying Opposition (≥3 inns, ≥30b)
                    </div>
                    <div className="mt-1 text-[16px] font-semibold">{toughest.opponent}</div>
                    <div className="font-mono text-[12px] text-[var(--text-muted)]">
                      {toughest.batRuns}r ({toughest.batBalls}b) · Avg {fmt(toughest.batAvg)} · SR {fmt(toughest.batSr)} · {toughest.batInnings} inns
                    </div>
                  </div>
                </div>
              );
            })()}

            {data.opposition.splits.length > 0 && (
              <div className="glass rounded-2xl p-5">
                <h3 className="mb-3 font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  {data.opposition.player} — Opposition Batting Runs &amp; Strike Rate Heatmap ({format})
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {data.opposition.splits.slice(0, 12).map((s) => {
                    const maxR = Math.max(...data.opposition.splits.map((x) => x.batRuns), 1);
                    const pct = Math.min(100, (s.batRuns / maxR) * 100);
                    return (
                      <div key={s.opponent} className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/50 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-[12.5px]">{s.opponent}</span>
                          {(s.lowSampleBat && s.batInnings > 0) && (
                            <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] text-amber-500">
                              Low sample
                            </span>
                          )}
                        </div>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--bg-elev)]">
                          <div className="h-full rounded-full bg-gradient-to-r from-[#0E7490] to-[#22D3EE]" style={{ width: `${pct}%` }} />
                        </div>
                        <div className="mt-1.5 flex items-center justify-between font-mono text-[10.5px] text-[var(--text-muted)]">
                          <span>{s.batRuns}r ({s.batBalls}b)</span>
                          <span>SR {fmt(s.batSr)} · Avg {fmt(s.batAvg)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="glass overflow-hidden rounded-2xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12px]">
                  <thead className="border-b border-[var(--card-border)] bg-[var(--bg)]/50 font-mono text-[10px] uppercase text-[var(--text-faint)]">
                    <tr>
                      <th className="px-4 py-2.5">Opposition</th>
                      <th className="px-2 py-2.5">Bat Inns</th>
                      <th className="px-2 py-2.5">Runs (Balls)</th>
                      <th className="px-2 py-2.5">Avg / SR</th>
                      <th className="px-2 py-2.5">Dism% / Bnd%</th>
                      <th className="px-2 py-2.5">Bowl Inns / Ov</th>
                      <th className="px-2 py-2.5">Wkts / Econ</th>
                      <th className="px-3 py-2.5">Avg / Dot%</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--card-border)]/50">
                    {data.opposition.splits.map((s) => (
                      <tr key={s.opponent} className="hover:bg-[var(--card-hover)]/40">
                        <td className="px-4 py-2.5 font-semibold">{s.opponent}</td>
                        <td className="px-2 py-2.5 font-mono">
                          {s.batInnings}
                          {s.lowSampleBat && s.batInnings > 0 && <span className="ml-1 text-[9px] text-amber-500">⚠</span>}
                        </td>
                        <td className="px-2 py-2.5 font-mono">{s.batRuns} ({s.batBalls})</td>
                        <td className="px-2 py-2.5 font-mono">{fmt(s.batAvg)} / {fmt(s.batSr)}</td>
                        <td className="px-2 py-2.5 font-mono">{fmt(s.dismissalRatePct, "%")} / {fmt(s.boundaryPct, "%")}</td>
                        <td className="px-2 py-2.5 font-mono">
                          {s.bowlInnings} / {s.bowlOvers}
                          {s.lowSampleBowl && s.bowlInnings > 0 && <span className="ml-1 text-[9px] text-amber-500">⚠</span>}
                        </td>
                        <td className="px-2 py-2.5 font-mono">{s.bowlWickets} / {fmt(s.bowlEcon)}</td>
                        <td className="px-3 py-2.5 font-mono">{fmt(s.bowlAvg)} / {fmt(s.bowlDotPct, "%")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: TEAM TACTICAL INTELLIGENCE */}
        {data && activeTab === "teams" && (
          <div className="space-y-5">
            <div className="glass rounded-2xl p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[16px] font-semibold">Head-to-Head Team Tactical Comparison ({format})</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <select value={teamA} onChange={(e) => setTeamA(e.target.value)} className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-1.5 text-[12px]">
                    {data.teams.list.map((t) => <option key={t.team} value={t.team}>{t.team}</option>)}
                  </select>
                  <span className="font-mono text-[11px] text-[var(--text-faint)]">vs</span>
                  <select value={teamB} onChange={(e) => setTeamB(e.target.value)} className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-1.5 text-[12px]">
                    {data.teams.list.map((t) => <option key={t.team} value={t.team}>{t.team}</option>)}
                  </select>
                </div>
              </div>

              {data.teams.comparison.teamA && data.teams.comparison.teamB && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <PhaseCompareChart teamA={data.teams.comparison.teamA} teamB={data.teams.comparison.teamB} kind="batting" format={format} />
                    <PhaseCompareChart teamA={data.teams.comparison.teamA} teamB={data.teams.comparison.teamB} kind="bowling" format={format} />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {[data.teams.comparison.teamA, data.teams.comparison.teamB].map((tm, idx) => (
                      <div key={tm.team} className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-3.5">
                        <div className="flex items-center justify-between text-[12.5px] font-semibold">
                          <span>{tm.team}</span>
                          <span className="font-mono text-[10.5px] text-[var(--text-faint)]">
                            {tm.wins}W–{tm.losses}L{tm.tiesOrNoResult > 0 ? ` (${tm.tiesOrNoResult} T/NR/D)` : ""}
                          </span>
                        </div>
                        <div className="mt-2.5 space-y-1.5 text-[11px]">
                          <div>
                            <div className="flex justify-between">
                              <span className="text-[var(--text-muted)]">Bat 1st Win% ({tm.batFirst.wins}/{tm.batFirst.matches})</span>
                              <span className="font-mono font-semibold">{fmt(tm.batFirst.winPct, "%")}</span>
                            </div>
                            <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--bg-elev)]">
                              <div className={`h-full rounded-full ${idx === 0 ? "bg-[#22D3EE]" : "bg-[#FBBF24]"}`} style={{ width: `${tm.batFirst.winPct ?? 0}%` }} />
                            </div>
                          </div>
                          <div>
                            <div className="flex justify-between">
                              <span className="text-[var(--text-muted)]">Chasing Win% ({tm.chasing.wins}/{tm.chasing.matches})</span>
                              <span className="font-mono font-semibold">{fmt(tm.chasing.winPct, "%")}</span>
                            </div>
                            <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--bg-elev)]">
                              <div className={`h-full rounded-full opacity-75 ${idx === 0 ? "bg-[#0E7490]" : "bg-[#D97706]"}`} style={{ width: `${tm.chasing.winPct ?? 0}%` }} />
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="glass overflow-hidden rounded-2xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11.5px]">
                  <thead className="border-b border-[var(--card-border)] bg-[var(--bg)]/50 font-mono text-[9.5px] uppercase text-[var(--text-faint)]">
                    <tr>
                      <th className="px-4 py-2.5">Team</th>
                      <th className="px-2 py-2.5">M (W–L)</th>
                      <th className="px-2 py-2.5">Bat 1st Win%</th>
                      <th className="px-2 py-2.5">Chase Win%</th>
                      <th className="px-2 py-2.5">Bat PP / Mid / Death</th>
                      <th className="px-2 py-2.5">Bowl PP / Mid / Death</th>
                      <th className="px-3 py-2.5">Bowl Mid Bnd%</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--card-border)]/50">
                    {data.teams.list.slice(0, 40).map((t) => (
                      <tr key={t.team} className="hover:bg-[var(--card-hover)]/40">
                        <td className="px-4 py-2.5">
                          <span className="font-semibold">{t.team}</span>
                          {t.shortenedMatches > 0 && <span className="ml-1.5 rounded bg-amber-500/15 px-1 text-[9px] text-amber-500">{t.shortenedMatches} short</span>}
                        </td>
                        <td className="px-2 py-2.5 font-mono">{t.matches} ({t.wins}–{t.losses})</td>
                        <td className="px-2 py-2.5 font-mono">{fmt(t.batFirst.winPct, "%")} <span className="text-[var(--text-faint)]">({fmt(t.batFirst.avgScore)})</span></td>
                        <td className="px-2 py-2.5 font-mono">{fmt(t.chasing.winPct, "%")} <span className="text-[var(--text-faint)]">({fmt(t.chasing.avgScore)})</span></td>
                        <td className="px-2 py-2.5 font-mono text-[#0E7490] dark:text-[#22D3EE]">
                          {fmt(t.battingPhases.powerplay.rpo)} / {fmt(t.battingPhases.middle.rpo)} / {fmt(t.battingPhases.death.rpo)}
                        </td>
                        <td className="px-2 py-2.5 font-mono text-[#B45309] dark:text-[#FBBF24]">
                          {fmt(t.bowlingPhases.powerplay.rpo)} / {fmt(t.bowlingPhases.middle.rpo)} / {fmt(t.bowlingPhases.death.rpo)}
                        </td>
                        <td className="px-3 py-2.5 font-mono">{fmt(t.bowlingPhases.middle.boundaryPct, "%")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: PLAYER CONTRIBUTION & IMPACT */}
        {data && activeTab === "contribution" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-1">
                {([
                  ["allround", `All-Round (${data.contributions.allRounders.length})`],
                  ["batting", `Batting (${data.contributions.topBatters.length})`],
                  ["bowling", `Bowling (${data.contributions.topBowlers.length})`],
                ] as const).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setContribMode(id)}
                    className={`rounded-lg px-3.5 py-1.5 text-[12px] font-semibold transition ${
                      contribMode === id
                        ? "bg-[#0E7490]/16 text-[#0E7490] dark:text-[#22D3EE]"
                        : "text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Batting &amp; bowling impacts are shown separately first. Combined score = balanced 50/50 heuristic (not an official cricket value rating).
              </p>
            </div>

            <div className="glass overflow-hidden rounded-2xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12px]">
                  <thead className="border-b border-[var(--card-border)] bg-[var(--bg)]/50 font-mono text-[10px] uppercase text-[var(--text-faint)]">
                    <tr>
                      <th className="px-4 py-2.5">Player</th>
                      <th className="px-2 py-2.5" title="Share of team bat runs (excludes extras)">Bat-Run Share%</th>
                      <th className="px-2 py-2.5">Bnd Run%</th>
                      <th className="px-2 py-2.5">Rel SR vs Team</th>
                      <th className="px-2 py-2.5">Bat Impact</th>
                      <th className="px-2 py-2.5">Wkt Share%</th>
                      <th className="px-2 py-2.5">Rel Econ vs Team</th>
                      <th className="px-2 py-2.5">Bowl Impact</th>
                      <th className="px-3 py-2.5 text-right">Combined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--card-border)]/50">
                    {(contribMode === "allround"
                      ? data.contributions.allRounders
                      : contribMode === "batting"
                      ? data.contributions.topBatters
                      : data.contributions.topBowlers
                    ).map((c) => (
                      <tr key={c.player} className="hover:bg-[var(--card-hover)]/40">
                        <td className="px-4 py-2.5">
                          <Link href={`/players?player=${encodeURIComponent(c.player)}&format=${format}`} className="font-semibold hover:text-[#0E7490] dark:hover:text-[#22D3EE]">
                            {c.player}
                          </Link>
                          <div className="text-[10.5px] text-[var(--text-faint)]">
                            {c.team} · {c.batInnings}bi / {c.bowlOvers}ov
                          </div>
                        </td>
                        <td className="px-2 py-2.5 font-mono">{fmt(c.teamRunSharePct, "%")}</td>
                        <td className="px-2 py-2.5 font-mono">{fmt(c.boundaryRunSharePct, "%")}</td>
                        <td className={`px-2 py-2.5 font-mono ${(c.teamRelativeSr ?? 0) >= 0 ? "text-[#0E7490] dark:text-[#22D3EE]" : "text-rose-400"}`}>
                          {c.teamRelativeSr !== null ? `${c.teamRelativeSr >= 0 ? "+" : ""}${c.teamRelativeSr}` : "—"}
                        </td>
                        <td className="px-2 py-2.5 font-mono font-semibold text-[#0E7490] dark:text-[#22D3EE]">{fmt(c.batImpactScore)}</td>
                        <td className="px-2 py-2.5 font-mono">{fmt(c.teamWicketSharePct, "%")}</td>
                        <td className={`px-2 py-2.5 font-mono ${(c.teamRelativeEcon ?? 0) >= 0 ? "text-[#0E7490] dark:text-[#22D3EE]" : "text-rose-400"}`}>
                          {c.teamRelativeEcon !== null ? `${c.teamRelativeEcon >= 0 ? "+" : ""}${c.teamRelativeEcon}` : "—"}
                        </td>
                        <td className="px-2 py-2.5 font-mono font-semibold text-[#B45309] dark:text-[#FBBF24]">{fmt(c.bowlImpactScore)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-[13px] font-bold">{fmt(c.combinedScore)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: RULE-BASED TACTICAL INSIGHTS */}
        {data && activeTab === "insights" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["all", "batting", "bowling", "team"] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setInsightFilter(cat)}
                  className={`rounded-full border px-3.5 py-1.5 text-[11.5px] font-semibold capitalize transition ${
                    insightFilter === cat
                      ? "border-[#0E7490] bg-[#0E7490]/14 text-[#0E7490] dark:border-[#22D3EE] dark:text-[#22D3EE]"
                      : "border-[var(--card-border)] bg-[var(--card)] text-[var(--text-muted)]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredInsights.map((ins) => (
                <article key={ins.id} className="glass flex flex-col justify-between rounded-2xl p-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full border border-[#0E7490]/35 bg-[#0E7490]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#0E7490] dark:border-cyan-400/35 dark:text-[#22D3EE]">
                        {ins.category}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-faint)]">
                        {ins.scope} · {ins.sample}
                      </span>
                    </div>
                    <h3 className="mt-2.5 text-[16px] font-semibold text-[var(--text)]">{ins.headline}</h3>
                    <div className="mt-2 rounded-lg border border-[var(--card-border)] bg-[var(--bg)]/60 px-3 py-2 font-mono text-[11.5px] text-[#0E7490] dark:text-[#22D3EE]">
                      <CheckCircle2 className="mr-1.5 inline h-3.5 w-3.5" />
                      {ins.evidence}
                    </div>
                    <p className="mt-2.5 text-[12.5px] leading-relaxed text-[var(--text-muted)]">
                      {ins.explanation}
                    </p>
                    <p className="mt-2 text-[11.5px] text-[#B45309] dark:text-[#FBBF24]/90">
                      <strong>Limitation:</strong> {ins.limitation}
                    </p>
                  </div>
                  <div className="mt-4">
                    <Link
                      href={ins.href}
                      className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#0E7490] hover:underline dark:text-[#22D3EE]"
                    >
                      Explore source module <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {/* Data Boundaries Footer */}
        {data && (
          <section className="glass rounded-2xl p-4">
            <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-faint)]">
              Methodology &amp; Known Data Boundaries
            </div>
            <ul className="space-y-1 text-[11.5px] text-[var(--text-muted)]">
              {data.limitations.map((lim, i) => (
                <li key={i}>• {lim}</li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
