"use client";

import { useState } from "react";
import type { PredFormat, ScorePredictionResult } from "@/lib/cricketPrediction/types";
import { BarChart3, AlertTriangle } from "lucide-react";

export function ScorePrediction({
  format,
  teamA,
  teamB,
  venue,
}: {
  format: PredFormat;
  teamA: string;
  teamB: string;
  venue: string;
}) {
  const [result, setResult] = useState<ScorePredictionResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/cricket-predictions/score", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format, battingTeam: teamA, bowlingTeam: teamB, venue: venue || null }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) setError(json.error || "Failed to predict score.");
      else setResult(json as ScorePredictionResult);
    } catch {
      setError("Network error while predicting score.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="text-[13px] text-[var(--text-muted)]">
          First innings projection: <strong className="text-[var(--text)]">{teamA}</strong> batting vs <strong className="text-[var(--text)]">{teamB}</strong> ({format})
        </div>
        <button
          type="button"
          onClick={() => void run()}
          disabled={loading || !teamA || !teamB || teamA === teamB}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#0E7490] to-[#0891B2] px-5 py-2 text-[13px] font-semibold text-white disabled:opacity-50 dark:from-[#D97706] dark:to-[#22D3EE] dark:text-[#0A0F1E]"
        >
          <BarChart3 className="h-4 w-4" />
          {loading ? "Projecting..." : "Predict First-Innings Score"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#E11D48]/35 bg-[#E11D48]/10 px-4 py-3 text-sm text-[#BE123C] dark:text-[#FB7185]">
          <AlertTriangle className="mr-2 inline h-4 w-4" />{error}
        </div>
      )}

      {result && (
        <div className="glass space-y-4 rounded-2xl p-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#0E7490]/35 bg-[#0E7490]/10 p-3.5 dark:border-cyan-400/35">
              <div className="font-mono text-[10px] uppercase text-[#0E7490] dark:text-[#22D3EE]">Most Likely Score</div>
              <div className="mt-1 font-display text-[30px] font-bold tabular-nums">{result.predictedScore}</div>
            </div>
            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-3.5">
              <div className="font-mono text-[10px] uppercase text-[var(--text-faint)]">IQR Range (25–75%)</div>
              <div className="mt-1 font-mono text-[22px] font-bold tabular-nums">{result.lowerScenario}–{result.upperScenario}</div>
            </div>
            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-3.5">
              <div className="font-mono text-[10px] uppercase text-[var(--text-faint)]">Projected RPO</div>
              <div className="mt-1 font-mono text-[22px] font-bold tabular-nums">{result.projectedRunRate}</div>
            </div>
            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-3.5">
              <div className="font-mono text-[10px] uppercase text-[var(--text-faint)]">Proj. Wickets / Conf</div>
              <div className="mt-1 font-mono text-[20px] font-bold tabular-nums">{result.projectedWickets}w · {result.confidence}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {result.phaseBreakdown.map((p) => (
              <div key={p.phase} className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-3.5">
                <div className="font-mono text-[10px] uppercase text-[var(--text-faint)]">{p.oversRange}</div>
                <div className="font-semibold text-[var(--text)]">{p.phase}</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[#0E7490] dark:text-[#22D3EE]">{p.projectedRuns} runs</div>
                <div className="text-[11px] text-[var(--text-muted)]">{p.projectedRpo} RPO · ~{p.projectedWickets} wkts</div>
              </div>
            ))}
          </div>

          <p className="text-[11.5px] text-[var(--text-muted)]">{result.methodNote}</p>
        </div>
      )}
    </div>
  );
}
