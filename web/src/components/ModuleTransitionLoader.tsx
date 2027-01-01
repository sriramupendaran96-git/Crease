"use client";

import { usePathname } from "next/navigation";

function getModuleLabel(pathname: string | null): { code: string; title: string; accent: string } {
  const path = pathname || "/";
  if (path.startsWith("/matches") || path.startsWith("/match/")) {
    return { code: "MOD 04", title: "Match Intelligence", accent: "#FBBF24" };
  }
  if (path.startsWith("/lab")) {
    return { code: "LAB", title: "Analytics Lab", accent: "#22D3EE" };
  }
  if (path.startsWith("/analytics")) {
    return { code: "MOD 06", title: "Advanced Analytics", accent: "#818CF8" };
  }
  if (path.startsWith("/players")) {
    return { code: "MOD 01", title: "Player Intelligence", accent: "#22D3EE" };
  }
  if (path.startsWith("/matchups")) {
    return { code: "MOD 02", title: "Matchup Engine", accent: "#FB7185" };
  }
  if (path.startsWith("/venues")) {
    return { code: "MOD 03", title: "Venue & Pitch Engine", accent: "#FBBF24" };
  }
  if (path.startsWith("/predictions")) {
    return { code: "MOD 07", title: "Crease Predict", accent: "#22D3EE" };
  }
  if (path.startsWith("/analysis")) {
    return { code: "PACING", title: "Run-Rate & Teams", accent: "#38BDF8" };
  }
  if (path.startsWith("/scout")) {
    return { code: "MOD 05", title: "AI Scout", accent: "#FBBF24" };
  }
  return { code: "HUB", title: "Match Center", accent: "#22D3EE" };
}

/**
 * Distinct inter-module broadcast transition loader (used by app/loading.tsx).
 * Intentionally DIFFERENT from the initial Netflix-style CreaseBrandLoader splash:
 * displays a sleek telemetry pitch-arc radar wipe & destination module readout
 * rather than repeating the brand logo splash on every tab switch.
 */
export function ModuleTransitionLoader() {
  const pathname = usePathname();
  const mod = getModuleLabel(pathname);

  return (
    <div
      className="mod-curtain fixed inset-0 z-[85] flex flex-col items-center justify-center bg-[#F4F7FB]/70 backdrop-blur-md dark:bg-[#0A0F1E]/72"
      role="status"
      aria-live="polite"
      aria-label={`Switching to ${mod.title}`}
    >
      {/* Top horizontal sweep rail */}
      <div
        className="mod-transition-beam"
        style={{
          backgroundImage: `linear-gradient(90deg, transparent, ${mod.accent}, #22D3EE, transparent)`,
        }}
        aria-hidden="true"
      />

      {/* Sleek Pitch-Arc Trajectory Wipe */}
      <div className="relative flex flex-col items-center gap-4 px-6">
        <svg
          viewBox="0 0 260 58"
          className="h-14 w-64 overflow-visible"
          aria-hidden="true"
        >
          {/* Baseline popping crease */}
          <line
            x1="12"
            y1="44"
            x2="248"
            y2="44"
            stroke="currentColor"
            strokeOpacity="0.18"
            strokeWidth="1.5"
            strokeDasharray="4 5"
            className="text-[#0E7490] dark:text-[#22D3EE]"
          />
          {/* Ball-tracking arc sweep */}
          <path
            d="M 16 44 Q 130 -6 244 44"
            fill="none"
            stroke={mod.accent}
            strokeWidth="2.5"
            strokeLinecap="round"
            className="mod-arc-sweep"
          />
          {/* Travelling tracer dot */}
          <circle r="4" fill={mod.accent} className="mod-arc-dot">
            <animateMotion
              dur="1.05s"
              repeatCount="indefinite"
              path="M 16 44 Q 130 -6 244 44"
            />
          </circle>
          {/* Three subtle phase markers (PP · MID · DEATH) */}
          {[56, 130, 204].map((x, idx) => (
            <circle
              key={x}
              cx={x}
              cy="44"
              r="3"
              fill={idx === 1 ? mod.accent : "currentColor"}
              className="mod-phase-pulse text-[#0E7490] dark:text-[#22D3EE]"
              style={{ animationDelay: `${idx * 160}ms` }}
            />
          ))}
        </svg>

        {/* Minimal Tactical Destination Readout */}
        <div className="flex flex-col items-center gap-1 text-center">
          <span
            className="font-mono text-[10px] font-semibold uppercase tracking-[0.26em]"
            style={{ color: mod.accent }}
          >
            {mod.code}
          </span>
          <span className="mod-label-glide font-display text-[20px] font-bold tracking-[-0.01em] text-[var(--text)]">
            {mod.title}
          </span>
        </div>
      </div>
    </div>
  );
}
