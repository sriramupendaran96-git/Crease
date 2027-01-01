"use client";

import { useState } from "react";
import type { BattingOrderResult, GenderScope, StratFormat } from "@/lib/cricketStrategy/types";
import { ConfidenceIndicator } from "./ConfidenceIndicator";
import { AlertTriangle, ListOrdered } from "lucide-react";

export function BattingOrderOptimizer({
  team,
  format,
  genderScope,
  squad,
}: {
  team: string;
  format: StratFormat;
  genderScope: GenderScope;
  squad: string[];
}) {
  const [selected, setSelected] = useState<string[]>(squad.slice(0, 11));
  const [view, setView] = useState<"suggested" | "current" | "alternative">("suggested");
  const [result, setResult] = useState<BattingOrderResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const togglePlayer = (name: string) => {
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : prev.length < 11 ? [...prev, name] : prev
    );
  };

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/cricket-strategy/batting-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ team, format, gender: genderScope, players: selected }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) setError(json.error || "Unable to optimize batting order.");
      else setResult(json as BattingOrderResult);
    } catch {
      setError("Network error while optimizing batting order.");
    } finally {
      setLoading(false);
    }
  };

  const rows = result
    ? view === "current"
      ? result.currentOrder
      : view === "alternative"
      ? result.alternativeOrder
      : result.suggestedOrder
    : [];

  return (
    <div className="space-y-4">
      <div className="glass space-y-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-faint)]">
            Select up to 11 players ({selected.length}/11)
          </div>
          <button
            type="button"
            onClick={() => void run()}
            disabled={loading || selected.length < 2}
            className="inline-flex h-[38px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#0E7490] to-[#0891B2] px-5 text-[12.5px] font-semibold text-white disabled:opacity-50 dark:from-[#D97706] dark:to-[#22D3EE] dark:text-[#0A0F1E]"
          >
            <ListOrdered className="h-4 w-4" />
            {loading ? "Optimizing..." : "Optimize Batting Order"}
          </button>
        </div>
        <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
          {squad.slice(0, 28).map((p) => {
            const active = selected.includes(p);
            return (
              <button
                key={p}
                type="button"
                onClick={() => togglePlayer(p)}
                className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                  active
                    ? "border-[#0E7490] bg-[#0E7490]/14 font-semibold text-[#0E7490] dark:border-[#22D3EE] dark:text-[#22D3EE]"
                    : "border-[var(--card-border)] bg-[var(--bg)] text-[var(--text-muted)]"
                }`}
              >
                {p}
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
                {result.format} ({result.genderScope === "male" ? "Men's" : result.genderScope === "female" ? "Women's" : "All"}) Batting Order — {view.charAt(0).toUpperCase() + view.slice(1)}
              </h3>
              <p className="text-[10.5px] text-[var(--text-faint)]">
                Entry-point proxy (wickets at entry), not verified batting-card positions · Super Overs excluded
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-[var(--card-border)] bg-[var(--bg)] p-0.5 font-mono text-[11px]">
              {(["current", "suggested", "alternative"] as const).map((m) => (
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
                  <th className="py-1.5 pr-2">Pos</th>
                  <th className="py-1.5 px-2">Batter</th>
                  <th className="py-1.5 px-2">Slot Group</th>
                  <th className="py-1.5 px-2 text-right">Slot Inns</th>
                  <th className="py-1.5 px-2 text-right">Avg / SR</th>
                  <th className="py-1.5 px-2 text-right">PP / Mid / Dth SR</th>
                  <th className="py-1.5 px-2 text-right">vs Pace / Spin</th>
                  <th className="py-1.5 pl-2 text-right">Conf</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={`${e.position}-${e.player}`} className="border-b border-[var(--card-border)]/40">
                    <td className="py-1.5 pr-2 font-mono text-[var(--text-faint)]">#{e.position}</td>
                    <td className="py-1.5 px-2 font-medium text-[var(--text)]">
                      {e.player}
                      {e.metrics.isFallback && (
                        <span className="ml-1.5 rounded bg-amber-500/15 px-1 py-0.5 font-mono text-[9px] text-amber-600 dark:text-amber-300">
                          fallback
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 px-2 font-mono text-[10.5px] capitalize text-[var(--text-muted)]">{e.slotGroup}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{e.metrics.innings}</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                      {e.metrics.average ?? "—"} / {e.metrics.strikeRate ?? "—"}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums text-[var(--text-muted)]">
                      {e.ppSr ?? "—"} / {e.midSr ?? "—"} / {e.deathSr ?? "—"}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums text-[var(--text-muted)]">
                      {e.vsPaceSr ?? "—"} / {e.vsSpinSr ?? "—"}
                    </td>
                    <td className="py-1.5 pl-2 text-right">
                      <ConfidenceIndicator level={e.confidence} compact />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-1 text-[11.5px] text-[var(--text-muted)]">
            {result.expectedAdvantages.map((a, i) => <div key={i}>• {a}</div>)}
            {result.sampleWarnings.map((w, i) => <div key={`w-${i}`} className="text-[#B45309] dark:text-[#FBBF24]">⚠ {w}</div>)}
          </div>
        </div>
      )}
    </div>
  );
}
