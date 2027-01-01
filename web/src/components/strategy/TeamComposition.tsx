"use client";

import { useState } from "react";
import type { GenderScope, StratFormat, TeamCompositionResult } from "@/lib/cricketStrategy/types";
import { ConfidenceIndicator } from "./ConfidenceIndicator";
import { ScoreBars } from "./StrategyCharts";
import { AlertTriangle, Users } from "lucide-react";

export function TeamComposition({
  team,
  format,
  genderScope,
  opposition,
  venue,
}: {
  team: string;
  format: StratFormat;
  genderScope: GenderScope;
  opposition: string;
  venue: string;
}) {
  const [yearFrom, setYearFrom] = useState("");
  const [yearTo, setYearTo] = useState("");
  const [view, setView] = useState<"suggested" | "alternative">("suggested");
  const [result, setResult] = useState<TeamCompositionResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/cricket-strategy/team-composition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          team,
          format,
          gender: genderScope,
          opposition: opposition || null,
          venue: venue || null,
          yearFrom: yearFrom ? Number(yearFrom) : null,
          yearTo: yearTo ? Number(yearTo) : null,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) setError(json.error || "Unable to analyze composition.");
      else setResult(json as TeamCompositionResult);
    } catch {
      setError("Network error while analyzing team composition.");
    } finally {
      setLoading(false);
    }
  };

  const activeXI = result ? (view === "suggested" ? result.suggestedXI : result.alternativeXI) : [];

  return (
    <div className="space-y-4">
      <div className="glass flex flex-wrap items-end gap-3 rounded-2xl p-4">
        <label className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
          Year From
          <input
            type="number"
            placeholder="e.g. 2022"
            value={yearFrom}
            onChange={(e) => setYearFrom(e.target.value)}
            className="w-28 rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-2 font-mono text-[12.5px]"
          />
        </label>
        <label className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
          Year To
          <input
            type="number"
            placeholder="e.g. 2026"
            value={yearTo}
            onChange={(e) => setYearTo(e.target.value)}
            className="w-28 rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-2 font-mono text-[12.5px]"
          />
        </label>
        <button
          type="button"
          onClick={() => void run()}
          disabled={loading || !team}
          className="inline-flex h-[40px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#0E7490] to-[#0891B2] px-5 text-[13px] font-semibold text-white disabled:opacity-50 dark:from-[#D97706] dark:to-[#22D3EE] dark:text-[#0A0F1E]"
        >
          <Users className="h-4 w-4" />
          {loading ? "Analyzing..." : "Analyze Playing XI"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#E11D48]/35 bg-[#E11D48]/10 px-4 py-3 text-sm text-[#BE123C] dark:text-[#FB7185]">
          <AlertTriangle className="mr-2 inline h-4 w-4" />
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="glass rounded-2xl p-5 lg:col-span-2">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[18px] font-bold">
                    {result.team} ({result.genderScope === "male" ? "Men's" : result.genderScope === "female" ? "Women's" : "All"}) — {view === "suggested" ? "Suggested XI" : "Alternative XI"} ({result.format})
                  </h3>
                  <p className="text-[11px] text-[var(--text-faint)]">
                    Historical evidence reference only — NOT official/current squad ({result.squadCount} indexed players · {result.periodLabel})
                  </p>
                </div>
                <div className="inline-flex rounded-lg border border-[var(--card-border)] bg-[var(--bg)] p-0.5 font-mono text-[11px]">
                  {(["suggested", "alternative"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setView(m)}
                      className={`rounded-md px-3 py-1 font-semibold capitalize ${
                        view === m ? "bg-[#0E7490]/16 text-[#0E7490] dark:text-[#22D3EE]" : "text-[var(--text-muted)]"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12px]">
                  <thead>
                    <tr className="border-b border-[var(--card-border)] font-mono text-[9.5px] uppercase text-[var(--text-faint)]">
                      <th className="py-1.5 pr-2">#</th>
                      <th className="py-1.5 px-2">Player</th>
                      <th className="py-1.5 px-2">Inferred Role</th>
                      <th className="py-1.5 px-2">Style</th>
                      <th className="py-1.5 px-2 text-right">Runs / SR</th>
                      <th className="py-1.5 px-2 text-right">Wkts / Econ</th>
                      <th className="py-1.5 pl-2 text-right">Conf</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeXI.map((p, idx) => (
                      <tr key={p.player} className="border-b border-[var(--card-border)]/40">
                        <td className="py-1.5 pr-2 font-mono text-[var(--text-faint)]">{idx + 1}</td>
                        <td className="py-1.5 px-2 font-medium text-[var(--text)]">{p.player}</td>
                        <td className="py-1.5 px-2 font-mono text-[10.5px] capitalize text-[var(--text-muted)]">
                          {p.primaryRole.replace(/-/g, " ")}
                        </td>
                        <td className="py-1.5 px-2 font-mono text-[10.5px] capitalize text-[var(--text-faint)]">
                          {p.bowlingStyle}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                          {p.batInnings > 0 ? `${p.runs} / ${p.batSr ?? "—"}` : "—"}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                          {p.bowlSpells > 0 ? `${p.bowlWickets} / ${p.bowlEcon ?? "—"}` : "—"}
                        </td>
                        <td className="py-1.5 pl-2 text-right">
                          <ConfidenceIndicator level={p.confidence} compact />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="glass space-y-4 rounded-2xl p-5">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-wider text-[#0E7490] dark:text-[#22D3EE]">
                  Heuristic Balance Score
                </div>
                <div className="mt-1 font-display text-[32px] font-bold tabular-nums">
                  {result.scores.balanceScore}<span className="text-[16px] text-[var(--text-faint)]">/100</span>
                </div>
                <p className="mt-1 text-[10.5px] text-[var(--text-faint)]">{result.scoreMethodology}</p>
              </div>
              <ScoreBars
                items={[
                  { label: "Batting Depth", value: result.scores.battingDepthScore },
                  { label: "Top Order", value: result.scores.topOrderScore },
                  { label: "Middle Order", value: result.scores.middleOrderScore, accent: "gold" },
                  { label: "Finishing", value: result.scores.finishingScore, accent: "rose" },
                  { label: "Bowling Coverage", value: result.scores.bowlingCoverageScore },
                ]}
              />
              <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-3 font-mono text-[10.5px] text-[var(--text-muted)]">
                Pace: {result.scores.paceCount} · Spin: {result.scores.spinCount} · Unknown: {result.scores.unknownStyleCount} · AR: {result.scores.allRounderCount}
                <div className="mt-1 text-[10px] text-[var(--text-faint)]">
                  Handedness: Unavailable · Wicketkeeper: Unknown
                </div>
              </div>
            </div>
          </div>

          {result.dataScope?.isTruncated && (
            <div className="rounded-xl border border-[#D97706]/35 bg-[#D97706]/10 px-4 py-2.5 text-[11.5px] text-[#92400E] dark:text-[#FDE68A]">
              <AlertTriangle className="mr-1.5 inline h-3.5 w-3.5" />
              <strong>Era Cap Applied:</strong> Loaded newest {result.dataScope.matchesLoaded}/{result.dataScope.totalMatchingMatches} matching {result.genderScope} {result.format} matches ({result.dataScope.dateFrom || "—"} → {result.dataScope.dateTo || "—"}). Filter Year From/To for earlier seasons.
            </div>
          )}

          <div className="glass rounded-2xl p-4 text-[11.5px] text-[var(--text-muted)]">
            <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B45309] dark:text-[#FBBF24]">
              Role-Gap Warnings &amp; Data Scope
            </div>
            <ul className="space-y-1">
              {result.roleGapWarnings.map((w, i) => (
                <li key={i}>⚠ {w}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
