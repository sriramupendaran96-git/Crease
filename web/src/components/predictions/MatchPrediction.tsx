"use client";

import { useState } from "react";
import type { MatchPredictionResult, PredFormat } from "@/lib/cricketPrediction/types";
import { Sparkles, AlertTriangle } from "lucide-react";

export function MatchPrediction({
  format,
  teamA,
  teamB,
  venue,
  teams,
}: {
  format: PredFormat;
  teamA: string;
  teamB: string;
  venue: string;
  teams: string[];
}) {
  const [tossWinner, setTossWinner] = useState("");
  const [tossDecision, setTossDecision] = useState<"" | "bat" | "field">("");
  const [result, setResult] = useState<MatchPredictionResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/cricket-predictions/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format,
          teamA,
          teamB,
          venue: venue || null,
          tossWinner: tossWinner || null,
          tossDecision: tossDecision || null,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) setError(json.error || "Failed to predict.");
      else setResult(json as MatchPredictionResult);
    } catch {
      setError("Network error while predicting match.");
    } finally {
      setLoading(false);
    }
  };

  void teams;

  return (
    <div className="space-y-4">
      <div className="glass flex flex-wrap items-end gap-3 rounded-2xl p-4">
        <label className="flex flex-col gap-1 font-mono text-[10px] uppercase tracking-wider text-[var(--text-faint)]">
          Toss Winner (Optional)
          <select value={tossWinner} onChange={(e) => setTossWinner(e.target.value)} className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 font-sans text-[12.5px] text-[var(--text)]">
            <option value="">Unknown (0% weight)</option>
            <option value={teamA}>{teamA}</option>
            <option value={teamB}>{teamB}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 font-mono text-[10px] uppercase tracking-wider text-[var(--text-faint)]">
          Toss Decision
          <select value={tossDecision} onChange={(e) => setTossDecision(e.target.value as "" | "bat" | "field")} className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 font-sans text-[12.5px] text-[var(--text)]">
            <option value="">Unknown</option>
            <option value="bat">Bat First</option>
            <option value="field">Field First</option>
          </select>
        </label>
        <button
          type="button"
          onClick={() => void run()}
          disabled={loading || !teamA || !teamB || teamA === teamB}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#0E7490] to-[#0891B2] px-5 py-2 text-[13px] font-semibold text-white transition hover:opacity-95 disabled:opacity-50 dark:from-[#D97706] dark:to-[#22D3EE] dark:text-[#0A0F1E]"
        >
          <Sparkles className="h-4 w-4" />
          {loading ? "Calculating..." : "Predict Match Winner"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#E11D48]/35 bg-[#E11D48]/10 px-4 py-3 text-sm text-[#BE123C] dark:text-[#FB7185]">
          <AlertTriangle className="mr-2 inline h-4 w-4" />{error}
        </div>
      )}

      {result && (
        <div className="glass space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-faint)]">
                {result.favourite} {result.modelChoice ? `· ${result.modelChoice}` : ""}
              </div>
              <h3 className="mt-1 text-[22px] font-bold">
                {result.teamA} {result.teamAWinProb}% <span className="text-[var(--text-faint)]">vs</span> {result.teamB} {result.teamBWinProb}%
              </h3>
              {result.teamAElo !== undefined && result.teamBElo !== undefined && (
                <div className="mt-1 font-mono text-[11.5px] text-[var(--text-muted)]">
                  Format Elo: <span className="text-[#0E7490] dark:text-[#22D3EE]">{result.teamAElo}</span> vs{" "}
                  <span className="text-[#B45309] dark:text-[#FBBF24]">{result.teamBElo}</span>{" "}
                  <span className="text-[var(--text-faint)]">
                    (Δ {(result.eloDiff ?? 0) >= 0 ? "+" : ""}{result.eloDiff})
                  </span>
                </div>
              )}
            </div>
            <div className="rounded-xl border border-[#0E7490]/35 bg-[#0E7490]/10 px-3 py-1.5 text-right dark:border-cyan-400/35">
              <div className="font-mono text-[9.5px] uppercase text-[#0E7490] dark:text-[#22D3EE]">Model Confidence (Separate)</div>
              <div className="font-mono text-[14px] font-bold">{result.confidence} ({result.confidenceScore}/100)</div>
            </div>
          </div>

          <div className="flex h-5 w-full overflow-hidden rounded-full bg-[var(--bg-elev)]">
            <div className="bg-gradient-to-r from-[#0E7490] to-[#22D3EE] transition-all duration-500" style={{ width: `${result.teamAWinProb}%` }} />
            {result.drawProb > 0 && <div className="bg-slate-400/70" style={{ width: `${result.drawProb}%` }} title={`Draw ${result.drawProb}%`} />}
            {result.tieOrNoResultProb > 0 && <div className="bg-slate-500/60" style={{ width: `${result.tieOrNoResultProb}%` }} title={`Tie/NR ${result.tieOrNoResultProb}%`} />}
            <div className="bg-gradient-to-r from-[#D97706] to-[#FBBF24] transition-all duration-500" style={{ width: `${result.teamBWinProb}%` }} />
          </div>

          <div className="flex flex-wrap justify-between gap-2 font-mono text-[11px] text-[var(--text-muted)]">
            <span>{result.teamA}: {result.teamAWinProb}%</span>
            {result.drawProb > 0 && <span>Draw: {result.drawProb}%</span>}
            {result.tieOrNoResultProb > 0 && <span>Tie / NR: {result.tieOrNoResultProb}%</span>}
            <span>{result.teamB}: {result.teamBWinProb}%</span>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-4">
              <div className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">Key Factors</div>
              <ul className="space-y-1.5 text-[12.5px] text-[var(--text)]/90">
                {result.keyFactors.map((k, i) => <li key={i}>• {k}</li>)}
              </ul>
              <p className="mt-2.5 text-[11px] text-[var(--text-faint)]">{result.uncertaintyNote}</p>
            </div>
            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-4">
              <div className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">Feature Weights &amp; Contributions</div>
              <div className="space-y-1.5 text-[11.5px]">
                {result.features.map((f) => (
                  <div key={f.feature} className="flex items-center justify-between gap-2">
                    <span className="text-[var(--text-muted)]">{f.feature} <span className="font-mono text-[10px]">({f.weight}%)</span></span>
                    <span className={`font-mono font-semibold ${f.contribution >= 0 ? "text-[#0E7490] dark:text-[#22D3EE]" : "text-[#B45309] dark:text-[#FBBF24]"}`}>
                      {f.contribution >= 0 ? "+" : ""}{f.contribution}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1 text-[11px] text-[var(--text-faint)]">
            <div>
              Coverage: {result.teamA} ({result.dataCoverage.teamAMatches}m) · {result.teamB} ({result.dataCoverage.teamBMatches}m) · H2H ({result.dataCoverage.h2hMatches}m) · Venue ({result.dataCoverage.venueMatches}m).
            </div>
            {result.limitations.length > 0 && (
              <div>Limitations: {result.limitations.join(" · ")}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
