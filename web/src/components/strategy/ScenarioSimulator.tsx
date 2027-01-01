"use client";

import { useState } from "react";
import type { GenderScope, ScenarioResult, ScenarioType, StratFormat } from "@/lib/cricketStrategy/types";
import { ConfidenceIndicator } from "./ConfidenceIndicator";
import { AlertTriangle, FlaskConical } from "lucide-react";

const SCENARIO_PRESETS: Array<{ id: ScenarioType; label: string; score: string; wkts: string; overs: string; target?: string }> = [
  { id: "death_bowling", label: "Death-Over Bowling", score: "145", wkts: "4", overs: "15" },
  { id: "batting_accel", label: "Batting Acceleration", score: "95", wkts: "2", overs: "12" },
  { id: "spin_opposition", label: "Spin-Heavy Opposition", score: "68", wkts: "1", overs: "8" },
  { id: "defend_target", label: "Defending a Target", score: "110", wkts: "3", overs: "13", target: "180" },
];

export function ScenarioSimulator({
  team,
  opposition,
  format,
  genderScope,
  squad,
}: {
  team: string;
  opposition: string;
  format: StratFormat;
  genderScope: GenderScope;
  squad: string[];
}) {
  const [scenarioType, setScenarioType] = useState<ScenarioType>("death_bowling");
  const [currentScore, setCurrentScore] = useState("145");
  const [wicketsLost, setWicketsLost] = useState("4");
  const [oversCompleted, setOversCompleted] = useState(format === "ODI" ? "38" : format === "TEST" ? "65" : "15");
  const [target, setTarget] = useState("180");
  const [result, setResult] = useState<ScenarioResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectPreset = (p: (typeof SCENARIO_PRESETS)[number]) => {
    setScenarioType(p.id);
    if (format === "T20") {
      setCurrentScore(p.score);
      setWicketsLost(p.wkts);
      setOversCompleted(p.overs);
      if (p.target) setTarget(p.target);
    }
  };

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/cricket-strategy/scenario", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenarioType,
          format,
          gender: genderScope,
          team,
          opposition: opposition || "Australia",
          currentScore: Number(currentScore),
          wicketsLost: Number(wicketsLost),
          oversCompleted: Number(oversCompleted),
          target: scenarioType === "defend_target" ? Number(target) : null,
          selectedPlayers: squad.slice(0, 8),
        }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) setError(json.error || "Scenario simulation failed.");
      else setResult(json as ScenarioResult);
    } catch {
      setError("Network error while simulating scenario.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="glass space-y-3 rounded-2xl p-4">
        <div className="flex flex-wrap gap-1.5">
          {SCENARIO_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => selectPreset(p)}
              className={`rounded-full border px-3 py-1.5 font-mono text-[11px] font-semibold transition ${
                scenarioType === p.id
                  ? "border-[#0E7490] bg-[#0E7490]/14 text-[#0E7490] dark:border-[#22D3EE] dark:text-[#22D3EE]"
                  : "border-[var(--card-border)] bg-[var(--bg)] text-[var(--text-muted)]"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-5">
          <label className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
            Score
            <input type="number" min={0} max={900} value={currentScore} onChange={(e) => setCurrentScore(e.target.value)} className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-2 font-mono text-[12.5px]" />
          </label>
          <label className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
            Wickets (0–9)
            <input type="number" min={0} max={9} value={wicketsLost} onChange={(e) => setWicketsLost(e.target.value)} className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-2 font-mono text-[12.5px]" />
          </label>
          <label className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
            Overs Done
            <input type="number" step="0.1" min={0} max={format === "TEST" ? 89.5 : format === "ODI" ? 49.5 : 19.5} value={oversCompleted} onChange={(e) => setOversCompleted(e.target.value)} className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-2 font-mono text-[12.5px]" />
          </label>
          {scenarioType === "defend_target" ? (
            <label className="flex flex-col gap-1 font-mono text-[10px] uppercase text-[var(--text-faint)]">
              Target
              <input type="number" min={1} max={900} value={target} onChange={(e) => setTarget(e.target.value)} className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-2.5 py-2 font-mono text-[12.5px]" />
            </label>
          ) : (
            <div />
          )}
          <button
            type="button"
            onClick={() => void run()}
            disabled={loading}
            className="col-span-2 inline-flex h-[40px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0E7490] to-[#0891B2] px-4 text-[12.5px] font-semibold text-white disabled:opacity-50 sm:col-span-1 dark:from-[#D97706] dark:to-[#22D3EE] dark:text-[#0A0F1E]"
          >
            <FlaskConical className="h-4 w-4" />
            {loading ? "Running..." : "Simulate"}
          </button>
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
          <div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#0E7490] dark:text-[#22D3EE]">
              Scenario Simulation · Same Measurement Basis ({result.currentScore}/{result.wicketsLost} · {result.remainingOvers} ov left)
            </div>
            <h3 className="text-[19px] font-bold">{result.title}</h3>
            <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">{result.rationale}</p>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {result.options.map((o) => {
              const isPref = o.label === result.preferredOption;
              return (
                <div
                  key={o.label}
                  className={`rounded-xl border p-4 ${
                    isPref
                      ? "border-[#0E7490]/50 bg-[#0E7490]/10 dark:border-cyan-400/45"
                      : "border-[var(--card-border)] bg-[var(--bg)]/45"
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-[var(--text)]">{o.label}</span>
                    <ConfidenceIndicator level={o.confidence} compact />
                  </div>
                  <p className="text-[11.5px] text-[var(--text-muted)]">{o.description}</p>
                  <div className="mt-2.5 space-y-0.5 font-mono text-[11px]">
                    <div className="text-[var(--text-faint)]">Current Score: {o.currentScore} ({o.remainingOvers} ov left)</div>
                    <div>Historical Remaining Runs: <strong>{o.historicalRemainingRuns ?? "—"}</strong></div>
                    <div>Simulated Remaining Runs: <strong>{o.simulatedRemainingRuns ?? "—"}</strong></div>
                    <div className="border-t border-[var(--card-border)]/50 pt-1">
                      Historical Projected Final Total: <strong>{o.historicalProjectedFinalTotal ?? "—"}</strong>
                    </div>
                    <div>
                      Simulated Projected Final Total: <strong className="text-[#0E7490] dark:text-[#22D3EE]">{o.simulatedProjectedFinalTotal ?? "—"}</strong>
                    </div>
                    {o.rangeP25P75 && <div>IQR Final (P25–P75): {o.rangeP25P75[0]}–{o.rangeP25P75[1]}</div>}
                    {o.rangeP10P90 && <div>Wide Final (P10–P90): {o.rangeP10P90[0]}–{o.rangeP10P90[1]}</div>}
                    {o.winOrHoldProb !== null && (
                      <div>Hold / Defend Prob: <strong className="text-[#0E7490] dark:text-[#22D3EE]">{o.winOrHoldProb}%</strong></div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="space-y-1 text-[11px] text-[var(--text-faint)]">
            <div><strong>Historical Evidence:</strong> {result.historicalEvidence.join(" · ")}</div>
            <div><strong>Assumptions:</strong> {result.assumptions.join(" · ")}</div>
            <div><strong>Limitations:</strong> {result.limitations.join(" · ")}</div>
          </div>
        </div>
      )}
    </div>
  );
}
