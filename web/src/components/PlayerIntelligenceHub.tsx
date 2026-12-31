"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  GitCompare,
  Layers,
  RefreshCw,
  Search,
  Sparkles,
  Swords,
  Target,
  TrendingDown,
  TrendingUp,
  UserCheck,
  X,
} from "lucide-react";
import { AppNavbar } from "./AppNavbar";
import { WagonWheelPanel } from "./WagonWheelPanel";
import {
  DismissalBreakdownBar,
  OverHeatmapGrid,
  PlayerDnaRadar,
  RollingFormSparkline,
} from "./PlayerCharts";
import { useTelemetry } from "./TelemetryProvider";
import { LEAGUE_LABELS } from "@/lib/analysis";
import type { BattingSummary, BowlingSummary, PlayerDnaResult, PlayerRole } from "@/lib/playerDna";

type SectionTab =
  | "dna"
  | "batting"
  | "bowling"
  | "matchups"
  | "splits"
  | "compare"
  | "ai";

interface SearchHit {
  name: string;
  formats: string[];
  role: PlayerRole;
}

interface SplitRow {
  label: string;
  format: string;
  matches: number;
  runs: number;
  balls: number;
  average: number | null;
  sr: number | null;
  fours: number;
  sixes: number;
  bowlBalls: number;
  wickets: number;
  economy: number | null;
}

interface MatchupRow {
  opponent: string;
  format: string;
  runs: number;
  balls: number;
  dots: number;
  fours: number;
  sixes: number;
  dismissals: number;
  sr: number;
  dotPct: number;
}

interface PlayerProfile {
  player: string;
  role: PlayerRole;
  style: string | null;
  teams: string[];
  availableFormats: string[];
  effectiveFormat: string;
  selectedFormat: string;
  totalMatchesAll: number;
  batting: BattingSummary;
  bowling: BowlingSummary | null;
  dna: PlayerDnaResult;
  strengths: string[];
  weaknesses: string[];
  tacticalNotes: string[];
  overHeatmap: Array<{
    over: number;
    balls: number;
    runs: number;
    wickets: number;
    spells: number;
    economy: number | null;
  }>;
  dismissals: {
    buckets: Record<string, number>;
    totalDismissals: number;
    notOuts: number;
    common: string | null;
  };
  rollingForm: Array<{
    date: string | null;
    opponent: string;
    runs: number;
    balls: number;
    sr: number;
    rollingAvg: number;
  }>;
  entryPoints: {
    buckets: Array<{
      bucket: string;
      inns: number;
      runs: number;
      balls: number;
      avg: number | null;
      sr: number;
    }>;
    collapse: {
      inns: number;
      runs: number;
      balls: number;
      outs: number;
      avg: number | null;
      sr: number;
    };
  };
  matchups: {
    vsBowlers: MatchupRow[];
    vsBatters: MatchupRow[];
  };
  splits: {
    byTeam: SplitRow[];
    byTournament: SplitRow[];
  };
  recentMatches: Array<{
    id: string;
    date: string | null;
    opponent: string;
    team: string;
    league: string;
    format: string | null;
    venue: string | null;
    batRuns: number;
    batBalls: number;
    fours: number;
    sixes: number;
    dismissal: string | null;
    bowlBalls: number;
    bowlRuns: number;
    bowlWkts: number;
  }>;
}

interface AiBriefing {
  headline?: string;
  confidence?: string;
  executiveSummary: string;
  matchupDirectives: string[];
  bowlingOrBattingPlan?: string[];
  watchouts?: string[];
}

function fmt(n: number | null | undefined, digits = 1, suffix = ""): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  return `${Number(n).toFixed(digits)}${suffix}`;
}

function roleBadgeText(role: PlayerRole): string {
  return role === "all-rounder" ? "All-Rounder" : role === "bowler" ? "Bowler" : "Batter";
}

