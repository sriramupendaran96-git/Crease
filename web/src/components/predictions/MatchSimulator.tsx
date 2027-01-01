"use client";

import { useState } from "react";
import type { PredFormat, SimulationSummaryResult } from "@/lib/cricketPrediction/types";
import { SimulationScorecard } from "./SimulationScorecard";
import { Play, AlertTriangle } from "lucide-react";

export function MatchSimulator({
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
  const [simulations, setSimulations] = useState(1000);
  const [batFirstTeam, setBatFirstTeam] = useState(teamA);
  const [seed, setSeed] = useState("20270101");
  const [result, setResult] = useState<SimulationSummaryResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/cricket-predictions/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format,
          teamA,
          teamB,
          venue: venue || null,
          batFirstTeam: batFirstTeam === teamB ? teamB : teamA,
          simulations,
          seed: Number(seed) || 20270101,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) setError(json.error || "Simulation failed.");
      else setResult(json as SimulationSummaryResult);
    } catch {
      setError("Network error while running simulation.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="glass flex flex-wrap items-end gap-3 rounded-2xl p-4">
        <label className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
          Batting First
          <select value={batFirstTeam === teamB ? teamB : teamA} onChange={(e) => setBatFirstTeam(e.target.value)} className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 font-sans text-[12.5px]">
            <option value={teamA}>{teamA}</option>
            <option value={teamB}>{teamB}</option>
          </select>
        </label>
        <div className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
          Simulations
          <div className="inline-flex rounded-lg border border-[var(--card-border)] bg-[var(--bg)] p-0.5">
            {[100, 1000, 5000].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setSimulations(n)}
                className={`rounded-md px-3 py-1.5 font-mono text-[11.5px] font-semibold transition ${
                  simulations === n
                    ? "bg-[#0E7490]/16 text-[#0E7490] dark:text-[#22D3EE]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                {n.toLocaleString()}
              </button>
            ))}
          </div>
        </div>
        <label className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
          Seed (Reproducible)
          <input type="number" value={seed} onChange={(e) => setSeed(e.target.value)} className="w-32 rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-2 font-mono text-[12.5px]" />
        </label>
        <button
          type="button"
          onClick={() => void run()}
          disabled={loading || !teamA || !teamB || teamA === teamB}
          className="inline-flex h-[40px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#0E7490] to-[#0891B2] px-5 text-[13px] font-semibold text-white disabled:opacity-50 dark:from-[#D97706] dark:to-[#22D3EE] dark:text-[#0A0F1E]"
        >
          <Play className="h-4 w-4" />
          {loading ? "Simulating..." : "Run Simulation"}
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
            <div className="rounded-xl border border-[#0E7490]/35 bg-[#0E7490]/10 p-3 dark:border-cyan-400/35">
              <div className="font-mono text-[10px] uppercase text-[#0E7490] dark:text-[#22D3EE]">{result.teamA} Wins</div>
              <div className="font-mono text-[22px] font-bold">{result.teamAWins.toLocaleString()} <span className="text-[13px]">({result.teamAWinProb}%)</span></div>
            </div>
            <div className="rounded-xl border border-[#D97706]/35 bg-[#D97706]/10 p-3 dark:border-amber-400/35">
              <div className="font-mono text-[10px] uppercase text-[#B45309] dark:text-[#FBBF24]">{result.teamB} Wins</div>
              <div className="font-mono text-[22px] font-bold">{result.teamBWins.toLocaleString()} <span className="text-[13px]">({result.teamBWinProb}%)</span></div>
            </div>
            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-3">
              <div className="font-mono text-[10px] uppercase text-[var(--text-faint)]">{result.format === "TEST" ? "Draws / Ties" : "Ties / NR"}</div>
              <div className="font-mono text-[22px] font-bold">{result.ties + result.draws + result.noResults} <span className="text-[13px]">({result.drawOrTieProb}%)</span></div>
            </div>
            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-3">
              <div className="font-mono text-[10px] uppercase text-[var(--text-faint)]">Most Common</div>
              <div className="mt-1 text-[13px] font-semibold">{result.mostCommonOutcome}</div>
            </div>
          </div>

          <SimulationScorecard sim={result} />

          <div className="text-[11px] text-[var(--text-faint)]">
            {result.limitations.join(" · ")}
          </div>
        </div>
      )}
    </div>
  );
}
