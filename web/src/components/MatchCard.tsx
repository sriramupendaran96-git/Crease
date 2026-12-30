"use client";

import { Calendar, MapPin } from "lucide-react";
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
  return new Date(iso).toLocaleString(undefined, {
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
        className="h-8 w-8 shrink-0 rounded-[10px] border border-[var(--card-border)] bg-white object-cover"
      />
    );
  }
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[var(--card-border)] bg-[var(--card)] font-mono text-[10px] font-semibold tracking-wider text-[var(--text)]">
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
      style={{ animationDelay: `${Math.min(index * 24, 200)}ms` }}
      className="glass glass-hover sheen-card animate-card-in group flex w-full flex-col rounded-[18px] p-4 text-left hover:-translate-y-0.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#ff6a00]"
    >
      {/* Meta Header */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
          <span className="truncate">{match.league_name || "Cricket"}</span>
          {match.round && (
            <span className="hidden truncate text-[var(--text-faint)] sm:inline">
              · {match.round}
            </span>
          )}
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-[8px] border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] ${
            live
              ? "border-[#ff6a00]/40 bg-[var(--accent-soft)] text-[#ff6a00]"
              : finished
                ? "border-[var(--card-border)] bg-[var(--card)] text-[var(--text-muted)]"
                : "border-[var(--card-border)] bg-transparent text-[var(--text-faint)]"
          }`}
        >
          {live && (
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ff6a00]" />
          )}
          {match.status === "NS" ? "Upcoming" : match.status || "Scheduled"}
        </span>
      </div>

      {/* Team Rows */}
      <div className="space-y-2.5 rounded-[12px] border border-[var(--card-border)] bg-[var(--card)] p-3">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <TeamBadge
              code={match.localteam_code}
              name={match.localteam_name}
              imagePath={localImg}
            />
            <div className="min-w-0">
              <p
                className={`flex items-center gap-1.5 truncate text-[13.5px] tracking-[-0.01em] ${
                  winnerSide === "home"
                    ? "font-semibold text-[var(--text)]"
                    : "font-medium text-[var(--text)]/85"
                }`}
              >
                <span className="truncate">
                  {match.localteam_name || match.localteam_code || "Home"}
                </span>
                {winnerSide === "home" && (
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#ff6a00]" />
                )}
              </p>
              <p className="font-mono text-[10px] tracking-[0.08em] text-[var(--text-faint)]">
                {match.localteam_code || "HOME"}
              </p>
            </div>
          </div>
          <div className="text-right tabular-nums">
            <p
              className={`font-mono text-[16px] font-semibold leading-tight ${
                winnerSide === "home" ? "text-[#ff6a00]" : "text-[var(--text)]"
              }`}
            >
              {formatScore(localRun)}
            </p>
            {localRun?.overs !== undefined && (
              <p className="font-mono text-[10px] text-[var(--text-faint)]">
                {localRun.overs} ov
              </p>
            )}
          </div>
        </div>

        <div className="h-px bg-[var(--card-border)]" />

        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <TeamBadge
              code={match.visitorteam_code}
              name={match.visitorteam_name}
              imagePath={visitorImg}
            />
            <div className="min-w-0">
              <p
                className={`flex items-center gap-1.5 truncate text-[13.5px] tracking-[-0.01em] ${
                  winnerSide === "away"
                    ? "font-semibold text-[var(--text)]"
                    : "font-medium text-[var(--text)]/85"
                }`}
              >
                <span className="truncate">
                  {match.visitorteam_name || match.visitorteam_code || "Away"}
                </span>
                {winnerSide === "away" && (
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#ff6a00]" />
                )}
              </p>
              <p className="font-mono text-[10px] tracking-[0.08em] text-[var(--text-faint)]">
                {match.visitorteam_code || "AWAY"}
              </p>
            </div>
          </div>
          <div className="text-right tabular-nums">
            <p
              className={`font-mono text-[16px] font-semibold leading-tight ${
                winnerSide === "away" ? "text-[#ff6a00]" : "text-[var(--text)]"
              }`}
            >
              {formatScore(visitorRun)}
            </p>
            {visitorRun?.overs !== undefined && (
              <p className="font-mono text-[10px] text-[var(--text-faint)]">
                {visitorRun.overs} ov
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="mt-3 flex flex-col gap-1.5">
        {match.note ? (
          <p className="line-clamp-1 text-[12px] font-medium text-[var(--text)]">
            {match.note}
          </p>
        ) : (
          <p className="flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-muted)]">
            <Calendar className="h-3 w-3 text-[#ff6a00]" />
            {formatDate(match.starting_at)}
          </p>
        )}

        <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
          <span className="flex min-w-0 items-center gap-1 truncate">
            <MapPin className="h-3 w-3 shrink-0 text-[var(--text-faint)]" />
            <span className="truncate">
              {[match.venue_name, match.venue_city].filter(Boolean).join(", ") ||
                "Venue TBD"}
            </span>
          </span>
          <span className="shrink-0 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)] transition group-hover:text-[#ff6a00]">
            {hasScorecard ? "Scorecard →" : "Details →"}
          </span>
        </div>
      </div>
    </button>
  );
}
