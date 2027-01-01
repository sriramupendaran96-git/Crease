"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AppNavbar } from "@/components/AppNavbar";
import type { DataScopeMeta, GenderScope, StratFormat } from "@/lib/cricketStrategy/types";
import { TeamComposition } from "./TeamComposition";
import { BattingOrderOptimizer } from "./BattingOrderOptimizer";
import { BowlingAllocation } from "./BowlingAllocation";
import { MatchupAnalysis } from "./MatchupAnalysis";
import { ScenarioSimulator } from "./ScenarioSimulator";
import { TacticalReport } from "./TacticalReport";
import {
  AlertTriangle,
  Compass,
  FileText,
  FlaskConical,
  ListOrdered,
  Swords,
  Target,
  Users,
} from "lucide-react";

type StrategyTab = "composition" | "batting" | "bowling" | "matchup" | "scenario" | "report";

interface MetaResponse {
  format: StratFormat;
  metaMs: number;
  coverage: {
    totalMatches: number;
    uniqueTeams: number;
    uniqueVenues: number;
    dateFrom: string | null;
    dateTo: string | null;
    unknownGenderMatches?: number;
    unavailableFields: string[];
  };
  teams: Array<{ name: string; matches: number; availableGenders?: Array<"male" | "female"> }>;
  venues: Array<{ name: string; matches: number }>;
  selectedTeam: string;
  genderScope: GenderScope;
  availableGenders: Array<"male" | "female">;
  dataScope: DataScopeMeta | null;
  squad: Array<{ player: string; matches: number; batBalls: number; bowlBalls: number }>;
}

const TABS: Array<{ id: StrategyTab; label: string; icon: typeof Users }> = [
  { id: "composition", label: "Playing XI", icon: Users },
  { id: "batting", label: "Batting Order", icon: ListOrdered },
  { id: "bowling", label: "Bowling Plan", icon: Target },
  { id: "matchup", label: "Matchups", icon: Swords },
  { id: "scenario", label: "Scenario Sim", icon: FlaskConical },
  { id: "report", label: "Tactical Report", icon: FileText },
];

