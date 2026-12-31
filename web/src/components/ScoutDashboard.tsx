"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  MessageSquare,
  Send,
  Shield,
  Sparkles,
  Swords,
  Target,
  UserCheck,
} from "lucide-react";
import { AppNavbar } from "./AppNavbar";
import { WagonWheelPanel } from "./WagonWheelPanel";
import type {
  MatchupReport,
  MetricChip,
  PlayerBattingMetric,
  PlayerScoutingReport,
  TeamPhaseShiftMetric,
  VenueBiasIndex,
  VenueBowlerTypeStat,
} from "@/lib/tacticalEngine";

interface OptionsPayload {
  players: string[];
  teams: string[];
  venues: string[];
  formats: string[];
  aiProvider: string;
  viewsLive: {
    player_batting_metrics: boolean;
    team_phase_shift_metrics: boolean;
    venue_bowler_type_stats: boolean;
    venue_bias_index: boolean;
  };
}

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  sources?: string[];
  metrics?: MetricChip[];
  engine?: string;
  model?: string;
  durationMs?: number;
  sql?: string;
  rows?: Record<string, unknown>[];
}

const STARTER_QUESTIONS = [
  "Who rotates strike best in T20?",
  "Fastest boundary hitters by BPB in T20",
  "Hardest batters to dismiss by BPD",
  "Pace vs spin at Adelaide Oval",
  "Strongest death-overs finishing teams",
];

function fmtVal(n: number | null | undefined, digits = 1, suffix = ""): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  return `${Number(n).toFixed(digits)}${suffix}`;
}

