"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useTelemetry } from "./TelemetryProvider";

export function LiveTelemetryBar() {
  const { matches, activeMatchId, setActiveMatchId, loading } = useTelemetry();

  const ribbonMatches = matches.slice(0, 12);

  return (
    <div className="sticky top-0 z-50 h-[38px] border-b border-zinc-200/80 bg-zinc-50/90 backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-950/90">
      <div className="mx-auto flex h-full max-w-[1440px] items-center gap-2 overflow-x-auto px-3 sm:px-6 lg:px-8 [scrollbar-width:none]">
        <div className="flex shrink-0 items-center gap-1.5 pr-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-600 dark:text-emerald-400">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
          Telemetry
        </div>

        {loading && ribbonMatches.length === 0 ? (
          <span className="font-mono text-[10.5px] text-zinc-500">Syncing live feed…</span>
        ) : (
          ribbonMatches.map((m) => {
            const active = m.match_id === activeMatchId;
            return (
              <div
                key={m.match_id}
                className={`group flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[10.5px] tabular-nums transition ${
                  active
                    ? "border-emerald-500/50 bg-emerald-500/10 text-zinc-900 dark:text-zinc-100"
                    : "border-zinc-200 bg-white/70 text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300 dark:hover:border-zinc-700"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveMatchId(m.match_id)}
                  className="flex items-center gap-1.5"
                >
                  {m.isLive && (
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" />
                  )}
                  <span className="font-semibold">{m.localcode}</span>
                  <span className="text-zinc-500">{m.localScore}</span>
                  <span className="text-zinc-400">v</span>
                  <span className="font-semibold">{m.visitorcode}</span>
                  <span className="text-zinc-500">{m.visitorScore}</span>
                  <span
                    className={`rounded px-1 py-0.2 text-[9px] font-semibold ${
                      m.winProbHome >= 55
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        : m.winProbHome <= 45
                        ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                        : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {m.winProbHome}%
                  </span>
                </button>
                <Link
                  href={`/match/${m.match_id}`}
                  title={`Open telemetry for ${m.localcode} vs ${m.visitorcode}`}
                  className="text-zinc-400 opacity-70 transition hover:text-emerald-500 hover:opacity-100"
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
