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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="relative flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-[20px] border border-[var(--card-border)] bg-[var(--bg-soft)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="relative shrink-0 border-b border-[var(--card-border)] px-6 pb-4 pt-5">
          <button
            type="button"
            onClick={onClose}
            className="absolute right-4 top-4 rounded-[9px] border border-[var(--card-border)] bg-[var(--card)] p-1.5 text-[var(--text-muted)] transition hover:text-[var(--text)]"
            aria-label="Close details"
          >
            <X className="h-4 w-4" />
          </button>

          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#1B5E3F]">
            {match.league_name} {match.round ? `· ${match.round}` : ""}
          </p>
          <h2 className="mt-1 pr-10 text-[20px] font-semibold tracking-[-0.02em] text-[var(--text)]">
            {match.localteam_name} vs {match.visitorteam_name}
          </h2>
          <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">
            {match.note || (match.status === "NS" ? "Match scheduled" : match.status)}
          </p>

          {/* Segmented Innings Tabs */}
          <div className="mt-4 inline-flex flex-wrap gap-1 rounded-[11px] border border-[var(--card-border)] bg-[var(--card)] p-1">
            <button
              type="button"
              onClick={() => setSelectedTab("summary")}
              className={`rounded-[8px] px-3 py-1 text-[11.5px] font-medium transition ${
                selectedTab === "summary"
                  ? "bg-[var(--text)] text-[var(--bg)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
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
                  className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1 text-[11.5px] font-medium transition ${
                    active
                      ? "bg-[var(--text)] text-[var(--bg)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  <span>{shortInningLabel(inn.title, inn.inning)}</span>
                  {inn.score !== null && inn.score !== undefined && (
                    <span
                      className={`font-mono text-[10px] tabular-nums ${
                        active ? "text-[#34d399]" : "text-[#1B5E3F]"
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
              <div className="grid gap-2.5 rounded-[14px] border border-[var(--card-border)] bg-[var(--card)] p-4 text-[12px] text-[var(--text-muted)] sm:grid-cols-2">
                <div className="flex items-center gap-2">
                  <Calendar className="h-3.5 w-3.5 text-[#1B5E3F]" />
                  <span>
                    {match.starting_at
                      ? new Date(match.starting_at).toLocaleString()
                      : "TBD"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <MapPin className="h-3.5 w-3.5 text-[#1B5E3F]" />
                  <span className="truncate">
                    {[match.venue_name, match.venue_city].filter(Boolean).join(", ") ||
                      "Venue TBD"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--text-faint)]" />
                  <span className="font-mono text-[11px]">ID: {match.match_id}</span>
                </div>
                <div className="font-mono text-[11px]">
                  FORMAT:{" "}
                  <span className="font-semibold text-[var(--text)]">
                    {match.match_type || "T20"}
                  </span>
                </div>
              </div>

              <div className="mt-5">
                <h3 className="mb-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                  Innings Summary
                </h3>
                {runs.length === 0 ? (
                  <p className="rounded-[14px] border border-dashed border-[var(--card-border)] px-4 py-6 text-center text-[12px] text-[var(--text-muted)]">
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
                          className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[var(--card-border)] bg-[var(--card)] px-4 py-3"
                        >
                          <div>
                            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                              Innings {entry.inning ?? idx + 1}
                            </p>
                            <p className="text-[14px] font-semibold text-[var(--text)]">
                              {(entry.team_id && teamMap.get(entry.team_id)) || "Team"}
                            </p>
                            <div className="mt-0.5 flex flex-wrap gap-2 font-mono text-[10.5px] text-[var(--text-muted)]">
                              {rr && <span>RR {rr}</span>}
                              {powerplays.length > 0 && (
                                <span>PP {powerplays.join(", ")}</span>
                              )}
                            </div>
                          </div>
                          <div className="text-right tabular-nums">
                            <p className="font-mono text-[20px] font-semibold text-[#1B5E3F]">
                              {entry.score ?? 0}/{entry.wickets ?? 0}
                            </p>
                            <p className="font-mono text-[10.5px] text-[var(--text-faint)]">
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
            <div className="space-y-4">
              {/* Batting Table */}
              <div className="overflow-hidden rounded-[14px] border border-[var(--card-border)] bg-[var(--card)]">
                <div className="flex items-center justify-between border-b border-[var(--card-border)] px-4 py-2.5">
                  <h4 className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--text)]">
                    {activeInning.title} · Batting
                  </h4>
                  {activeInning.score !== null && activeInning.score !== undefined && (
                    <span className="font-mono text-[12px] font-semibold text-[#1B5E3F] tabular-nums">
                      {activeInning.score}/{activeInning.wickets ?? 0} ({activeInning.overs ?? 0} ov)
                    </span>
                  )}
                </div>

                {activeInning.batting.length === 0 ? (
                  <p className="px-4 py-6 text-center text-[12px] text-[var(--text-muted)]">
                    Batting scorecard not available yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[12px]">
                      <thead className="border-b border-[var(--card-border)] font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                        <tr>
                          <th className="px-4 py-2">Batter</th>
                          <th className="px-2 py-2 text-right">R</th>
                          <th className="px-2 py-2 text-right">B</th>
                          <th className="px-2 py-2 text-right">4s</th>
                          <th className="px-2 py-2 text-right">6s</th>
                          <th className="px-4 py-2 text-right">SR</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--card-border)]">
                        {activeInning.batting.map((b, i) => (
                          <tr key={`${b.name}-${i}`}>
                            <td className="px-4 py-2.5">
                              <p className="font-medium text-[var(--text)]">{b.name}</p>
                              <p className="text-[10.5px] text-[var(--text-muted)]">
                                {b.dismissal}
                              </p>
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono font-semibold text-[var(--text)] tabular-nums">
                              {b.runs}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono text-[var(--text-muted)] tabular-nums">
                              {b.balls}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono text-[var(--text-muted)] tabular-nums">
                              {b.fours}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono text-[var(--text-muted)] tabular-nums">
                              {b.sixes}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-[var(--text-muted)] tabular-nums">
                              {b.sr}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Opposing Bowling Table */}
              <div className="overflow-hidden rounded-[14px] border border-[var(--card-border)] bg-[var(--card)]">
                <div className="border-b border-[var(--card-border)] bg-[var(--accent-soft)] px-4 py-2.5">
                  <h4 className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#1B5E3F]">
                    {bowlingTeamLabel}
                  </h4>
                </div>

                {activeInning.bowling.length === 0 ? (
                  <p className="px-4 py-6 text-center text-[12px] text-[var(--text-muted)]">
                    Bowling figures not available yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[12px]">
                      <thead className="border-b border-[var(--card-border)] font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                        <tr>
                          <th className="px-4 py-2">Bowler</th>
                          <th className="px-2 py-2 text-right">O</th>
                          <th className="px-2 py-2 text-right">M</th>
                          <th className="px-2 py-2 text-right">R</th>
                          <th className="px-2 py-2 text-right">W</th>
                          <th className="px-4 py-2 text-right">Econ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--card-border)]">
                        {activeInning.bowling.map((bw, i) => (
                          <tr key={`${bw.name}-${i}`}>
                            <td className="px-4 py-2.5 font-medium text-[var(--text)]">
                              {bw.name}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono text-[var(--text-muted)] tabular-nums">
                              {bw.overs}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono text-[var(--text-muted)] tabular-nums">
                              {bw.maidens}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono text-[var(--text-muted)] tabular-nums">
                              {bw.runs}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono font-semibold text-[#1B5E3F] tabular-nums">
                              {bw.wickets}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-[var(--text-muted)] tabular-nums">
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
