"use client";

export interface PhaseIntentSlice {
  label: string;
  oversLabel: string;
  balls: number;
  strikeRate: number | null;
  dotPct: number;
  rotationPct: number;
  boundaryPct: number;
}

export interface IntentPhaseBarProps {
  title?: string;
  sampleTier?: "established" | "moderate" | "emerging";
  phases: PhaseIntentSlice[];
  rollingRuns?: number[];
}

function clampPct(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n));
}

function normalizeTriplet(dotPct: number, rotationPct: number, boundaryPct: number) {
  const d = clampPct(dotPct);
  const r = clampPct(rotationPct);
  const b = clampPct(boundaryPct);
  const sum = d + r + b;
  if (sum <= 0) return { dot: 0, rot: 0, bnd: 0 };
  // Uniformly scale to exactly 100% so every phase bar spans identical width
  return {
    dot: (d / sum) * 100,
    rot: (r / sum) * 100,
    bnd: (b / sum) * 100,
  };
}

const TIER_STYLES: Record<string, string> = {
  established: "border-[#1B5E3F]/35 bg-[#1B5E3F]/10 text-[#1B5E3F]",
  moderate: "border-[#1B5E3F]/35 bg-[#1B5E3F]/10 text-[#34d399]",
  emerging: "border-[#38bdf8]/35 bg-[#38bdf8]/10 text-[#38bdf8]",
};

export function MicroFormSparkline({ runs }: { runs: number[] }) {
  if (!runs || runs.length < 2) {
    return (
      <span className="inline-flex h-[24px] w-[88px] shrink-0 items-center justify-end font-mono text-[10px] text-[var(--text-faint)] whitespace-nowrap">
        —
      </span>
    );
  }

  const W = 88;
  const H = 24;
  const pad = 2;
  const slice = runs.slice(-8);
  const max = Math.max(...slice, 10);
  const min = Math.min(...slice, 0);
  const span = Math.max(max - min, 1);

  const pts = slice.map((val, idx) => {
    const x = pad + (idx / Math.max(slice.length - 1, 1)) * (W - pad * 2);
    const y = H - pad - ((val - min) / span) * (H - pad * 2);
    return { x, y, val };
  });

  const d = pts
    .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");
  const last = pts[pts.length - 1];

  return (
    <svg
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      className="h-[24px] w-[88px] shrink-0 overflow-visible"
      aria-label={`Recent form: ${slice.join(", ")}`}
    >
      <path
        d={d}
        fill="none"
        stroke="#1B5E3F"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last.x} cy={last.y} r="2.5" fill="#34d399" />
    </svg>
  );
}

export function IntentPhaseBar({
  title = "Phase Intent Profile",
  sampleTier = "moderate",
  phases,
  rollingRuns,
}: IntentPhaseBarProps) {
  return (
    <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-4">
      {/* Strict Single-Row Header — Zero Wrapping */}
      <div className="mb-3 flex h-[28px] items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="truncate whitespace-nowrap text-[13px] font-semibold text-[var(--text)]">
            {title}
          </h3>
          <span
            className={`shrink-0 whitespace-nowrap rounded-[6px] border px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] ${
              TIER_STYLES[sampleTier] || TIER_STYLES.moderate
            }`}
          >
            {sampleTier}
          </span>
        </div>

        {rollingRuns && rollingRuns.length > 1 && (
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden whitespace-nowrap font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-faint)] sm:inline">
              Form
            </span>
            <MicroFormSparkline runs={rollingRuns} />
          </div>
        )}
      </div>

      {/* Uniformly Scaled Horizontal Stacked Intent Bars */}
      <div className="space-y-2.5">
        {phases.map((phase) => {
          const { dot, rot, bnd } = normalizeTriplet(
            phase.dotPct,
            phase.rotationPct,
            phase.boundaryPct
          );

          return (
            <div
              key={phase.label}
              className="grid grid-cols-[104px_minmax(0,1fr)_84px] items-center gap-3"
            >
              {/* Fixed-width Phase Label */}
              <div className="min-w-0">
                <div className="truncate whitespace-nowrap text-[12px] font-medium leading-tight text-[var(--text)]">
                  {phase.label}
                </div>
                <div className="truncate whitespace-nowrap font-mono text-[9.5px] leading-tight text-[var(--text-faint)]">
                  {phase.oversLabel} · {phase.balls}b
                </div>
              </div>

              {/* Uniform 100%-scaled stacked intent bar */}
              <div
                className="flex h-[12px] w-full overflow-hidden rounded-full bg-[#1e2b26]/80"
                title={`Dots ${phase.dotPct.toFixed(1)}% · Rotation ${phase.rotationPct.toFixed(1)}% · Attack/Boundary ${phase.boundaryPct.toFixed(1)}%`}
              >
                <div
                  className="h-full bg-[#64748b]/70 transition-[width] duration-300"
                  style={{ width: `${dot}%` }}
                />
                <div
                  className="h-full bg-[#38bdf8] transition-[width] duration-300"
                  style={{ width: `${rot}%` }}
                />
                <div
                  className="h-full bg-gradient-to-r from-[#1B5E3F] to-[#2d7a55] transition-[width] duration-300"
                  style={{ width: `${bnd}%` }}
                />
              </div>

              {/* Fixed-width Tabular SR Readout */}
              <div className="shrink-0 whitespace-nowrap text-right font-mono text-[12px] font-semibold tabular-nums text-[var(--text)]">
                {phase.strikeRate !== null ? `${phase.strikeRate.toFixed(1)} SR` : "—"}
              </div>
            </div>
          );
        })}
      </div>

      {/* Single-Row Legend */}
      <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-[var(--card-border)] pt-2.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-faint)]">
        <div className="flex items-center gap-3 whitespace-nowrap">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#64748b]/70" />
            Dots
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#38bdf8]" />
            Rotation
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#1B5E3F]" />
            Attack
          </span>
        </div>
        <span className="hidden whitespace-nowrap sm:inline">Scaled 100%</span>
      </div>
    </div>
  );
}