function PlayerSearchBox({
  value,
  onChange,
  onSelect,
  format,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  onSelect: (name: string) => void;
  format: string;
  placeholder: string;
}) {
  const [open, setOpen] = useState(false);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const q = value.trim();
    if (!q || !open) {
      setHits([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `/api/player-intelligence?mode=search&format=${encodeURIComponent(format)}&q=${encodeURIComponent(q)}`
        );
        if (res.ok) {
          const json = await res.json();
          setHits(Array.isArray(json.players) ? json.players : []);
        }
      } finally {
        setSearching(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [value, format, open]);

  return (
    <div className="relative z-30 w-full">
      <div className="flex items-center gap-2 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2 shadow-sm focus-within:border-[#0E7490] focus-within:ring-2 focus-within:ring-[#0E7490]/20 dark:focus-within:border-[#22D3EE] dark:focus-within:ring-[#22D3EE]/20">
        <Search className="h-4 w-4 shrink-0 text-[#0E7490] dark:text-[#22D3EE]" />
        <input
          type="text"
          value={value}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 180)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && hits.length > 0) {
              onSelect(hits[0].name);
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          className="w-full bg-transparent py-1 text-[13.5px] text-[var(--text)] outline-none placeholder:text-[var(--text-faint)]"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange("");
              setHits([]);
            }}
            aria-label="Clear search"
            className="rounded-lg p-1 text-[var(--text-faint)] hover:bg-[var(--card-hover)] hover:text-[var(--text)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && value.trim().length > 0 && (
        <div className="absolute left-0 right-0 top-[calc(100%+6px)] max-h-[300px] overflow-y-auto rounded-2xl border border-[var(--card-border)] bg-[var(--bg-soft)] p-1.5 shadow-2xl backdrop-blur-xl">
          {searching ? (
            <p className="py-3 text-center font-mono text-[11px] text-[var(--text-faint)]">
              Searching player intelligence index...
            </p>
          ) : hits.length > 0 ? (
            hits.map((h) => (
              <button
                key={h.name}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onSelect(h.name);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[13px] transition hover:bg-[var(--card-hover)]"
              >
                <span className="truncate font-semibold text-[var(--text)]">{h.name}</span>
                <span className="flex shrink-0 items-center gap-1.5">
                  <span className="rounded bg-[#0E7490]/12 px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-[#0E7490] dark:bg-[#22D3EE]/15 dark:text-[#22D3EE]">
                    {roleBadgeText(h.role)}
                  </span>
                  <span className="font-mono text-[10px] text-[var(--text-faint)]">
                    {h.formats.join(" · ")}
                  </span>
                </span>
              </button>
            ))
          ) : (
            <p className="py-3 text-center text-[12px] text-[var(--text-faint)]">
              No players matched &ldquo;{value}&rdquo;.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function PlayerIntelligenceHub({
  totalMatchesAvailable,
}: {
  totalMatchesAvailable: number;
}) {
  const { openAiWithPrompt } = useTelemetry();

  const [searchInput, setSearchInput] = useState("");
  const [selectedPlayer, setSelectedPlayer] = useState("");
  const [compareInput, setCompareInput] = useState("");
  const [comparePlayer, setComparePlayer] = useState("");
  const [format, setFormat] = useState<"ALL" | "T20" | "ODI" | "TEST">("ALL");
  const [section, setSection] = useState<SectionTab>("dna");
  const [splitView, setSplitView] = useState<"team" | "tournament">("team");
  const [hydrated, setHydrated] = useState(false);

  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [compareProfile, setCompareProfile] = useState<PlayerProfile | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [compareLoading, setCompareLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [aiReport, setAiReport] = useState<AiBriefing | null>(null);
  const [aiCached, setAiCached] = useState(false);
  const [aiStatus, setAiStatus] = useState<"live" | "fallback" | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  // Restore state from URL query params -> fallback localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    const p = new URLSearchParams(window.location.search);
    const uPlayer = p.get("player");
    const uCompare = p.get("compare");
    const uFmt = p.get("format");
    const uSec = p.get("section");

    if (uPlayer || uCompare || uFmt || uSec) {
      if (uPlayer) {
        setSelectedPlayer(uPlayer);
        setSearchInput(uPlayer);
      }
      if (uCompare) {
        setComparePlayer(uCompare);
        setCompareInput(uCompare);
      }
      if (uFmt && ["ALL", "T20", "ODI", "TEST"].includes(uFmt.toUpperCase())) {
        setFormat(uFmt.toUpperCase() as "ALL" | "T20" | "ODI" | "TEST");
      }
      if (
        uSec &&
        ["dna", "batting", "bowling", "matchups", "splits", "compare", "ai"].includes(uSec)
      ) {
        setSection(uSec as SectionTab);
      }
    } else {
      try {
        const saved = JSON.parse(localStorage.getItem("crease-players-intel-state") || "{}");
        if (typeof saved.player === "string" && saved.player) {
          setSelectedPlayer(saved.player);
          setSearchInput(saved.player);
        }
        if (typeof saved.compare === "string" && saved.compare) {
          setComparePlayer(saved.compare);
          setCompareInput(saved.compare);
        }
        if (saved.format && ["ALL", "T20", "ODI", "TEST"].includes(saved.format)) {
          setFormat(saved.format);
        }
        if (
          saved.section &&
          ["dna", "batting", "bowling", "matchups", "splits", "compare", "ai"].includes(
            saved.section
          )
        ) {
          setSection(saved.section);
        }
      } catch {
        // Ignore malformed localStorage
      }
    }
    setHydrated(true);
  }, []);

  // Persist state to URL params + localStorage
  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    const params = new URLSearchParams();
    if (selectedPlayer) params.set("player", selectedPlayer);
    if (comparePlayer) params.set("compare", comparePlayer);
    if (format !== "ALL") params.set("format", format);
    if (section !== "dna") params.set("section", section);
    const qs = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    try {
      localStorage.setItem(
        "crease-players-intel-state",
        JSON.stringify({ player: selectedPlayer, compare: comparePlayer, format, section })
      );
    } catch {
      // Ignore quota errors
    }
  }, [hydrated, selectedPlayer, comparePlayer, format, section]);

  const loadProfile = useCallback(async (name: string, fmtVal: string, isCompare = false) => {
    if (!name) return;
    if (isCompare) {
      setCompareLoading(true);
      setCompareError(null);
    } else {
      setLoading(true);
      setError(null);
      setAiReport(null);
      setAiStatus(null);
    }

    try {
      const strictQs = isCompare ? "&strictFormat=true" : "";
      const res = await fetch(
        `/api/player-intelligence?mode=profile&player=${encodeURIComponent(name)}&format=${encodeURIComponent(fmtVal)}${strictQs}`
      );
      const json = await res.json();
      if (!res.ok) {
        if (!isCompare) {
          setError(json.error || "Unable to load player intelligence profile.");
          setProfile(null);
        } else {
          setCompareProfile(null);
          setCompareError(json.error || `No ${fmtVal} data available for ${name}.`);
        }
        return;
      }
      if (isCompare) setCompareProfile(json as PlayerProfile);
      else setProfile(json as PlayerProfile);
    } catch {
      if (!isCompare) setError("Network error while loading player profile.");
      else setCompareError("Network error while loading comparison player.");
    } finally {
      if (isCompare) setCompareLoading(false);
      else setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (hydrated && selectedPlayer) {
      void loadProfile(selectedPlayer, format, false);
    }
  }, [hydrated, selectedPlayer, format, loadProfile]);

  // Always compare Player B strictly in Player A's effectiveFormat (apples-to-apples!)
  useEffect(() => {
    if (hydrated && comparePlayer && section === "compare" && profile?.effectiveFormat) {
      void loadProfile(comparePlayer, profile.effectiveFormat, true);
    }
  }, [hydrated, comparePlayer, section, profile?.effectiveFormat, loadProfile]);

  const generateAiReport = async (force = false) => {
    if (!profile || aiLoading) return;
    setAiLoading(true);
    try {
      const res = await fetch("/api/player-intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          player: profile.player,
          format: profile.effectiveFormat,
          force,
          profileSummary: {
            role: profile.role,
            style: profile.style,
            dna: profile.dna,
            batting: profile.batting,
            bowling: profile.bowling,
            strengths: profile.strengths,
            weaknesses: profile.weaknesses,
            commonDismissal: profile.dismissals.common,
          },
        }),
      });
      const json = await res.json();
      if (res.ok && json.report) {
        setAiReport(json.report as AiBriefing);
        setAiCached(Boolean(json.cached));
        setAiStatus(json.aiStatus === "live" ? "live" : "fallback");
      }
    } finally {
      setAiLoading(false);
    }
  };

  useEffect(() => {
    if (section === "ai" && profile && !aiReport && !aiLoading) {
      void generateAiReport(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, profile?.player, profile?.effectiveFormat]);

  const handleSelectMain = (name: string) => {
    setSearchInput(name);
    setSelectedPlayer(name);
  };

  const handleSelectCompare = (name: string) => {
    setCompareInput(name);
    setComparePlayer(name);
    setSection("compare");
  };

  return (
    <div className="min-h-screen text-[var(--text)]">
      <AppNavbar />

      <main className="mx-auto max-w-[1440px] px-4 pb-20 pt-6 sm:px-6 lg:px-8">
        {/* Header + Unified Search-First Bar */}
        <section className="relative z-30 mb-6 rounded-[20px] border border-[var(--card-border)] bg-[var(--card)]/92 p-5 backdrop-blur-md sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#0E7490] dark:text-[#22D3EE]">
                <Activity className="h-3.5 w-3.5" />
                <span>Player Intelligence &amp; Scouting</span>
              </div>
              <h1 className="mt-1 text-[24px] font-bold tracking-[-0.03em] text-[var(--text)]">
                Complete Player Profiles &amp; DNA
              </h1>
              <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">
                Search any batter, bowler, or all-rounder across {totalMatchesAvailable} indexed matches — automatic role detection, Player DNA radar, phase splits, comparison &amp; AI scouting.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(["ALL", "T20", "ODI", "TEST"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFormat(f)}
                  className={`rounded-[9px] border px-3 py-1.5 font-mono text-[11px] font-semibold transition ${
                    format === f
                      ? "glow-active border-[#0E7490] bg-[#0E7490]/14 text-[#0E7490] dark:border-[#22D3EE] dark:text-[#22D3EE]"
                      : "border-[var(--card-border)] bg-[var(--bg)] text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 grid gap-3 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <PlayerSearchBox
                value={searchInput}
                onChange={setSearchInput}
                onSelect={handleSelectMain}
                format={format}
                placeholder="Search any player (e.g. Kohli, Bumrah, Sharma, Cummins, Jadeja, Mandhana)..."
              />
            </div>
            <div className="lg:col-span-4">
              <PlayerSearchBox
                value={compareInput}
                onChange={setCompareInput}
                onSelect={handleSelectCompare}
                format={format}
                placeholder="Compare against a 2nd player..."
              />
            </div>
          </div>
        </section>

        {/* Empty Search-First Welcome */}
        {!selectedPlayer && !loading && (
          <div className="rounded-[20px] border border-dashed border-[var(--card-border)] bg-[var(--card)]/70 px-6 py-16 text-center backdrop-blur-md">
            <UserCheck className="mx-auto mb-3 h-9 w-9 text-[#0E7490] dark:text-[#22D3EE]" />
            <h2 className="text-[18px] font-semibold text-[var(--text)]">
              Search any player to launch their intelligence briefing
            </h2>
            <p className="mx-auto mt-1.5 max-w-lg text-[13px] text-[var(--text-muted)]">
              Role detection happens automatically — unlock Player DNA radar, batting &amp; bowling phase splits, Wagon Wheel, Over Heatmap, head-to-head matchups, side-by-side comparison, and AI scouting reports.
            </p>
          </div>
        )}

        {/* Loading Shimmer */}
        {loading && (
          <div className="space-y-4 rounded-[20px] border border-[var(--card-border)] bg-[var(--card)] p-6">
            <div className="skeleton-shimmer h-6 w-1/3 rounded-md" />
            <div className="skeleton-shimmer h-4 w-1/2 rounded-md" />
            <div className="grid gap-3 pt-2 sm:grid-cols-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="skeleton-shimmer h-16 rounded-xl" />
              ))}
            </div>
          </div>
        )}

        {error && !loading && (
          <div className="flex items-center gap-3 rounded-[16px] border border-[#E11D48]/35 bg-[#E11D48]/8 p-5 text-[13.5px] text-[#E11D48] dark:text-[#FB7185]">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* FULL INTELLIGENCE PROFILE */}
        {!loading && profile && (
          <div className="space-y-5">
            {/* Profile Hero Card */}
            <section className="rounded-[20px] border border-[var(--card-border)] bg-[var(--card)]/92 p-6 backdrop-blur-md">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="glow-active rounded-lg border border-[#0E7490]/40 bg-[#0E7490]/14 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#0E7490] dark:border-[#22D3EE]/45 dark:bg-[#22D3EE]/15 dark:text-[#22D3EE]">
                      {roleBadgeText(profile.role)}
                    </span>
                    {profile.style && (
                      <span className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                        {profile.style}
                      </span>
                    )}
                    <span className="rounded-lg border border-[#D97706]/35 bg-[#D97706]/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#D97706] dark:text-[#FBBF24]">
                      {profile.dna.archetype}
                    </span>
                    <span className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-faint)]">
                      {profile.dna.sampleTier} sample
                    </span>
                  </div>

                  <h2 className="mt-2.5 text-[28px] font-bold tracking-[-0.03em] text-[var(--text)]">
                    {profile.player}
                  </h2>
                  <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
                    {profile.teams.join(" · ")} &nbsp;•&nbsp; {profile.totalMatchesAll} career matches indexed &nbsp;•&nbsp; Viewing{" "}
                    <strong className="text-[var(--text)]">{profile.effectiveFormat}</strong>
                  </p>
                </div>

                {/* Overall DNA Rating Ring + Quick Actions */}
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-3 rounded-2xl border border-[#0E7490]/30 bg-[#0E7490]/8 px-4 py-3 dark:border-[#22D3EE]/30 dark:bg-[#22D3EE]/10">
                    <div className="font-mono text-[32px] font-bold leading-none tabular-nums text-[#0E7490] dark:text-[#22D3EE]">
                      {profile.dna.overallRating}
                    </div>
                    <div className="leading-tight">
                      <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                        DNA Rating
                      </div>
                      <div className="text-[11.5px] font-medium text-[var(--text)]">/ 100 Index</div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      openAiWithPrompt(
                        `Give me a concise tactical scouting plan against ${profile.player} in ${profile.effectiveFormat}.`
                      )
                    }
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0E7490] to-[#0891B2] px-4 text-[12.5px] font-semibold text-white transition hover:opacity-95 dark:from-[#06B6D4] dark:to-[#22D3EE] dark:text-[#0A0F1E]"
                  >
                    <Sparkles className="h-4 w-4" />
                    Ask AI
                  </button>
                </div>
              </div>

              {/* Section Sub-Tabs */}
              <div className="mt-5 flex flex-wrap gap-1.5 border-t border-[var(--card-border)] pt-4">
                {(
                  [
                    { id: "dna", label: "Overview & DNA", icon: Activity },
                    { id: "batting", label: "Batting & Phases", icon: TrendingUp },
                    { id: "bowling", label: "Bowling & Heatmap", icon: Target },
                    { id: "matchups", label: "Matchups", icon: Swords },
                    { id: "splits", label: "Adaptability & Log", icon: Layers },
                    { id: "compare", label: "Compare", icon: GitCompare },
                    { id: "ai", label: "AI Scouting Report", icon: Sparkles },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  const active = section === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSection(t.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-semibold transition ${
                        active
                          ? "glow-active bg-gradient-to-r from-[#0E7490] to-[#0891B2] text-white dark:from-[#06B6D4] dark:to-[#22D3EE] dark:text-[#0A0F1E]"
                          : "border border-[var(--card-border)] bg-[var(--bg)] text-[var(--text-muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* SECTION 1: OVERVIEW & PLAYER DNA */}
            {section === "dna" && (
              <div className="grid gap-5 lg:grid-cols-12">
                <div className="rounded-[20px] border border-[var(--card-border)] bg-[var(--card)] p-6 lg:col-span-5">
                  <h3 className="mb-1 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                    Player DNA Radar ({profile.dna.mode === "bowling" ? "Bowling Lens" : "Batting Lens"})
                  </h3>
                  <p className="mb-3 text-[12px] text-[var(--text-muted)]">
                    Normalized 0–100 ratings benchmarked for {profile.effectiveFormat}.
                  </p>
                  <PlayerDnaRadar axesA={profile.dna.axes} labelA={profile.player} />
                  <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {profile.dna.axes.map((ax) => (
                      <div
                        key={ax.label}
                        className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/60 p-2.5"
                      >
                        <div className="flex items-center justify-between text-[10.5px]">
                          <span className="font-mono uppercase text-[var(--text-faint)]">{ax.label}</span>
                          <span className="font-mono font-bold text-[#0E7490] dark:text-[#22D3EE]">
                            {ax.score}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--card-border)]">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#0E7490] to-[#22D3EE]"
                            style={{ width: `${ax.score}%` }}
                          />
                        </div>
                        <div className="mt-1 font-mono text-[9.5px] text-[var(--text-faint)]">{ax.detail}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-5 lg:col-span-7">
                  {/* Strengths, Watchouts & Tactical Plan */}
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="rounded-[18px] border border-[#0E7490]/30 bg-[#0E7490]/6 p-5">
                      <div className="mb-2.5 flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#0E7490] dark:text-[#22D3EE]">
                        <CheckCircle2 className="h-4 w-4" /> Strengths
                      </div>
                      <ul className="space-y-2 text-[13px] leading-relaxed text-[var(--text)]/92">
                        {profile.strengths.map((s, i) => (
                          <li key={i}>• {s}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-[18px] border border-[#E11D48]/30 bg-[#E11D48]/6 p-5">
                      <div className="mb-2.5 flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#E11D48] dark:text-[#FB7185]">
                        <TrendingDown className="h-4 w-4" /> Weaknesses &amp; Watchouts
                      </div>
                      <ul className="space-y-2 text-[13px] leading-relaxed text-[var(--text)]/92">
                        {profile.weaknesses.map((w, i) => (
                          <li key={i}>• {w}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Rolling Form Sparkline */}
                  <div className="rounded-[18px] border border-[var(--card-border)] bg-[var(--card)] p-5">
                    <h3 className="mb-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                      Rolling Form Trend (Last 12 Innings)
                    </h3>
                    <RollingFormSparkline points={profile.rollingForm} />
                  </div>

                  {/* Dismissal Mode Breakdown */}
                  <div className="rounded-[18px] border border-[var(--card-border)] bg-[var(--card)] p-5">
                    <h3 className="mb-3 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                      Dismissal Mode Distribution
                    </h3>
                    <DismissalBreakdownBar
                      buckets={profile.dismissals.buckets}
                      totalDismissals={profile.dismissals.totalDismissals}
                      notOuts={profile.dismissals.notOuts}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* SECTION 2: BATTING & PHASES */}
            {section === "batting" && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                  {[
                    { label: "Runs", val: profile.batting.runs },
                    { label: "Average", val: fmt(profile.batting.average, 1) },
                    { label: "Strike Rate", val: fmt(profile.batting.strikeRate, 1) },
                    { label: "High Score", val: profile.batting.highScore },
                    { label: "BPD", val: fmt(profile.batting.bpd, 1) },
                    { label: "BPB", val: fmt(profile.batting.bpb, 1) },
                    { label: "Rotation Idx", val: fmt(profile.batting.rotationIndex, 3) },
                    { label: "Dot %", val: fmt(profile.batting.dotPct, 1, "%") },
                    { label: "Boundary %", val: fmt(profile.batting.boundaryPct, 1, "%") },
                    { label: "Bnd Run %", val: fmt(profile.batting.boundaryRunPct, 1, "%") },
                    { label: "4s / 6s", val: `${profile.batting.fours} / ${profile.batting.sixes}` },
                    { label: "30/50/100", val: `${profile.batting.thirties}/${profile.batting.fifties}/${profile.batting.hundreds}` },
                  ].map((k) => (
                    <div
                      key={k.label}
                      className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-3.5"
                    >
                      <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-faint)]">
                        {k.label}
                      </div>
                      <div className="mt-1 font-mono text-[20px] font-bold tabular-nums text-[var(--text)]">
                        {k.val}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Phase SR Breakdown */}
                <div className="rounded-[20px] border border-[var(--card-border)] bg-[var(--card)] p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                      Phase-Wise Batting Strike Rate ({profile.effectiveFormat})
                    </h3>
                    {profile.batting.phaseShiftDeathVsPp !== null && (
                      <span className="rounded-lg bg-[#0E7490]/12 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#0E7490] dark:text-[#22D3EE]">
                        Death − PP Shift: {profile.batting.phaseShiftDeathVsPp >= 0 ? "+" : ""}
                        {profile.batting.phaseShiftDeathVsPp} SR
                      </span>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {[
                      { label: "Powerplay", sr: profile.batting.ppSr, balls: profile.batting.ppBalls, runs: profile.batting.ppRuns },
                      { label: "Middle", sr: profile.batting.midSr, balls: profile.batting.midBalls, runs: profile.batting.midRuns },
                      { label: "Death", sr: profile.batting.deathSr, balls: profile.batting.deathBalls, runs: profile.batting.deathRuns },
                    ].map((ph) => {
                      const pct = Math.min(100, Math.max(4, (Number(ph.sr ?? 0) / 220) * 100));
                      return (
                        <div key={ph.label} className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/60 p-4">
                          <div className="flex items-baseline justify-between">
                            <span className="text-[12.5px] font-semibold">{ph.label}</span>
                            <span className="font-mono text-[18px] font-bold tabular-nums text-[#0E7490] dark:text-[#22D3EE]">
                              {fmt(ph.sr, 1)} SR
                            </span>
                          </div>
                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--card-border)]">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#0E7490] to-[#22D3EE]"
                              style={{ width: `${ph.sr !== null ? pct : 0}%` }}
                            />
                          </div>
                          <div className="mt-1.5 font-mono text-[10.5px] text-[var(--text-faint)]">
                            {ph.runs} runs off {ph.balls} balls
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Entry-Point Analysis */}
                {profile.entryPoints.buckets.length > 0 && (
                  <div className="rounded-[20px] border border-[var(--card-border)] bg-[var(--card)] p-5">
                    <h3 className="mb-3 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                      Entry-Point Analysis &amp; Collapse Resilience
                    </h3>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {profile.entryPoints.buckets.map((b) => (
                        <div key={b.bucket} className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/60 p-3.5">
                          <div className="font-mono text-[10px] uppercase text-[#0E7490] dark:text-[#22D3EE]">
                            Overs {b.bucket}
                          </div>
                          <div className="mt-1 font-mono text-[20px] font-bold tabular-nums">
                            {b.sr} SR
                          </div>
                          <div className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
                            {b.inns} inn · {b.runs}r ({b.balls}b) · Avg {b.avg ?? "—"}
                          </div>
                        </div>
                      ))}
                    </div>
                    {profile.entryPoints.collapse.inns > 0 && (
                      <div className="mt-3 rounded-xl border border-[#E11D48]/30 bg-[#E11D48]/8 px-4 py-2.5 text-[12.5px]">
                        <strong className="text-[#E11D48] dark:text-[#FB7185]">After Collapse (2+ wickets in prior 18 balls):</strong>{" "}
                        {profile.entryPoints.collapse.inns} inn · {profile.entryPoints.collapse.runs} runs ({profile.entryPoints.collapse.balls}b) · Avg {profile.entryPoints.collapse.avg ?? "—"} · SR {profile.entryPoints.collapse.sr}
                      </div>
                    )}
                  </div>
                )}

                {/* Embedded Interactive Wagon Wheel */}
                <WagonWheelPanel
                  embedded
                  players={[
                    {
                      player: profile.player,
                      format: profile.effectiveFormat,
                      runs: profile.batting.runs,
                      balls: profile.batting.balls,
                      fours: profile.batting.fours,
                      sixes: profile.batting.sixes,
                      dots: profile.batting.dots,
                      dismissals: profile.batting.dismissals,
                      strike_rate: profile.batting.strikeRate,
                    },
                  ]}
                />
              </div>
            )}

            {/* SECTION 3: BOWLING & OVER HEATMAP */}
            {section === "bowling" && (
              profile.bowling ? (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
                    {[
                      { label: "Wickets", val: profile.bowling.wickets },
                      { label: "Overs", val: profile.bowling.overs },
                      { label: "Economy", val: fmt(profile.bowling.economy, 2) },
                      { label: "Bowling SR", val: fmt(profile.bowling.strikeRate, 1) },
                      { label: "Average", val: fmt(profile.bowling.average, 1) },
                      { label: "Dot %", val: fmt(profile.bowling.dotPct, 1, "%") },
                      { label: "Wicket %", val: fmt(profile.bowling.wicketPct, 2, "%") },
                      { label: "Maidens", val: profile.bowling.maidens },
                      { label: "Wides / NB", val: `${profile.bowling.wides} / ${profile.bowling.noballs}` },
                      { label: "Best Figures", val: profile.bowling.bestFigures ?? "—" },
                    ].map((k) => (
                      <div key={k.label} className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-3.5">
                        <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-faint)]">
                          {k.label}
                        </div>
                        <div className="mt-1 font-mono text-[20px] font-bold tabular-nums text-[var(--text)]">
                          {k.val}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-[20px] border border-[var(--card-border)] bg-[var(--card)] p-5">
                    <h3 className="mb-3 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                      Bowling Phase Breakdown ({profile.effectiveFormat})
                    </h3>
                    <div className="mb-5 grid gap-3 sm:grid-cols-3">
                      {profile.bowling.phases.map((ph) => (
                        <div key={ph.label} className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/60 p-4">
                          <div className="font-mono text-[10px] uppercase text-[var(--text-faint)]">{ph.label}</div>
                          <div className="mt-1 flex items-baseline justify-between">
                            <span className="font-mono text-[20px] font-bold text-[#0E7490] dark:text-[#22D3EE]">
                              {ph.wickets} wkts
                            </span>
                            <span className="font-mono text-[12px] text-[var(--text-muted)]">
                              Econ {ph.economy !== null ? ph.economy.toFixed(2) : "—"}
                            </span>
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] text-[var(--text-faint)]">
                            {ph.spells} spells · {ph.balls} balls · SR {ph.strikeRate ?? "—"}
                          </div>
                        </div>
                      ))}
                    </div>

                    <h4 className="mb-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                      Over-by-Over Spell &amp; Wicket Heatmap
                    </h4>
                    <OverHeatmapGrid cells={profile.overHeatmap} />
                  </div>
                </div>
              ) : (
                <div className="rounded-[20px] border border-[var(--card-border)] bg-[var(--card)] p-10 text-center text-[13.5px] text-[var(--text-muted)]">
                  No bowling deliveries recorded for {profile.player} in {profile.effectiveFormat}.
                </div>
              )
            )}

            {/* SECTION 4: HEAD-TO-HEAD MATCHUPS */}
            {section === "matchups" && (
              <div className="grid gap-5 lg:grid-cols-2">
                {[
                  { title: "Batting vs Bowlers", rows: profile.matchups.vsBowlers, empty: "No batter-vs-bowler matchups in this format." },
                  { title: "Bowling vs Batters", rows: profile.matchups.vsBatters, empty: "No bowler-vs-batter matchups in this format." },
                ].map((tbl) => (
                  <div key={tbl.title} className="rounded-[20px] border border-[var(--card-border)] bg-[var(--card)] p-5">
                    <h3 className="mb-3 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                      {tbl.title} ({profile.effectiveFormat})
                    </h3>
                    {tbl.rows.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[var(--text-faint)]">{tbl.empty}</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[12px]">
                          <thead className="border-b border-[var(--card-border)] font-mono text-[9.5px] uppercase text-[var(--text-faint)]">
                            <tr>
                              <th className="py-2 pr-2">Opponent</th>
                              <th className="px-2 py-2 text-right">Runs (B)</th>
                              <th className="px-2 py-2 text-right">SR</th>
                              <th className="px-2 py-2 text-right">Dot%</th>
                              <th className="py-2 pl-2 text-right">Outs</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--card-border)]/50">
                            {tbl.rows.map((r, i) => (
                              <tr key={`${r.opponent}-${r.format}-${i}`} className="hover:bg-[var(--card-hover)]/45">
                                <td className="py-2 pr-2 font-semibold">{r.opponent}</td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">
                                  {r.runs} ({r.balls})
                                </td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">{r.sr}</td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">{r.dotPct}%</td>
                                <td className="py-2 pl-2 text-right font-mono font-bold text-[#E11D48] dark:text-[#FB7185] tabular-nums">
                                  {r.dismissals}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* SECTION 5: ADAPTABILITY SPLITS & MATCH LOG */}
            {section === "splits" && (
              <div className="space-y-5">
                <div className="rounded-[20px] border border-[var(--card-border)] bg-[var(--card)] p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                      Multi-Format Adaptability Splits
                    </h3>
                    <div className="inline-flex rounded-xl border border-[var(--card-border)] bg-[var(--bg)] p-1">
                      {(["team", "tournament"] as const).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setSplitView(k)}
                          className={`rounded-lg px-3 py-1 text-[11.5px] font-semibold capitalize transition ${
                            splitView === k
                              ? "bg-[#0E7490] text-white dark:bg-[#22D3EE] dark:text-[#0A0F1E]"
                              : "text-[var(--text-muted)]"
                          }`}
                        >
                          By {k}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[12.5px]">
                      <thead className="border-b border-[var(--card-border)] font-mono text-[9.5px] uppercase text-[var(--text-faint)]">
                        <tr>
                          <th className="py-2 pr-3">{splitView === "team" ? "Team / Franchise" : "Tournament"}</th>
                          <th className="px-2 py-2">Format</th>
                          <th className="px-2 py-2 text-right">Mat</th>
                          <th className="px-2 py-2 text-right">Runs</th>
                          <th className="px-2 py-2 text-right">Avg</th>
                          <th className="px-2 py-2 text-right">SR</th>
                          <th className="px-2 py-2 text-right">4s/6s</th>
                          <th className="py-2 pl-2 text-right">Wkts (Econ)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--card-border)]/50">
                        {(splitView === "team" ? profile.splits.byTeam : profile.splits.byTournament).map((g) => (
                          <tr key={`${g.label}-${g.format}`} className="hover:bg-[var(--card-hover)]/45">
                            <td className="py-2.5 pr-3 font-semibold">{g.label}</td>
                            <td className="px-2 py-2.5">
                              <span className="rounded bg-[#0E7490]/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#0E7490] dark:text-[#22D3EE]">
                                {g.format}
                              </span>
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums">{g.matches}</td>
                            <td className="px-2 py-2.5 text-right font-mono font-bold tabular-nums">{g.runs}</td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums">{g.average ?? "—"}</td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums">{g.sr ?? "—"}</td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                              {g.fours}/{g.sixes}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono tabular-nums">
                              {g.bowlBalls > 0 ? `${g.wickets} (${g.economy ?? "—"})` : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-[20px] border border-[var(--card-border)] bg-[var(--card)] p-5">
                  <h3 className="mb-3 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                    Recent Match Log ({profile.recentMatches.length})
                  </h3>
                  <div className="space-y-2">
                    {profile.recentMatches.map((m) => (
                      <div
                        key={m.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/55 px-4 py-2.5 text-[12.5px]"
                      >
                        <div>
                          <div className="font-semibold">
                            vs {m.opponent}{" "}
                            <span className="font-mono text-[10.5px] font-normal text-[var(--text-faint)]">
                              · {LEAGUE_LABELS[m.league] || m.league.toUpperCase()} · {m.format}
                            </span>
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {m.date || "Date N/A"} · {m.venue || "Venue N/A"}
                          </div>
                        </div>
                        <div className="text-right font-mono text-[12px] tabular-nums">
                          {(m.batBalls > 0 || m.batRuns > 0) && (
                            <div className="font-bold text-[#0E7490] dark:text-[#22D3EE]">
                              Bat: {m.batRuns} ({m.batBalls}) · {m.fours}×4 {m.sixes}×6
                            </div>
                          )}
                          {m.bowlBalls > 0 && (
                            <div className="text-[#D97706] dark:text-[#FBBF24]">
                              Bowl: {m.bowlWkts}/{m.bowlRuns} ({Math.floor(m.bowlBalls / 6)}.{m.bowlBalls % 6})
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* SECTION 6: SIDE-BY-SIDE COMPARISON */}
            {section === "compare" && (
              <div className="space-y-5">
                {!comparePlayer ? (
                  <div className="rounded-[20px] border border-dashed border-[var(--card-border)] bg-[var(--card)]/70 p-10 text-center text-[13.5px] text-[var(--text-muted)]">
                    Use the <strong className="text-[var(--text)]">Compare against a 2nd player...</strong> search bar above to overlay two DNA radars and compare every key metric side-by-side.
                  </div>
                ) : compareLoading ? (
                  <div className="rounded-[20px] border border-[var(--card-border)] bg-[var(--card)] p-8">
                    <div className="skeleton-shimmer h-6 w-1/3 rounded-md" />
                    <div className="skeleton-shimmer mt-4 h-48 w-full rounded-xl" />
                  </div>
                ) : compareError ? (
                  <div className="flex items-center gap-3 rounded-[20px] border border-[#D97706]/35 bg-[#D97706]/10 p-6 text-[13.5px] text-[#D97706] dark:text-[#FBBF24]">
                    <AlertTriangle className="h-5 w-5 shrink-0" />
                    <span>
                      <strong>Format mismatch prevented:</strong> {compareError} Try switching the format selector above to compare in a shared format.
                    </span>
                  </div>
                ) : compareProfile ? (
                  <div className="grid gap-5 lg:grid-cols-12">
                    <div className="rounded-[20px] border border-[var(--card-border)] bg-[var(--card)] p-6 lg:col-span-5">
                      <h3 className="mb-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                        DNA Radar Comparison ({profile.effectiveFormat})
                      </h3>
                      <PlayerDnaRadar
                        axesA={profile.dna.axes}
                        labelA={profile.player}
                        axesB={compareProfile.dna.axes}
                        labelB={compareProfile.player}
                      />
                    </div>

                    <div className="rounded-[20px] border border-[var(--card-border)] bg-[var(--card)] p-5 lg:col-span-7">
                      <h3 className="mb-3 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                        Head-to-Head Metric Matrix
                      </h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-[12.5px]">
                          <thead className="border-b border-[var(--card-border)] font-mono text-[10px] uppercase text-[var(--text-faint)]">
                            <tr>
                              <th className="py-2 text-left">Metric</th>
                              <th className="px-3 py-2 text-right text-[#0E7490] dark:text-[#22D3EE]">
                                {profile.player}
                              </th>
                              <th className="px-3 py-2 text-right text-[#D97706] dark:text-[#FBBF24]">
                                {compareProfile.player}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--card-border)]/50 font-mono tabular-nums">
                            {[
                              { label: "Sample (Mat / Bat Balls)", a: `${profile.batting.matches}m / ${profile.batting.balls}b`, b: `${compareProfile.batting.matches}m / ${compareProfile.batting.balls}b`, hi: true, numeric: false },
                              { label: "DNA Rating", a: profile.dna.overallRating, b: compareProfile.dna.overallRating, hi: true, numeric: true },
                              { label: "Runs", a: profile.batting.runs, b: compareProfile.batting.runs, hi: true, numeric: true },
                              { label: "Average", a: profile.batting.average, b: compareProfile.batting.average, hi: true, numeric: true },
                              { label: "Strike Rate", a: profile.batting.strikeRate, b: compareProfile.batting.strikeRate, hi: true, numeric: true },
                              { label: "BPD", a: profile.batting.bpd, b: compareProfile.batting.bpd, hi: true, numeric: true },
                              { label: "BPB (lower=faster)", a: profile.batting.bpb, b: compareProfile.batting.bpb, hi: false, numeric: true },
                              { label: "Rotation Index", a: profile.batting.rotationIndex, b: compareProfile.batting.rotationIndex, hi: true, numeric: true },
                              { label: "Powerplay SR", a: profile.batting.ppSr, b: compareProfile.batting.ppSr, hi: true, numeric: true },
                              { label: "Death SR", a: profile.batting.deathSr, b: compareProfile.batting.deathSr, hi: true, numeric: true },
                              { label: "Wickets", a: profile.bowling?.wickets ?? null, b: compareProfile.bowling?.wickets ?? null, hi: true, numeric: true },
                              { label: "Economy (lower=better)", a: profile.bowling?.economy ?? null, b: compareProfile.bowling?.economy ?? null, hi: false, numeric: true },
                            ].map((row) => {
                              const aNum = row.numeric && row.a !== null ? Number(row.a) : null;
                              const bNum = row.numeric && row.b !== null ? Number(row.b) : null;
                              const aWins =
                                aNum !== null && bNum !== null && (row.hi ? aNum > bNum : aNum < bNum);
                              const bWins =
                                aNum !== null && bNum !== null && (row.hi ? bNum > aNum : bNum < aNum);
                              return (
                                <tr key={row.label}>
                                  <td className="py-2 font-sans font-medium text-[var(--text-muted)]">
                                    {row.label}
                                  </td>
                                  <td
                                    className={`px-3 py-2 text-right ${
                                      aWins
                                        ? "font-bold text-[#0E7490] dark:text-[#22D3EE]"
                                        : "text-[var(--text)]"
                                    }`}
                                  >
                                    {row.a ?? "—"}
                                  </td>
                                  <td
                                    className={`px-3 py-2 text-right ${
                                      bWins
                                        ? "font-bold text-[#D97706] dark:text-[#FBBF24]"
                                        : "text-[var(--text)]"
                                    }`}
                                  >
                                    {row.b ?? "—"}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {/* SECTION 7: AI-POWERED SCOUTING REPORT */}
            {section === "ai" && (
              <div className="rounded-[20px] border border-[var(--card-border)] bg-[var(--card)] p-6 sm:p-8">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#0E7490] dark:text-[#22D3EE]">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Prescriptive Tactical Briefing</span>
                    </div>
                    <h3 className="mt-1 text-[20px] font-bold">
                      {aiReport?.headline || `${profile.player} — ${profile.effectiveFormat} Scouting Report`}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2">
                    {aiStatus === "fallback" && (
                      <span className="rounded-lg border border-[#D97706]/35 bg-[#D97706]/10 px-2.5 py-1 font-mono text-[10px] text-[#D97706] dark:text-[#FBBF24]">
                        Structured Fallback
                      </span>
                    )}
                    {aiCached && aiStatus === "live" && (
                      <span className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-1 font-mono text-[10px] text-[var(--text-faint)]">
                        Cached Briefing
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => void generateAiReport(true)}
                      disabled={aiLoading}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#0E7490]/40 bg-[#0E7490]/12 px-3.5 py-2 text-[12px] font-semibold text-[#0E7490] transition hover:bg-[#0E7490]/20 disabled:opacity-50 dark:border-[#22D3EE]/40 dark:text-[#22D3EE]"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${aiLoading ? "animate-spin" : ""}`} />
                      Regenerate
                    </button>
                  </div>
                </div>

                {aiLoading ? (
                  <div className="space-y-3 py-2">
                    <div className="skeleton-shimmer h-4 w-full rounded" />
                    <div className="skeleton-shimmer h-4 w-11/12 rounded" />
                    <div className="skeleton-shimmer h-4 w-3/4 rounded" />
                  </div>
                ) : aiReport ? (
                  <div className="space-y-5">
                    <p className="text-[14.5px] leading-[1.7] text-[var(--text)]/95">
                      {aiReport.executiveSummary}
                    </p>

                    <div className="grid gap-4 md:grid-cols-3">
                      <div className="rounded-2xl border border-[#0E7490]/25 bg-[#0E7490]/6 p-4">
                        <div className="mb-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#0E7490] dark:text-[#22D3EE]">
                          Matchup Directives
                        </div>
                        <ul className="space-y-2 text-[13px] leading-relaxed">
                          {aiReport.matchupDirectives.map((d, i) => (
                            <li key={i}>• {d}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-2xl border border-[#D97706]/25 bg-[#D97706]/6 p-4">
                        <div className="mb-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#D97706] dark:text-[#FBBF24]">
                          Game Plan
                        </div>
                        <ul className="space-y-2 text-[13px] leading-relaxed">
                          {(aiReport.bowlingOrBattingPlan || profile.tacticalNotes).map((d, i) => (
                            <li key={i}>• {d}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-2xl border border-[#E11D48]/25 bg-[#E11D48]/6 p-4">
                        <div className="mb-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#E11D48] dark:text-[#FB7185]">
                          Watchouts
                        </div>
                        <ul className="space-y-2 text-[13px] leading-relaxed">
                          {(aiReport.watchouts || []).map((w, i) => (
                            <li key={i}>• {w}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
