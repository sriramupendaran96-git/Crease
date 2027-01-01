"use client";

import type { BowlerAllocationSlot } from "@/lib/cricketStrategy/types";

export function ScoreBars({
  items,
}: {
  items: Array<{ label: string; value: number; accent?: "cyan" | "gold" | "rose" }>;
}) {
  return (
    <div className="space-y-2">
      {items.map((item) => {
        const bar =
          item.accent === "gold"
            ? "bg-gradient-to-r from-[#D97706] to-[#FBBF24]"
            : item.accent === "rose"
            ? "bg-gradient-to-r from-[#E11D48] to-[#FB7185]"
            : "bg-gradient-to-r from-[#0E7490] to-[#22D3EE]";
        return (
          <div key={item.label} className="space-y-0.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[var(--text-muted)]">{item.label}</span>
              <span className="font-mono font-semibold tabular-nums text-[var(--text)]">
                {item.value}/100
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elev)]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${bar}`}
                style={{ width: `${Math.max(0, Math.min(100, item.value))}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function OverTimelineGrid({ allocation }: { allocation: BowlerAllocationSlot[] }) {
  if (allocation.length === 0) return null;
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-10">
      {allocation.map((slot) => {
        const phaseTone =
          slot.phase === "powerplay"
            ? "border-[#0E7490]/35 bg-[#0E7490]/10 dark:border-cyan-400/35"
            : slot.phase === "death"
            ? "border-[#E11D48]/35 bg-[#E11D48]/10 dark:border-rose-400/35"
            : "border-[#D97706]/30 bg-[#D97706]/10 dark:border-amber-400/30";
        return (
          <div
            key={slot.overNumber}
            className={`rounded-lg border p-2 text-[10.5px] ${phaseTone}`}
            title={slot.reason}
          >
            <div className="flex items-center justify-between font-mono text-[9.5px] uppercase text-[var(--text-faint)]">
              <span>Ov {slot.overNumber}</span>
              <span>{slot.phase === "powerplay" ? "PP" : slot.phase === "middle" ? "MID" : "DTH"}</span>
            </div>
            <div className="mt-0.5 truncate font-semibold text-[var(--text)]">{slot.bowler}</div>
            <div className="font-mono text-[9.5px] text-[var(--text-muted)]">
              {slot.phaseEcon !== null ? `${slot.phaseEcon} RPO` : "Low samp"} · {slot.style}
            </div>
          </div>
        );
      })}
    </div>
  );
}
