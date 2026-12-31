"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Crosshair, Flame } from "lucide-react";
import { useTelemetry } from "./TelemetryProvider";

export interface PitchZoneDatum {
  id: "yorker" | "full" | "good" | "short";
  label: string;
  range: string;
  threat: "low" | "medium" | "high";
  batterSr: number;
  economy: number;
  wickets: number;
  dotPct: number;
  momentum: string;
  tacticalNote: string;
}

const DEFAULT_PITCH_ZONES: PitchZoneDatum[] = [
  {
    id: "yorker",
    label: "Yorker",
    range: "0–2m from stumps",
    threat: "high",
    batterSr: 112.4,
    economy: 6.74,
    wickets: 4,
    dotPct: 48.2,
    momentum: "-6.4% Batter WP",
    tacticalNote: "Highest control zone at the death. Squeeze inside the popping crease.",
  },
  {
    id: "full",
    label: "Full / Slot",
    range: "2–4.5m from stumps",
    threat: "low",
    batterSr: 168.9,
    economy: 10.13,
    wickets: 1,
    dotPct: 24.5,
    momentum: "+8.2% Batter WP",
    tacticalNote: "High-risk bowling zone — batters get clean arc access down the ground.",
  },
  {
    id: "good",
    label: "Good Length",
    range: "4.5–7.5m from stumps",
    threat: "high",
    batterSr: 121.6,
    economy: 7.3,
    wickets: 6,
    dotPct: 44.1,
    momentum: "-4.9% Batter WP",
    tacticalNote: "Primary wicket-taking channel. Seam movement maximizes false-shot %.",
  },
  {
    id: "short",
    label: "Short / Bouncer",
    range: "7.5m+ from stumps",
    threat: "medium",
    batterSr: 142.3,
    economy: 8.54,
    wickets: 2,
    dotPct: 33.8,
    momentum: "+1.8% Batter WP",
    tacticalNote: "Effective change-up with deep square-leg protection to disrupt rhythm.",
  },
];

const THREAT_STYLE = {
  high: {
    bar: "border-[#B83232]/35 bg-[#B83232]/10 text-[#B83232] dark:border-rose-500/35 dark:bg-rose-500/12 dark:text-rose-300",
    active:
      "border-[#B83232] bg-[#B83232]/18 text-[#8A1F1F] shadow-sm dark:border-rose-400 dark:bg-rose-500/22 dark:text-rose-100",
    badge:
      "border-[#B83232]/35 bg-[#B83232]/12 text-[#B83232] dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300",
    label: "High Threat",
  },
  medium: {
    bar: "border-[#B7791F]/35 bg-[#B7791F]/10 text-[#8A5A12] dark:border-amber-400/35 dark:bg-amber-400/12 dark:text-amber-300",
    active:
      "border-[#B7791F] bg-[#B7791F]/18 text-[#6E450A] shadow-sm dark:border-amber-400 dark:bg-amber-400/22 dark:text-amber-100",
    badge:
      "border-[#B7791F]/35 bg-[#B7791F]/12 text-[#8A5A12] dark:border-amber-400/35 dark:bg-amber-400/15 dark:text-amber-300",
    label: "Medium Pressure",
  },
  low: {
    bar: "border-[#1B5E3F]/30 bg-[#1B5E3F]/10 text-[#1B5E3F] dark:border-emerald-400/35 dark:bg-emerald-400/12 dark:text-emerald-300",
    active:
      "border-[#1B5E3F] bg-[#1B5E3F]/18 text-[#103825] shadow-sm dark:border-emerald-400 dark:bg-emerald-400/22 dark:text-emerald-100",
    badge:
      "border-[#1B5E3F]/30 bg-[#1B5E3F]/12 text-[#1B5E3F] dark:border-emerald-400/35 dark:bg-emerald-400/15 dark:text-emerald-300",
    label: "Scoring Zone",
  },
};