export function ScoutDashboard() {
  const [tab, setTab] = useState<"player" | "matchup" | "chat">("player");
  const [options, setOptions] = useState<OptionsPayload | null>(null);
  const [format, setFormat] = useState("T20");
  const [loadingOpts, setLoadingOpts] = useState(true);

  // Player scouting state
  const [playerQuery, setPlayerQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<string[] | null>(null);
  const [searchingPlayers, setSearchingPlayers] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState("");
  const [playerData, setPlayerData] = useState<{
    player: string;
    format: string;
    role: "batter" | "bowler" | "all-rounder";
    metric: PlayerBattingMetric | null;
    bowling: {
      style: string | null;
      balls: number;
      overs: string;
      runs: number;
      wickets: number;
      dots: number;
      economy: number;
      strikeRate: number | null;
      dotPct: number;
      phases: Array<{
        label: string;
        balls: number;
        runs: number;
        wickets: number;
        spells: number;
        economy: number | null;
      }>;
      overCells: Array<{
        over: number;
        balls: number;
        runs: number;
        wickets: number;
        spells: number;
        economy: number | null;
      }>;
    } | null;
    report: PlayerScoutingReport;
    engine: string;
  } | null>(null);
  const [playerLoading, setPlayerLoading] = useState(false);

  // Matchup state
  const [teamA, setTeamA] = useState("");
  const [teamB, setTeamB] = useState("");
  const [venue, setVenue] = useState("");
  const [matchupData, setMatchupData] = useState<{
    teamA: TeamPhaseShiftMetric | null;
    teamB: TeamPhaseShiftMetric | null;
    venueStats: VenueBowlerTypeStat[];
    venueBias: VenueBiasIndex | null;
    report: MatchupReport;
    engine: string;
  } | null>(null);
  const [matchupLoading, setMatchupLoading] = useState(false);

  // Chat state
  const [chatMode, setChatMode] = useState<"scout" | "sql">("scout");
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      text: "Ask me anything about players, teams, venues, phase pacing, matchups, or match results across T20, ODI, and Test cricket.",
      engine: "crease-ai",
    },
  ]);

  const loadOptions = useCallback(async () => {
    setLoadingOpts(true);
    try {
      const res = await fetch(`/api/scout?mode=options&format=${encodeURIComponent(format)}`);
      if (!res.ok) return;
      const data = (await res.json()) as OptionsPayload;
      setOptions(data);
      if (data.formats.length > 0 && !data.formats.includes(format)) {
        setFormat(data.formats.includes("T20") ? "T20" : data.formats[0]);
      }
      if (!selectedPlayer && data.players.length > 0) {
        setSelectedPlayer(data.players[0]);
      }
      if (!teamA && data.teams.length > 0) setTeamA(data.teams[0]);
      if (!teamB && data.teams.length > 1) setTeamB(data.teams[1]);
      if (!venue && data.venues.length > 0) setVenue(data.venues[0]);
    } finally {
      setLoadingOpts(false);
    }
  }, [format, selectedPlayer, teamA, teamB, venue]);

  // Read optional ?player=... deep link from Command Palette
  useEffect(() => {
    if (typeof window === "undefined") return;
    const p = new URLSearchParams(window.location.search).get("player");
    if (p) {
      setSelectedPlayer(p);
      setPlayerQuery(p);
    }
  }, []);

  useEffect(() => {
    loadOptions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadPlayerReport = useCallback(
    async (name: string, fmt: string) => {
      if (!name) return;
      setPlayerLoading(true);
      try {
        const res = await fetch(
          `/api/scout?mode=player&player=${encodeURIComponent(name)}&format=${encodeURIComponent(fmt)}`
        );
        if (!res.ok) {
          setPlayerData(null);
          return;
        }
        setPlayerData(await res.json());
      } finally {
        setPlayerLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (selectedPlayer) {
      loadPlayerReport(selectedPlayer, format);
    }
  }, [selectedPlayer, format, loadPlayerReport]);

  const loadMatchup = useCallback(async () => {
    if (!teamA && !teamB && !venue) return;
    setMatchupLoading(true);
    try {
      const qs = new URLSearchParams({
        mode: "matchup",
        format,
        teamA,
        teamB,
        venue,
      });
      const res = await fetch(`/api/scout?${qs.toString()}`);
      if (res.ok) {
        setMatchupData(await res.json());
      }
    } finally {
      setMatchupLoading(false);
    }
  }, [teamA, teamB, venue, format]);

  useEffect(() => {
    if (tab === "matchup" && (teamA || teamB || venue)) {
      loadMatchup();
    }
  }, [tab, teamA, teamB, venue, format, loadMatchup]);

  const sendQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || chatLoading) return;
    setChatInput("");
    setMessages((prev) => [...prev, { role: "user", text: trimmed }]);
    setChatLoading(true);
    try {
      if (chatMode === "sql") {
        const res = await fetch("/api/ask-crease", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question: trimmed }),
        });
        const json = await res.json();
        if (!res.ok) {
          setMessages((prev) => [
            ...prev,
            {
              role: "assistant",
              text: "Unable to complete that query right now. Please try rephrasing.",
              engine: "crease-ai",
            },
          ]);
        } else {
          setMessages((prev) => [
            ...prev,
            {
              role: "assistant",
              text: `Returned ${json.rowCount} matching result(s).`,
              rows: Array.isArray(json.rows) ? json.rows : [],
              engine: "crease-ai",
            },
          ]);
        }
        return;
      }

      const res = await fetch("/api/scout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed, format }),
      });
      const json = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: json.answer || json.error || "Unable to generate answer.",
          sources: json.sources,
          metrics: json.metrics,
          engine: json.engine,
          model: json.model,
          durationMs: json.durationMs,
          sql: json.sql,
          rows: Array.isArray(json.rows) ? json.rows : undefined,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: "Request failed. Please try again." },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendQuestion(chatInput);
  };

  useEffect(() => {
    const q = playerQuery.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingPlayers(true);
      try {
        const res = await fetch(
          `/api/scout?mode=search&format=${encodeURIComponent(format)}&q=${encodeURIComponent(q)}`
        );
        if (res.ok) {
          const json = await res.json();
          setSearchResults(json.players || []);
        }
      } finally {
        setSearchingPlayers(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [playerQuery, format]);

  const filteredPlayers =
    searchResults !== null ? searchResults : options?.players || [];

  const liveViewsCount = options
    ? Object.values(options.viewsLive).filter(Boolean).length
    : 0;

  const engineLabel = "Crease AI Ready";

  return (
    <div className="min-h-screen text-[var(--text)]">
      <AppNavbar onRefresh={loadOptions} isRefreshing={loadingOpts} />

      <main className="mx-auto max-w-[1440px] px-4 pb-16 pt-6 sm:px-6 lg:px-8">
        {/* Compact Header */}
        <div className="mb-6 flex flex-col gap-4 rounded-[18px] border border-[var(--card-border)] bg-[var(--card)]/90 p-5 backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-1.5 inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#1B5E3F]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Intelligence Layer</span>
            </div>
            <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[var(--text)]">
              AI Scout &amp; Tactical Briefing
            </h1>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">
              Actionable scouting reports, head-to-head matchups, and instant cricket Q&amp;A.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--card-border)] bg-[var(--bg)]/60 px-3 py-1.5 font-mono text-[10.5px] text-[var(--text-muted)]">
              <Database className="h-3.5 w-3.5 text-[#1B5E3F]" />
              {liveViewsCount >= 4 ? "Live Metrics Ready" : `${liveViewsCount}/4 Modules Ready`}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#1B5E3F]/30 bg-[#1B5E3F]/10 px-3 py-1.5 font-mono text-[10.5px] text-[#1B5E3F] dark:text-[#34d399]">
              <Sparkles className="h-3 w-3" />
              {engineLabel}
            </span>
          </div>
        </div>

        {/* Optional ground bias sync notice */}
        {options && !options.viewsLive.venue_bias_index && (
          <div className="mb-5 flex items-center gap-2.5 rounded-[12px] border border-[#1B5E3F]/30 bg-[#1B5E3F]/8 px-4 py-2.5 text-[12px] text-[var(--text-muted)]">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#1B5E3F] dark:text-[#34d399]" />
            <span>
              Ground bias context is currently syncing and will appear automatically inside matchups and chat.
            </span>
          </div>
        )}

        {/* Controls Row: Tabs + Format selector */}
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex w-fit items-center gap-1 rounded-[12px] border border-[var(--card-border)] bg-[var(--card)] p-1">
            {[
              { id: "player" as const, label: "Scouting Report", icon: UserCheck },
              { id: "matchup" as const, label: "Tactical Matchup", icon: Swords },
              { id: "chat" as const, label: "Tactical Chat", icon: MessageSquare },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-[9px] px-3.5 text-[12px] font-medium transition ${
                    active
                      ? "bg-gradient-to-r from-[#1B5E3F] to-[#2d7a55] text-white"
                      : "text-[var(--text-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--text)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
              Format
            </span>
            {(options?.formats?.length ? options.formats : ["T20", "ODI", "TEST"]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFormat(f)}
                className={`rounded-[8px] border px-2.5 py-1 font-mono text-[11px] font-medium transition ${
                  format === f
                    ? "border-[#1B5E3F] bg-[#1B5E3F]/15 text-[#34d399]"
                    : "border-[var(--card-border)] bg-[var(--card)] text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {/* TAB 1: PLAYER SCOUTING REPORT (Search-First, Full Width) */}
        {tab === "player" && (
          <div className="space-y-5">
            {/* Clean Prominent Search Bar */}
            <div className="relative z-20 mx-auto max-w-2xl">
              <div className="flex items-center gap-2 rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-2 shadow-sm focus-within:border-[#1B5E3F] focus-within:ring-2 focus-within:ring-[#1B5E3F]/20 dark:focus-within:border-[#34d399]/60 dark:focus-within:ring-[#34d399]/20">
                <UserCheck className="ml-2.5 h-4 w-4 shrink-0 text-[#1B5E3F] dark:text-[#34d399]" />
                <input
                  type="text"
                  value={playerQuery}
                  onFocus={() => setSearchOpen(true)}
                  onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
                  onChange={(e) => {
                    setPlayerQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && filteredPlayers.length > 0) {
                      setSelectedPlayer(filteredPlayers[0]);
                      setPlayerQuery(filteredPlayers[0]);
                      setSearchOpen(false);
                    }
                  }}
                  placeholder="Search any player (e.g. Kohli, Bumrah, Sharma, Cummins)..."
                  className="w-full bg-transparent py-1.5 text-[13.5px] text-[var(--text)] outline-none placeholder:text-[var(--text-faint)]"
                />
                {playerQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setPlayerQuery("");
                      setSearchResults(null);
                    }}
                    className="rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--text)]"
                  >
                    Clear
                  </button>
                )}
              </div>

              {/* Floating Search Dropdown */}
              {searchOpen && playerQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-[calc(100%+6px)] max-h-[280px] overflow-y-auto rounded-[14px] border border-[var(--card-border)] bg-[var(--bg-soft)] p-1.5 shadow-xl backdrop-blur-xl">
                  {searchingPlayers ? (
                    <p className="py-3 text-center font-mono text-[11px] text-[var(--text-faint)]">
                      Searching players...
                    </p>
                  ) : filteredPlayers.length > 0 ? (
                    filteredPlayers.slice(0, 12).map((name) => (
                      <button
                        key={name}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setSelectedPlayer(name);
                          setPlayerQuery(name);
                          setSearchOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-[9px] px-3 py-2 text-left text-[13px] font-medium transition ${
                          selectedPlayer === name
                            ? "bg-[#1B5E3F]/15 text-[#1B5E3F] dark:text-[#34d399]"
                            : "text-[var(--text)] hover:bg-[var(--card-hover)]"
                        }`}
                      >
                        <span className="truncate">{name}</span>
                        <span className="font-mono text-[10px] uppercase text-[var(--text-faint)]">
                          Open Report
                        </span>
                      </button>
                    ))
                  ) : (
                    <p className="py-3 text-center text-[12px] text-[var(--text-faint)]">
                      No matching players found.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Full-Width Report Panel */}
            <div className="space-y-5">
              {playerLoading ? (
                <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-10 text-center text-[13px] text-[var(--text-muted)]">
                  Loading scouting report for {selectedPlayer}...
                </div>
              ) : playerData ? (
                <>
                  {/* Narrative Card (Auto-detected: Batter / Bowler / All-Rounder) */}
                  <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="glow-active inline-flex items-center gap-1.5 rounded-[8px] border border-[#1B5E3F]/40 bg-[#1B5E3F]/14 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#1B5E3F] dark:text-[#34d399]">
                            {playerData.role === "bowler"
                              ? "Bowler"
                              : playerData.role === "all-rounder"
                              ? "All-Rounder"
                              : "Batter"}
                          </span>
                          <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--card-border)] bg-[var(--bg)]/60 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                            {playerData.report.archetype}
                          </span>
                        </div>
                        <h2 className="mt-2 text-[24px] font-semibold tracking-[-0.03em] text-[var(--text)]">
                          {playerData.player || playerData.metric?.player}
                          <span className="ml-2 font-mono text-[12px] font-normal text-[var(--text-faint)]">
                            {playerData.format || playerData.metric?.format}
                            {playerData.metric ? ` · ${playerData.metric.innings} inn` : ""}
                          </span>
                        </h2>
                      </div>
                      <div className="text-right font-mono text-[11px] text-[var(--text-faint)]">
                        {playerData.role === "bowler" && playerData.bowling
                          ? `${playerData.bowling.wickets} wkts (${playerData.bowling.overs} ov)`
                          : playerData.metric
                          ? `${playerData.metric.runs} runs (${playerData.metric.balls} balls)`
                          : ""}
                      </div>
                    </div>

                    <p className="mt-4 text-[14px] leading-relaxed text-[var(--text)]/90">
                      {playerData.report.summary}
                    </p>
                    {playerData.report.sampleNote && (
                      <p className="mt-2 font-mono text-[11px] text-[#1B5E3F] dark:text-[#34d399]">
                        Note: {playerData.report.sampleNote}
                      </p>
                    )}

                    {/* Primary KPIs tailored to auto-detected role */}
                    {playerData.role === "bowler" && playerData.bowling ? (
                      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                        {[
                          { label: "Wickets", val: String(playerData.bowling.wickets) },
                          { label: "Overs", val: playerData.bowling.overs },
                          { label: "Economy", val: fmtVal(playerData.bowling.economy, 2) },
                          { label: "Bowl SR", val: fmtVal(playerData.bowling.strikeRate, 1) },
                          { label: "Dot %", val: fmtVal(playerData.bowling.dotPct, 1, "%") },
                          { label: "Style", val: playerData.bowling.style ? playerData.bowling.style.toUpperCase() : "—" },
                        ].map((kpi) => (
                          <div
                            key={kpi.label}
                            className="rounded-[12px] border border-[var(--card-border)] bg-[var(--bg)]/60 p-3"
                          >
                            <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-faint)]">
                              {kpi.label}
                            </div>
                            <div className="mt-1 text-[18px] font-semibold tabular-nums text-[var(--text)]">
                              {kpi.val}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : playerData.metric ? (
                      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                        {[
                          { label: "Strike Rate", val: fmtVal(playerData.metric.strike_rate, 1) },
                          { label: "BPD", val: fmtVal(playerData.metric.bpd, 1) },
                          { label: "BPB", val: fmtVal(playerData.metric.bpb, 1) },
                          { label: "Rotation Idx", val: fmtVal(playerData.metric.rotation_index, 3) },
                          { label: "Dot %", val: fmtVal(playerData.metric.dot_ball_pct, 1, "%") },
                          {
                            label: "Phase Δ (D-PP)",
                            val:
                              playerData.metric.phase_shift_death_vs_pp !== null
                                ? `${Number(playerData.metric.phase_shift_death_vs_pp) >= 0 ? "+" : ""}${fmtVal(playerData.metric.phase_shift_death_vs_pp, 1)}`
                                : "—",
                          },
                        ].map((kpi) => (
                          <div
                            key={kpi.label}
                            className="rounded-[12px] border border-[var(--card-border)] bg-[var(--bg)]/60 p-3"
                          >
                            <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-faint)]">
                              {kpi.label}
                            </div>
                            <div className="mt-1 text-[18px] font-semibold tabular-nums text-[var(--text)]">
                              {kpi.val}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  {/* BATTING SECTION (shown for Batters & All-Rounders) */}
                  {playerData.metric && (playerData.role === "batter" || playerData.role === "all-rounder") && (
                    <>
                      <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-5">
                        <h3 className="mb-3 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                          Innings Phase Strike-Rate Curve
                        </h3>
                        <div className="grid gap-3 sm:grid-cols-3">
                          {[
                            {
                              label: "Powerplay",
                              sr: playerData.metric.pp_sr,
                              balls: playerData.metric.pp_balls,
                            },
                            {
                              label: "Middle",
                              sr: playerData.metric.mid_sr,
                              balls: playerData.metric.mid_balls,
                            },
                            {
                              label: "Death",
                              sr: playerData.metric.death_sr,
                              balls: playerData.metric.death_balls,
                            },
                          ].map((ph) => {
                            const pct = Math.min(100, Math.max(4, (Number(ph.sr ?? 0) / 220) * 100));
                            return (
                              <div
                                key={ph.label}
                                className="rounded-[12px] border border-[var(--card-border)] bg-[var(--bg)]/50 p-3.5"
                              >
                                <div className="flex items-baseline justify-between">
                                  <span className="text-[12px] font-medium text-[var(--text-muted)]">
                                    {ph.label}
                                  </span>
                                  <span className="text-[16px] font-semibold tabular-nums text-[var(--text)]">
                                    {fmtVal(ph.sr, 1)} SR
                                  </span>
                                </div>
                                <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--card-border)]">
                                  <div
                                    className="h-full rounded-full bg-gradient-to-r from-[#1B5E3F] to-[#2d7a55]"
                                    style={{ width: `${ph.sr !== null ? pct : 0}%` }}
                                  />
                                </div>
                                <div className="mt-1.5 font-mono text-[10px] text-[var(--text-faint)]">
                                  {ph.balls} balls faced
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <WagonWheelPanel
                        embedded
                        players={[
                          {
                            player: playerData.metric.player,
                            format: playerData.metric.format,
                            runs: playerData.metric.runs,
                            balls: playerData.metric.balls,
                            fours: playerData.metric.fours,
                            sixes: playerData.metric.sixes,
                            dots: playerData.metric.dots,
                            dismissals: playerData.metric.dismissals,
                            strike_rate: playerData.metric.strike_rate,
                          },
                        ]}
                      />
                    </>
                  )}

                  {/* BOWLING SECTION (shown for Bowlers & All-Rounders) */}
                  {playerData.bowling && (playerData.role === "bowler" || playerData.role === "all-rounder") && (
                    <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-5">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                          Bowling Phase Breakdown &amp; Over Heatmap ({playerData.format})
                        </h3>
                        {playerData.bowling.style && (
                          <span className="rounded-[8px] border border-[#1B5E3F]/35 bg-[#1B5E3F]/12 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#1B5E3F] dark:text-[#34d399]">
                            {playerData.bowling.style}
                          </span>
                        )}
                      </div>

                      <div className="mb-4 grid gap-3 sm:grid-cols-3">
                        {playerData.bowling.phases.map((ph) => (
                          <div
                            key={ph.label}
                            className="rounded-[12px] border border-[var(--card-border)] bg-[var(--bg)]/60 p-3.5"
                          >
                            <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-faint)]">
                              {ph.label}
                            </div>
                            <div className="mt-1 flex items-baseline justify-between gap-2">
                              <span className="text-[19px] font-semibold tabular-nums text-[#1B5E3F] dark:text-[#34d399]">
                                {ph.wickets} wkts
                              </span>
                              <span className="font-mono text-[11.5px] tabular-nums text-[var(--text-muted)]">
                                Econ {ph.economy !== null ? ph.economy.toFixed(2) : "—"}
                              </span>
                            </div>
                            <div className="mt-0.5 font-mono text-[10px] text-[var(--text-faint)]">
                              {ph.spells} spells · {ph.balls} balls
                            </div>
                          </div>
                        ))}
                      </div>

                      {(() => {
                        const maxSp = Math.max(...playerData.bowling.overCells.map((c) => c.spells), 1);
                        return (
                          <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
                            {playerData.bowling.overCells.map((cell) => {
                              const intensity = cell.spells / maxSp;
                              const bg =
                                cell.spells === 0
                                  ? "rgba(27,94,63,0.05)"
                                  : `rgba(27,94,63,${(0.16 + intensity * 0.68).toFixed(2)})`;
                              return (
                                <div
                                  key={cell.over}
                                  style={{ backgroundColor: bg }}
                                  className="rounded-[10px] border border-[var(--card-border)] p-2 text-center transition hover:border-[#1B5E3F]"
                                  title={`Over ${cell.over}: ${cell.spells} spells, ${cell.balls}b, ${cell.wickets} wkts, Econ ${cell.economy ?? "—"}`}
                                >
                                  <div className="font-mono text-[10px] font-semibold text-[var(--text)]">
                                    Ov {cell.over}
                                  </div>
                                  <div className="mt-0.5 text-[11px] font-semibold tabular-nums text-[var(--text)]">
                                    {cell.spells}x
                                  </div>
                                  <div className="font-mono text-[9.5px] text-[var(--text)]/75">
                                    {cell.wickets}w · {cell.economy ?? "—"}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Strengths / Vulnerabilities / Tactical Plan (when available) */}
                  {(playerData.report.strengths.length > 0 ||
                    playerData.report.weaknesses.length > 0 ||
                    playerData.report.tacticalPlan.length > 0) && (
                  <div className="grid gap-4 md:grid-cols-3">
                    <div className="rounded-[16px] border border-[#1B5E3F]/25 bg-[#1B5E3F]/5 p-4">
                      <div className="mb-2 flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-[#1B5E3F]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Strengths
                      </div>
                      <ul className="space-y-2 text-[12.5px] leading-snug text-[var(--text)]/90">
                        {playerData.report.strengths.map((s, i) => (
                          <li key={i}>• {s}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-[16px] border border-[#B83232]/25 bg-[#B83232]/5 p-4">
                      <div className="mb-2 flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-[#B83232]">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Watchouts
                      </div>
                      <ul className="space-y-2 text-[12.5px] leading-snug text-[var(--text)]/90">
                        {playerData.report.weaknesses.map((w, i) => (
                          <li key={i}>• {w}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-[16px] border border-[#1B5E3F]/30 bg-[#1B5E3F]/5 p-4">
                      <div className="mb-2 flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-[#34d399]">
                        <Target className="h-3.5 w-3.5" />
                        Bowling Plan
                      </div>
                      <ul className="space-y-2 text-[12.5px] leading-snug text-[var(--text)]/90">
                        {playerData.report.tacticalPlan.map((t, i) => (
                          <li key={i}>• {t}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  )}
                </>
              ) : (
                <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-10 text-center text-[13px] text-[var(--text-muted)]">
                  Use the search bar above to pull a player&apos;s scouting report.
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: TACTICAL MATCHUP */}
        {tab === "matchup" && (
          <div className="space-y-5">
            <div className="grid gap-3 rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                  Team A
                </label>
                <select
                  value={teamA}
                  onChange={(e) => setTeamA(e.target.value)}
                  className="w-full rounded-[10px] border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 text-[12.5px] text-[var(--text)] outline-none focus:border-[#1B5E3F]"
                >
                  {(options?.teams || []).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                  Team B
                </label>
                <select
                  value={teamB}
                  onChange={(e) => setTeamB(e.target.value)}
                  className="w-full rounded-[10px] border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 text-[12.5px] text-[var(--text)] outline-none focus:border-[#1B5E3F]"
                >
                  {(options?.teams || []).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                  Venue
                </label>
                <select
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  className="w-full rounded-[10px] border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 text-[12.5px] text-[var(--text)] outline-none focus:border-[#1B5E3F]"
                >
                  {(options?.venues || []).map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {matchupLoading ? (
              <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-10 text-center text-[13px] text-[var(--text-muted)]">
                Computing matchup edges...
              </div>
            ) : matchupData ? (
              <>
                <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-6">
                  <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--text)]">
                    {matchupData.report.headline}
                  </h2>
                  <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text)]/90">
                    {matchupData.report.summary}
                  </p>
                  {matchupData.report.venueContext && (
                    <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--card-border)] bg-[var(--bg)]/60 px-3 py-1.5 text-[12px] text-[var(--text-muted)]">
                      <Shield className="h-3.5 w-3.5 text-[#34d399]" />
                      {matchupData.report.venueContext}
                    </p>
                  )}
                </div>

                {/* Phase Edges */}
                {matchupData.report.edges.length > 0 && (
                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {matchupData.report.edges.map((edge) => (
                      <div
                        key={edge.label}
                        className="rounded-[14px] border border-[var(--card-border)] bg-[var(--card)] p-4"
                      >
                        <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-faint)]">
                          {edge.label}
                        </div>
                        <div className="mt-1 text-[15px] font-semibold text-[#34d399]">
                          {edge.winner}
                        </div>
                        <div className="mt-1 text-[12px] text-[var(--text-muted)]">
                          {edge.detail}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Pace vs Spin Venue Card */}
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-5">
                    <h3 className="mb-3 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                      Pace vs Spin at {venue} ({format})
                    </h3>
                    {matchupData.venueStats.length > 0 ? (
                      <div className="grid grid-cols-2 gap-3">
                        {matchupData.venueStats.map((st) => (
                          <div
                            key={st.bowler_type}
                            className="rounded-[12px] border border-[var(--card-border)] bg-[var(--bg)]/60 p-3.5"
                          >
                            <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#34d399]">
                              {st.bowler_type}
                            </div>
                            <div className="mt-2 text-[20px] font-semibold tabular-nums">
                              {fmtVal(st.runs_per_over, 2)} RPO
                            </div>
                            <div className="mt-1 space-y-0.5 text-[11.5px] text-[var(--text-muted)]">
                              <div>Strike Rate: {fmtVal(st.strike_rate, 1)} balls/wkt</div>
                              <div>Wicket Rate: {fmtVal(st.wicket_pct, 2)}%</div>
                              <div>Sample: {st.balls} balls</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[12.5px] text-[var(--text-faint)]">
                        No tagged pace/spin bowling data for {venue} in {format} yet.
                      </p>
                    )}
                  </div>

                  <div className="rounded-[16px] border border-[#1B5E3F]/30 bg-[#1B5E3F]/5 p-5">
                    <h3 className="mb-3 flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[#34d399]">
                      <Target className="h-3.5 w-3.5" />
                      Tactical Recommendations
                    </h3>
                    {matchupData.report.bowlingAdvice.length > 0 ? (
                      <ul className="space-y-2.5 text-[13px] leading-snug text-[var(--text)]/90">
                        {matchupData.report.bowlingAdvice.map((tip, i) => (
                          <li key={i}>• {tip}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[12.5px] text-[var(--text-muted)]">
                        Pick a venue and two teams to unlock pace/spin and death-overs advice.
                      </p>
                    )}
                  </div>
                </div>
              </>
            ) : null}
          </div>
        )}

        {/* TAB 3: TACTICAL CHAT */}
        {tab === "chat" && (
          <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 rounded-[10px] border border-[var(--card-border)] bg-[var(--bg)] p-1">
                <button
                  type="button"
                  onClick={() => setChatMode("scout")}
                  className={`rounded-[7px] px-3 py-1 text-[11.5px] font-medium transition ${
                    chatMode === "scout"
                      ? "bg-[#1B5E3F]/15 text-[#34d399]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  Quick Scout
                </button>
                <button
                  type="button"
                  onClick={() => setChatMode("sql")}
                  className={`rounded-[7px] px-3 py-1 text-[11.5px] font-medium transition ${
                    chatMode === "sql"
                      ? "bg-gradient-to-r from-[#1B5E3F] to-[#2d7a55] text-white"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  Deep Query
                </button>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-faint)]">
                {chatMode === "sql" ? "Structured Table Mode" : "Natural Language Mode"}
              </span>
            </div>

            <div className="mb-4 flex flex-wrap gap-2">
              {STARTER_QUESTIONS.map((sq) => (
                <button
                  key={sq}
                  type="button"
                  onClick={() => sendQuestion(sq)}
                  className="rounded-full border border-[var(--card-border)] bg-[var(--bg)]/60 px-3 py-1.5 text-[11.5px] text-[var(--text-muted)] transition hover:border-[#1B5E3F]/50 hover:text-[var(--text)]"
                >
                  {sq}
                </button>
              ))}
            </div>

            <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
              {messages.map((msg, i) => (
                <div
                  key={i}
                  className={`rounded-[14px] p-4 text-[13.5px] leading-relaxed ${
                    msg.role === "user"
                      ? "ml-auto max-w-[80%] border border-[#1B5E3F]/30 bg-[#1B5E3F]/12 text-[var(--text)]"
                      : "max-w-[90%] border border-[var(--card-border)] bg-[var(--bg)]/70 text-[var(--text)]/90"
                  }`}
                >
                  <p>{msg.text}</p>
                  {msg.rows && msg.rows.length > 0 && chatMode === "scout" && (
                    <details className="mt-2.5 rounded-[10px] border border-[var(--card-border)] bg-[var(--card)]/70 px-3 py-1.5">
                      <summary className="cursor-pointer select-none font-mono text-[10px] uppercase tracking-[0.08em] text-[#1B5E3F] hover:opacity-85 dark:text-[#34d399]">
                        View Breakdown ({msg.rows.length} rows)
                      </summary>
                      <div className="mt-2 overflow-x-auto rounded-[8px] border border-[var(--card-border)] bg-[var(--bg)]/60">
                        <table className="w-full text-left text-[11px]">
                          <thead className="border-b border-[var(--card-border)] font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-faint)]">
                            <tr>
                              {Object.keys(msg.rows[0]).map((col) => (
                                <th key={col} className="whitespace-nowrap px-2.5 py-1.5">
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--card-border)]/50">
                            {msg.rows.slice(0, 10).map((row, rIdx) => (
                              <tr key={rIdx}>
                                {Object.keys(msg.rows![0]).map((col) => (
                                  <td key={col} className="whitespace-nowrap px-2.5 py-1 tabular-nums">
                                    {row[col] === null || row[col] === undefined
                                      ? "—"
                                      : String(row[col])}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </details>
                  )}
                  {msg.rows && msg.rows.length > 0 && chatMode === "sql" && (
                    <div className="mt-2.5 overflow-x-auto rounded-[10px] border border-[var(--card-border)] bg-[var(--card)]">
                      <table className="w-full text-left text-[11.5px]">
                        <thead className="border-b border-[var(--card-border)] font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-faint)]">
                          <tr>
                            {Object.keys(msg.rows[0]).map((col) => (
                              <th key={col} className="whitespace-nowrap px-3 py-2">
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--card-border)]/50">
                          {msg.rows.slice(0, 20).map((row, rIdx) => (
                            <tr key={rIdx}>
                              {Object.keys(msg.rows![0]).map((col) => (
                                <td key={col} className="whitespace-nowrap px-3 py-1.5 tabular-nums">
                                  {row[col] === null || row[col] === undefined
                                    ? "—"
                                    : String(row[col])}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {msg.metrics && msg.metrics.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {msg.metrics.map((chip) => (
                        <span
                          key={chip.label}
                          className="rounded-[8px] border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1 font-mono text-[10.5px]"
                        >
                          <span className="text-[var(--text-faint)]">{chip.label}: </span>
                          <span className="text-[#34d399]">{chip.value}</span>
                        </span>
                      ))}
                    </div>
                  )}
                  {msg.durationMs ? (
                    <div className="mt-2 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-faint)]">
                      Answered in {(msg.durationMs / 1000).toFixed(1)}s
                    </div>
                  ) : null}
                </div>
              ))}
              {chatLoading && (
                <div className="max-w-[65%] rounded-[14px] border border-[#1B5E3F]/25 bg-[var(--bg)]/70 p-3.5 text-[12.5px] text-[#1B5E3F] dark:border-[#34d399]/25 dark:text-[#34d399]">
                  <span className="inline-flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 animate-pulse" />
                    Analyzing match data...
                  </span>
                </div>
              )}
            </div>

            <form onSubmit={handleChatSubmit} className="mt-4 flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={`Ask a ${format} scouting or matchup question...`}
                className="flex-1 rounded-[12px] border border-[var(--card-border)] bg-[var(--bg)] px-4 py-2.5 text-[13px] text-[var(--text)] outline-none placeholder:text-[var(--text-faint)] focus:border-[#1B5E3F]"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                className="inline-flex items-center gap-1.5 rounded-[12px] bg-gradient-to-r from-[#1B5E3F] to-[#2d7a55] px-5 py-2.5 text-[12.5px] font-medium text-white transition hover:opacity-90 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                Ask
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
