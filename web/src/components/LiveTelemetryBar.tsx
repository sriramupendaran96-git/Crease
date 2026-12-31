"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useTelemetry } from "./TelemetryProvider";

export function LiveTelemetryBar() {
  const { matches, activeMatchId, setActiveMatchId, loading } = useTelemetry();
  const ribbonMatches = matches.slice(0, 12);

  return (
    <div className="sticky top-0 z-50 h-[38px] border-b border-[#D4DDD7] bg-[#F4F6F4]/88 backdrop-blur-md dark:border-white/10 dark:bg-[#0C1311]/88">
      <div className="mx-auto flex h-full max-w-[1440px] items-center gap-2 overflow-x-auto px-3 sm:px-6 lg:px-8 [scrollbar-width:none]">
        <div className="flex shrink-0 items-center gap-1.5 pr-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#1B5E3F] dark:text-emerald-400">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#B83232] dark:bg-rose-400" />
          Crease
        </div>

        {loading && ribbonMatches.length === 0 ? (
          <span className="font-mono text-[10.5px] text-[#5A6D64] dark:text-emerald-100/50">
            Syncing live feed…
          </span>
        ) : (
          ribbonMatches.map((m) => {
            const active = m.match_id === activeMatchId;
            return (
              <div
                key={m.match_id}
                className={`group flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[10.5px] tabular-nums transition ${
                  active
                    ? "border-[#1B5E3F]/50 bg-[#1B5E3F]/10 text-[#111D18] dark:border-emerald-400/45 dark:bg-emerald-500/15 dark:text-emerald-50"
                    : "border-[#D4DDD7] bg-white/80 text-[#35453E] hover:border-[#1B5E3F]/40 dark:border-white/10 dark:bg-[#131D19]/80 dark:text-emerald-100/75"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveMatchId(m.match_id)}
                  className="flex items-center gap-1.5"
                >
                  {m.isLive && (
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#B83232] dark:bg-rose-400" />
                  )}
                  <span className="font-semibold">{m.localcode}</span>
                  <span className="opacity-70">{m.localScore}</span>
                  <span className="opacity-45">v</span>
                  <span className="font-semibold">{m.visitorcode}</span>
                  <span className="opacity-70">{m.visitorScore}</span>
                  {m.localScore !== "—" || m.visitorScore !== "—" ? (
                    <span
                      className={`rounded px-1 text-[9px] font-semibold ${
                        m.winProbHome >= 55
                          ? "bg-[#1B5E3F]/14 text-[#12452D] dark:bg-emerald-400/20 dark:text-emerald-300"
                          : m.winProbHome <= 45
                          ? "bg-[#B83232]/15 text-[#B83232] dark:bg-rose-500/20 dark:text-rose-300"
                          : "bg-[#B7791F]/15 text-[#8A5A12] dark:bg-amber-400/20 dark:text-amber-300"
                      }`}
                    >
                      {m.winProbHome}%
                    </span>
                  ) : (
                    <span className="rounded bg-[#EAEFEA] px-1 text-[9px] font-medium text-[#5A6D64] dark:bg-white/[0.06] dark:text-emerald-100/50">
                      NS
                    </span>
                  )}
                </button>
                <Link
                  href={`/match/${m.match_id}`}
                  title={`Open ${m.localcode} vs ${m.visitorcode}`}
                  className="opacity-55 transition hover:text-[#1B5E3F] hover:opacity-100 dark:hover:text-emerald-300"
                >
                  <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
