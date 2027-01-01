"use client";

import { useCallback, useEffect, useState } from "react";
import { AppNavbar } from "@/components/AppNavbar";
import type { PredFormat, ValidationReport } from "@/lib/cricketPrediction/types";
import { MatchPrediction } from "./MatchPrediction";
import { ScorePrediction } from "./ScorePrediction";
import { ChasePrediction } from "./ChasePrediction";
import { PlayerProjection } from "./PlayerProjection";
import { MatchSimulator } from "./MatchSimulator";
import { ValidationPanel } from "./ValidationPanel";
import {
  AlertTriangle,
  BarChart3,
  Play,
  Sparkles,
  Target,
  UserCheck,
} from "lucide-react";

type PredTab = "match" | "score" | "chase" | "player" | "simulate";

interface MetaPayload {
  format: PredFormat;
  modelVersion?: string;
  cacheStatus?: "hit" | "miss";
  metaMs?: number;
  coverage: {
    totalMatches: number;
    uniqueTeams: number;
    uniqueVenues: number;
    dateFrom: string | null;
    dateTo: string | null;
  };
  teams: Array<{ name: string; matches: number }>;
  venues: Array<{ name: string; matches: number }>;
  players: string[];
  validation: ValidationReport | null;
}

const TABS: Array<{ id: PredTab; label: string; icon: typeof Sparkles }> = [
  { id: "match", label: "Match Prediction", icon: Sparkles },
  { id: "score", label: "Score Prediction", icon: BarChart3 },
  { id: "chase", label: "Chase Intelligence", icon: Target },
  { id: "player", label: "Player Projections", icon: UserCheck },
  { id: "simulate", label: "Match Simulation", icon: Play },
];