export function StrategyHub() {
  const [format, setFormat] = useState<StratFormat>("T20");
  const [activeTab, setActiveTab] = useState<StrategyTab>("composition");
  const [team, setTeam] = useState("");
  const [genderScope, setGenderScope] = useState<GenderScope>("male");
  const [opposition, setOpposition] = useState("");
  const [venue, setVenue] = useState("");
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [metaEpoch, setMetaEpoch] = useState(0);

  // Guard against out-of-order responses during rapid Men's <-> Women's / format switches
  const reqIdRef = useRef(0);

  const loadMeta = useCallback(
    async (fmt: StratFormat, preferredTeam?: string, preferredGender?: GenderScope | null) => {
      const reqId = ++reqIdRef.current;
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({ format: fmt });
        if (preferredTeam) qs.set("team", preferredTeam);
        if (preferredGender) qs.set("gender", preferredGender);
        const resp = await fetch(`/api/cricket-strategy/meta?${qs.toString()}`);
        const json = (await resp.json()) as MetaResponse & { error?: string };
        if (reqId !== reqIdRef.current) return; // Discard stale response!
        if (!resp.ok || json.error) {
          setError(json.error || "Unable to load strategy metadata.");
          return;
        }
        setMeta(json);
        setTeam(json.selectedTeam || json.teams[0]?.name || "");
        setGenderScope(json.genderScope || preferredGender || "all");
        setMetaEpoch((n) => n + 1);
      } catch {
        if (reqId !== reqIdRef.current) return;
        setError("Network error while loading strategy workspace.");
      } finally {
        if (reqId === reqIdRef.current) setLoading(false);
      }
    },
    []
  );

  // Initial mount fetch only — subsequent switches call loadMeta directly to preserve gender!
  const didInitRef = useRef(false);
  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    void loadMeta("T20", undefined, null);
  }, [loadMeta]);

  const handleFormatChange = (newFormat: StratFormat) => {
    if (newFormat === format) return;
    setFormat(newFormat);
    setOpposition("");
    setVenue("");
    // Preserve active genderScope (and current team when present) across format switches!
    void loadMeta(newFormat, team || undefined, genderScope);
  };

  const handleTeamChange = (newTeam: string) => {
    setTeam(newTeam);
    setOpposition("");
    // Preserve active genderScope when switching teams
    void loadMeta(format, newTeam, genderScope);
  };

  const handleGenderChange = (newGender: GenderScope) => {
    if (newGender === genderScope) return;
    setGenderScope(newGender);
    void loadMeta(format, team, newGender);
  };

  // CRITICAL: Only expose squad arrays belonging to the currently requested format+team+gender!
  // Prevents stale Men's players from leaking into Women's Batting Order / Bowling / Matchups
  // during async metadata reloads.
  const metaMatchesSelection =
    !loading &&
    meta !== null &&
    meta.format === format &&
    meta.genderScope === genderScope &&
    (team === "" || meta.selectedTeam === team);

  const teamNames = meta?.teams.map((t) => t.name) || [];
  const squadNames = metaMatchesSelection ? meta.squad.map((s) => s.player) : [];
  const availableGenders = meta?.availableGenders || [];
  const bowlerNames = metaMatchesSelection
    ? meta.squad
        .filter((s) => s.bowlBalls >= 24)
        .sort((a, b) => b.bowlBalls - a.bowlBalls)
        .map((s) => s.player)
    : [];
  const squadSig = `${metaEpoch}-${meta?.format || ""}-${meta?.selectedTeam || ""}-${meta?.genderScope || ""}-${squadNames.slice(0, 3).join("|")}`;

  const isMixed = availableGenders.length > 1;
  const noMatchesForGender = metaMatchesSelection && team !== "" && meta.squad.length === 0;

  return (
    <div className="min-h-screen pb-28">
      <AppNavbar onRefresh={() => void loadMeta(format, team, genderScope)} isRefreshing={loading} />

      <main className="mx-auto max-w-[1440px] space-y-5 px-4 pt-6 sm:px-6 lg:px-8">
        <section className="glass rounded-2xl p-5 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#0E7490] dark:text-[#22D3EE]">
                <Compass className="h-3.5 w-3.5" />
                <span>Module 08 · Crease Strategy</span>
              </div>
              <h1 className="mt-1 text-[26px] font-bold tracking-[-0.02em] text-[var(--text)] sm:text-[32px]">
                Team Strategy &amp; Tactical Intelligence
              </h1>
              <p className="mt-1 max-w-2xl text-[13.5px] text-[var(--text-muted)]">
                Gender-isolated playing XI composition, entry-slot batting order, ICC-compliant bowling plans, and same-basis scenario simulations.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Squad gender scope"
                className="inline-flex rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-0.5 font-mono text-[11.5px]"
              >
                {(
                  [
                    { id: "male" as const, label: "Men's" },
                    { id: "female" as const, label: "Women's" },
                  ]
                ).map((g) => {
                  const hasData = availableGenders.length === 0 || availableGenders.includes(g.id);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => handleGenderChange(g.id)}
                      aria-pressed={genderScope === g.id}
                      className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                        genderScope === g.id
                          ? "bg-[#D97706]/16 text-[#B45309] dark:bg-[#FBBF24]/18 dark:text-[#FBBF24]"
                          : hasData
                          ? "text-[var(--text-muted)] hover:text-[var(--text)]"
                          : "text-[var(--text-faint)] opacity-60 hover:opacity-100"
                      }`}
                    >
                      {g.label}
                    </button>
                  );
                })}
              </div>
              {(["T20", "ODI", "TEST"] as StratFormat[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => handleFormatChange(f)}
                  aria-pressed={format === f}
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
              <span><AlertTriangle className="mr-2 inline h-4 w-4" />{error}</span>
              <button
                type="button"
                onClick={() => void loadMeta(format, team, genderScope)}
                className="rounded-lg border border-current px-2.5 py-1 font-mono text-[11px] font-semibold"
              >
                Retry
              </button>
            </div>
          )}

          <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[var(--card-border)]/70 pt-4 sm:grid-cols-3 lg:grid-cols-4">
            <label className="flex flex-col gap-1 font-mono text-[10px] uppercase tracking-wider text-[var(--text-faint)]">
              Team
              <select
                value={team}
                onChange={(e) => handleTeamChange(e.target.value)}
                disabled={loading || teamNames.length === 0}
                className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 font-sans text-[12.5px] text-[var(--text)]"
              >
                {teamNames.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10px] uppercase tracking-wider text-[var(--text-faint)]">
              Opposition (Optional)
              <select
                value={opposition}
                onChange={(e) => setOpposition(e.target.value)}
                className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 font-sans text-[12.5px] text-[var(--text)]"
              >
                <option value="">All Oppositions</option>
                {teamNames.filter((t) => t !== team).map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10px] uppercase tracking-wider text-[var(--text-faint)]">
              Venue (Optional)
              <select
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                className="rounded-lg border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 font-sans text-[12.5px] text-[var(--text)]"
              >
                <option value="">All Venues</option>
                {(meta?.venues || []).map((v) => (
                  <option key={v.name} value={v.name}>{v.name} ({v.matches}m)</option>
                ))}
              </select>
            </label>
            <div className="flex flex-col justify-center rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/45 px-3 py-2 font-mono text-[10.5px] text-[var(--text-muted)]">
              <span>
                {loading
                  ? `Loading ${genderScope === "male" ? "Men's" : genderScope === "female" ? "Women's" : ""} ${format}…`
                  : `${genderScope === "male" ? "Men's" : genderScope === "female" ? "Women's" : "All"} · ${meta?.dataScope?.matchesLoaded ?? 0}/${meta?.dataScope?.totalMatchingMatches ?? 0}m · ${squadNames.length} squad`}
              </span>
              <span className="text-[var(--text-faint)]">
                {loading
                  ? "Refreshing isolated squad…"
                  : `${meta?.dataScope?.dateFrom || meta?.coverage.dateFrom || "—"} → ${meta?.dataScope?.dateTo || meta?.coverage.dateTo || "—"}${isMixed ? " · Mixed team isolated" : ""}`}
              </span>
            </div>
          </div>

          {!loading && metaMatchesSelection && meta.dataScope?.isTruncated && (
            <div className="mt-3 rounded-xl border border-[#D97706]/35 bg-[#D97706]/10 px-3.5 py-2 text-[11.5px] text-[#92400E] dark:text-[#FDE68A]">
              <AlertTriangle className="mr-1.5 inline h-3.5 w-3.5" />
              <strong>Historical Window Capped:</strong> Squad preview covers the newest{" "}
              {meta.dataScope.matchesLoaded} of {meta.dataScope.totalMatchingMatches} verified{" "}
              {genderScope === "male" ? "Men's" : genderScope === "female" ? "Women's" : ""} {format} matches
              ({meta.dataScope.dateFrom || "—"} → {meta.dataScope.dateTo || "—"}). Use Year From/To inside Playing XI for older eras.
            </div>
          )}

          {noMatchesForGender && (
            <div className="mt-3 rounded-xl border border-slate-500/30 bg-slate-500/10 px-3.5 py-2.5 text-[12px] text-[var(--text-muted)]">
              No verified <strong>{genderScope === "male" ? "Men's" : "Women's"}</strong> {format} matches are indexed for{" "}
              <strong>{team}</strong>.
              {availableGenders.length > 0 && (
                <span> Switch to {availableGenders.map((g) => (g === "male" ? "Men's" : "Women's")).join(" / ")} above.</span>
              )}
            </div>
          )}
        </section>

        <div
          role="tablist"
          aria-label="Crease Strategy analytical views"
          className="flex items-center gap-1 overflow-x-auto rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-1 [scrollbar-width:none]"
        >
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={activeTab === t.id}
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

        {loading && (
          <div className="glass rounded-2xl p-6 text-center font-mono text-[12px] text-[var(--text-muted)]">
            Loading verified {genderScope === "male" ? "Men's" : genderScope === "female" ? "Women's" : ""} {format} squad data…
          </div>
        )}

        {!loading && activeTab === "composition" && (
          <TeamComposition
            key={`comp-${squadSig}-${opposition}-${venue}`}
            team={team}
            format={format}
            genderScope={genderScope}
            opposition={opposition}
            venue={venue}
          />
        )}
        {!loading && activeTab === "batting" && (
          <BattingOrderOptimizer
            key={`bat-${squadSig}`}
            team={team}
            format={format}
            genderScope={genderScope}
            squad={squadNames}
          />
        )}
        {!loading && activeTab === "bowling" && (
          <BowlingAllocation
            key={`bowl-${squadSig}`}
            format={format}
            bowlerCandidates={bowlerNames}
          />
        )}
        {!loading && activeTab === "matchup" && (
          <MatchupAnalysis
            key={`mu-${squadSig}`}
            format={format}
            batterSuggestions={squadNames}
            bowlerSuggestions={bowlerNames}
          />
        )}
        {!loading && activeTab === "scenario" && (
          <ScenarioSimulator
            key={`sc-${squadSig}-${opposition}`}
            team={team}
            opposition={opposition}
            format={format}
            genderScope={genderScope}
            squad={squadNames}
          />
        )}
        {!loading && activeTab === "report" && (
          <TacticalReport
            key={`rep-${squadSig}-${opposition}-${venue}`}
            team={team}
            opposition={opposition}
            format={format}
            genderScope={genderScope}
            venue={venue}
          />
        )}
      </main>
    </div>
  );
}
