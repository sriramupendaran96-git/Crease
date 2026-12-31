"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useTelemetry } from "./TelemetryProvider";

export function LiveTelemetryBar() {
  const { matches, activeMatchId, setActiveMatchId, loading } = useTelemetry();
  const ribbonMatches = matches.slice(0, 12);

  return (
    <div className="sticky top-0 z-50 h-[38px] border-b border-[#D3DCE8] bg-[#F4F7FB]/88 backdrop-blur-md dark:border-white/10 dark:bg-[#0A0F1E]/88">
      <div className="mx-auto flex h-full max-w-[1440px] items-center gap-2 overflow-x-auto px-3 sm:px-6 lg:px-8 [scrollbar-width:none]">
        <div className="flex shrink-0 items-center gap-1.5 pr-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#0E7490] dark:text-cyan-400">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#E11D48] dark:bg-rose-400" />
          Crease
        </div>

        {loading && ribbonMatches.length === 0 ? (
          <span className="font-mono text-[10.5px] text-[#64748B] dark:text-slate-200/50">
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
                    ? "border-[#0E7490]/50 bg-[#0E7490]/10 text-[#11182C] dark:border-cyan-400/45 dark:bg-cyan-500/15 dark:text-cyan-50"
                    : "border-[#D3DCE8] bg-white/80 text-[#334155] hover:border-[#0E7490]/40 dark:border-white/10 dark:bg-[#11182C]/80 dark:text-slate-200/75"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveMatchId(m.match_id)}
                  className="flex items-center gap-1.5"
                >
                  {m.isLive && (
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#E11D48] dark:bg-rose-400" />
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
                          ? "bg-[#0E7490]/14 text-[#164E63] dark:bg-cyan-400/20 dark:text-cyan-300"
                          : m.winProbHome <= 45
                          ? "bg-[#E11D48]/15 text-[#E11D48] dark:bg-rose-500/20 dark:text-rose-300"
                          : "bg-[#D97706]/15 text-[#8A5A12] dark:bg-cyan-400/20 dark:text-cyan-300"
                      }`}
                    >
                      {m.winProbHome}%
                    </span>
                  ) : (
                    <span className="rounded bg-[#EBF0F7] px-1 text-[9px] font-medium text-[#64748B] dark:bg-white/[0.06] dark:text-slate-200/50">
                      NS
                    </span>
                  )}
                </button>
                <Link
                  href={`/match/${m.match_id}`}
                  title={`Open ${m.localcode} vs ${m.visitorcode}`}
                  className="opacity-55 transition hover:text-[#0E7490] hover:opacity-100 dark:hover:text-cyan-300"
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
