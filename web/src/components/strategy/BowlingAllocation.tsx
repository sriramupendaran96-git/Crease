"use client";

import { useState } from "react";
import type { BowlingAllocationResult, StratFormat } from "@/lib/cricketStrategy/types";
import { ConfidenceIndicator } from "./ConfidenceIndicator";
import { OverTimelineGrid } from "./StrategyCharts";
import { AlertTriangle, ShieldAlert, Target } from "lucide-react";

export function BowlingAllocation({
  format,
  bowlerCandidates,
}: {
  format: StratFormat;
  bowlerCandidates: string[];
}) {
  const [selected, setSelected] = useState<string[]>(bowlerCandidates.slice(0, 6));
  const [oversLimit, setOversLimit] = useState(format === "ODI" ? "50" : format === "TEST" ? "90" : "20");
  const [result, setResult] = useState<BowlingAllocationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (name: string) => {
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : prev.length < 11 ? [...prev, name] : prev
    );
  };

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/cricket-strategy/bowling-allocation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format,
          bowlers: selected,
          oversLimit: Number(oversLimit) || (format === "ODI" ? 50 : 20),
        }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) setError(json.error || "Unable to allocate overs.");
      else setResult(json as BowlingAllocationResult);
    } catch {
      setError("Network error while optimizing bowling allocation.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="glass space-y-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            {format !== "TEST" && (
              <label className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
                Innings Overs (for reduced-overs quota)
                <input
                  type="number"
                  min={5}
                  max={format === "ODI" ? 50 : 20}
                  value={oversLimit}
                  onChange={(e) => setOversLimit(e.target.value)}
                  className="w-28 rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-2 font-mono text-[12.5px]"
                />
              </label>
            )}
            <div className="font-mono text-[10.5px] text-[var(--text-muted)]">
              Selected: {selected.length} bowler(s)
              {format === "TEST" ? " · No LOI quotas in TEST" : ""}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void run()}
            disabled={loading || selected.length < 2}
            className="inline-flex h-[40px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#0E7490] to-[#0891B2] px-5 text-[12.5px] font-semibold text-white disabled:opacity-50 dark:from-[#D97706] dark:to-[#22D3EE] dark:text-[#0A0F1E]"
          >
            <Target className="h-4 w-4" />
            {loading ? "Allocating..." : format === "TEST" ? "Analyze Bowling Units" : "Generate Over Plan"}
          </button>
        </div>

        <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
          {bowlerCandidates.slice(0, 24).map((b) => {
            const active = selected.includes(b);
            return (
              <button
                key={b}
                type="button"
                onClick={() => toggle(b)}
                className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                  active
                    ? "border-[#D97706] bg-[#D97706]/15 font-semibold text-[#B45309] dark:border-[#FBBF24] dark:text-[#FBBF24]"
                    : "border-[var(--card-border)] bg-[var(--bg)] text-[var(--text-muted)]"
                }`}
              >
                {b}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#E11D48]/35 bg-[#E11D48]/10 px-4 py-3 text-sm text-[#BE123C] dark:text-[#FB7185]">
          <AlertTriangle className="mr-2 inline h-4 w-4" />
          {error}
        </div>
      )}

      {result && (
        <div className="glass space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[18px] font-bold">
                {result.format === "TEST"
                  ? "TEST Multi-Innings Bowling Profile (No LOI Quota)"
                  : `${result.oversLimit}-Over ${result.format} Bowling Allocation`}
              </h3>
              {result.isLimitedOversQuota && (
                <p className="font-mono text-[11px] text-[var(--text-muted)]">
                  {result.highQuotaBowlerLimit && result.highQuotaBowlerLimit > 0
                    ? `ICC Reduced-Overs: max ${result.highQuotaBowlerLimit} bowler(s) × ${result.maxOversPerBowler} ov, rest × ${result.baseOversPerBowler} ov`
                    : `Max ${result.maxOversPerBowler} ov/bowler`}{" "}
                  · Zero consecutive overs · Pace {result.paceOvers} ov / Spin {result.spinOvers} ov / Unknown {result.unknownStyleOvers} ov
                </p>
              )}
            </div>
            <span
              className={`rounded-full border px-2.5 py-1 font-mono text-[10.5px] font-semibold ${
                result.ruleValid && !result.infeasible
                  ? "border-[#0E7490]/40 bg-[#0E7490]/12 text-[#0E7490] dark:text-[#22D3EE]"
                  : "border-[#E11D48]/40 bg-[#E11D48]/10 text-[#BE123C] dark:text-[#FB7185]"
              }`}
            >
              {result.infeasible
                ? "Infeasible Constraints"
                : result.ruleValid
                ? "Cricket Rules Valid"
                : "Quota Issue"}
            </span>
          </div>

          {result.infeasible && result.ruleViolations.length > 0 && (
            <div className="rounded-xl border border-[#E11D48]/40 bg-[#E11D48]/10 px-4 py-3 text-[12px] text-[#BE123C] dark:text-[#FB7185]">
              <AlertTriangle className="mr-1.5 inline h-4 w-4" />
              <strong>Schedule Infeasible:</strong> {result.ruleViolations.join(" ")}
            </div>
          )}

          {result.allocation.length > 0 && <OverTimelineGrid allocation={result.allocation} />}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead>
                <tr className="border-b border-[var(--card-border)] font-mono text-[9.5px] uppercase text-[var(--text-faint)]">
                  <th className="py-1.5 pr-2">Bowler</th>
                  <th className="py-1.5 px-2">Style</th>
                  {result.isLimitedOversQuota && <th className="py-1.5 px-2 text-right">Alloc</th>}
                  <th className="py-1.5 px-2 text-right">Overall Econ</th>
                  <th className="py-1.5 px-2 text-right">{result.format === "TEST" ? "New Ball (1–30)" : "PP Econ"}</th>
                  <th className="py-1.5 px-2 text-right">{result.format === "TEST" ? "Mid (31–80)" : "Mid Econ"}</th>
                  <th className="py-1.5 px-2 text-right">{result.format === "TEST" ? "Old Ball (81+)" : "Death Econ"}</th>
                  <th className="py-1.5 pl-2 text-right">Conf</th>
                </tr>
              </thead>
              <tbody>
                {result.bowlerSummaries.map((b) => (
                  <tr key={b.bowler} className="border-b border-[var(--card-border)]/40">
                    <td className="py-1.5 pr-2 font-medium text-[var(--text)]">{b.bowler}</td>
                    <td className="py-1.5 px-2 font-mono text-[10.5px] capitalize text-[var(--text-faint)]">{b.style}</td>
                    {result.isLimitedOversQuota && (
                      <td className="py-1.5 px-2 text-right font-mono font-bold text-[#0E7490] dark:text-[#22D3EE]">
                        {b.allocatedOvers}/{b.maxQuota}
                      </td>
                    )}
                    <td className="py-1.5 px-2 text-right font-mono">{b.overall.economy ?? "—"}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{b.powerplay.economy ?? "—"}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{b.middle.economy ?? "—"}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{b.death.economy ?? "—"}</td>
                    <td className="py-1.5 pl-2 text-right">
                      <ConfidenceIndicator level={b.confidence} compact />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {result.vulnerableOvers.length > 0 && (
            <div className="rounded-xl border border-[#D97706]/35 bg-[#D97706]/10 p-3 text-[11.5px] text-[#92400E] dark:text-[#FDE68A]">
              <ShieldAlert className="mr-1.5 inline h-4 w-4" />
              <strong>Potentially Vulnerable Overs:</strong>{" "}
              {result.vulnerableOvers.slice(0, 6).map((v) => `Ov ${v.overNumber} (${v.bowler})`).join(", ")}
            </div>
          )}

          <div className="text-[11px] text-[var(--text-faint)]">{result.dataLimitations.join(" · ")}</div>
        </div>
      )}
    </div>
  );
}
