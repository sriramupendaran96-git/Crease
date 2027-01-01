"use client";

import type { SimulationSummaryResult } from "@/lib/cricketPrediction/types";

export function SimulationScorecard({ sim }: { sim: SimulationSummaryResult }) {
  const maxPctA = Math.max(...sim.scoreDistributionA.map((b) => b.pct), 1);
  const maxPctB = Math.max(...sim.scoreDistributionB.map((b) => b.pct), 1);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {[
          { team: sim.teamA, dist: sim.scoreDistributionA, max: maxPctA, avg: sim.avgTeamAScore, sd: sim.stdTeamAScore, pct: sim.percentilesA, bar: "bg-[#22D3EE]" },
          { team: sim.teamB, dist: sim.scoreDistributionB, max: maxPctB, avg: sim.avgTeamBScore, sd: sim.stdTeamBScore, pct: sim.percentilesB, bar: "bg-[#FBBF24]" },
        ].map((item) => (
          <div key={item.team} className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-4">
            <div className="mb-1 flex items-center justify-between text-[12.5px]">
              <span className="font-semibold text-[var(--text)]">{item.team} Score Distribution</span>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                Avg {item.avg} · SD {item.sd}
              </span>
            </div>
            {item.pct && (
              <div className="mb-2.5 font-mono text-[10px] text-[var(--text-faint)]">
                P10 {item.pct.p10} · P25 {item.pct.p25} · Med {item.pct.median} · P75 {item.pct.p75} · P90 {item.pct.p90} · All-out {item.pct.allOutPct}%
              </div>
            )}
            <div className="space-y-1.5">
              {item.dist.slice(0, 10).map((b) => (
                <div key={b.bucket} className="flex items-center gap-2 text-[11px]">
                  <span className="w-16 shrink-0 font-mono text-[var(--text-faint)]">{b.bucket}</span>
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-elev)]">
                    <div
                      className={`h-full rounded-full ${item.bar}`}
                      style={{ width: `${(b.pct / item.max) * 100}%` }}
                    />
                  </div>
                  <span className="w-11 text-right font-mono tabular-nums text-[var(--text-muted)]">{b.pct}%</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Reproducible Sample Match Card */}
      <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#0E7490] dark:text-[#22D3EE]">
            Sample Simulated Match (Seed #{sim.seed} · {sim.simulationModel})
          </span>
          <span className="text-[12px] font-semibold text-[var(--text)]">{sim.sampleMatch.marginText}</span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {sim.sampleMatch.innings.map((inn, i) => (
            <div key={i} className="rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-3 py-2 text-[12px]">
              <div className="text-[10.5px] text-[var(--text-faint)]">Inn {i + 1} · {inn.battingTeam}</div>
              <div className="mt-0.5 font-mono text-[16px] font-bold text-[var(--text)]">
                {inn.runs}/{inn.wickets}{" "}
                <span className="text-[11px] font-normal text-[var(--text-muted)]">({inn.overs} ov)</span>
              </div>
              {sim.simulationModel === "hierarchical-ball-by-ball" && (
                <div className="mt-0.5 font-mono text-[10px] text-[var(--text-faint)]">
                  {inn.fours}×4 · {inn.sixes}×6 · {inn.extras} ext · {inn.dots} dots
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
