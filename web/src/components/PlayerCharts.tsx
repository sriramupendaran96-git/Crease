"use client";

import { useState } from "react";
import type { DnaAxis } from "@/lib/playerDna";

export function PlayerDnaRadar({
  axesA,
  labelA,
  axesB,
  labelB,
}: {
  axesA: DnaAxis[];
  labelA: string;
  axesB?: DnaAxis[] | null;
  labelB?: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const size = 320;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 104;
  const n = axesA.length || 6;

  const pointAt = (idx: number, score: number) => {
    const angle = (Math.PI * 2 * idx) / n - Math.PI / 2;
    const r = (Math.max(8, Math.min(100, score)) / 100) * maxR;
    return { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r };
  };

  const toPolygon = (axes: DnaAxis[]) =>
    axes.map((ax, i) => {
      const p = pointAt(i, ax.score);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    }).join(" ");

  const rings = [25, 50, 75, 100];

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="h-auto w-full max-w-[320px] select-none"
        role="img"
        aria-label={`Player DNA Radar for ${labelA}${labelB ? ` vs ${labelB}` : ""}`}
      >
        {/* Concentric grid polygons */}
        {rings.map((ring) => (
          <polygon
            key={ring}
            points={Array.from({ length: n }, (_, i) => {
              const p = pointAt(i, ring);
              return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
            }).join(" ")}
            fill="none"
            className="stroke-[#CBD5E1] dark:stroke-white/12"
            strokeWidth="1"
            strokeDasharray={ring === 100 ? undefined : "3 3"}
          />
        ))}

        {/* Spoke axes & labels */}
        {axesA.map((ax, i) => {
          const outer = pointAt(i, 100);
          const lbl = pointAt(i, 124);
          const active = hoveredIdx === i;
          return (
            <g
              key={ax.label}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <line
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                className={active ? "stroke-[#0E7490] dark:stroke-[#22D3EE]" : "stroke-[#CBD5E1]/80 dark:stroke-white/10"}
                strokeWidth={active ? 1.5 : 1}
              />
              <text
                x={lbl.x}
                y={lbl.y}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize="10.5"
                fontFamily="monospace"
                className={
                  active
                    ? "fill-[#0E7490] font-bold dark:fill-[#22D3EE]"
                    : "fill-[#475569] dark:fill-slate-300"
                }
              >
                {ax.label}
              </text>
            </g>
          );
        })}

        {/* Comparison Player B polygon (Warm Gold) */}
        {axesB && axesB.length === n && (
          <g>
            <polygon
              points={toPolygon(axesB)}
              fill="rgba(251, 191, 36, 0.16)"
              stroke="#F59E0B"
              strokeWidth="2"
              className="transition-all duration-300"
            />
            {axesB.map((ax, i) => {
              const p = pointAt(i, ax.score);
              return (
                <circle
                  key={`b-${ax.label}`}
                  cx={p.x}
                  cy={p.y}
                  r={hoveredIdx === i ? 5 : 3.2}
                  fill="#FBBF24"
                  className="animate-pop-point"
                />
              );
            })}
          </g>
        )}

        {/* Primary Player A polygon (Electric Cyan) */}
        <g>
          <polygon
            points={toPolygon(axesA)}
            fill="rgba(34, 211, 238, 0.2)"
            className="stroke-[#0E7490] dark:stroke-[#22D3EE] transition-all duration-300"
            strokeWidth="2.2"
          />
          {axesA.map((ax, i) => {
            const p = pointAt(i, ax.score);
            return (
              <circle
                key={`a-${ax.label}`}
                cx={p.x}
                cy={p.y}
                r={hoveredIdx === i ? 5.5 : 3.6}
                className="animate-pop-point fill-[#0E7490] stroke-white dark:fill-[#22D3EE] dark:stroke-[#0A0F1E]"
                strokeWidth="1.5"
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            );
          })}
        </g>
      </svg>

      {/* Legend & Interactive Hover Detail */}
      <div className="mt-2 flex flex-wrap items-center justify-center gap-4 font-mono text-[11px]">
        <span className="inline-flex items-center gap-1.5 text-[var(--text)]">
          <span className="h-2.5 w-2.5 rounded-full bg-[#0E7490] dark:bg-[#22D3EE]" />
          {labelA}
        </span>
        {labelB && axesB && (
          <span className="inline-flex items-center gap-1.5 text-[var(--text)]">
            <span className="h-2.5 w-2.5 rounded-full bg-[#FBBF24]" />
            {labelB}
          </span>
        )}
      </div>

      <div className="mt-2 min-h-[22px] text-center font-mono text-[11px] text-[var(--text-muted)]">
        {hoveredIdx !== null && axesA[hoveredIdx] ? (
          <span>
            <strong className="text-[var(--text)]">{axesA[hoveredIdx].label}:</strong>{" "}
            <span className="text-[#0E7490] dark:text-[#22D3EE]">
              {axesA[hoveredIdx].score}/100 ({axesA[hoveredIdx].detail})
            </span>
            {axesB && axesB[hoveredIdx] && (
              <>
                {" "}vs{" "}
                <span className="text-[#D97706] dark:text-[#FBBF24]">
                  {axesB[hoveredIdx].score}/100 ({axesB[hoveredIdx].detail})
                </span>
              </>
            )}
          </span>
        ) : (
          <span>Hover any axis to inspect exact DNA score &amp; stat</span>
        )}
      </div>
    </div>
  );
}

