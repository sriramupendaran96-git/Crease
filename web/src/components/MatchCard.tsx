"use client";

import { Calendar, MapPin, Trophy } from "lucide-react";
import { MatchRecord, RunEntry } from "@/lib/types";

interface MatchCardProps {
  match: MatchRecord;
  index?: number;
  onSelect: (match: MatchRecord) => void;
}

const LIVE_STATUSES = new Set([
  "1st Innings",
  "2nd Innings",
  "Innings Break",
  "Live",
  "Tea Break",
  "Lunch",
  "Int.",
  "Stump Day 1",
  "Stump Day 2",
  "Stump Day 3",
  "Stump Day 4",
]);

export function isLiveMatch(status: string | null): boolean {
  if (!status) return false;
  return LIVE_STATUSES.has(status) || status.toLowerCase().includes("inning");
}

function getTeamRun(runs: RunEntry[] | null, teamId: number | null): RunEntry | undefined {
  if (!runs || !teamId) return undefined;
  return runs.find((r) => r.team_id === teamId);
}

function formatScore(run?: RunEntry): string {
  if (!run || run.score === undefined) return "—";
  return `${run.score}/${run.wickets ?? 0}`;
}

function formatDate(iso: string | null): string {
  if (!iso) return "TBD";
  const date = new Date(iso);
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function detectWinnerSide(match: MatchRecord): "home" | "away" | null {
  if (match.status !== "Finished" || !match.note) return null;
  const noteLower = match.note.toLowerCase();
  const h = (match.localteam_name || "").toLowerCase();
  const a = (match.visitorteam_name || "").toLowerCase();
  if (h && noteLower.includes(h) && noteLower.includes("won")) return "home";
  if (a && noteLower.includes(a) && noteLower.includes("won")) return "away";
  return null;
}

function TeamBadge({
  code,
  name,
  imagePath,
}: {
  code: string | null;
  name: string | null;
  imagePath?: string | null;
}) {
  const initials = (code || name || "TM").slice(0, 3).toUpperCase();
  if (imagePath && !imagePath.endsWith("cdn.sportmonks.com")) {
    return (
      <img
        src={imagePath}
        alt={name || initials}
        className="h-9 w-9 shrink-0 rounded-full border border-blue-200/80 bg-white object-cover shadow-sm transition duration-200 group-hover:scale-105 group-hover:border-amber-400 dark:border-blue-400/25 dark:bg-slate-900"
      />
    );
  }
  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-gradient-to-br from-blue-50 to-white text-[11px] font-bold tracking-wide text-blue-900 shadow-sm transition duration-200 group-hover:scale-105 dark:border-blue-400/30 dark:from-blue-500/25 dark:to-slate-950 dark:text-amber-200">
      {initials}
    </div>
  );
}

