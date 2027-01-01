"use client";

import type { ValidationReport } from "@/lib/cricketPrediction/types";
import { ShieldCheck, AlertTriangle } from "lucide-react";

export function ValidationPanel({
  validation,
  loading = false,
}: {
  validation: ValidationReport | null;
  loading?: boolean;
}) {
  if (loading && !validation) {
    return (
      <section className="glass rounded-2xl p-5">
        <div className="skeleton-shimmer h-5 w-64 rounded" />
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="skeleton-shimmer h-16 rounded-xl" />
          ))}
        </div>
      </section>
    );
  }
  if (!validation) return null;

  const ci = validation.matchModel.accuracyCI95;

  return (
    <section className="glass rounded-2xl p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#0E7490] dark:text-[#22D3EE]">
            {validation.sufficientData ? <ShieldCheck className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />}
            <span>
              Walk-Forward Backtest ({validation.format} · {validation.selectedModel || "Elo"})
            </span>
          </div>
          <h2 className="mt-0.5 text-[16px] font-semibold text-[var(--text)]">
            Model Validation, Calibration &amp; Distribution Audit
          </h2>
        </div>
        <div className="font-mono text-[10.5px] text-[var(--text-faint)]">
          Train: {validation.trainingPeriod} ({validation.trainingMatches}m) · Test: {validation.testingPeriod} ({validation.testingMatches}m)
          {validation.computeMs !== undefined ? ` · ${validation.computeMs}ms (${validation.cacheStatus || "miss"})` : ""}
        </div>
      </div>

      {!validation.sufficientData ? (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-200">
          {validation.message || "Insufficient historical data for reliable model validation."}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {[
              {
                label: "Match Accuracy",
                value: validation.matchModel.accuracy !== null ? `${validation.matchModel.accuracy}%` : "—",
                sub: `Base ${validation.matchModel.baselineAccuracy ?? "—"}%${ci ? ` · CI [${ci[0]}–${ci[1]}%]` : ""}`,
              },
              {
                label: "Log Loss",
                value: validation.matchModel.logLoss ?? "—",
                sub: "Lower is better",
              },
              {
                label: "Brier / Multi",
                value: `${validation.matchModel.brierScore ?? "—"}${validation.matchModel.multiClassBrier !== null && validation.matchModel.multiClassBrier !== undefined ? ` / ${validation.matchModel.multiClassBrier}` : ""}`,
                sub: "0.25 = coin flip",
              },
              {
                label: "Score MAE / RMSE",
                value: `${validation.scoreModel.mae ?? "—"} / ${validation.scoreModel.rmse ?? "—"}`,
                sub: `${validation.scoreModel.testedInnings} inns · IQR ${validation.scoreModel.intervalCoveragePct ?? "—"}%`,
              },
              {
                label: "Sim Avg (vs Hist)",
                value: validation.simulationCheck.simulatedAvgScore ?? "—",
                sub: `Hist ${validation.simulationCheck.historicalAvgScore ?? "—"} · SD ${validation.simulationCheck.simulatedStdScore ?? "—"} vs ${validation.simulationCheck.historicalStdScore ?? "—"}`,
              },
              {
                label: "Distribution Fit",
                value: validation.simulationCheck.wassersteinDistance !== null && validation.simulationCheck.wassersteinDistance !== undefined
                  ? `W1 ${validation.simulationCheck.wassersteinDistance}`
                  : "Session",
                sub: validation.simulationCheck.ksStatistic !== null && validation.simulationCheck.ksStatistic !== undefined
                  ? `KS ${validation.simulationCheck.ksStatistic}`
                  : "TEST innings model",
              },
            ].map((k) => (
              <div key={k.label} className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-3">
                <div className="font-mono text-[9.5px] uppercase tracking-wider text-[var(--text-faint)]">{k.label}</div>
                <div className="mt-0.5 font-mono text-[15px] font-bold tabular-nums text-[var(--text)]">{k.value}</div>
                <div className="text-[10px] text-[var(--text-muted)]">{k.sub}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-4">
              <div className="mb-2 flex items-center justify-between text-[11px]">
                <span className="font-mono uppercase tracking-wider text-[var(--text-muted)]">Reliability / Calibration Bins</span>
                <span className="font-mono text-[var(--text-faint)]">
                  ECE {validation.matchModel.ece ?? "—"} · Platt ({validation.matchModel.plattSlope}x {validation.matchModel.plattIntercept >= 0 ? "+" : ""}{validation.matchModel.plattIntercept})
                </span>
              </div>
              <div className="space-y-2">
                {validation.matchModel.calibrationBins.map((b) => (
                  <div key={b.binLabel} className="flex items-center gap-2 text-[11px]">
                    <span className="w-16 font-mono text-[var(--text-faint)]">{b.binLabel}</span>
                    <div className="relative h-3 flex-1 overflow-hidden rounded-full bg-[var(--bg-elev)]">
                      <div className="absolute inset-y-0 left-0 rounded-full bg-[#22D3EE]/50" style={{ width: `${b.avgPredicted}%` }} />
                      <div className="absolute inset-y-0 w-1 bg-[#FBBF24]" style={{ left: `${Math.min(99, b.actualWinRate)}%` }} />
                    </div>
                    <span className="w-28 text-right font-mono text-[10.5px] text-[var(--text-muted)]">
                      P {b.avgPredicted}% / A {b.actualWinRate}% ({b.count})
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {validation.modelComparison && validation.modelComparison.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-4">
                <div className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">
                  Model Comparison (Same Walk-Forward Split)
                </div>
                <table className="w-full text-left font-mono text-[11px]">
                  <thead>
                    <tr className="border-b border-[var(--card-border)] text-[9.5px] uppercase text-[var(--text-faint)]">
                      <th className="py-1 pr-2">Model</th>
                      <th className="py-1 px-2 text-right">Acc</th>
                      <th className="py-1 px-2 text-right">LL</th>
                      <th className="py-1 px-2 text-right">BS</th>
                      <th className="py-1 pl-2 text-right">ECE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {validation.modelComparison.map((r) => (
                      <tr key={r.model} className={`border-b border-[var(--card-border)]/40 ${r.selected ? "text-[#0E7490] dark:text-[#22D3EE]" : "text-[var(--text-muted)]"}`}>
                        <td className="py-1.5 pr-2 font-sans text-[11.5px] font-medium">
                          {r.model}{r.selected ? " ★" : ""}
                        </td>
                        <td className="py-1.5 px-2 text-right">{r.accuracy}%</td>
                        <td className="py-1.5 px-2 text-right">{r.logLoss}</td>
                        <td className="py-1.5 px-2 text-right">{r.brierScore}</td>
                        <td className="py-1.5 pl-2 text-right">{r.ece}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {validation.walkForwardFolds && validation.walkForwardFolds.length > 0 && (
            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-4">
              <div className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">
                Yearly Walk-Forward Folds · Est. vs New Teams ({validation.matchModel.establishedAcc ?? "—"}% / {validation.matchModel.establishedCount ?? 0}m vs {validation.matchModel.newTeamAcc ?? "—"}% / {validation.matchModel.newTeamCount ?? 0}m)
              </div>
              <div className="flex flex-wrap gap-2">
                {validation.walkForwardFolds.map((f) => (
                  <div key={f.year} className="rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-3 py-1.5 font-mono text-[10.5px]">
                    <span className="font-bold text-[var(--text)]">{f.year}</span>{" "}
                    <span className="text-[var(--text-faint)]">({f.testedMatches}m)</span>:{" "}
                    <span className="text-[#0E7490] dark:text-[#22D3EE]">{f.accuracy}%</span>{" "}
                    <span className="text-[var(--text-faint)]">LL {f.logLoss}</span>
                  </div>
                ))}
              </div>
              {validation.competitionBreakdown && validation.competitionBreakdown.length > 1 && (
                <div className="mt-2.5 flex flex-wrap gap-2 font-mono text-[10px] text-[var(--text-muted)]">
                  {validation.competitionBreakdown.slice(0, 8).map((c) => (
                    <span key={c.competition} className="rounded bg-[var(--bg-elev)] px-2 py-0.5 uppercase">
                      {c.competition} ({c.testedMatches}m): {c.accuracy}% · LL {c.logLoss}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <p className="text-[11px] text-[var(--text-faint)]">
            {validation.chaseModel.testedStates > 0
              ? `Chase backtest (${validation.chaseModel.testedStates} powerplay states): Accuracy ${validation.chaseModel.accuracy}%, Log Loss ${validation.chaseModel.logLoss}, Brier ${validation.chaseModel.brierScore}. · `
              : ""}
            Same-day isolated walk-forward evaluation (`match_date &lt; targetDate`); Platt scaling fit strictly inside pre-evaluation training window.
          </p>
        </div>
      )}
    </section>
  );
}