export function RollingFormSparkline({
  points,
}: {
  points: Array<{
    date: string | null;
    opponent: string;
    runs: number;
    balls: number;
    sr: number;
    rollingAvg: number;
  }>;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (points.length === 0) {
    return (
      <p className="py-8 text-center text-xs text-[var(--text-faint)]">
        No recent innings logged for this format.
      </p>
    );
  }

  const W = 520;
  const H = 170;
  const pad = { top: 18, right: 16, bottom: 26, left: 32 };
  const maxY = Math.max(...points.map((p) => Math.max(p.runs, p.rollingAvg)), 30);

  const toX = (i: number) =>
    pad.left + (points.length === 1 ? (W - pad.left - pad.right) / 2 : (i / (points.length - 1)) * (W - pad.left - pad.right));
  const toY = (v: number) => H - pad.bottom - (v / maxY) * (H - pad.top - pad.bottom);

  const path = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${toY(p.rollingAvg).toFixed(1)}`)
    .join(" ");

  const barW = Math.max(10, Math.min(26, (W - pad.left - pad.right) / Math.max(points.length * 1.9, 1)));

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full select-none">
        {[0, 0.5, 1].map((t) => {
          const val = Math.round(maxY * t);
          return (
            <g key={t}>
              <line
                x1={pad.left}
                x2={W - pad.right}
                y1={toY(val)}
                y2={toY(val)}
                className="stroke-[#CBD5E1]/70 dark:stroke-white/10"
                strokeDasharray="3 3"
              />
              <text
                x={pad.left - 6}
                y={toY(val) + 3}
                textAnchor="end"
                fontSize="9.5"
                fontFamily="monospace"
                className="fill-[#64748B] dark:fill-slate-400"
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* Individual innings bars */}
        {points.map((p, i) => {
          const x = toX(i) - barW / 2;
          const y = toY(p.runs);
          const h = Math.max(2, H - pad.bottom - y);
          return (
            <rect
              key={`bar-${i}`}
              x={x}
              y={y}
              width={barW}
              height={h}
              rx={3}
              className={
                hoverIdx === i
                  ? "fill-[#0E7490]/55 dark:fill-[#22D3EE]/45"
                  : "fill-[#0E7490]/22 dark:fill-[#22D3EE]/18"
              }
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
            />
          );
        })}

        {/* Rolling average line */}
        <path
          d={path}
          fill="none"
          className="animate-draw-path stroke-[#D97706] dark:stroke-[#FBBF24]"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {points.map((p, i) => (
          <circle
            key={`dot-${i}`}
            cx={toX(i)}
            cy={toY(p.rollingAvg)}
            r={hoverIdx === i ? 5 : 3.2}
            className="cursor-pointer fill-[#D97706] stroke-white dark:fill-[#FBBF24] dark:stroke-[#0A0F1E]"
            strokeWidth="1.5"
            onMouseEnter={() => setHoverIdx(i)}
            onMouseLeave={() => setHoverIdx(null)}
          />
        ))}
      </svg>

      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] text-[var(--text-muted)]">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#0E7490]/35 dark:bg-[#22D3EE]/30" /> Runs
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full bg-[#D97706] dark:bg-[#FBBF24]" /> 5-inn Rolling Avg
          </span>
        </div>
        {hoverIdx !== null && points[hoverIdx] && (
          <span className="text-[var(--text)]">
            {points[hoverIdx].date || "Match"} vs {points[hoverIdx].opponent}:{" "}
            <strong>
              {points[hoverIdx].runs} ({points[hoverIdx].balls})
            </strong>{" "}
            · Avg {points[hoverIdx].rollingAvg}
          </span>
        )}
      </div>
    </div>
  );
}

export function DismissalBreakdownBar({
  buckets,
  totalDismissals,
  notOuts,
}: {
  buckets: Record<string, number>;
  totalDismissals: number;
  notOuts: number;
}) {
  const palette: Record<string, string> = {
    Caught: "bg-[#0E7490] dark:bg-[#22D3EE]",
    "Bowled / LBW": "bg-[#E11D48] dark:bg-[#FB7185]",
    "Run Out": "bg-[#D97706] dark:bg-[#FBBF24]",
    Stumped: "bg-indigo-500",
    Other: "bg-slate-400",
  };

  if (totalDismissals === 0) {
    return (
      <p className="py-4 text-xs text-[var(--text-faint)]">
        No dismissals recorded in this format ({notOuts} not out).
      </p>
    );
  }

  const entries = Object.entries(buckets).filter(([, v]) => v > 0);

  return (
    <div className="space-y-3">
      <div className="flex h-4 w-full overflow-hidden rounded-full bg-[var(--card-border)]/45">
        {entries.map(([label, count]) => (
          <div
            key={label}
            className={`${palette[label] || "bg-slate-400"} h-full transition-all duration-300`}
            style={{ width: `${(count / totalDismissals) * 100}%` }}
            title={`${label}: ${count} (${Math.round((count / totalDismissals) * 100)}%)`}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-3 text-[11.5px]">
        {entries.map(([label, count]) => (
          <span key={label} className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
            <span className={`h-2.5 w-2.5 rounded-full ${palette[label] || "bg-slate-400"}`} />
            <strong className="text-[var(--text)]">{label}:</strong> {count} (
            {Math.round((count / totalDismissals) * 100)}%)
          </span>
        ))}
        <span className="font-mono text-[10.5px] text-[var(--text-faint)]">
          · {notOuts} Not Out
        </span>
      </div>
    </div>
  );
}

export function OverHeatmapGrid({
  cells,
}: {
  cells: Array<{
    over: number;
    balls: number;
    runs: number;
    wickets: number;
    spells: number;
    economy: number | null;
  }>;
}) {
  const maxSp = Math.max(...cells.map((c) => c.spells), 1);
  return (
    <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
      {cells.map((cell) => {
        const intensity = cell.spells / maxSp;
        const bg =
          cell.spells === 0
            ? "rgba(14,116,144,0.06)"
            : `rgba(14,116,144,${(0.18 + intensity * 0.65).toFixed(2)})`;
        return (
          <div
            key={cell.over}
            style={{ backgroundColor: bg }}
            className="rounded-[10px] border border-[var(--card-border)] p-2 text-center transition hover:border-[#22D3EE]"
            title={`Over ${cell.over}: ${cell.spells} spells, ${cell.balls}b, ${cell.wickets} wkts, Econ ${cell.economy ?? "—"}`}
          >
            <div className="font-mono text-[10px] font-semibold text-[var(--text)]">
              Ov {cell.over}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold tabular-nums text-[var(--text)]">
              {cell.spells}x
            </div>
            <div className="font-mono text-[9.5px] text-[var(--text)]/75">
              {cell.wickets}w · {cell.economy ?? "—"}
            </div>
          </div>
        );
      })}
    </div>
  );
}