export function TacticalHero({
  deliveriesLabel = "60K+ Matchup & Over Rows",
  matchesCount = 655,
}: {
  deliveriesLabel?: string;
  matchesCount?: number;
}) {
  const { activeMatch } = useTelemetry();
  const [selectedZoneId, setSelectedZoneId] = useState<PitchZoneDatum["id"]>("good");

  const activeZone =
    DEFAULT_PITCH_ZONES.find((z) => z.id === selectedZoneId) || DEFAULT_PITCH_ZONES[2];

  const wpHome = activeMatch?.winProbHome ?? 58;
  const arcRadius = 46;
  const arcCircumference = Math.PI * arcRadius;
  const probOffset = arcCircumference - (wpHome / 100) * arcCircumference;

  return (
    <section className="mx-auto max-w-[1440px] px-4 pb-6 pt-6 sm:px-6 lg:px-8">
      <div className="grid items-stretch gap-5 lg:grid-cols-12">
        {/* LEFT CARD: Pitchline Editorial Value Prop */}
        <div className="relative flex flex-col justify-between overflow-hidden rounded-xl border border-[#D4DDD7] bg-white/88 p-6 backdrop-blur-md lg:col-span-5 dark:border-white/10 dark:bg-[#131D19]/88">
          <div className="pointer-events-none absolute -bottom-16 -right-14 h-48 w-48 opacity-[0.06] dark:opacity-[0.09]">
            <img
              src="/pitchline/leather-ball.jpg"
              alt=""
              className="h-full w-full rounded-full object-cover"
            />
          </div>

          <div className="relative">
            <div className="mb-3 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1B5E3F] dark:text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-[#B83232] dark:bg-rose-400" />
              Interactive Cricket Analytics
            </div>
            <h1 className="font-display text-[34px] font-bold leading-[1.06] tracking-[-0.03em] text-[#101D18] sm:text-[42px] dark:text-emerald-50">
              Beyond scores.
              <br />
              <span className="text-[#1B5E3F] dark:text-emerald-400">Read every over.</span>
            </h1>
            <p className="mt-3.5 max-w-md text-[14px] leading-relaxed text-[#4F6159] dark:text-emerald-100/65">
              Live match telemetry, animated run-rate worms, Bayesian-smoothed player metrics, pitch length zones, and head-to-head matchup intelligence in one heritage-inspired workspace.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <a
                href="#match-center"
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#1B5E3F] px-5 text-[13px] font-semibold text-white transition hover:bg-[#154A31] dark:bg-emerald-500 dark:text-[#0C1311] dark:hover:bg-emerald-400"
              >
                Live Match Center
                <ArrowRight className="h-4 w-4" />
              </a>
              <Link
                href="/lab"
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#D4DDD7] bg-white px-4 text-[13px] font-medium text-[#111D18] transition hover:border-[#1B5E3F] dark:border-white/12 dark:bg-[#18231F] dark:text-emerald-50 dark:hover:border-emerald-400/50"
              >
                Analytics Lab
              </Link>
            </div>
          </div>

          <div className="relative mt-7 grid grid-cols-3 gap-3 border-t border-[#E3EAE5] pt-4 dark:border-white/10">
            <div>
              <div className="font-mono text-[18px] font-bold tabular-nums text-[#101D18] dark:text-emerald-50">
                {matchesCount}+
              </div>
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#5A6D64] dark:text-emerald-100/50">
                Matches
              </div>
            </div>
            <div>
              <div className="font-mono text-[18px] font-bold tabular-nums text-[#1B5E3F] dark:text-emerald-400">
                &lt;180ms
              </div>
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#5A6D64] dark:text-emerald-100/50">
                Latency
              </div>
            </div>
            <div>
              <div className="font-mono text-[18px] font-bold tabular-nums text-[#B7791F] dark:text-amber-400">
                94.2%
              </div>
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#5A6D64] dark:text-emerald-100/50">
                Calibrated
              </div>
            </div>
          </div>
          <p className="relative mt-1.5 font-mono text-[10px] text-[#5A6D64] dark:text-emerald-100/50">
            {deliveriesLabel}
          </p>
        </div>

        {/* RIGHT CARD: Pitchline Live Scoreboard + Win Prob Arc + Pitch Zone Inspector */}
        <div className="relative flex flex-col overflow-hidden rounded-xl border border-[#D4DDD7] bg-white/88 p-5 backdrop-blur-md lg:col-span-7 dark:border-white/10 dark:bg-[#131D19]/88">
          <div className="pointer-events-none absolute -bottom-14 -right-12 hidden h-44 w-44 opacity-[0.06] sm:block dark:opacity-[0.09]">
            <img
              src="/pitchline/leather-ball.jpg"
              alt=""
              className="h-full w-full rounded-full object-cover"
            />
          </div>

          {/* Header */}
          <div className="relative flex flex-wrap items-center justify-between gap-2 border-b border-[#E3EAE5] pb-3 dark:border-white/10">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-[#4F6159] dark:text-emerald-100/65">
                {activeMatch?.isLive ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#B83232] dark:text-rose-400">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#B83232] dark:bg-rose-400" />
                    Live Feed
                  </span>
                ) : (
                  <span className="font-semibold text-[#1B5E3F] dark:text-emerald-400">
                    Featured Match
                  </span>
                )}
                <span>·</span>
                <span className="truncate">{activeMatch?.league || "International Cricket"}</span>
              </div>
              <div className="mt-0.5 truncate text-[13px] font-medium text-[#111D18] dark:text-emerald-50">
                {activeMatch?.venue || "Select any match from the Pitchline ribbon"}
              </div>
            </div>
            {activeMatch && (
              <Link
                href={`/match/${activeMatch.match_id}`}
                className="shrink-0 rounded-lg border border-[#D4DDD7] bg-white px-2.5 py-1 font-mono text-[10.5px] font-medium text-[#1B5E3F] transition hover:border-[#1B5E3F] dark:border-white/12 dark:bg-[#18231F] dark:text-emerald-300"
              >
                Full Scorecard →
              </Link>
            )}
          </div>

          {/* Scoreboard + Pitchline SVG Win Probability Arc */}
          <div className="relative mt-4 grid items-center gap-4 sm:grid-cols-12">
            <div className="space-y-2 sm:col-span-8">
              <div className="flex items-center justify-between rounded-lg border border-[#E3EAE5] bg-[#F8FAF8] px-4 py-2.5 dark:border-white/10 dark:bg-[#0C1311]/70">
                <span className="text-[14px] font-semibold text-[#111D18] dark:text-emerald-50">
                  {activeMatch?.localteam || "Home"}
                </span>
                <span className="animate-score-flash font-mono text-[22px] font-bold tabular-nums text-[#101D18] dark:text-emerald-50">
                  {activeMatch?.localScore || "178/4"}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-[#E3EAE5] bg-[#F8FAF8] px-4 py-2.5 dark:border-white/10 dark:bg-[#0C1311]/70">
                <span className="text-[14px] font-semibold text-[#111D18] dark:text-emerald-50">
                  {activeMatch?.visitorteam || "Away"}
                </span>
                <span className="animate-score-flash font-mono text-[22px] font-bold tabular-nums text-[#101D18] dark:text-emerald-50">
                  {activeMatch?.visitorScore || "142/6"}
                </span>
              </div>
              <p className="text-[12.5px] font-medium text-[#1B5E3F] dark:text-emerald-300">
                {activeMatch?.note || activeMatch?.status || "Live win probability model active"}
              </p>
            </div>

            {/* Pitchline Semi-Circle Win Probability Arc */}
            <div className="flex flex-col items-center justify-center sm:col-span-4">
              <svg viewBox="0 0 120 72" className="h-auto w-36 overflow-visible">
                <path
                  d={`M ${60 - arcRadius} 60 A ${arcRadius} ${arcRadius} 0 0 1 ${60 + arcRadius} 60`}
                  fill="none"
                  className="stroke-[#E3EAE5] dark:stroke-white/10"
                  strokeWidth={9}
                  strokeLinecap="round"
                />
                <path
                  d={`M ${60 - arcRadius} 60 A ${arcRadius} ${arcRadius} 0 0 1 ${60 + arcRadius} 60`}
                  fill="none"
                  className="stroke-[#1B5E3F] transition-all duration-700 ease-out dark:stroke-emerald-400"
                  strokeWidth={9}
                  strokeLinecap="round"
                  strokeDasharray={arcCircumference}
                  strokeDashoffset={probOffset}
                />
                <text
                  x={60}
                  y={48}
                  textAnchor="middle"
                  className="fill-[#101D18] font-mono text-[16px] font-bold tabular-nums dark:fill-emerald-50"
                >
                  {Math.round(wpHome)}%
                </text>
                <text
                  x={60}
                  y={64}
                  textAnchor="middle"
                  className="fill-[#5A6D64] text-[9px] font-medium dark:fill-emerald-100/55"
                >
                  {activeMatch?.localcode || "HOME"} win prob
                </text>
              </svg>
            </div>
          </div>

          {/* Interactive Pitch Length Zones */}
          <div className="relative mt-4 grid flex-1 gap-3 md:grid-cols-12">
            <div className="rounded-lg border border-[#E3EAE5] bg-[#F8FAF8] p-3 md:col-span-5 dark:border-white/10 dark:bg-[#0C1311]/65">
              <div className="mb-2 flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.1em] text-[#5A6D64] dark:text-emerald-100/55">
                <span className="inline-flex items-center gap-1">
                  <Crosshair className="h-3 w-3 text-[#1B5E3F] dark:text-emerald-400" />
                  Pitch Length Map
                </span>
                <span>Inspect</span>
              </div>
              <div className="space-y-1.5">
                {DEFAULT_PITCH_ZONES.map((zone) => {
                  const st = THREAT_STYLE[zone.threat];
                  const isActive = zone.id === selectedZoneId;
                  return (
                    <button
                      key={zone.id}
                      type="button"
                      onClick={() => setSelectedZoneId(zone.id)}
                      className={`flex w-full items-center justify-between rounded-md border px-3 py-1.5 text-left transition ${
                        isActive ? st.active : `${st.bar} opacity-85 hover:opacity-100`
                      }`}
                    >
                      <span className="text-[12px] font-semibold">{zone.label}</span>
                      <span className="font-mono text-[10px] tabular-nums">{zone.wickets}w</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-lg border border-[#E3EAE5] bg-[#F8FAF8] p-3.5 md:col-span-7 dark:border-white/10 dark:bg-[#0C1311]/65">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-display text-[15px] font-semibold text-[#111D18] dark:text-emerald-50">
                      {activeZone.label}
                    </div>
                    <div className="font-mono text-[10px] text-[#5A6D64] dark:text-emerald-100/55">
                      {activeZone.range}
                    </div>
                  </div>
                  <span
                    className={`rounded-md border px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wider ${
                      THREAT_STYLE[activeZone.threat].badge
                    }`}
                  >
                    {THREAT_STYLE[activeZone.threat].label}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-4 gap-2">
                  {[
                    { label: "SR", value: activeZone.batterSr, tone: "text-[#111D18] dark:text-emerald-50" },
                    { label: "Econ", value: activeZone.economy, tone: "text-[#111D18] dark:text-emerald-50" },
                    { label: "Wkts", value: activeZone.wickets, tone: "text-[#B83232] dark:text-rose-400" },
                    { label: "Dot %", value: `${activeZone.dotPct}%`, tone: "text-[#1B5E3F] dark:text-emerald-400" },
                  ].map((s) => (
                    <div
                      key={s.label}
                      className="rounded-md border border-[#D4DDD7] bg-white p-2 dark:border-white/10 dark:bg-[#131D19]"
                    >
                      <div className="font-mono text-[9px] uppercase text-[#5A6D64] dark:text-emerald-100/50">
                        {s.label}
                      </div>
                      <div className={`mt-0.5 font-mono text-[14px] font-bold tabular-nums ${s.tone}`}>
                        {s.value}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#E3EAE5] pt-2.5 dark:border-white/10">
                <p className="text-[11.5px] text-[#4F6159] dark:text-emerald-100/65">
                  {activeZone.tacticalNote}
                </p>
                <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#B7791F]/35 bg-[#B7791F]/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#8A5A12] dark:border-amber-400/35 dark:bg-amber-400/15 dark:text-amber-300">
                  <Flame className="h-3 w-3" />
                  {activeZone.momentum}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