export function PredictionHub() {
  const [format, setFormat] = useState<PredFormat>("T20");
  const [activeTab, setActiveTab] = useState<PredTab>("match");
  const [teamA, setTeamA] = useState("");
  const [teamB, setTeamB] = useState("");
  const [venue, setVenue] = useState("");
  const [meta, setMeta] = useState<MetaPayload | null>(null);
  const [validation, setValidation] = useState<ValidationReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [valLoading, setValLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMeta = useCallback(async (fmt: PredFormat) => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch(`/api/cricket-predictions/meta?format=${fmt}`);
      const json = (await resp.json()) as MetaPayload & { error?: string };
      if (!resp.ok || json.error) {
        setError(json.error || "Unable to load prediction metadata.");
        return;
      }
      setMeta(json);
      const tNames = json.teams.map((t) => t.name);
      setTeamA(tNames[0] || "");
      setTeamB(tNames[1] || "");
      setVenue("");
      if (json.validation) {
        setValidation(json.validation);
      } else {
        setValidation(null);
        setValLoading(true);
        try {
          const vResp = await fetch(`/api/cricket-predictions/validation?format=${fmt}`);
          if (vResp.ok) {
            const vJson = (await vResp.json()) as { validation?: ValidationReport };
            if (vJson.validation) setValidation(vJson.validation);
          }
        } finally {
          setValLoading(false);
        }
      }
    } catch {
      setError("Network error while loading prediction metadata.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMeta(format);
  }, [format, loadMeta]);

  const teamNames = meta?.teams.map((t) => t.name) || [];

  return (
    <div className="min-h-screen pb-20">
      <AppNavbar onRefresh={() => void loadMeta(format)} isRefreshing={loading} />

      <main className="mx-auto max-w-[1440px] space-y-5 px-4 pt-6 sm:px-6 lg:px-8">
        <section className="glass rounded-2xl p-5 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#0E7490] dark:text-[#22D3EE]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Module 07 · Crease Predict</span>
              </div>
              <h1 className="mt-1 text-[26px] font-bold tracking-[-0.02em] text-[var(--text)] sm:text-[32px]">
                Cricket Prediction &amp; Simulation Centre
              </h1>
              <p className="mt-1 max-w-2xl text-[13.5px] text-[var(--text-muted)]">
                Format-isolated Elo ratings, calibrated probabilities, and hierarchical Monte Carlo simulations grounded strictly in verified historical match records.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(["T20", "ODI", "TEST"] as PredFormat[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFormat(f)}
                  className={`rounded-xl border px-3.5 py-2 font-mono text-[12px] font-semibold transition ${
                    format === f
                      ? "key-pill-active border-[#0E7490] bg-[#0E7490]/14 text-[#0E7490] dark:border-[#22D3EE] dark:text-[#22D3EE]"
                      : "border-[var(--card-border)] bg-[var(--card)] text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E11D48]/35 bg-[#E11D48]/10 px-4 py-3 text-sm text-[#BE123C] dark:text-[#FB7185]">
              <span>
                <AlertTriangle className="mr-2 inline h-4 w-4" />
                {error}
              </span>
              <button
                type="button"
                onClick={() => void loadMeta(format)}
                className="rounded-lg border border-current px-2.5 py-1 font-mono text-[11px] font-semibold"
              >
                Retry
              </button>
            </div>
          )}

          <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[var(--card-border)]/70 pt-4 sm:grid-cols-3 lg:grid-cols-4">
            <label className="flex flex-col gap-1 font-mono text-[10px] uppercase tracking-wider text-[var(--text-faint)]">
              Team A / Batting
              <select
                value={teamA}
                onChange={(e) => setTeamA(e.target.value)}
                disabled={loading || teamNames.length === 0}
                className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 font-sans text-[12.5px] text-[var(--text)] disabled:opacity-60"
              >
                {teamNames.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10px] uppercase tracking-wider text-[var(--text-faint)]">
              Team B / Bowling
              <select
                value={teamB}
                onChange={(e) => setTeamB(e.target.value)}
                disabled={loading || teamNames.length === 0}
                className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 font-sans text-[12.5px] text-[var(--text)] disabled:opacity-60"
              >
                {teamNames.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10px] uppercase tracking-wider text-[var(--text-faint)]">
              Venue (Optional)
              <select
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                disabled={loading}
                className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 font-sans text-[12.5px] text-[var(--text)] disabled:opacity-60"
              >
                <option value="">Neutral / Format Baseline</option>
                {(meta?.venues || []).map((v) => <option key={v.name} value={v.name}>{v.name} ({v.matches}m)</option>)}
              </select>
            </label>
            <div className="flex flex-col justify-center rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 px-3 py-2 font-mono text-[10.5px] text-[var(--text-muted)]">
              <span>Coverage: {loading ? "Loading…" : `${meta?.coverage.totalMatches ?? 0} ${format} matches`}</span>
              <span className="text-[var(--text-faint)]">
                {meta?.coverage.dateFrom || "—"} → {meta?.coverage.dateTo || "—"}
                {meta?.metaMs !== undefined ? ` · ${meta.metaMs}ms (${meta.cacheStatus || "miss"})` : ""}
              </span>
            </div>
          </div>
        </section>

        <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-1 [scrollbar-width:none]">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-[12px] font-semibold transition ${
                  activeTab === t.id
                    ? "glow-active bg-[#0E7490]/14 text-[#0E7490] dark:text-[#22D3EE]"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {activeTab === "match" && (
          <MatchPrediction
            key={`match-${format}-${teamA}-${teamB}-${venue}`}
            format={format}
            teamA={teamA}
            teamB={teamB}
            venue={venue}
            teams={teamNames}
          />
        )}
        {activeTab === "score" && (
          <ScorePrediction
            key={`score-${format}-${teamA}-${teamB}-${venue}`}
            format={format}
            teamA={teamA}
            teamB={teamB}
            venue={venue}
          />
        )}
        {activeTab === "chase" && (
          <ChasePrediction
            key={`chase-${format}-${teamA}-${teamB}`}
            format={format}
            teamA={teamA}
            teamB={teamB}
          />
        )}
        {activeTab === "player" && (
          <PlayerProjection
            key={`player-${format}`}
            format={format}
            players={meta?.players || []}
            teams={teamNames}
          />
        )}
        {activeTab === "simulate" && (
          <MatchSimulator
            key={`sim-${format}-${teamA}-${teamB}-${venue}`}
            format={format}
            teamA={teamA}
            teamB={teamB}
            venue={venue}
          />
        )}

        <ValidationPanel validation={validation} loading={valLoading} />
      </main>
    </div>
  );
}
