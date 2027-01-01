"use client";

import { useState } from "react";
import type { StratFormat, StrategyMatchupResult } from "@/lib/cricketStrategy/types";
import { ConfidenceIndicator } from "./ConfidenceIndicator";
import { AlertTriangle, Swords } from "lucide-react";

export function MatchupAnalysis({
  format,
  batterSuggestions,
  bowlerSuggestions,
}: {
  format: StratFormat;
  batterSuggestions: string[];
  bowlerSuggestions: string[];
}) {
  const [batter, setBatter] = useState(batterSuggestions[0] || "V Kohli");
  const [bowler, setBowler] = useState(
    bowlerSuggestions.find((b) => b !== (batterSuggestions[0] || "V Kohli")) ||
      bowlerSuggestions[0] ||
      "JJ Bumrah"
  );
  const [result, setResult] = useState<StrategyMatchupResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/cricket-strategy/matchup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format, batter, bowler }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) setError(json.error || "Unable to analyze matchup.");
      else setResult(json as StrategyMatchupResult);
    } catch {
      setError("Network error while analyzing matchup.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="glass flex flex-wrap items-end gap-3 rounded-2xl p-4">
        <label className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
          Batter
          <input
            type="text"
            list="strat-batters"
            value={batter}
            onChange={(e) => setBatter(e.target.value)}
            className="min-w-[180px] rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 font-sans text-[12.5px]"
          />
          <datalist id="strat-batters">
            {batterSuggestions.map((p) => <option key={p} value={p} />)}
          </datalist>
        </label>
        <label className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
          Bowler
          <input
            type="text"
            list="strat-bowlers"
            value={bowler}
            onChange={(e) => setBowler(e.target.value)}
            className="min-w-[180px] rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 font-sans text-[12.5px]"
          />
          <datalist id="strat-bowlers">
            {bowlerSuggestions.map((p) => <option key={p} value={p} />)}
          </datalist>
        </label>
        <button
          type="button"
          onClick={() => void run()}
          disabled={loading || !batter.trim() || !bowler.trim() || batter === bowler}
          className="inline-flex h-[40px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#0E7490] to-[#0891B2] px-5 text-[12.5px] font-semibold text-white disabled:opacity-50 dark:from-[#D97706] dark:to-[#22D3EE] dark:text-[#0A0F1E]"
        >
          <Swords className="h-4 w-4" />
          {loading ? "Checking..." : "Analyze Matchup"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#E11D48]/35 bg-[#E11D48]/10 px-4 py-3 text-sm text-[#BE123C] dark:text-[#FB7185]">
          <AlertTriangle className="mr-2 inline h-4 w-4" />
          {error}
        </div>
      )}

      {result && (
        <div className="glass space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-faint)]">
                Direct Head-to-Head · {result.format} · Bowler style: {result.bowlerStyle}
              </div>
              <h3 className="mt-0.5 text-[20px] font-bold">
                {result.batter} vs {result.bowler}
              </h3>
              <p className="text-[12.5px] font-semibold text-[#0E7490] dark:text-[#22D3EE]">
                {result.directH2H.categoryLabel}
              </p>
            </div>
            <ConfidenceIndicator level={result.confidence} score={result.confidenceScore} />
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: "Balls Faced", value: result.directH2H.balls },
              { label: "Runs", value: result.directH2H.runs },
              { label: "Dismissals", value: result.directH2H.dismissals },
              { label: "Avg", value: result.directH2H.average ?? "—" },
              {
                label: "Strike Rate",
                value: result.directH2H.strikeRate ?? "—",
                sub: result.directH2H.srCI95 ? `Approx. 95%: ${result.directH2H.srCI95[0]}–${result.directH2H.srCI95[1]}` : "Sample low",
              },
              { label: "Dot% / Bnd%", value: `${result.directH2H.dotPct ?? "—"} / ${result.directH2H.boundaryPct ?? "—"}` },
            ].map((k) => (
              <div key={k.label} className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-3">
                <div className="font-mono text-[9.5px] uppercase text-[var(--text-faint)]">{k.label}</div>
                <div className="mt-0.5 font-mono text-[17px] font-bold tabular-nums">{k.value}</div>
                {k.sub && <div className="text-[10px] text-[var(--text-muted)]">{k.sub}</div>}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-3.5 text-[12px]">
              <div className="mb-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
                Phase Reference (Separate From Direct H2H)
              </div>
              <div>{result.batter} SR — PP: <strong>{result.batterPhaseRef.ppSr ?? "—"}</strong> · Mid: <strong>{result.batterPhaseRef.midSr ?? "—"}</strong> · Death: <strong>{result.batterPhaseRef.deathSr ?? "—"}</strong></div>
              <div className="mt-1">{result.bowler} Econ — PP: <strong>{result.bowlerPhaseRef.ppEcon ?? "—"}</strong> · Mid: <strong>{result.bowlerPhaseRef.midEcon ?? "—"}</strong> · Death: <strong>{result.bowlerPhaseRef.deathEcon ?? "—"}</strong></div>
            </div>

            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-3.5 text-[12px]">
              <div className="mb-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
                Bowling Style Proxy (NOT Direct H2H)
              </div>
              {result.batterVsStyleProxy ? (
                <div>
                  vs classified <strong>{result.batterVsStyleProxy.style}</strong>: {result.batterVsStyleProxy.runs}r / {result.batterVsStyleProxy.balls}b (SR <strong>{result.batterVsStyleProxy.strikeRate ?? "—"}</strong>, {result.batterVsStyleProxy.dismissals} wkts)
                </div>
              ) : (
                <div className="text-[var(--text-faint)]">Style proxy unavailable (bowler style unknown or insufficient sample).</div>
              )}
            </div>
          </div>

          <div className="text-[11px] text-[var(--text-faint)]">{result.limitations.join(" · ")}</div>
        </div>
      )}
    </div>
  );
}
