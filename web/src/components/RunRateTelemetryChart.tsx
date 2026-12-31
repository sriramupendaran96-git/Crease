"use client";

import { useMemo, useState } from "react";
import { Activity, BarChart3, TrendingUp } from "lucide-react";

export interface OverPoint {
  over: number;
  runs: number;
  wickets: number;
}

export interface InningsProgression {
  inning: number;
  team: string;
  overs: OverPoint[];
}

export interface TelemetryChartMatch {
  match_id: string;
  league: string;
  match_type: string;
  match_date: string | null;
  venue: string | null;
  team_1: string;
  team_2: string;
  result_text: string | null;
  over_progression: InningsProgression[];
}

type ChartMode = "rr" | "worm" | "manhattan";

export function RunRateTelemetryChart({
  matches,
}: {
  matches: TelemetryChartMatch[];
}) {
  const [matchIdx, setMatchIdx] = useState(0);
  const [mode, setMode] = useState<ChartMode>("rr");
  const [hoverOver, setHoverOver] = useState<number | null>(null);

  const selected = matches[matchIdx] || null;

  const series = useMemo(() => {
    if (!selected || !Array.isArray(selected.over_progression)) return null;
    const inn1 = selected.over_progression[0];
    const inn2 = selected.over_progression[1];
    if (!inn1?.overs?.length) return null;

    const maxOver = Math.max(
      ...inn1.overs.map((o) => o.over),
      ...(inn2?.overs?.map((o) => o.over) || [0]),
      1
    );

    const buildSeries = (inn?: InningsProgression) => {
      if (!inn?.overs?.length) return [];
      return inn.overs.map((pt, i) => {
        const prevRuns = i > 0 ? inn.overs[i - 1].runs : 0;
        const prevWkts = i > 0 ? inn.overs[i - 1].wickets : 0;
        const overRuns = Math.max(0, pt.runs - prevRuns);
        const wktsInOver = Math.max(0, pt.wickets - prevWkts);
        const rr = pt.over > 0 ? Number((pt.runs / pt.over).toFixed(2)) : 0;
        return {
          over: pt.over,
          cumRuns: pt.runs,
          overRuns,
          wickets: pt.wickets,
          wktsInOver,
          rr,
        };
      });
    };

    const s1 = buildSeries(inn1);
    const s2 = buildSeries(inn2);
    const isT20 =
      selected.match_type === "T20" || selected.match_type === "IT20" || maxOver <= 20;

    return {
      team1: inn1.team || selected.team_1,
      team2: inn2?.team || selected.team_2,
      s1,
      s2,
      maxOver,
      isT20,
    };
  }, [selected]);

  if (!selected || !series) {
    return null;
  }

  const W = 820;
  const H = 290;
  const P = { top: 24, right: 20, bottom: 34, left: 46 };
  const plotW = W - P.left - P.right;
  const plotH = H - P.top - P.bottom;

  const getValue = (pt: { cumRuns: number; rr: number; overRuns: number }) =>
    mode === "worm" ? pt.cumRuns : mode === "rr" ? pt.rr : pt.overRuns;

  const maxYRaw = Math.max(
    ...series.s1.map(getValue),
    ...series.s2.map(getValue),
    mode === "rr" ? 10 : mode === "worm" ? 120 : 12
  );
  const maxY = Math.ceil(maxYRaw * 1.15);

  const toX = (ov: number) =>
    P.left + ((ov - 0.5) / Math.max(series.maxOver, 1)) * plotW;
  const toY = (val: number) => P.top + plotH - (val / Math.max(maxY, 1)) * plotH;

  const makeLine = (pts: typeof series.s1) =>
    pts
      .map((p, i) => `${i === 0 ? "M" : "L"}${toX(p.over).toFixed(1)},${toY(getValue(p)).toFixed(1)}`)
      .join(" ");

  const makeArea = (pts: typeof series.s1) => {
    if (!pts.length) return "";
    const line = makeLine(pts);
    const lastX = toX(pts[pts.length - 1].over).toFixed(1);
    const firstX = toX(pts[0].over).toFixed(1);
    const baseY = (P.top + plotH).toFixed(1);
    return `${line} L${lastX},${baseY} L${firstX},${baseY} Z`;
  };

  const p1 = makeLine(series.s1);
  const p2 = makeLine(series.s2);
  const area1 = makeArea(series.s1);

  const activeOver =
    hoverOver !== null ? hoverOver : series.s1[series.s1.length - 1]?.over ?? 1;
  const pt1 = series.s1.find((p) => p.over === activeOver);
  const pt2 = series.s2.find((p) => p.over === activeOver);

  // Subtle Y grid ticks
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(maxY * f * 10) / 10);

  // Phase shaded zones (Powerplay & Death)
  const ppEnd = series.isT20 ? 6 : 10;
  const deathStart = series.isT20 ? 15 : 40;
  const barWidth = Math.max(4, (plotW / Math.max(series.maxOver, 1)) * 0.36);

  return (
    <section className="mx-auto max-w-[1440px] px-4 pb-8 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-zinc-200/80 bg-white/80 p-5 backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-900/70">
        {/* Header Row */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-emerald-500">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
              Live PostgreSQL Over-by-Over Telemetry
            </div>
            <h2 className="mt-0.5 truncate text-[18px] font-bold tracking-[-0.02em] text-zinc-900 dark:text-zinc-100">
              {series.team1} vs {series.team2}
            </h2>
            <p className="truncate font-mono text-[11px] text-zinc-500">
              {selected.match_type} · {selected.venue || "International Venue"}
              {selected.result_text ? ` · ${selected.result_text}` : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-zinc-950/70">
              {[
                { id: "rr" as const, label: "Run Rate", icon: TrendingUp },
                { id: "worm" as const, label: "Worm", icon: Activity },
                { id: "manhattan" as const, label: "Per Over", icon: BarChart3 },
              ].map((item) => {
                const Icon = item.icon;
                const active = mode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setMode(item.id)}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-medium transition ${
                      active
                        ? "bg-emerald-500 text-zinc-950"
                        : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Match Selector Pills */}
        {matches.length > 1 && (
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
            {matches.map((m, idx) => (
              <button
                key={m.match_id}
                type="button"
                onClick={() => {
                  setMatchIdx(idx);
                  setHoverOver(null);
                }}
                className={`shrink-0 rounded-lg border px-2.5 py-1 font-mono text-[10.5px] transition ${
                  idx === matchIdx
                    ? "border-emerald-500/50 bg-emerald-500/12 font-semibold text-emerald-600 dark:text-emerald-400"
                    : "border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-400"
                }`}
              >
                {m.team_1.split(" ")[0]} v {m.team_2.split(" ")[0]} ({m.match_type})
              </button>
            ))}
          </div>
        )}

        {/* Live Readout Strip */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50/80 px-3.5 py-2 font-mono text-[11.5px] tabular-nums dark:border-zinc-800 dark:bg-zinc-950/60">
          <span className="text-zinc-500">
            Over <strong className="text-zinc-900 dark:text-zinc-100">{activeOver}</strong>
          </span>
          <div className="flex flex-wrap items-center gap-4">
            {pt1 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span className="text-zinc-700 dark:text-zinc-300">{series.team1}:</span>
                <strong className="text-emerald-500">
                  {pt1.cumRuns}/{pt1.wickets}
                </strong>
                <span className="text-zinc-500">
                  ({mode === "manhattan" ? `${pt1.overRuns}r this ov` : `${pt1.rr} RPO`})
                </span>
              </span>
            )}
            {pt2 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                <span className="text-zinc-700 dark:text-zinc-300">{series.team2}:</span>
                <strong className="text-amber-500">
                  {pt2.cumRuns}/{pt2.wickets}
                </strong>
                <span className="text-zinc-500">
                  ({mode === "manhattan" ? `${pt2.overRuns}r this ov` : `${pt2.rr} RPO`})
                </span>
              </span>
            )}
          </div>
        </div>

        {/* Dynamic Animated SVG Chart */}
        <div className="mt-3">
          <svg
            key={`${selected.match_id}-${mode}`}
            viewBox={`0 0 ${W} ${H}`}
            className="h-auto w-full select-none overflow-visible"
            onMouseLeave={() => setHoverOver(null)}
          >
            <defs>
              <linearGradient id="crease-area-emerald" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Subtle Phase Shading */}
            <rect
              x={P.left}
              y={P.top}
              width={Math.max(0, toX(Math.min(ppEnd, series.maxOver)) - P.left)}
              height={plotH}
              fill="rgba(16,185,129,0.035)"
            />
            {series.maxOver > deathStart && (
              <rect
                x={toX(deathStart)}
                y={P.top}
                width={Math.max(0, W - P.right - toX(deathStart))}
                height={plotH}
                fill="rgba(244,63,94,0.04)"
              />
            )}

            {/* Y Grid Lines & Labels */}
            {yTicks.map((t) => {
              const y = toY(t);
              return (
                <g key={t}>
                  <line
                    x1={P.left}
                    y1={y}
                    x2={W - P.right}
                    y2={y}
                    stroke="currentColor"
                    strokeDasharray="3 5"
                    className="text-zinc-200 dark:text-zinc-800"
                  />
                  <text
                    x={P.left - 8}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="10"
                    fontFamily="monospace"
                    className="fill-zinc-500"
                  >
                    {t}
                  </text>
                </g>
              );
            })}

            {/* Phase labels */}
            <text
              x={P.left + 8}
              y={P.top + 12}
              fontSize="9"
              fontFamily="monospace"
              className="fill-emerald-500/70"
            >
              POWERPLAY
            </text>
            {series.maxOver > deathStart && (
              <text
                x={W - P.right - 8}
                y={P.top + 12}
                textAnchor="end"
                fontSize="9"
                fontFamily="monospace"
                className="fill-rose-400/75"
              >
                DEATH
              </text>
            )}

            {/* LINE / AREA MODES (Run Rate & Worm) */}
            {mode !== "manhattan" && (
              <>
                <path d={area1} fill="url(#crease-area-emerald)" />
                <path
                  d={p1}
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="animate-draw-line"
                />
                {p2 && (
                  <path
                    d={p2}
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="animate-draw-line"
                  />
                )}

                {/* Wicket fall dots */}
                {series.s1
                  .filter((p) => p.wktsInOver > 0)
                  .map((p) => (
                    <g key={`w1-${p.over}`}>
                      <circle
                        cx={toX(p.over)}
                        cy={toY(getValue(p))}
                        r="4"
                        fill="#f43f5e"
                        stroke="#09090b"
                        strokeWidth="1.2"
                      />
                    </g>
                  ))}
                {series.s2
                  .filter((p) => p.wktsInOver > 0)
                  .map((p) => (
                    <circle
                      key={`w2-${p.over}`}
                      cx={toX(p.over)}
                      cy={toY(getValue(p))}
                      r="3.8"
                      fill="#f43f5e"
                      stroke="#09090b"
                      strokeWidth="1.2"
                    />
                  ))}
              </>
            )}

            {/* MANHATTAN BAR MODE */}
            {mode === "manhattan" &&
              series.s1.map((p, idx) => {
                const h1 = Math.max(2, (p.overRuns / maxY) * plotH);
                const p2Item = series.s2.find((q) => q.over === p.over);
                const h2 = p2Item ? Math.max(2, (p2Item.overRuns / maxY) * plotH) : 0;
                const cx = toX(p.over);
                return (
                  <g key={`b-${p.over}`}>
                    <rect
                      x={cx - barWidth - 1}
                      y={P.top + plotH - h1}
                      width={barWidth}
                      height={h1}
                      rx={2.5}
                      fill="#10b981"
                      fillOpacity={activeOver === p.over ? 1 : 0.78}
                      className="animate-bar-grow"
                      style={{ animationDelay: `${idx * 18}ms` }}
                    />
                    {p2Item && (
                      <rect
                        x={cx + 1}
                        y={P.top + plotH - h2}
                        width={barWidth}
                        height={h2}
                        rx={2.5}
                        fill="#fbbf24"
                        fillOpacity={activeOver === p.over ? 1 : 0.72}
                        className="animate-bar-grow"
                        style={{ animationDelay: `${idx * 18 + 60}ms` }}
                      />
                    )}
                    {p.wktsInOver > 0 && (
                      <circle
                        cx={cx - barWidth / 2 - 1}
                        cy={Math.max(P.top + 4, P.top + plotH - h1 - 6)}
                        r="3"
                        fill="#f43f5e"
                      />
                    )}
                    {p2Item && p2Item.wktsInOver > 0 && (
                      <circle
                        cx={cx + barWidth / 2 + 1}
                        cy={Math.max(P.top + 4, P.top + plotH - h2 - 6)}
                        r="3"
                        fill="#f43f5e"
                      />
                    )}
                  </g>
                );
              })}

            {/* Interactive Hover Crosshair + Pulsing Active Halos */}
            <line
              x1={toX(activeOver)}
              y1={P.top}
              x2={toX(activeOver)}
              y2={P.top + plotH}
              stroke="#10b981"
              strokeOpacity="0.45"
              strokeDasharray="3 3"
            />
            {mode !== "manhattan" && pt1 && (
              <g>
                <circle
                  cx={toX(pt1.over)}
                  cy={toY(getValue(pt1))}
                  r="6"
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="1.5"
                  className="animate-pulse-halo"
                />
                <circle
                  cx={toX(pt1.over)}
                  cy={toY(getValue(pt1))}
                  r="4.5"
                  fill="#10b981"
                  stroke="#09090b"
                  strokeWidth="1.5"
                />
              </g>
            )}
            {mode !== "manhattan" && pt2 && (
              <circle
                cx={toX(pt2.over)}
                cy={toY(getValue(pt2))}
                r="4.5"
                fill="#fbbf24"
                stroke="#09090b"
                strokeWidth="1.5"
              />
            )}

            {/* X-axis ticks */}
            {Array.from({ length: series.maxOver }, (_, i) => i + 1)
              .filter((o) =>
                series.maxOver <= 20 ? o === 1 || o % 5 === 0 : o === 1 || o % 10 === 0 || o === series.maxOver
              )
              .map((o) => (
                <text
                  key={`x-${o}`}
                  x={toX(o)}
                  y={H - 12}
                  textAnchor="middle"
                  fontSize="10"
                  fontFamily="monospace"
                  className="fill-zinc-500"
                >
                  Ov {o}
                </text>
              ))}

            {/* Invisible hover hit targets per over */}
            {Array.from({ length: series.maxOver }, (_, i) => i + 1).map((o) => (
              <rect
                key={`hit-${o}`}
                x={toX(o) - plotW / Math.max(series.maxOver, 1) / 2}
                y={P.top}
                width={plotW / Math.max(series.maxOver, 1)}
                height={plotH}
                fill="transparent"
                className="cursor-crosshair"
                onMouseEnter={() => setHoverOver(o)}
              />
            ))}
          </svg>
        </div>

        {/* Minimal Legend */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.08em] text-zinc-500">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              {series.team1}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              {series.team2}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-rose-500" />
              Wicket
            </span>
          </div>
          <span>Hover any over to inspect</span>
        </div>
      </div>
    </section>
  );
}
