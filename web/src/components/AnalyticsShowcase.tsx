"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, BarChart3, Flame, Swords } from "lucide-react";

export interface ShowcaseMatchup {
  archetype: string;
  balls: number;
  sr: number;
  avg: number;
  outPct: number;
}

export interface ShowcasePhase {
  phase: string;
  overs: string;
  rpo: number;
  xrpo: number;
}

const DEFAULT_MATCHUPS: ShowcaseMatchup[] = [
  { archetype: "vs Left-Arm Pace (PP)", balls: 184, sr: 141.3, avg: 37.1, outPct: 3.8 },
  { archetype: "vs Off-Spin (PP & Mid)", balls: 210, sr: 134.8, avg: 47.2, outPct: 2.9 },
  { archetype: "vs Leg-Spin (Middle Overs)", balls: 162, sr: 118.5, avg: 24.0, outPct: 4.9 },
  { archetype: "vs Hard-Length Seam (Death)", balls: 128, sr: 162.5, avg: 29.7, outPct: 5.5 },
];

const DEFAULT_PHASES: ShowcasePhase[] = [
  { phase: "Powerplay", overs: "Overs 1–6", rpo: 8.9, xrpo: 8.2 },
  { phase: "Middle Overs", overs: "Overs 7–15", rpo: 7.4, xrpo: 7.9 },
  { phase: "Death Overs", overs: "Overs 16–20", rpo: 11.2, xrpo: 10.4 },
];

export function AnalyticsShowcase() {
  const [tab, setTab] = useState<"matchup" | "phase" | "pressure">("matchup");

  return (
    <section className="mx-auto max-w-[1440px] px-4 pb-8 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-zinc-200/80 bg-white/80 p-5 backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-emerald-500">
              Analytics Engines Preview
            </div>
            <h2 className="mt-0.5 text-[18px] font-bold tracking-[-0.02em] text-zinc-900 dark:text-zinc-100">
              Interactive Tactical Modules
            </h2>
          </div>

          <div className="inline-flex w-fit items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-zinc-950/70">
            {[
              { id: "matchup" as const, label: "Matchup Matrix", icon: Swords },
              { id: "phase" as const, label: "Phase Control", icon: BarChart3 },
              { id: "pressure" as const, label: "Pressure Index", icon: Flame },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-3 text-[11.5px] font-medium transition ${
                    active
                      ? "bg-emerald-500 text-zinc-950"
                      : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {tab === "matchup" && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px]">
              <thead className="border-b border-zinc-200 font-mono text-[10px] uppercase tracking-[0.08em] text-zinc-500 dark:border-zinc-800">
                <tr>
                  <th className="py-2 pr-4">Archetype Split</th>
                  <th className="px-3 py-2 text-right">Balls</th>
                  <th className="px-3 py-2 text-right">SR</th>
                  <th className="px-3 py-2 text-right">Avg</th>
                  <th className="pl-3 py-2 text-right">Out %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/80">
                {DEFAULT_MATCHUPS.map((m) => (
                  <tr key={m.archetype} className="hover:bg-zinc-100/70 dark:hover:bg-zinc-800/40">
                    <td className="py-2.5 pr-4 font-medium text-zinc-900 dark:text-zinc-100">
                      {m.archetype}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-500">
                      {m.balls}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-500">
                      {m.sr.toFixed(1)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{m.avg.toFixed(1)}</td>
                    <td
                      className={`pl-3 py-2.5 text-right font-mono font-semibold tabular-nums ${
                        m.outPct >= 4.5 ? "text-rose-500" : "text-amber-500"
                      }`}
                    >
                      {m.outPct.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "phase" && (
          <div className="grid gap-4 md:grid-cols-3">
            {DEFAULT_PHASES.map((p) => {
              const delta = Number((p.rpo - p.xrpo).toFixed(2));
              const maxVal = 13;
              return (
                <div
                  key={p.phase}
                  className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950/70"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
                        {p.phase}
                      </div>
                      <div className="font-mono text-[10px] text-zinc-500">{p.overs}</div>
                    </div>
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums ${
                        delta >= 0
                          ? "bg-emerald-500/15 text-emerald-500"
                          : "bg-rose-500/15 text-rose-500"
                      }`}
                    >
                      {delta >= 0 ? `+${delta}` : delta} vs xRPO
                    </span>
                  </div>

                  <div className="mt-3 space-y-2">
                    <div>
                      <div className="mb-1 flex justify-between font-mono text-[10px] tabular-nums">
                        <span className="text-zinc-500">Actual RPO</span>
                        <span className="font-semibold text-emerald-500">{p.rpo}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{ width: `${Math.min(100, (p.rpo / maxVal) * 100)}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between font-mono text-[10px] tabular-nums">
                        <span className="text-zinc-500">Expected xRPO</span>
                        <span className="text-zinc-400">{p.xrpo}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                        <div
                          className="h-full rounded-full bg-zinc-500"
                          style={{ width: `${Math.min(100, (p.xrpo / maxVal) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === "pressure" && (
          <div className="grid gap-4 md:grid-cols-3">
            {[
              {
                label: "Win Probability Added (WPA)",
                value: "+14.6%",
                tone: "text-emerald-500",
                detail: "Cumulative momentum swing generated across key middle-to-death partnerships.",
              },
              {
                label: "False Shot % (Control)",
                value: "28.4%",
                tone: "text-amber-500",
                detail: "Edges, plays-and-misses, and mistimed lofts indicating acute bowling pressure.",
              },
              {
                label: "Chance-Created Index",
                value: "7.8 / 10",
                tone: "text-rose-500",
                detail: "Composite wicket-threat score factoring dot clusters and high-risk release shots.",
              },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950/70"
              >
                <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500">
                  {card.label}
                </div>
                <div className={`mt-1.5 font-mono text-[26px] font-bold tabular-nums ${card.tone}`}>
                  {card.value}
                </div>
                <p className="mt-1.5 text-[12px] leading-snug text-zinc-600 dark:text-zinc-400">
                  {card.detail}
                </p>
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 flex items-center justify-end border-t border-zinc-200 pt-3 dark:border-zinc-800">
          <Link
            href="/lab"
            className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-emerald-500 hover:text-emerald-400"
          >
            Open Live Supabase Analytics Lab
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </section>
  );
}
