"use client";

import type { StratConfidenceLevel } from "@/lib/cricketStrategy/types";

export function ConfidenceIndicator({
  level,
  score,
  compact = false,
}: {
  level: StratConfidenceLevel;
  score?: number;
  compact?: boolean;
}) {
  const tone =
    level === "High"
      ? "border-[#0E7490]/40 bg-[#0E7490]/12 text-[#0E7490] dark:border-cyan-400/40 dark:text-[#22D3EE]"
      : level === "Moderate"
      ? "border-[#D97706]/40 bg-[#D97706]/12 text-[#B45309] dark:border-amber-400/40 dark:text-[#FBBF24]"
      : level === "Low"
      ? "border-[#E11D48]/35 bg-[#E11D48]/10 text-[#BE123C] dark:border-rose-400/35 dark:text-[#FB7185]"
      : "border-slate-500/35 bg-slate-500/10 text-slate-600 dark:text-slate-300";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-mono font-semibold ${
        compact ? "px-2 py-0.5 text-[9.5px]" : "px-2.5 py-1 text-[10.5px]"
      } ${tone}`}
      title="Data & sample-size confidence (distinct from win probability)"
    >
      <span>{level}</span>
      {score !== undefined && <span className="opacity-80">({score})</span>}
    </span>
  );
}
