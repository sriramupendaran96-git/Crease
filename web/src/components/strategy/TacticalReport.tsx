"use client";

import { useState } from "react";
import type { EvidenceRecommendation, GenderScope, StratFormat, TacticalReportResult } from "@/lib/cricketStrategy/types";
import { useTelemetry } from "@/components/TelemetryProvider";
import { ConfidenceIndicator } from "./ConfidenceIndicator";
import { AlertTriangle, FileText, Sparkles } from "lucide-react";

const KIND_LABEL: Record<EvidenceRecommendation["kind"], string> = {
  historical_evidence: "Historical Evidence",
  tactical_recommendation: "Tactical Recommendation",
  scenario_simulation: "Scenario Simulation",
};

function RecList({
  title,
  items,
  emptyMessage,
}: {
  title: string;
  items: EvidenceRecommendation[];
  emptyMessage: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-4">
      <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-faint)]">
        {title}
      </div>
      {items.length === 0 ? (
        <p className="text-[12px] text-[var(--text-muted)]">{emptyMessage}</p>
      ) : (
        <div className="space-y-2.5">
          {items.map((r) => (
            <div key={r.id} className="space-y-0.5 text-[12px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-[var(--text)]">{r.recommendation}</strong>
                <ConfidenceIndicator level={r.confidence} score={r.confidenceScore} compact />
              </div>
              <div className="text-[var(--text-muted)]">{r.evidence}</div>
              <div className="font-mono text-[10px] text-[var(--text-faint)]">
                Sample: {r.sampleSize} · Format: {r.format} ·{" "}
                <span className="text-[#0E7490] dark:text-[#22D3EE]">{KIND_LABEL[r.kind]}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function TacticalReport({
  team,
  opposition,
  format,
  genderScope,
  venue,
}: {
  team: string;
  opposition: string;
  format: StratFormat;
  genderScope: GenderScope;
  venue: string;
}) {
  const { openAiWithPrompt } = useTelemetry();
  const [result, setResult] = useState<TacticalReportResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/cricket-strategy/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          team,
          opposition: opposition || null,
          format,
          gender: genderScope,
          venue: venue || null,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || json.error) setError(json.error || "Unable to build tactical report.");
      else setResult(json as TacticalReportResult);
    } catch {
      setError("Network error while generating report.");
    } finally {
      setLoading(false);
    }
  };

  const genderLabel = genderScope === "male" ? "Men's" : genderScope === "female" ? "Women's" : "All";

  return (
    <div className="space-y-4">
      <div className="glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="text-[13px] text-[var(--text-muted)]">
          Consolidated evidence-backed report for <strong className="text-[var(--text)]">{team}</strong> ({genderLabel} · {format})
          {opposition ? ` vs ${opposition}` : ""}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openAiWithPrompt(`Summarize tactical strengths, weaknesses, and death-over strategy for ${team} (${genderLabel}) in ${format}${opposition ? ` against ${opposition}` : ""}.`)}
            className="inline-flex h-[38px] items-center gap-1.5 rounded-xl border border-[#0E7490]/40 bg-[#0E7490]/10 px-4 text-[12px] font-semibold text-[#0E7490] dark:border-cyan-400/40 dark:text-[#22D3EE]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Ask Crease AI
          </button>
          <button
            type="button"
            onClick={() => void run()}
            disabled={loading || !team}
            className="inline-flex h-[38px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#0E7490] to-[#0891B2] px-5 text-[12.5px] font-semibold text-white disabled:opacity-50 dark:from-[#D97706] dark:to-[#22D3EE] dark:text-[#0A0F1E]"
          >
            <FileText className="h-4 w-4" />
            {loading ? "Compiling..." : "Generate Report"}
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[20px] font-bold">
                {result.team} ({result.genderScope === "male" ? "Men's" : result.genderScope === "female" ? "Women's" : "All"}) Tactical Strategy Brief ({result.format})
              </h3>
              <p className="text-[11.5px] text-[var(--text-faint)]">{result.dataCoverageSummary}</p>
            </div>
            <ConfidenceIndicator level={result.overallConfidence} />
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <RecList
              title="Team Strengths (Historical Evidence)"
              items={result.strengths}
              emptyMessage="No standout composition strengths met threshold in this scope."
            />
            <RecList
              title="Team Weaknesses (Historical Evidence)"
              items={result.weaknesses}
              emptyMessage="No major composition weaknesses flagged"
            />
            <RecList
              title="Batting Strategy (Tactical Recommendation)"
              items={result.battingStrategy}
              emptyMessage="Insufficient historical evidence for batting-order recommendations."
            />
            <RecList
              title="Bowling Strategy (Tactical Recommendation)"
              items={result.bowlingStrategy}
              emptyMessage="Insufficient historical evidence for bowling-allocation recommendations."
            />
          </div>

          <RecList
            title="Notable Verified Matchup Insights (Historical Evidence · Global Format Scope)"
            items={result.matchupInsights}
            emptyMessage="No high-sample direct matchups found for the selected XI in this format."
          />

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-4 text-[12px]">
              <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase text-[var(--text-faint)]">
                Evidence-Based XI Reference
              </div>
              {result.playingXISummary.length === 0 ? (
                <p className="text-[var(--text-muted)]">No eligible indexed players in this gender/format scope.</p>
              ) : (
                <ul className="space-y-0.5 text-[var(--text-muted)]">
                  {result.playingXISummary.map((line, i) => <li key={i}>{line}</li>)}
                </ul>
              )}
            </div>
            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 p-4 text-[12px]">
              <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase text-[#B45309] dark:text-[#FBBF24]">
                Vulnerabilities &amp; Alternatives
              </div>
              <ul className="space-y-1 text-[var(--text-muted)]">
                {result.vulnerabilities.slice(0, 6).map((v, i) => <li key={i}>⚠ {v}</li>)}
                {result.alternatives.map((a, i) => <li key={`alt-${i}`}>• {a}</li>)}
              </ul>
            </div>
          </div>

          <div className="text-[11px] text-[var(--text-faint)]">
            <strong>Limitations:</strong> {result.limitations.join(" · ")}
          </div>
        </div>
      )}
    </div>
  );
}
