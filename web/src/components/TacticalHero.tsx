"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Crosshair, Flame, ShieldCheck, Zap } from "lucide-react";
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
    tacticalNote: "Danger area for bowlers — high arc access straight down the ground.",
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
    bar: "border-rose-500/50 bg-rose-500/15 text-rose-400",
    active: "border-rose-400 bg-rose-500/25 shadow-[0_0_20px_-6px_rgba(244,63,94,0.65)]",
    badge: "bg-rose-500/15 text-rose-400 border-rose-500/35",
    label: "High Threat",
  },
  medium: {
    bar: "border-amber-500/45 bg-amber-500/12 text-amber-400",
    active: "border-amber-400 bg-amber-500/25 shadow-[0_0_20px_-6px_rgba(251,191,36,0.6)]",
    badge: "bg-amber-500/15 text-amber-400 border-amber-500/35",
    label: "Medium Pressure",
  },
  low: {
    bar: "border-emerald-500/45 bg-emerald-500/12 text-emerald-400",
    active: "border-emerald-400 bg-emerald-500/25 shadow-[0_0_20px_-6px_rgba(16,185,129,0.6)]",
    badge: "bg-emerald-500/15 text-emerald-400 border-emerald-500/35",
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
  const wpAway = 100 - wpHome;

  return (
    <section className="mx-auto max-w-[1440px] px-4 pb-8 pt-6 sm:px-6 lg:px-8">
      <div className="grid items-stretch gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN: Value Prop + Telemetry KPIs */}
        <div className="flex flex-col justify-between rounded-2xl border border-zinc-200/80 bg-white/80 p-6 backdrop-blur-xl lg:col-span-5 dark:border-zinc-800 dark:bg-zinc-900/70">
          <div>
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-emerald-600 dark:text-emerald-400">
              <Zap className="h-3 w-3" />
              Tactical Telemetry Engine
            </div>
            <h1 className="text-[36px] font-bold leading-[1.05] tracking-[-0.04em] text-zinc-900 sm:text-[44px] dark:text-zinc-50">
              Beyond scores.
              <br />
              <span className="text-emerald-500">Read the game.</span>
            </h1>
            <p className="mt-4 max-w-md text-[14.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">
              Pit-wall intelligence for cricket: Bayesian-smoothed intent metrics, phase shifts, pitch length zones, head-to-head matchups, and live SQL scouting in one workspace.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <a
                href="#match-center"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-500 px-5 text-[13px] font-semibold text-zinc-950 transition hover:bg-emerald-400"
              >
                Open Match Center
                <ArrowRight className="h-4 w-4" />
              </a>
              <Link
                href="/lab"
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 text-[13px] font-medium text-zinc-900 transition hover:border-emerald-500/50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              >
                Launch Analytics Lab
              </Link>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-3 gap-3 border-t border-zinc-200 pt-5 dark:border-zinc-800">
            <div>
              <div className="font-mono text-[16px] font-bold tabular-nums text-zinc-900 sm:text-[18px] dark:text-zinc-50">
                {matchesCount}+
              </div>
              <div className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-zinc-500">
                Matches Indexed
              </div>
            </div>
            <div>
              <div className="font-mono text-[16px] font-bold tabular-nums text-emerald-500 sm:text-[18px]">
                &lt;180ms
              </div>
              <div className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-zinc-500">
                Query Latency
              </div>
            </div>
            <div>
              <div className="font-mono text-[16px] font-bold tabular-nums text-amber-500 sm:text-[18px]">
                94.2%
              </div>
              <div className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-zinc-500">
                Model Calibration
              </div>
            </div>
          </div>
          <p className="mt-2 font-mono text-[10px] text-zinc-500">{deliveriesLabel}</p>
        </div>

        {/* RIGHT COLUMN: Live Interactive Match Playground */}
        <div className="flex flex-col rounded-2xl border border-zinc-200/80 bg-white/80 p-5 backdrop-blur-xl lg:col-span-7 dark:border-zinc-800 dark:bg-zinc-900/70">
          {/* Header synced with TelemetryBar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-zinc-800">
            <div className="min-w-0">
              <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                {activeMatch?.isLive ? (
                  <span className="inline-flex items-center gap-1 text-rose-500">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" />
                    LIVE TELEMETRY
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-emerald-500">
                    <ShieldCheck className="h-3 w-3" />
                    FEATURED MATCH
                  </span>
                )}
                <span>·</span>
                <span className="truncate">{activeMatch?.league || "Cricket Intelligence"}</span>
              </div>
              <div className="mt-0.5 truncate text-[13px] font-medium text-zinc-700 dark:text-zinc-300">
                {activeMatch?.venue || "Click any match in the top Telemetry Bar"}
              </div>
            </div>
            {activeMatch && (
              <Link
                href={`/match/${activeMatch.match_id}`}
                className="shrink-0 rounded-lg border border-zinc-300 px-2.5 py-1 font-mono text-[10.5px] font-medium text-zinc-700 transition hover:border-emerald-500/50 hover:text-emerald-500 dark:border-zinc-700 dark:text-zinc-300"
              >
                Deep View →
              </Link>
            )}
          </div>

          {/* Live Score + Win Prob Split Bar */}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950/60">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                {activeMatch?.localcode || "HOME"}
              </span>
              <span className="font-mono text-[22px] font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
                {activeMatch?.localScore || "178/4"}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950/60">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                {activeMatch?.visitorcode || "AWAY"}
              </span>
              <span className="font-mono text-[22px] font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
                {activeMatch?.visitorScore || "142/6"}
              </span>
            </div>
          </div>

          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between font-mono text-[10.5px] tabular-nums">
              <span className="font-semibold text-emerald-500">
                {activeMatch?.localcode || "HOME"} {wpHome}% WP
              </span>
              <span className="truncate px-2 text-zinc-500">
                {activeMatch?.note || activeMatch?.status || "Win Probability Estimate"}
              </span>
              <span className="font-semibold text-zinc-400">
                {wpAway}% {activeMatch?.visitorcode || "AWAY"}
              </span>
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-[width] duration-500"
                style={{ width: `${wpHome}%` }}
              />
            </div>
          </div>

          {/* Interactive Pitch Length Zone Inspector */}
          <div className="mt-5 grid flex-1 gap-4 md:grid-cols-12">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 md:col-span-5 dark:border-zinc-800 dark:bg-zinc-950/70">
              <div className="mb-2 flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.12em] text-zinc-500">
                <span className="inline-flex items-center gap-1">
                  <Crosshair className="h-3 w-3 text-emerald-500" />
                  Pitch Length Zones
                </span>
                <span>Click Zone</span>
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
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition ${
                        isActive ? st.active : `${st.bar} opacity-80 hover:opacity-100`
                      }`}
                    >
                      <span className="text-[12px] font-semibold text-zinc-900 dark:text-zinc-100">
                        {zone.label}
                      </span>
                      <span className="font-mono text-[10px] tabular-nums">
                        {zone.wickets}w
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Adjacent Zone Readout Panel */}
            <div className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-zinc-50 p-4 md:col-span-7 dark:border-zinc-800 dark:bg-zinc-950/70">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
                      {activeZone.label}
                    </div>
                    <div className="font-mono text-[10px] text-zinc-500">{activeZone.range}</div>
                  </div>
                  <span
                    className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                      THREAT_STYLE[activeZone.threat].badge
                    }`}
                  >
                    {THREAT_STYLE[activeZone.threat].label}
                  </span>
                </div>

                <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-lg border border-zinc-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900/80">
                    <div className="font-mono text-[9px] uppercase text-zinc-500">Batter SR</div>
                    <div className="mt-0.5 font-mono text-[15px] font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                      {activeZone.batterSr}
                    </div>
                  </div>
                  <div className="rounded-lg border border-zinc-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900/80">
                    <div className="font-mono text-[9px] uppercase text-zinc-500">Economy</div>
                    <div className="mt-0.5 font-mono text-[15px] font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                      {activeZone.economy}
                    </div>
                  </div>
                  <div className="rounded-lg border border-zinc-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900/80">
                    <div className="font-mono text-[9px] uppercase text-zinc-500">Wickets</div>
                    <div className="mt-0.5 font-mono text-[15px] font-bold tabular-nums text-rose-500">
                      {activeZone.wickets}
                    </div>
                  </div>
                  <div className="rounded-lg border border-zinc-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900/80">
                    <div className="font-mono text-[9px] uppercase text-zinc-500">Dot %</div>
                    <div className="mt-0.5 font-mono text-[15px] font-bold tabular-nums text-emerald-500">
                      {activeZone.dotPct}%
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
                <p className="text-[11.5px] leading-snug text-zinc-600 dark:text-zinc-400">
                  {activeZone.tacticalNote}
                </p>
                <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-600 dark:text-amber-400">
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
