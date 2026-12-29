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
        className="h-10 w-10 rounded-full border border-violet-200 bg-white object-cover shadow-sm transition duration-200 group-hover:scale-105 group-hover:border-violet-400 dark:border-violet-400/30 dark:bg-violet-950"
      />
    );
  }
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-violet-300/70 bg-gradient-to-br from-violet-100 to-white text-xs font-bold tracking-wide text-violet-800 shadow-sm transition duration-200 group-hover:scale-105 dark:border-violet-400/30 dark:from-violet-500/25 dark:to-violet-950 dark:text-violet-100">
      {initials}
    </div>
  );
}

export function MatchCard({ match, index = 0, onSelect }: MatchCardProps) {
  const live = isLiveMatch(match.status);
  const finished = match.status === "Finished";
  const localRun = getTeamRun(match.runs, match.localteam_id);
  const visitorRun = getTeamRun(match.runs, match.visitorteam_id);

  const localImg = match.raw_payload?.localteam?.image_path;
  const visitorImg = match.raw_payload?.visitorteam?.image_path;

  return (
    <button
      type="button"
      onClick={() => onSelect(match)}
      style={{ animationDelay: `${Math.min(index * 45, 360)}ms` }}
      className="sheen-card animate-card-in group relative flex w-full flex-col rounded-3xl border border-violet-200/85 bg-white/95 p-5 text-left shadow-[0_12px_32px_-20px_rgba(109,40,217,0.42),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md transition duration-200 hover:-translate-y-1.5 hover:border-violet-400 hover:shadow-[0_22px_44px_-18px_rgba(109,40,217,0.45)] active:translate-y-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:border-violet-400/20 dark:bg-[#1a112b]/88 dark:shadow-[0_14px_38px_-18px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(221,214,254,0.08)] dark:hover:border-violet-300/55 dark:hover:bg-[#221638]/95"
    >
      {/* Top gradient edge */}
      <span
        className={`absolute inset-x-0 top-0 h-1 ${
          live
            ? "bg-gradient-to-r from-fuchsia-500 via-rose-500 to-violet-500"
            : finished
              ? "bg-gradient-to-r from-violet-400 via-purple-400 to-indigo-400"
              : "bg-gradient-to-r from-violet-200 via-purple-300 to-violet-200 dark:from-violet-700 dark:via-purple-500 dark:to-violet-700"
        }`}
      />

      {/* Header row */}
      <div className="mb-4 flex items-center justify-between gap-3 pt-1">
        <div className="flex min-w-0 items-center gap-2 text-xs">
          <Trophy className="h-3.5 w-3.5 shrink-0 text-violet-600 transition group-hover:rotate-6 dark:text-violet-300" />
          <span className="truncate font-semibold text-violet-950 dark:text-violet-100">
            {match.league_name || "Cricket"}
          </span>
          {match.round && (
            <>
              <span className="text-violet-300 dark:text-violet-600">•</span>
              <span className="truncate text-violet-600/80 dark:text-violet-300/75">
                {match.round}
              </span>
            </>
          )}
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider shadow-sm transition duration-200 group-hover:scale-105 ${
            live
              ? "border border-rose-300 bg-gradient-to-b from-rose-50 to-rose-100 text-rose-700 dark:border-rose-400/45 dark:from-rose-500/30 dark:to-rose-500/15 dark:text-rose-200"
              : finished
                ? "border border-violet-200 bg-gradient-to-b from-white to-violet-100 text-violet-800 dark:border-violet-400/35 dark:from-violet-500/25 dark:to-violet-500/10 dark:text-violet-100"
                : "border border-indigo-200 bg-gradient-to-b from-white to-indigo-50 text-indigo-700 dark:border-indigo-400/35 dark:from-indigo-500/25 dark:to-indigo-500/10 dark:text-indigo-200"
          }`}
        >
          {live && (
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500" />
            </span>
          )}
          {match.status === "NS" ? "Upcoming" : match.status || "Scheduled"}
        </span>
      </div>

      {/* Teams & Scores */}
      <div className="space-y-3 rounded-2xl border border-violet-100/90 bg-gradient-to-b from-violet-50/80 to-white p-3.5 transition group-hover:border-violet-200 dark:border-violet-400/15 dark:from-violet-950/60 dark:to-violet-950/35">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <TeamBadge
              code={match.localteam_code}
              name={match.localteam_name}
              imagePath={localImg}
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-violet-950 dark:text-white">
                {match.localteam_name || match.localteam_code || "Home Team"}
              </p>
              <p className="text-[11px] font-medium tracking-wider text-violet-500 dark:text-violet-300/70">
                {match.localteam_code || "HOME"}
              </p>
            </div>
          </div>
          <div className="text-right tabular-nums">
            <p className="font-mono text-base font-bold text-violet-950 dark:text-white">
              {formatScore(localRun)}
            </p>
            {localRun?.overs !== undefined && (
              <p className="text-[11px] text-violet-500 dark:text-violet-300/70">
                {localRun.overs} ov
              </p>
            )}
          </div>
        </div>

        <div className="h-px bg-violet-200/70 dark:bg-violet-400/15" />

        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <TeamBadge
              code={match.visitorteam_code}
              name={match.visitorteam_name}
              imagePath={visitorImg}
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-violet-950 dark:text-white">
                {match.visitorteam_name || match.visitorteam_code || "Away Team"}
              </p>
              <p className="text-[11px] font-medium tracking-wider text-violet-500 dark:text-violet-300/70">
                {match.visitorteam_code || "AWAY"}
              </p>
            </div>
          </div>
          <div className="text-right tabular-nums">
            <p className="font-mono text-base font-bold text-violet-950 dark:text-white">
              {formatScore(visitorRun)}
            </p>
            {visitorRun?.overs !== undefined && (
              <p className="text-[11px] text-violet-500 dark:text-violet-300/70">
                {visitorRun.overs} ov
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Footer note & venue */}
      <div className="mt-4 pt-1">
        {match.note ? (
          <p className="line-clamp-1 text-xs font-semibold text-violet-700 dark:text-violet-300">
            {match.note}
          </p>
        ) : (
          <p className="flex items-center gap-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300">
            <Calendar className="h-3.5 w-3.5" />
            {formatDate(match.starting_at)}
          </p>
        )}

        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-violet-700/75 dark:text-violet-300/65">
          <span className="flex min-w-0 items-center gap-1 truncate">
            <MapPin className="h-3 w-3 shrink-0 text-violet-400" />
            <span className="truncate">
              {[match.venue_name, match.venue_city].filter(Boolean).join(", ") ||
                "Venue TBD"}
            </span>
          </span>
          <span className="shrink-0 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-violet-700 transition group-hover:border-violet-400 group-hover:bg-violet-600 group-hover:text-white dark:border-violet-400/25 dark:bg-violet-950/70 dark:text-violet-200 dark:group-hover:bg-violet-500 dark:group-hover:text-white">
            Scorecard →
          </span>
        </div>
      </div>
    </button>
  );
}
