"use client";

import { useState } from "react";
import type { ChasePredictionResult, PredFormat } from "@/lib/cricketPrediction/types";
import { WinProbabilityChart } from "./WinProbabilityChart";
import { Target, AlertTriangle } from "lucide-react";

export function ChasePrediction({
  format,
  teamA,
  teamB,
}: {
  format: PredFormat;
  teamA: string;
  teamB: string;
}) {
  const [target, setTarget] = useState(format === "ODI" ? "265" : format === "TEST" ? "280" : "185");
  const [currentScore, setCurrentScore] = useState(format === "ODI" ? "132" : format === "TEST" ? "90" : "112");
  const [oversCompleted, setOversCompleted] = useState(format === "ODI" ? "26.0" : format === "TEST" ? "30.0" : "13.2");
  const [wicketsLost, setWicketsLost] = useState("3");
  const [result, setResult] = useState<ChasePredictionResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/cricket-predictions/chase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format,
          battingTeam: teamA,
          bowlingTeam: teamB,
          target: Number(target),
          currentScore: Number(currentScore),
          oversCompleted: Number(oversCompleted),
          wicketsLost: Number(wicketsLost),
        }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) setError(json.error || "Failed to calculate chase.");
      else setResult(json as ChasePredictionResult);
    } catch {
      setError("Network error while calculating chase probability.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="glass grid grid-cols-2 items-end gap-3 rounded-2xl p-4 sm:grid-cols-5">
        <label className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
          Target
          <input type="number" min={1} max={900} value={target} onChange={(e) => setTarget(e.target.value)} className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-2 font-mono text-[13px]" />
        </label>
        <label className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
          Current Score
          <input type="number" min={0} max={900} value={currentScore} onChange={(e) => setCurrentScore(e.target.value)} className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-2 font-mono text-[13px]" />
        </label>
        <label className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
          Overs Done
          <input type="number" step="0.1" min={0} max={format === "TEST" ? 150 : format === "ODI" ? 50 : 20} value={oversCompleted} onChange={(e) => setOversCompleted(e.target.value)} className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-2 font-mono text-[13px]" />
        </label>
        <label className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
          Wickets Lost
          <input type="number" min={0} max={10} value={wicketsLost} onChange={(e) => setWicketsLost(e.target.value)} className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-2 font-mono text-[13px]" />
        </label>
        <button
          type="button"
          onClick={() => void run()}
          disabled={loading || !teamA || !teamB}
          className="col-span-2 inline-flex h-[40px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0E7490] to-[#0891B2] px-4 text-[12.5px] font-semibold text-white disabled:opacity-50 sm:col-span-1 dark:from-[#D97706] dark:to-[#22D3EE] dark:text-[#0A0F1E]"
        >
          <Target className="h-4 w-4" />
          {loading ? "Running..." : "Analyse Chase"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#E11D48]/35 bg-[#E11D48]/10 px-4 py-3 text-sm text-[#BE123C] dark:text-[#FB7185]">
          <AlertTriangle className="mr-2 inline h-4 w-4" />{error}
        </div>
      )}

      {result && (
        <div className="glass space-y-4 rounded-2xl p-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: "Chase Prob", value: `${result.chaseProb}%`, accent: "text-[#0E7490] dark:text-[#22D3EE]" },
              { label: "Defence Prob", value: `${result.defenceProb}%`, accent: "text-[#B45309] dark:text-[#FBBF24]" },
              { label: "Runs Required", value: `${result.runsRequired}`, accent: "" },
              { label: "Balls Left", value: `${result.ballsRemaining}`, accent: "" },
              { label: "Req / Cur RR", value: `${result.requiredRunRate} / ${result.currentRunRate}`, accent: "" },
              { label: "Proj. Final", value: `${result.projectedFinalScore}`, accent: "" },
            ].map((k) => (
              <div key={k.label} className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-3">
                <div className="font-mono text-[9.5px] uppercase text-[var(--text-faint)]">{k.label}</div>
                <div className={`mt-0.5 font-mono text-[18px] font-bold tabular-nums ${k.accent}`}>{k.value}</div>
              </div>
            ))}
          </div>

          <WinProbabilityChart
            points={result.progressionCurve}
            battingTeam={result.battingTeam}
            bowlingTeam={result.bowlingTeam}
          />

          <ul className="space-y-1 text-[12px] text-[var(--text-muted)]">
            {result.keyFactors.map((f, i) => <li key={i}>• {f}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
