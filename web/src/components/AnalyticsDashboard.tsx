"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  MapPin,
  Radio,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
  X,
} from "lucide-react";
import {
  computeOverCurve,
  computePhaseBreakdown,
  computeTeamInsights,
  computeVenueStats,
  CricsheetMatch,
  LEAGUE_LABELS,
  PlayerInningRow,
} from "@/lib/analysis";
import { CreaseLogo } from "./CreaseLogo";
import { ThemeToggle } from "./ThemeToggle";

type AnalysisTab = "pacing" | "teams" | "players" | "grounds";

interface AnalyticsDashboardProps {
  initialMatches: CricsheetMatch[];
  initialPlayerRows: PlayerInningRow[];
  initialError?: string | null;
}

function PacingBar({
  label,
  teamValue,
  baselineValue,
  dotPct,
  boundaryPct,
  wickets,
}: {
  label: string;
  teamValue: number;
  baselineValue: number;
  dotPct: number;
  boundaryPct: number;
  wickets: number;
}) {
  const maxVal = Math.max(teamValue, baselineValue, 12);
  const teamWidth = Math.min(100, (teamValue / maxVal) * 100);
  const baseWidth = Math.min(100, (baselineValue / maxVal) * 100);
  const diff = Number((teamValue - baselineValue).toFixed(2));

  return (
    <div className="rounded-2xl border border-blue-100 bg-white/85 p-4 dark:border-blue-300/15 dark:bg-[#060f24]/70">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-blue-950 dark:text-white">
          {label}
        </span>
        <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
          <span className="font-bold text-blue-800 dark:text-amber-300">
            {teamValue} RR
          </span>
          {teamValue !== baselineValue && (
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                diff >= 0
                  ? "bg-blue-100 text-blue-900 dark:bg-blue-500/25 dark:text-blue-100"
                  : "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-200"
              }`}
            >
              {diff >= 0 ? `+${diff}` : diff}
            </span>
          )}
        </div>
      </div>

      <div className="relative h-3 w-full overflow-hidden rounded-full bg-blue-100/80 dark:bg-blue-950/90">
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-slate-300/70 dark:bg-slate-600/50"
          style={{ width: `${baseWidth}%` }}
          title={`League avg: ${baselineValue} RR`}
        />
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-blue-700 via-blue-500 to-amber-400 transition-all duration-500"
          style={{ width: `${teamWidth}%` }}
        />
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-blue-200/75">
        <span>Dot balls: {dotPct}%</span>
        <span>Boundaries: {boundaryPct}%</span>
        <span>Wickets: {wickets}</span>
      </div>
    </div>
  );
}

function OverProgressionChart({
  baseline,
  teamCurve,
  teamName,
}: {
  baseline: { over: number; avgRuns: number }[];
  teamCurve: { over: number; avgRuns: number }[];
  teamName: string;
}) {
  if (baseline.length === 0) {
    return (
      <p className="py-10 text-center text-xs text-slate-500 dark:text-blue-200/70">
        No over-by-over progression data for this filter.
      </p>
    );
  }

  const W = 620;
  const H = 220;
  const pad = { top: 18, right: 16, bottom: 28, left: 36 };
  const maxOver = Math.max(
    ...baseline.map((p) => p.over),
    ...teamCurve.map((p) => p.over),
    10
  );
  const maxRuns = Math.max(
    ...baseline.map((p) => p.avgRuns),
    ...teamCurve.map((p) => p.avgRuns),
    60
  );

  const x = (over: number) => pad.left + ((over - 1) / Math.max(maxOver - 1, 1)) * (W - pad.left - pad.right);
  const y = (runs: number) => H - pad.bottom - (runs / maxRuns) * (H - pad.top - pad.bottom);

  const toPath = (pts: { over: number; avgRuns: number }[]) =>
    pts.map((p, i) => `${i === 0 ? "M" : "L"} ${x(p.over).toFixed(1)} ${y(p.avgRuns).toFixed(1)}`).join(" ");

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxRuns * t));

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[380px]">
        {/* Horizontal grid */}
        {ticks.map((val) => (
          <g key={val}>
            <line
              x1={pad.left}
              x2={W - pad.right}
              y1={y(val)}
              y2={y(val)}
              className="stroke-blue-200/60 dark:stroke-blue-300/15"
              strokeDasharray="3 4"
            />
            <text
              x={pad.left - 8}
              y={y(val) + 4}
              textAnchor="end"
              className="fill-slate-500 text-[10px] font-mono dark:fill-blue-200/60"
            >
              {val}
            </text>
          </g>
        ))}

        {/* Over labels */}
        {[1, 6, 10, 15, 20].filter((o) => o <= maxOver).map((o) => (
          <text
            key={o}
            x={x(o)}
            y={H - 8}
            textAnchor="middle"
            className="fill-slate-500 text-[10px] font-mono dark:fill-blue-200/60"
          >
            Ov {o}
          </text>
        ))}

        {/* League baseline curve */}
        <path
          d={toPath(baseline)}
          fill="none"
          className="stroke-blue-500/65 dark:stroke-blue-400/60"
          strokeWidth={2.5}
          strokeDasharray="5 4"
        />

        {/* Selected team curve */}
        {teamCurve.length > 0 && (
          <>
            <path
              d={toPath(teamCurve)}
              fill="none"
              className="stroke-amber-500 dark:stroke-amber-400"
              strokeWidth={3}
              strokeLinecap="round"
            />
            {teamCurve.filter((p) => p.over === 6 || p.over === 15 || p.over === maxOver).map((p) => (
              <circle
                key={p.over}
                cx={x(p.over)}
                cy={y(p.avgRuns)}
                r={4}
                className="fill-amber-500 stroke-white dark:fill-amber-300 dark:stroke-[#0b1834]"
                strokeWidth={2}
              />
            ))}
          </>
        )}
      </svg>

      <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] font-medium text-slate-600 dark:text-blue-200/75">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-blue-500" />
          League Average
        </span>
        {teamCurve.length > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1 w-4 rounded-full bg-amber-500" />
            {teamName}
          </span>
        )}
      </div>
    </div>
  );
}

export function AnalyticsDashboard({
  initialMatches,
  initialPlayerRows,
  initialError,
}: AnalyticsDashboardProps) {
  const [leagueFilter, setLeagueFilter] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<AnalysisTab>("pacing");
  const [selectedTeam, setSelectedTeam] = useState<string>("");
  const [playerQuery, setPlayerQuery] = useState<string>("");
  const [playerMode, setPlayerMode] = useState<"batting" | "bowling">("batting");

  const leagues = useMemo(() => {
    const set = new Set<string>(initialMatches.map((m) => m.league));
    return ["all", ...Array.from(set).sort()];
  }, [initialMatches]);

  const scopedMatches = useMemo(() => {
    if (leagueFilter === "all") return initialMatches;
    return initialMatches.filter((m) => m.league === leagueFilter);
  }, [initialMatches, leagueFilter]);

  const teams = useMemo(() => {
    const set = new Set<string>();
    for (const m of scopedMatches) {
      set.add(m.team_1);
      set.add(m.team_2);
    }
    return Array.from(set).sort();
  }, [scopedMatches]);

  const effectiveTeam = useMemo(() => {
    if (selectedTeam && teams.includes(selectedTeam)) return selectedTeam;
    return teams[0] || "";
  }, [selectedTeam, teams]);

  const baselinePhases = useMemo(
    () => computePhaseBreakdown(scopedMatches),
    [scopedMatches]
  );

  const activeTeamInsight = useMemo(() => {
    if (!effectiveTeam) return null;
    return computeTeamInsights(scopedMatches, effectiveTeam, baselinePhases);
  }, [scopedMatches, effectiveTeam, baselinePhases]);

  const baselineCurve = useMemo(() => computeOverCurve(scopedMatches), [scopedMatches]);
  const teamCurve = useMemo(
    () => (effectiveTeam ? computeOverCurve(scopedMatches, effectiveTeam) : []),
    [scopedMatches, effectiveTeam]
  );

  const venueStats = useMemo(() => computeVenueStats(scopedMatches), [scopedMatches]);

  const playerLeaders = useMemo(() => {
    const rows =
      leagueFilter === "all"
        ? initialPlayerRows
        : initialPlayerRows.filter((r) => r.league === leagueFilter);

    const map = new Map<
      string,
      {
        player: string;
        team: string;
        innings: number;
        runs: number;
        balls: number;
        fours: number;
        sixes: number;
        ppRuns: number;
        ppBalls: number;
        midRuns: number;
        midBalls: number;
        deathRuns: number;
        deathBalls: number;
        bowlBalls: number;
        bowlRuns: number;
        bowlWkts: number;
        bowlDots: number;
        bowlMaidens: number;
      }
    >();

    for (const r of rows) {
      const cur = map.get(r.player) || {
        player: r.player,
        team: r.team,
        innings: 0,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        ppRuns: 0,
        ppBalls: 0,
        midRuns: 0,
        midBalls: 0,
        deathRuns: 0,
        deathBalls: 0,
        bowlBalls: 0,
        bowlRuns: 0,
        bowlWkts: 0,
        bowlDots: 0,
        bowlMaidens: 0,
      };
      cur.team = r.team;
      if (r.bat_balls > 0 || r.bat_runs > 0) cur.innings += 1;
      cur.runs += r.bat_runs || 0;
      cur.balls += r.bat_balls || 0;
      cur.fours += r.fours || 0;
      cur.sixes += r.sixes || 0;
      cur.ppRuns += r.pp_runs || 0;
      cur.ppBalls += r.pp_balls || 0;
      cur.midRuns += r.mid_runs || 0;
      cur.midBalls += r.mid_balls || 0;
      cur.deathRuns += r.death_runs || 0;
      cur.deathBalls += r.death_balls || 0;
      cur.bowlBalls += r.bowl_balls || 0;
      cur.bowlRuns += r.bowl_runs || 0;
      cur.bowlWkts += r.bowl_wickets || 0;
      cur.bowlDots += r.bowl_dots || 0;
      cur.bowlMaidens += r.bowl_maidens || 0;
      map.set(r.player, cur);
    }

    const q = playerQuery.trim().toLowerCase();
    const list = Array.from(map.values()).filter((p) =>
      q ? p.player.toLowerCase().includes(q) || p.team.toLowerCase().includes(q) : true
    );

    if (playerMode === "batting") {
      return list
        .filter((p) => p.balls > 0)
        .sort((a, b) => b.runs - a.runs)
        .slice(0, 25);
    }
    return list
      .filter((p) => p.bowlBalls > 0)
      .sort((a, b) => b.bowlWkts - a.bowlWkts || a.bowlRuns - b.bowlRuns)
      .slice(0, 25);
  }, [initialPlayerRows, leagueFilter, playerQuery, playerMode]);

  const totalMatches = scopedMatches.length;
  const totalInnings = scopedMatches.reduce(
    (acc, m) => acc + (m.innings_summary?.length || 0),
    0
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
      {/* Header */}
      <header className="sheen-card mb-6 rounded-3xl border border-white/75 bg-white/80 p-6 shadow-[0_18px_46px_-26px_rgba(15,23,42,0.38),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl dark:border-blue-300/20 dark:bg-[#0b1834]/74">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <CreaseLogo className="h-14 w-14 shrink-0 drop-shadow-[0_8px_18px_rgba(30,58,138,0.4)]" />
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-blue-950 sm:text-4xl dark:text-white">
                Crease{" "}
                <span className="bg-gradient-to-r from-blue-800 via-blue-600 to-amber-500 bg-clip-text text-transparent dark:from-blue-300 dark:via-sky-300 dark:to-amber-300">
                  Pulse Analytics
                </span>
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-blue-100/80">
                Historical phase pacing, team strengths, player splits &amp; ground
                intelligence.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/"
              className="key-pill inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/90 px-3.5 py-2 text-xs font-semibold text-blue-950 dark:border-blue-300/20 dark:bg-blue-950/70 dark:text-blue-100"
            >
              <Radio className="h-3.5 w-3.5 text-amber-500" />
              Live Center
            </Link>
            <span className="key-pill key-pill-active inline-flex items-center gap-1.5 rounded-full bg-gradient-to-b from-blue-600 to-blue-900 px-3.5 py-2 text-xs font-semibold text-white dark:from-amber-400 dark:to-amber-600 dark:text-blue-950">
              <BarChart3 className="h-3.5 w-3.5" />
              Pacing &amp; Teams
            </span>
            <Link
              href="/players"
              className="key-pill inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/90 px-3.5 py-2 text-xs font-semibold text-blue-950 dark:border-blue-300/20 dark:bg-blue-950/70 dark:text-blue-100"
            >
              <Users className="h-3.5 w-3.5 text-blue-600 dark:text-blue-300" />
              Players
            </Link>
            <ThemeToggle />
          </div>
        </div>

        {/* League Pills */}
        <div className="mt-5 flex flex-wrap gap-1.5">
          {leagues.map((lg) => {
            const active = leagueFilter === lg;
            return (
              <button
                key={lg}
                type="button"
                onClick={() => setLeagueFilter(lg)}
                className={`key-pill rounded-full px-3 py-1 text-[11px] font-semibold ${
                  active
                    ? "border border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-400/60 dark:bg-amber-400/20 dark:text-amber-200"
                    : "border border-white/75 bg-white/82 text-slate-700 dark:border-blue-300/15 dark:bg-[#060f24]/70 dark:text-blue-200"
                }`}
              >
                {LEAGUE_LABELS[lg] || lg.toUpperCase()}
              </button>
            );
          })}
        </div>
      </header>

      {initialError && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-100">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" />
          <div>
            <p className="font-semibold">Unable to load historical analytics</p>
            <p className="mt-1 text-xs opacity-90">{initialError}</p>
          </div>
        </div>
      )}

      {/* Summary KPI Strip */}
      <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="key-pill rounded-2xl border border-white/80 bg-white/85 p-4 backdrop-blur-lg dark:border-blue-300/15 dark:bg-[#0b1834]/78">
          <p className="text-xs font-semibold text-slate-600 dark:text-blue-100/80">
            Matches Analyzed
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-blue-950 tabular-nums dark:text-white">
            {totalMatches}
          </p>
        </div>
        <div className="key-pill rounded-2xl border border-blue-200/80 bg-blue-50/80 p-4 backdrop-blur-lg dark:border-blue-400/25 dark:bg-blue-500/15">
          <p className="text-xs font-semibold text-blue-800 dark:text-blue-200">
            Powerplay Avg RR
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-blue-900 tabular-nums dark:text-white">
            {baselinePhases.powerplay.runRate}
          </p>
        </div>
        <div className="key-pill rounded-2xl border border-white/80 bg-white/85 p-4 backdrop-blur-lg dark:border-blue-300/15 dark:bg-[#0b1834]/78">
          <p className="text-xs font-semibold text-slate-600 dark:text-blue-100/80">
            Middle Overs RR
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-blue-950 tabular-nums dark:text-blue-100">
            {baselinePhases.middle.runRate}
          </p>
        </div>
        <div className="key-pill rounded-2xl border border-amber-200/90 bg-amber-50/80 p-4 backdrop-blur-lg dark:border-amber-400/30 dark:bg-amber-500/12">
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
            Death Overs RR
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums dark:text-amber-300">
            {baselinePhases.death.runRate}
          </p>
        </div>
      </section>

      {/* Module Tabs (Player Splits now has its own dedicated /players module) */}
      <div className="mb-6 flex flex-wrap gap-2">
        {(
          [
            { key: "pacing", label: "Innings Pacing", icon: Sparkles },
            { key: "teams", label: "Team Strengths", icon: Trophy },
            { key: "grounds", label: "Ground Analysis", icon: MapPin },
          ] as { key: AnalysisTab; label: string; icon: typeof Sparkles }[]
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`key-pill inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold ${
                active
                  ? "key-pill-active bg-gradient-to-b from-blue-600 to-blue-900 text-white dark:from-amber-400 dark:to-amber-600 dark:text-blue-950"
                  : "border border-white/80 bg-white/88 text-blue-950 dark:border-blue-300/15 dark:bg-[#0b1834]/85 dark:text-blue-100"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Team selector shown for Pacing & Team Strengths */}
      {(activeTab === "pacing" || activeTab === "teams") && teams.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-white/75 bg-white/80 px-4 py-3 backdrop-blur-lg dark:border-blue-300/15 dark:bg-[#0b1834]/75">
          <label
            htmlFor="team-select"
            className="text-xs font-semibold text-blue-950 dark:text-blue-100"
          >
            Focus Team:
          </label>
          <select
            id="team-select"
            value={effectiveTeam}
            onChange={(e) => setSelectedTeam(e.target.value)}
            className="rounded-full border border-blue-200 bg-white px-4 py-1.5 text-xs font-semibold text-blue-950 outline-none focus:border-blue-500 dark:border-blue-300/25 dark:bg-[#060f24] dark:text-white"
          >
            {teams.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <span className="text-[11px] text-slate-500 dark:text-blue-200/70">
            Comparing against {totalInnings} historical innings in{" "}
            {LEAGUE_LABELS[leagueFilter] || leagueFilter.toUpperCase()}
          </span>
        </div>
      )}

      {/* TAB 1: Innings Pacing */}
      {activeTab === "pacing" && activeTeamInsight && (
        <div className="space-y-5">
          <div className="grid gap-4 md:grid-cols-3">
            <PacingBar
              label="Powerplay (1–6 / 1–10)"
              teamValue={activeTeamInsight.phases.powerplay.runRate}
              baselineValue={baselinePhases.powerplay.runRate}
              dotPct={activeTeamInsight.phases.powerplay.dotPct}
              boundaryPct={activeTeamInsight.phases.powerplay.boundaryPct}
              wickets={activeTeamInsight.phases.powerplay.wickets}
            />
            <PacingBar
              label="Middle Overs"
              teamValue={activeTeamInsight.phases.middle.runRate}
              baselineValue={baselinePhases.middle.runRate}
              dotPct={activeTeamInsight.phases.middle.dotPct}
              boundaryPct={activeTeamInsight.phases.middle.boundaryPct}
              wickets={activeTeamInsight.phases.middle.wickets}
            />
            <PacingBar
              label="Death Overs"
              teamValue={activeTeamInsight.phases.death.runRate}
              baselineValue={baselinePhases.death.runRate}
              dotPct={activeTeamInsight.phases.death.dotPct}
              boundaryPct={activeTeamInsight.phases.death.boundaryPct}
              wickets={activeTeamInsight.phases.death.wickets}
            />
          </div>

          <div className="rounded-3xl border border-white/80 bg-white/84 p-5 shadow-sm backdrop-blur-xl dark:border-blue-300/15 dark:bg-[#0b1834]/80">
            <h2 className="mb-1 text-sm font-bold text-blue-950 dark:text-white">
              Over-by-Over Cumulative Pacing Curve (Overs 1–20)
            </h2>
            <p className="mb-4 text-xs text-slate-500 dark:text-blue-200/70">
              How {activeTeamInsight.team} paces an innings compared with the league average
              scoring curve.
            </p>
            <OverProgressionChart
              baseline={baselineCurve}
              teamCurve={teamCurve}
              teamName={activeTeamInsight.team}
            />
          </div>
        </div>
      )}

      {/* TAB 2: Team Strengths & Weaknesses */}
      {activeTab === "teams" && activeTeamInsight && (
        <div className="grid gap-5 md:grid-cols-2">
          <div className="rounded-3xl border border-white/80 bg-white/84 p-6 backdrop-blur-xl dark:border-blue-300/15 dark:bg-[#0b1834]/80">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-blue-950 dark:text-white">
                  {activeTeamInsight.team}
                </h2>
                <p className="text-xs text-slate-500 dark:text-blue-200/70">
                  {activeTeamInsight.matches} matches analyzed
                </p>
              </div>
              <span className="rounded-full bg-gradient-to-b from-blue-600 to-blue-900 px-3.5 py-1.5 font-mono text-sm font-bold text-white dark:from-amber-400 dark:to-amber-600 dark:text-blue-950">
                {activeTeamInsight.winPct}% Win
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-3 dark:border-blue-300/15 dark:bg-[#060f24]/70">
                <p className="text-[10.5px] text-slate-500 dark:text-blue-200/70">
                  Bat 1st Wins
                </p>
                <p className="mt-1 font-mono text-base font-bold text-blue-950 dark:text-white">
                  {activeTeamInsight.batFirstWins}/{activeTeamInsight.batFirstPlayed}
                </p>
              </div>
              <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-3 dark:border-amber-400/20 dark:bg-amber-500/10">
                <p className="text-[10.5px] text-amber-800 dark:text-amber-200">
                  Chase Wins
                </p>
                <p className="mt-1 font-mono text-base font-bold text-amber-700 dark:text-amber-300">
                  {activeTeamInsight.chaseWins}/{activeTeamInsight.chasePlayed}
                </p>
              </div>
              <div className="rounded-2xl border border-blue-100 bg-white p-3 dark:border-blue-300/15 dark:bg-[#060f24]/70">
                <p className="text-[10.5px] text-slate-500 dark:text-blue-200/70">
                  Toss Win %
                </p>
                <p className="mt-1 font-mono text-base font-bold text-blue-950 dark:text-white">
                  {activeTeamInsight.tossWinPct}%
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-3xl border border-blue-200/90 bg-blue-50/75 p-5 backdrop-blur-xl dark:border-blue-400/25 dark:bg-blue-950/55">
              <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-800 dark:text-blue-200">
                <TrendingUp className="h-4 w-4 text-blue-600 dark:text-amber-300" />
                Key Strengths
              </h3>
              <ul className="space-y-1.5 text-xs font-medium text-blue-950 dark:text-blue-50">
                {activeTeamInsight.strengths.map((s) => (
                  <li key={s}>• {s}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-3xl border border-amber-200/90 bg-amber-50/75 p-5 backdrop-blur-xl dark:border-amber-400/25 dark:bg-amber-500/10">
              <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-200">
                <TrendingDown className="h-4 w-4 text-amber-600 dark:text-amber-300" />
                Where the Team Lags
              </h3>
              <ul className="space-y-1.5 text-xs font-medium text-amber-950 dark:text-amber-100">
                {activeTeamInsight.weaknesses.map((w) => (
                  <li key={w}>• {w}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Player Splits */}
      {activeTab === "players" && (
        <div className="rounded-3xl border border-white/80 bg-white/86 p-5 shadow-sm backdrop-blur-xl dark:border-blue-300/15 dark:bg-[#0b1834]/82">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative max-w-sm flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-400" />
              <input
                type="text"
                value={playerQuery}
                onChange={(e) => setPlayerQuery(e.target.value)}
                placeholder="Search player or team..."
                className="w-full rounded-full border border-blue-200 bg-white py-2 pl-10 pr-8 text-xs font-medium text-blue-950 outline-none focus:border-blue-500 dark:border-blue-300/20 dark:bg-[#060f24] dark:text-white"
              />
              {playerQuery && (
                <button
                  type="button"
                  onClick={() => setPlayerQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex gap-2">
              {(["batting", "bowling"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPlayerMode(mode)}
                  className={`key-pill rounded-full px-4 py-1.5 text-xs font-semibold capitalize ${
                    playerMode === mode
                      ? "key-pill-active bg-gradient-to-b from-blue-600 to-blue-900 text-white dark:from-amber-400 dark:to-amber-600 dark:text-blue-950"
                      : "border border-blue-200 bg-blue-50/70 text-blue-900 dark:border-blue-300/20 dark:bg-blue-950/60 dark:text-blue-100"
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            {playerMode === "batting" ? (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-blue-100 text-[10.5px] uppercase tracking-wider text-slate-500 dark:border-blue-300/15 dark:text-blue-200/70">
                  <tr>
                    <th className="px-3 py-2">Player</th>
                    <th className="px-2 py-2 text-right">Runs</th>
                    <th className="px-2 py-2 text-right">Balls</th>
                    <th className="px-2 py-2 text-right">SR</th>
                    <th className="px-2 py-2 text-right">4s/6s</th>
                    <th className="px-2 py-2 text-right">PP SR</th>
                    <th className="px-2 py-2 text-right">Mid SR</th>
                    <th className="px-3 py-2 text-right">Death SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-blue-50 dark:divide-blue-300/10">
                  {playerLeaders.map((p) => {
                    const sr = (r: number, b: number) =>
                      b > 0 ? ((r / b) * 100).toFixed(1) : "—";
                    return (
                      <tr key={p.player}>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-blue-950 dark:text-white">
                            {p.player}
                          </p>
                          <p className="text-[10.5px] text-slate-500 dark:text-blue-200/60">
                            {p.team} • {p.innings} inn
                          </p>
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono font-bold text-blue-950 tabular-nums dark:text-amber-300">
                          {p.runs}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-blue-100">
                          {p.balls}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-slate-700 tabular-nums dark:text-blue-100">
                          {sr(p.runs, p.balls)}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-blue-100">
                          {p.fours}/{p.sixes}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-blue-700 tabular-nums dark:text-blue-300">
                          {sr(p.ppRuns, p.ppBalls)}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-blue-100">
                          {sr(p.midRuns, p.midBalls)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold text-amber-700 tabular-nums dark:text-amber-300">
                          {sr(p.deathRuns, p.deathBalls)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-blue-100 text-[10.5px] uppercase tracking-wider text-slate-500 dark:border-blue-300/15 dark:text-blue-200/70">
                  <tr>
                    <th className="px-3 py-2">Bowler</th>
                    <th className="px-2 py-2 text-right">Overs</th>
                    <th className="px-2 py-2 text-right">Runs</th>
                    <th className="px-2 py-2 text-right">Wkts</th>
                    <th className="px-2 py-2 text-right">Econ</th>
                    <th className="px-2 py-2 text-right">Dot %</th>
                    <th className="px-3 py-2 text-right">Maidens</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-blue-50 dark:divide-blue-300/10">
                  {playerLeaders.map((p) => {
                    const overs = `${Math.floor(p.bowlBalls / 6)}.${p.bowlBalls % 6}`;
                    const econ =
                      p.bowlBalls > 0 ? (p.bowlRuns / (p.bowlBalls / 6)).toFixed(2) : "—";
                    const dotPct =
                      p.bowlBalls > 0
                        ? ((p.bowlDots / p.bowlBalls) * 100).toFixed(1)
                        : "0.0";
                    return (
                      <tr key={p.player}>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-blue-950 dark:text-white">
                            {p.player}
                          </p>
                          <p className="text-[10.5px] text-slate-500 dark:text-blue-200/60">
                            {p.team}
                          </p>
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-blue-100">
                          {overs}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-blue-100">
                          {p.bowlRuns}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono font-bold text-blue-800 tabular-nums dark:text-amber-300">
                          {p.bowlWkts}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-slate-700 tabular-nums dark:text-blue-100">
                          {econ}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-amber-700 tabular-nums dark:text-amber-300">
                          {dotPct}%
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-blue-100">
                          {p.bowlMaidens}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Ground Analysis */}
      {activeTab === "grounds" && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {venueStats.slice(0, 18).map((v) => {
            const totalDecided = v.batFirstWins + v.chaseWins;
            const batPct =
              totalDecided > 0 ? Math.round((v.batFirstWins / totalDecided) * 100) : 50;
            return (
              <div
                key={v.venue}
                className="sheen-card rounded-3xl border border-white/80 bg-white/84 p-5 shadow-sm backdrop-blur-xl dark:border-blue-300/15 dark:bg-[#0b1834]/80"
              >
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="line-clamp-1 text-sm font-bold text-blue-950 dark:text-white">
                      {v.venue}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-blue-200/70">
                      {v.city || "Venue"} • {v.matches} match{v.matches === 1 ? "" : "es"}
                    </p>
                  </div>
                  <MapPin className="h-4 w-4 shrink-0 text-amber-500" />
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-blue-50/80 p-2 dark:bg-blue-950/60">
                    <p className="text-[10px] text-slate-500 dark:text-blue-200/70">
                      Avg 1st
                    </p>
                    <p className="font-mono text-sm font-bold text-blue-950 dark:text-white">
                      {v.avgFirstInnings}
                    </p>
                  </div>
                  <div className="rounded-xl bg-blue-50/80 p-2 dark:bg-blue-950/60">
                    <p className="text-[10px] text-slate-500 dark:text-blue-200/70">
                      Avg 2nd
                    </p>
                    <p className="font-mono text-sm font-bold text-blue-950 dark:text-white">
                      {v.avgSecondInnings}
                    </p>
                  </div>
                  <div className="rounded-xl bg-amber-50/80 p-2 dark:bg-amber-500/15">
                    <p className="text-[10px] text-amber-800 dark:text-amber-200">
                      Highest
                    </p>
                    <p className="font-mono text-sm font-bold text-amber-700 dark:text-amber-300">
                      {v.highestTotal}
                    </p>
                  </div>
                </div>

                {totalDecided > 0 && (
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-[10.5px] font-semibold">
                      <span className="text-blue-700 dark:text-blue-300">
                        Bat 1st {batPct}%
                      </span>
                      <span className="text-amber-700 dark:text-amber-300">
                        Chase {100 - batPct}%
                      </span>
                    </div>
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-amber-200/70 dark:bg-amber-500/30">
                      <div
                        className="h-full bg-gradient-to-r from-blue-700 to-blue-500"
                        style={{ width: `${batPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