export function MatchCard({ match, index = 0, onSelect }: MatchCardProps) {
  const live = isLiveMatch(match.status);
  const finished = match.status === "Finished";
  const localRun = getTeamRun(match.runs, match.localteam_id);
  const visitorRun = getTeamRun(match.runs, match.visitorteam_id);
  const winnerSide = detectWinnerSide(match);

  const localImg = match.raw_payload?.localteam?.image_path;
  const visitorImg = match.raw_payload?.visitorteam?.image_path;
  const hasScorecard = (match.raw_payload?.scorecard?.length || 0) > 0;

  return (
    <button
      type="button"
      onClick={() => onSelect(match)}
      style={{ animationDelay: `${Math.min(index * 30, 240)}ms` }}
      className="sheen-card animate-card-in group relative flex w-full flex-col rounded-2xl border border-white/80 bg-white/84 p-4 text-left shadow-[0_10px_28px_-18px_rgba(15,23,42,0.3),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl transition duration-200 hover:-translate-y-1 hover:border-amber-400/80 hover:bg-white/95 hover:shadow-[0_18px_36px_-18px_rgba(29,78,216,0.34)] active:translate-y-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-blue-300/15 dark:bg-[#0b1834]/78 dark:shadow-[0_12px_34px_-18px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(191,219,254,0.08)] dark:hover:border-amber-400/55 dark:hover:bg-[#102248]/90"
    >
      {/* Slim top accent strip */}
      <span
        className={`absolute inset-x-0 top-0 h-[3px] ${
          live
            ? "bg-gradient-to-r from-rose-500 via-amber-400 to-blue-500"
            : finished
              ? "bg-gradient-to-r from-blue-700 via-blue-500 to-amber-400"
              : "bg-gradient-to-r from-sky-400 via-blue-500 to-amber-300"
        }`}
      />

      {/* League & Status row */}
      <div className="mb-3 flex items-center justify-between gap-2 pt-0.5">
        <div className="flex min-w-0 items-center gap-1.5 text-[11px]">
          <Trophy className="h-3 w-3 shrink-0 text-amber-500" />
          <span className="truncate font-semibold text-blue-950 dark:text-slate-100">
            {match.league_name || "Cricket"}
          </span>
          {match.round && (
            <span className="hidden truncate text-slate-400 sm:inline dark:text-blue-200/55">
              • {match.round}
            </span>
          )}
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
            live
              ? "border border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-400/40 dark:bg-rose-500/20 dark:text-rose-200"
              : finished
                ? "border border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-400/35 dark:bg-blue-500/20 dark:text-blue-100"
                : "border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-200"
          }`}
        >
          {live && (
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-rose-500" />
            </span>
          )}
          {match.status === "NS" ? "Upcoming" : match.status || "Scheduled"}
        </span>
      </div>

      {/* Compact Broadcast Score Rows */}
      <div className="space-y-2 rounded-xl border border-blue-100/80 bg-blue-50/50 p-3 dark:border-blue-300/10 dark:bg-[#060f24]/72">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <TeamBadge
              code={match.localteam_code}
              name={match.localteam_name}
              imagePath={localImg}
            />
            <div className="min-w-0">
              <p
                className={`flex items-center gap-1.5 truncate text-sm ${
                  winnerSide === "home"
                    ? "font-bold text-blue-950 dark:text-amber-200"
                    : "font-semibold text-blue-950/85 dark:text-white/90"
                }`}
              >
                <span className="truncate">
                  {match.localteam_name || match.localteam_code || "Home"}
                </span>
                {winnerSide === "home" && (
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                )}
              </p>
              <p className="text-[10px] font-semibold tracking-wider text-slate-500 dark:text-blue-200/55">
                {match.localteam_code || "HOME"}
              </p>
            </div>
          </div>
          <div className="text-right tabular-nums">
            <p
              className={`font-mono text-lg font-extrabold leading-tight ${
                winnerSide === "home"
                  ? "text-blue-950 dark:text-amber-300"
                  : "text-blue-950/85 dark:text-white"
              }`}
            >
              {formatScore(localRun)}
            </p>
            {localRun?.overs !== undefined && (
              <p className="text-[10px] font-medium text-slate-500 dark:text-blue-200/60">
                {localRun.overs} ov
              </p>
            )}
          </div>
        </div>

        <div className="h-px bg-blue-200/55 dark:bg-blue-400/12" />

        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <TeamBadge
              code={match.visitorteam_code}
              name={match.visitorteam_name}
              imagePath={visitorImg}
            />
            <div className="min-w-0">
              <p
                className={`flex items-center gap-1.5 truncate text-sm ${
                  winnerSide === "away"
                    ? "font-bold text-blue-950 dark:text-amber-200"
                    : "font-semibold text-blue-950/85 dark:text-white/90"
                }`}
              >
                <span className="truncate">
                  {match.visitorteam_name || match.visitorteam_code || "Away"}
                </span>
                {winnerSide === "away" && (
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                )}
              </p>
              <p className="text-[10px] font-semibold tracking-wider text-slate-500 dark:text-blue-200/55">
                {match.visitorteam_code || "AWAY"}
              </p>
            </div>
          </div>
          <div className="text-right tabular-nums">
            <p
              className={`font-mono text-lg font-extrabold leading-tight ${
                winnerSide === "away"
                  ? "text-blue-950 dark:text-amber-300"
                  : "text-blue-950/85 dark:text-white"
              }`}
            >
              {formatScore(visitorRun)}
            </p>
            {visitorRun?.overs !== undefined && (
              <p className="text-[10px] font-medium text-slate-500 dark:text-blue-200/60">
                {visitorRun.overs} ov
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Footer note & venue */}
      <div className="mt-3">
        {match.note ? (
          <p className="line-clamp-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
            {match.note}
          </p>
        ) : (
          <p className="flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-300">
            <Calendar className="h-3 w-3" />
            {formatDate(match.starting_at)}
          </p>
        )}

        <div className="mt-1.5 flex items-center justify-between gap-2 text-[10.5px] text-slate-500 dark:text-blue-200/60">
          <span className="flex min-w-0 items-center gap-1 truncate">
            <MapPin className="h-3 w-3 shrink-0 text-amber-500/80" />
            <span className="truncate">
              {[match.venue_name, match.venue_city].filter(Boolean).join(", ") ||
                "Venue TBD"}
            </span>
          </span>
          <span className="shrink-0 rounded-full border border-blue-200/80 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-800 transition group-hover:border-amber-400 group-hover:bg-gradient-to-r group-hover:from-blue-800 group-hover:to-blue-600 group-hover:text-amber-200 dark:border-blue-400/25 dark:bg-blue-500/15 dark:text-blue-200 dark:group-hover:bg-amber-400 dark:group-hover:text-blue-950">
            {hasScorecard ? "Full Scorecard →" : "Details →"}
          </span>
        </div>
      </div>
    </button>
  );
}
