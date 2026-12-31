"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, BarChart3, Flame, Swords } from "lucide-react";

const DEFAULT_MATCHUPS = [
  { archetype: "vs Left-Arm Pace (PP)", balls: 184, sr: 141.3, avg: 37.1, outPct: 3.8 },
  { archetype: "vs Off-Spin (PP & Mid)", balls: 210, sr: 134.8, avg: 47.2, outPct: 2.9 },
  { archetype: "vs Leg-Spin (Middle Overs)", balls: 162, sr: 118.5, avg: 24.0, outPct: 4.9 },
  { archetype: "vs Hard-Length Seam (Death)", balls: 128, sr: 162.5, avg: 29.7, outPct: 5.5 },
];

const DEFAULT_PHASES = [
  { phase: "Powerplay", overs: "Overs 1–6", rpo: 8.9, xrpo: 8.2 },
  { phase: "Middle Overs", overs: "Overs 7–15", rpo: 7.4, xrpo: 7.9 },
  { phase: "Death Overs", overs: "Overs 16–20", rpo: 11.2, xrpo: 10.4 },
];

export function AnalyticsShowcase() {
  const [tab, setTab] = useState<"matchup" | "phase" | "pressure">("matchup");

  return (
    <section className="mx-auto max-w-[1440px] px-4 pb-6 sm:px-6 lg:px-8">
      <div className="rounded-xl border border-[#D4DDD7] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#131D19]/88">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1B5E3F] dark:text-emerald-400">
              Analytics Engines Preview
            </div>
            <h2 className="mt-0.5 font-display text-[19px] font-bold tracking-[-0.02em] text-[#101D18] dark:text-emerald-50">
              Interactive Tactical Modules
            </h2>
          </div>

          <div className="inline-flex w-fit items-center gap-1 rounded-lg bg-[#EAEFEA] p-1 dark:bg-white/[0.06]">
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
                  className={`inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-[11.5px] font-medium transition ${
                    active
                      ? "bg-white text-[#111D18] shadow-xs dark:bg-[#1E2B26] dark:text-emerald-50"
                      : "text-[#4F6159] hover:text-[#111D18] dark:text-emerald-100/60 dark:hover:text-emerald-50"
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
              <thead className="border-b border-[#D4DDD7] font-mono text-[10px] uppercase tracking-[0.08em] text-[#5A6D64] dark:border-white/10 dark:text-emerald-100/50">
                <tr>
                  <th className="py-2 pr-4">Archetype Split</th>
                  <th className="px-3 py-2 text-right">Balls</th>
                  <th className="px-3 py-2 text-right">SR</th>
                  <th className="px-3 py-2 text-right">Avg</th>
                  <th className="pl-3 py-2 text-right">Out %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3EAE5] dark:divide-white/[0.07]">
                {DEFAULT_MATCHUPS.map((m) => (
                  <tr key={m.archetype} className="hover:bg-[#F4F6F4] dark:hover:bg-white/[0.03]">
                    <td className="py-2.5 pr-4 font-medium text-[#111D18] dark:text-emerald-50">
                      {m.archetype}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#5A6D64] dark:text-emerald-100/55">
                      {m.balls}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-[#1B5E3F] dark:text-emerald-400">
                      {m.sr.toFixed(1)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{m.avg.toFixed(1)}</td>
                    <td
                      className={`pl-3 py-2.5 text-right font-mono font-semibold tabular-nums ${
                        m.outPct >= 4.5
                          ? "text-[#B83232] dark:text-rose-400"
                          : "text-[#B7791F] dark:text-amber-400"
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
                  className="rounded-lg border border-[#E3EAE5] bg-[#F8FAF8] p-4 dark:border-white/10 dark:bg-[#0C1311]/70"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[13px] font-semibold text-[#111D18] dark:text-emerald-50">
                        {p.phase}
                      </div>
                      <div className="font-mono text-[10px] text-[#5A6D64] dark:text-emerald-100/50">
                        {p.overs}
                      </div>
                    </div>
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums ${
                        delta >= 0
                          ? "bg-[#1B5E3F]/14 text-[#12452D] dark:bg-emerald-400/20 dark:text-emerald-300"
                          : "bg-[#B83232]/14 text-[#B83232] dark:bg-rose-500/20 dark:text-rose-300"
                      }`}
                    >
                      {delta >= 0 ? `+${delta}` : delta} vs xRPO
                    </span>
                  </div>

                  <div className="mt-3 space-y-2">
                    <div>
                      <div className="mb-1 flex justify-between font-mono text-[10px] tabular-nums">
                        <span className="text-[#5A6D64] dark:text-emerald-100/55">Actual RPO</span>
                        <span className="font-semibold text-[#1B5E3F] dark:text-emerald-400">
                          {p.rpo}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[#DCE3DE] dark:bg-white/10">
                        <div
                          className="h-full rounded-full bg-[#1B5E3F] dark:bg-emerald-400"
                          style={{ width: `${Math.min(100, (p.rpo / maxVal) * 100)}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between font-mono text-[10px] tabular-nums">
                        <span className="text-[#5A6D64] dark:text-emerald-100/55">Expected xRPO</span>
                        <span className="text-[#5A6D64] dark:text-emerald-100/60">{p.xrpo}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[#DCE3DE] dark:bg-white/10">
                        <div
                          className="h-full rounded-full bg-[#B7791F] dark:bg-amber-400"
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
                tone: "text-[#1B5E3F] dark:text-emerald-400",
                detail: "Cumulative momentum swing generated across key middle-to-death partnerships.",
              },
              {
                label: "False Shot % (Control)",
                value: "28.4%",
                tone: "text-[#B7791F] dark:text-amber-400",
                detail: "Edges, plays-and-misses, and mistimed lofts indicating acute bowling pressure.",
              },
              {
                label: "Chance-Created Index",
                value: "7.8 / 10",
                tone: "text-[#B83232] dark:text-rose-400",
                detail: "Composite wicket-threat score factoring dot clusters and high-risk release shots.",
              },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-lg border border-[#E3EAE5] bg-[#F8FAF8] p-4 dark:border-white/10 dark:bg-[#0C1311]/70"
              >
                <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#5A6D64] dark:text-emerald-100/55">
                  {card.label}
                </div>
                <div className={`mt-1.5 font-mono text-[26px] font-bold tabular-nums ${card.tone}`}>
                  {card.value}
                </div>
                <p className="mt-1.5 text-[12px] leading-snug text-[#4F6159] dark:text-emerald-100/65">
                  {card.detail}
                </p>
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 flex items-center justify-end border-t border-[#E3EAE5] pt-3 dark:border-white/10">
          <Link
            href="/lab"
            className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[#1B5E3F] hover:opacity-80 dark:text-emerald-400"
          >
            Open Live Supabase Analytics Lab
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </section>
  );
}
