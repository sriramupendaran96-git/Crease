"use client";

import { Calendar, MapPin, ShieldCheck, X } from "lucide-react";
import { MatchRecord } from "@/lib/types";

interface MatchDetailModalProps {
  match: MatchRecord;
  onClose: () => void;
}

export function MatchDetailModal({ match, onClose }: MatchDetailModalProps) {
  const teamMap = new Map<number, string>();
  if (match.localteam_id) {
    teamMap.set(match.localteam_id, match.localteam_name || match.localteam_code || "Home");
  }
  if (match.visitorteam_id) {
    teamMap.set(match.visitorteam_id, match.visitorteam_name || match.visitorteam_code || "Away");
  }

  const runs = [...(match.runs || [])].sort((a, b) => (a.inning ?? 0) - (b.inning ?? 0));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-violet-950/45 p-4 backdrop-blur-sm dark:bg-black/70"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="relative w-full max-w-xl overflow-hidden rounded-3xl border border-violet-200 bg-white p-6 shadow-2xl dark:border-violet-400/25 dark:bg-[#19102a]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-violet-400 via-purple-400 to-indigo-400" />

        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full border border-violet-100 bg-violet-50 p-1.5 text-violet-700 transition hover:bg-violet-100 dark:border-violet-400/20 dark:bg-violet-950 dark:text-violet-200 dark:hover:bg-violet-900"
          aria-label="Close details"
        >
          <X className="h-4 w-4" />
        </button>

        <p className="pt-1 text-xs font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-300">
          {match.league_name} {match.round ? `• ${match.round}` : ""}
        </p>
        <h2 className="mt-1 pr-10 text-xl font-bold text-violet-950 dark:text-white">
          {match.localteam_name} vs {match.visitorteam_name}
        </h2>
        <p className="mt-1 text-sm font-medium text-violet-700 dark:text-violet-200/90">
          {match.note || (match.status === "NS" ? "Match scheduled" : match.status)}
        </p>

        {/* Metadata */}
        <div className="mt-4 grid gap-2.5 rounded-2xl border border-violet-100 bg-violet-50/75 p-4 text-xs text-violet-900 sm:grid-cols-2 dark:border-violet-400/15 dark:bg-violet-950/60 dark:text-violet-200">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-violet-600 dark:text-violet-300" />
            <span>
              {match.starting_at
                ? new Date(match.starting_at).toLocaleString()
                : "TBD"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-violet-600 dark:text-violet-300" />
            <span className="truncate">
              {[match.venue_name, match.venue_city].filter(Boolean).join(", ") ||
                "Venue TBD"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-violet-500 dark:text-violet-400" />
            <span>Match ID: {match.match_id}</span>
          </div>
          <div className="text-violet-700 dark:text-violet-300/80">
            Format:{" "}
            <span className="font-semibold text-violet-950 dark:text-white">
              {match.match_type || "T20"}
            </span>
          </div>
        </div>

        {/* Innings Breakdown */}
        <div className="mt-5">
          <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-300">
            Innings Summary
          </h3>
          {runs.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-violet-200 bg-violet-50/40 px-4 py-6 text-center text-sm text-violet-700 dark:border-violet-400/20 dark:bg-violet-950/30 dark:text-violet-300">
              Innings data has not been recorded yet for this fixture.
            </p>
          ) : (
            <div className="space-y-2.5">
              {runs.map((entry, idx) => {
                const powerplays = [entry.pp1, entry.pp2, entry.pp3].filter(Boolean);
                return (
                  <div
                    key={entry.id ?? idx}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-100 bg-white px-4 py-3 shadow-sm dark:border-violet-400/15 dark:bg-violet-950/70"
                  >
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-violet-500 dark:text-violet-300/75">
                        Innings {entry.inning ?? idx + 1}
                      </p>
                      <p className="text-sm font-semibold text-violet-950 dark:text-white">
                        {(entry.team_id && teamMap.get(entry.team_id)) || "Team"}
                      </p>
                      {powerplays.length > 0 && (
                        <p className="mt-0.5 text-[11px] text-violet-600/85 dark:text-violet-300/75">
                          Powerplays: {powerplays.join(", ")}
                        </p>
                      )}
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="font-mono text-lg font-bold text-violet-700 dark:text-violet-200">
                        {entry.score ?? 0}/{entry.wickets ?? 0}
                      </p>
                      <p className="text-xs text-violet-500 dark:text-violet-300/75">
                        {entry.overs ?? 0} overs
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
