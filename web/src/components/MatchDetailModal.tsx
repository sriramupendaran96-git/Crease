"use client";

import { useState } from "react";
import { Calendar, MapPin, ShieldCheck, X } from "lucide-react";
import { MatchRecord } from "@/lib/types";

interface MatchDetailModalProps {
  match: MatchRecord;
  onClose: () => void;
}

function shortInningLabel(title: string, inningNum: number): string {
  const cleaned = title
    .replace(/\s+Innings?\s*\d*$/i, "")
    .replace(/\s+1st$/i, "")
    .replace(/\s+2nd$/i, "")
    .trim();
  if (!cleaned) return `Innings ${inningNum}`;
  return cleaned.length > 20 ? `Inn ${inningNum}` : cleaned;
}

export function MatchDetailModal({ match, onClose }: MatchDetailModalProps) {
  const scorecard = match.raw_payload?.scorecard || [];
  // Default directly to 1st innings when a full scorecard exists, else Summary
  const [selectedTab, setSelectedTab] = useState<string>(
    scorecard.length > 0 ? `inn-${scorecard[0].inning}` : "summary"
  );

  const teamMap = new Map<number, string>();
  if (match.localteam_id) {
    teamMap.set(match.localteam_id, match.localteam_name || match.localteam_code || "Home");
  }
  if (match.visitorteam_id) {
    teamMap.set(match.visitorteam_id, match.visitorteam_name || match.visitorteam_code || "Away");
  }

  const runs = [...(match.runs || [])].sort((a, b) => (a.inning ?? 0) - (b.inning ?? 0));
  const activeInning = scorecard.find((s) => `inn-${s.inning}` === selectedTab);

  // Determine opposing bowling team label cleanly for the innings header
  const bowlingTeamLabel = (() => {
    if (!activeInning) return "Bowling";
    const titleLower = activeInning.title.toLowerCase();
    if (
      match.localteam_name &&
      match.visitorteam_name &&
      titleLower.includes(match.localteam_name.toLowerCase())
    ) {
      return `${match.visitorteam_name} Bowling`;
    }
    if (
      match.localteam_name &&
      match.visitorteam_name &&
      titleLower.includes(match.visitorteam_name.toLowerCase())
    ) {
      return `${match.localteam_name} Bowling`;
    }
    return "Bowling";
  })();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-blue-950/55 p-4 backdrop-blur-sm dark:bg-black/75"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="relative flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-blue-200 bg-white shadow-2xl dark:border-blue-300/20 dark:bg-[#0b1834]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 w-full shrink-0 bg-gradient-to-r from-blue-800 via-blue-500 to-amber-400" />

        {/* Sticky Modal Header */}
        <div className="relative shrink-0 border-b border-blue-100 px-6 pb-4 pt-5 dark:border-blue-300/15">
          <button
            type="button"
            onClick={onClose}
            className="absolute right-4 top-4 rounded-full border border-blue-100 bg-blue-50 p-1.5 text-blue-800 transition hover:bg-blue-100 dark:border-blue-300/20 dark:bg-blue-950 dark:text-blue-200 dark:hover:bg-blue-900"
            aria-label="Close details"
          >
            <X className="h-4 w-4" />
          </button>

          <p className="text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300">
            {match.league_name} {match.round ? `• ${match.round}` : ""}
          </p>
          <h2 className="mt-1 pr-10 text-xl font-bold text-blue-950 dark:text-white">
            {match.localteam_name} vs {match.visitorteam_name}
          </h2>
          <p className="mt-1 text-sm font-semibold text-amber-700 dark:text-amber-300">
            {match.note || (match.status === "NS" ? "Match scheduled" : match.status)}
          </p>

          {/* Summary + Per-Innings Scorecard Tabs */}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedTab("summary")}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                selectedTab === "summary"
                  ? "bg-gradient-to-b from-blue-600 to-blue-900 text-white shadow-sm dark:from-amber-400 dark:to-amber-600 dark:text-blue-950"
                  : "border border-blue-200 bg-blue-50/70 text-blue-900 hover:bg-blue-100 dark:border-blue-300/20 dark:bg-blue-950/60 dark:text-blue-100 dark:hover:bg-blue-900/70"
              }`}
            >
              Summary
            </button>

            {scorecard.map((inn) => {
              const key = `inn-${inn.inning}`;
              const active = selectedTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedTab(key)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-gradient-to-b from-blue-600 to-blue-900 text-white shadow-sm dark:from-amber-400 dark:to-amber-600 dark:text-blue-950"
                      : "border border-blue-200 bg-blue-50/70 text-blue-900 hover:bg-blue-100 dark:border-blue-300/20 dark:bg-blue-950/60 dark:text-blue-100 dark:hover:bg-blue-900/70"
                  }`}
                >
                  <span>{shortInningLabel(inn.title, inn.inning)}</span>
                  {inn.score !== null && inn.score !== undefined && (
                    <span
                      className={`font-mono text-[10.5px] tabular-nums ${
                        active
                          ? "text-amber-200 dark:text-blue-950/80"
                          : "text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {inn.score}/{inn.wickets ?? 0}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto px-6 py-5">
          {selectedTab === "summary" && (
            <>
              <div className="grid gap-2.5 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 text-xs text-slate-700 sm:grid-cols-2 dark:border-blue-300/15 dark:bg-[#060f24]/80 dark:text-blue-100">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-blue-600 dark:text-blue-300" />
                  <span>
                    {match.starting_at
                      ? new Date(match.starting_at).toLocaleString()
                      : "TBD"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-amber-500 dark:text-amber-400" />
                  <span className="truncate">
                    {[match.venue_name, match.venue_city].filter(Boolean).join(", ") ||
                      "Venue TBD"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span>Match ID: {match.match_id}</span>
                </div>
                <div className="text-slate-500 dark:text-blue-200/70">
                  Format:{" "}
                  <span className="font-semibold text-blue-950 dark:text-white">
                    {match.match_type || "T20"}
                  </span>
                </div>
              </div>

              <div className="mt-5">
                <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300">
                  Innings Summary
                </h3>
                {runs.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-blue-200 bg-blue-50/40 px-4 py-6 text-center text-sm text-slate-600 dark:border-blue-300/20 dark:bg-blue-950/30 dark:text-blue-200">
                    Innings data has not been recorded yet for this fixture.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {runs.map((entry, idx) => {
                      const powerplays = [entry.pp1, entry.pp2, entry.pp3].filter(Boolean);
                      const rr =
                        entry.score !== undefined && entry.overs && entry.overs > 0
                          ? (entry.score / entry.overs).toFixed(2)
                          : null;
                      return (
                        <div
                          key={entry.id ?? idx}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-100 bg-white px-4 py-3 shadow-sm dark:border-blue-300/15 dark:bg-blue-950/60"
                        >
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-blue-200/70">
                              Innings {entry.inning ?? idx + 1}
                            </p>
                            <p className="text-sm font-semibold text-blue-950 dark:text-white">
                              {(entry.team_id && teamMap.get(entry.team_id)) || "Team"}
                            </p>
                            <div className="mt-0.5 flex flex-wrap gap-2 text-[11px] text-slate-500 dark:text-blue-200/70">
                              {rr && <span>RR: {rr}</span>}
                              {powerplays.length > 0 && (
                                <span>PP: {powerplays.join(", ")}</span>
                              )}
                            </div>
                          </div>
                          <div className="text-right tabular-nums">
                            <p className="font-mono text-lg font-bold text-amber-600 dark:text-amber-300">
                              {entry.score ?? 0}/{entry.wickets ?? 0}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-blue-200/70">
                              {entry.overs ?? 0} overs
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {activeInning && (
            <div className="space-y-5">
              {/* Batting Scorecard */}
              <div className="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm dark:border-blue-300/15 dark:bg-[#060f24]/70">
                <div className="flex items-center justify-between bg-blue-50 px-4 py-2.5 dark:bg-blue-950/85">
                  <h4 className="text-xs font-bold text-blue-950 dark:text-white">
                    {activeInning.title} — Batting
                  </h4>
                  {activeInning.score !== null && activeInning.score !== undefined && (
                    <span className="font-mono text-xs font-bold text-amber-700 tabular-nums dark:text-amber-300">
                      {activeInning.score}/{activeInning.wickets ?? 0} ({activeInning.overs ?? 0} ov)
                    </span>
                  )}
                </div>

                {activeInning.batting.length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-blue-200/70">
                    Batting scorecard not available yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-blue-100 text-[10.5px] uppercase tracking-wider text-slate-500 dark:border-blue-300/10 dark:text-blue-200/65">
                        <tr>
                          <th className="px-4 py-2">Batter</th>
                          <th className="px-2 py-2 text-right">R</th>
                          <th className="px-2 py-2 text-right">B</th>
                          <th className="px-2 py-2 text-right">4s</th>
                          <th className="px-2 py-2 text-right">6s</th>
                          <th className="px-4 py-2 text-right">SR</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-blue-50 dark:divide-blue-300/10">
                        {activeInning.batting.map((b, i) => (
                          <tr key={`${b.name}-${i}`}>
                            <td className="px-4 py-2.5">
                              <p className="font-semibold text-blue-950 dark:text-white">
                                {b.name}
                              </p>
                              <p className="text-[10.5px] text-slate-500 dark:text-blue-200/60">
                                {b.dismissal}
                              </p>
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono font-bold text-blue-950 tabular-nums dark:text-amber-300">
                              {b.runs}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-blue-100">
                              {b.balls}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-blue-100">
                              {b.fours}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-blue-100">
                              {b.sixes}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-blue-100">
                              {b.sr}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Opposing Team Bowling Scorecard right below */}
              <div className="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm dark:border-blue-300/15 dark:bg-[#060f24]/70">
                <div className="bg-amber-50/80 px-4 py-2.5 dark:bg-amber-500/15">
                  <h4 className="text-xs font-bold text-blue-950 dark:text-amber-200">
                    {bowlingTeamLabel}
                  </h4>
                </div>

                {activeInning.bowling.length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-blue-200/70">
                    Bowling figures not available yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-blue-100 text-[10.5px] uppercase tracking-wider text-slate-500 dark:border-blue-300/10 dark:text-blue-200/65">
                        <tr>
                          <th className="px-4 py-2">Bowler</th>
                          <th className="px-2 py-2 text-right">O</th>
                          <th className="px-2 py-2 text-right">M</th>
                          <th className="px-2 py-2 text-right">R</th>
                          <th className="px-2 py-2 text-right">W</th>
                          <th className="px-4 py-2 text-right">Econ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-blue-50 dark:divide-blue-300/10">
                        {activeInning.bowling.map((bw, i) => (
                          <tr key={`${bw.name}-${i}`}>
                            <td className="px-4 py-2.5 font-semibold text-blue-950 dark:text-white">
                              {bw.name}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-blue-100">
                              {bw.overs}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-blue-100">
                              {bw.maidens}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-blue-100">
                              {bw.runs}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono font-bold text-blue-700 tabular-nums dark:text-amber-300">
                              {bw.wickets}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-blue-100">
                              {bw.economy}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
