"use client";

import { useState } from "react";
import type { PlayerProjectionResult, PredFormat } from "@/lib/cricketPrediction/types";
import { UserCheck, AlertTriangle } from "lucide-react";

export function PlayerProjection({
  format,
  players,
  teams,
}: {
  format: PredFormat;
  players: string[];
  teams: string[];
}) {
  const [player, setPlayer] = useState(players[0] || "V Kohli");
  const [opposition, setOpposition] = useState("");
  const [result, setResult] = useState<PlayerProjectionResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/cricket-predictions/player", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format, player, opposition: opposition || null }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) setError(json.error || "Failed to project player.");
      else setResult(json as PlayerProjectionResult);
    } catch {
      setError("Network error while projecting player.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="glass flex flex-wrap items-end gap-3 rounded-2xl p-4">
        <label className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
          Player ({format})
          <input
            type="text"
            list="pred-players-list"
            value={player}
            onChange={(e) => setPlayer(e.target.value)}
            placeholder="e.g. V Kohli, MS Dhoni"
            className="min-w-[200px] rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 font-sans text-[13px]"
          />
          <datalist id="pred-players-list">
            {players.map((p) => <option key={p} value={p} />)}
          </datalist>
        </label>
        <label className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
          Opposition (Optional)
          <select value={opposition} onChange={(e) => setOpposition(e.target.value)} className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 font-sans text-[12.5px]">
            <option value="">All Oppositions</option>
            {teams.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <button
          type="button"
          onClick={() => void run()}
          disabled={loading || !player.trim()}
          className="inline-flex h-[40px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#0E7490] to-[#0891B2] px-5 text-[13px] font-semibold text-white disabled:opacity-50 dark:from-[#D97706] dark:to-[#22D3EE] dark:text-[#0A0F1E]"
        >
          <UserCheck className="h-4 w-4" />
          {loading ? "Projecting..." : "Project Player"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#E11D48]/35 bg-[#E11D48]/10 px-4 py-3 text-sm text-[#BE123C] dark:text-[#FB7185]">
          <AlertTriangle className="mr-2 inline h-4 w-4" />{error}
        </div>
      )}

      {result && (
        <div className="glass space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[20px] font-bold">{result.player} <span className="text-[13px] font-normal text-[var(--text-muted)]">({result.format} · {result.role})</span></h3>
              <p className="text-[11.5px] text-[var(--text-faint)]">
                Sample: {result.sampleInningsBat} batting inns · {result.sampleInningsBowl} bowling spells
              </p>
            </div>
            <div className="rounded-xl border border-[#0E7490]/35 bg-[#0E7490]/10 px-3 py-1.5 font-mono text-[12px] font-bold text-[#0E7490] dark:border-cyan-400/35 dark:text-[#22D3EE]">
              {result.confidence} ({result.confidenceScore}/100)
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {result.batting && (
              <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-4">
                <div className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-[#0E7490] dark:text-[#22D3EE]">Batting Projection</div>
                <div className="grid grid-cols-2 gap-2.5 text-[12.5px]">
                  <div>Expected Range: <strong className="font-mono">{result.batting.lowerRuns}–{result.batting.upperRuns}</strong></div>
                  <div>Median: <strong className="font-mono">{result.batting.medianRuns}</strong></div>
                  <div>Exp. Runs / Balls: <strong className="font-mono">{result.batting.expectedRuns} ({result.batting.expectedBalls}b)</strong></div>
                  <div>Exp. SR: <strong className="font-mono">{result.batting.expectedStrikeRate}</strong></div>
                  <div>Exp. Boundaries: <strong className="font-mono">{result.batting.expectedBoundaries}</strong></div>
                  <div>Dismissal Prob: <strong className="font-mono">{result.batting.dismissalProbability}%</strong></div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 font-mono text-[11px]">
                  <span className="rounded-full border border-[#0E7490]/35 bg-[#0E7490]/10 px-2.5 py-0.5 text-[#0E7490] dark:text-[#22D3EE]">30+: {result.batting.prob30Plus}%</span>
                  <span className="rounded-full border border-[#D97706]/35 bg-[#D97706]/10 px-2.5 py-0.5 text-[#B45309] dark:text-[#FBBF24]">50+: {result.batting.prob50Plus}%</span>
                  <span className="rounded-full border border-[#E11D48]/35 bg-[#E11D48]/10 px-2.5 py-0.5 text-[#BE123C] dark:text-[#FB7185]">100+: {result.batting.prob100Plus}%</span>
                </div>
              </div>
            )}

            {result.bowling && (
              <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-4">
                <div className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-[#B45309] dark:text-[#FBBF24]">Bowling Projection</div>
                <div className="grid grid-cols-2 gap-2.5 text-[12.5px]">
                  <div>Exp. Overs: <strong className="font-mono">{result.bowling.expectedOvers}</strong></div>
                  <div>Exp. Wickets: <strong className="font-mono">{result.bowling.expectedWickets}</strong></div>
                  <div>Exp. Runs: <strong className="font-mono">{result.bowling.expectedRunsConceded}</strong></div>
                  <div>Exp. Economy: <strong className="font-mono">{result.bowling.expectedEconomy}</strong></div>
                  <div>1+ Wkt Prob: <strong className="font-mono">{result.bowling.probOnePlusWkt}%</strong></div>
                  <div>2+ Wkt Prob: <strong className="font-mono">{result.bowling.probTwoPlusWkt}%</strong></div>
                </div>
              </div>
            )}
          </div>

          <ul className="space-y-1 text-[12px] text-[var(--text-muted)]">
            {result.keyFactors.map((k, i) => <li key={i}>• {k}</li>)}
            {result.limitations.map((l, i) => <li key={`l-${i}`} className="text-[var(--text-faint)]">⚠ {l}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
