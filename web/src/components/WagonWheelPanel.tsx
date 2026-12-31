"use client";

import { useMemo, useState } from "react";
import { RotateCcw, Search } from "lucide-react";

export interface WagonPlayerMetric {
  player: string;
  format: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  dots: number;
  dismissals: number;
  strike_rate: number | null;
}

type ShotFilter = "all" | "boundaries" | "sixes" | "fours" | "runs" | "wickets";

interface ShotLine {
  id: string;
  outcome: "six" | "four" | "rotation" | "wicket";
  angle: number;
  distance: number;
  zone: string;
  label: string;
}

const FIELD_POSITIONS = [
  { label: "Long-off", angle: 24, r: 162 },
  { label: "Long-on", angle: -24, r: 162 },
  { label: "Cover", angle: 66, r: 122 },
  { label: "Mid-wicket", angle: -72, r: 122 },
  { label: "Point", angle: 102, r: 118 },
  { label: "Square Leg", angle: -102, r: 118 },
  { label: "Third Man", angle: 144, r: 158 },
  { label: "Fine Leg", angle: -144, r: 158 },
];

const ZONE_ANGLES = [
  { zone: "Long-off", angle: 22 },
  { zone: "Long-on", angle: -24 },
  { zone: "Extra Cover", angle: 48 },
  { zone: "Cover", angle: 68 },
  { zone: "Mid-wicket", angle: -68 },
  { zone: "Point", angle: 100 },
  { zone: "Square Leg", angle: -104 },
  { zone: "Third Man", angle: 142 },
  { zone: "Fine Leg", angle: -140 },
];

function seededRandom(seedStr: string) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildShotLines(player: WagonPlayerMetric): ShotLine[] {
  const rand = seededRandom(`${player.player}|${player.format}|${player.runs}`);
  const lines: ShotLine[] = [];

  const maxSixes = Math.min(player.sixes, 18);
  const maxFours = Math.min(player.fours, 28);
  const rotRaw = Math.max(0, player.balls - player.dots - player.fours - player.sixes);
  const maxRot = Math.min(rotRaw, 22);
  const maxWkts = Math.min(player.dismissals, 10);

  for (let i = 0; i < maxSixes; i++) {
    const z = ZONE_ANGLES[Math.floor(rand() * 5)]; // Favor straight/arc zones for 6s
    lines.push({
      id: `6-${i}`,
      outcome: "six",
      angle: z.angle + (rand() - 0.5) * 18,
      distance: 94 + rand() * 8,
      zone: z.zone,
      label: "6 runs · Lofted",
    });
  }

  for (let i = 0; i < maxFours; i++) {
    const z = ZONE_ANGLES[Math.floor(rand() * ZONE_ANGLES.length)];
    lines.push({
      id: `4-${i}`,
      outcome: "four",
      angle: z.angle + (rand() - 0.5) * 20,
      distance: 84 + rand() * 9,
      zone: z.zone,
      label: "4 runs · Boundary",
    });
  }

  for (let i = 0; i < maxRot; i++) {
    const z = ZONE_ANGLES[Math.floor(rand() * ZONE_ANGLES.length)];
    lines.push({
      id: `1-${i}`,
      outcome: "rotation",
      angle: z.angle + (rand() - 0.5) * 24,
      distance: 32 + rand() * 34,
      zone: z.zone,
      label: "1–3 runs · Strike rotation",
    });
  }

  for (let i = 0; i < maxWkts; i++) {
    const z = ZONE_ANGLES[Math.floor(rand() * ZONE_ANGLES.length)];
    lines.push({
      id: `w-${i}`,
      outcome: "wicket",
      angle: z.angle + (rand() - 0.5) * 22,
      distance: 28 + rand() * 56,
      zone: z.zone,
      label: "Wicket dismissal",
    });
  }

  return lines;
}

export function WagonWheelPanel({
  players,
  embedded = false,
}: {
  players: WagonPlayerMetric[];
  embedded?: boolean;
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [filter, setFilter] = useState<ShotFilter>("all");
  const [query, setQuery] = useState("");
  const [hovered, setHovered] = useState<ShotLine | null>(null);
  const [replaySeed, setReplaySeed] = useState(0);

  const filteredList = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return players;
    return players.filter((p) => p.player.toLowerCase().includes(q));
  }, [players, query]);

  const activePlayer = filteredList[selectedIdx] || filteredList[0] || players[0] || null;

  const allLines = useMemo(
    () => (activePlayer ? buildShotLines(activePlayer) : []),
    [activePlayer]
  );

  const visibleLines = useMemo(() => {
    return allLines.filter((l) => {
      if (filter === "boundaries") return l.outcome === "four" || l.outcome === "six";
      if (filter === "sixes") return l.outcome === "six";
      if (filter === "fours") return l.outcome === "four";
      if (filter === "runs") return l.outcome === "rotation";
      if (filter === "wickets") return l.outcome === "wicket";
      return true;
    });
  }, [allLines, filter]);

  const offLeg = useMemo(() => {
    let off = 0;
    let leg = 0;
    for (const l of visibleLines) {
      const weight = l.outcome === "six" ? 6 : l.outcome === "four" ? 4 : l.outcome === "rotation" ? 1 : 0;
      if (l.angle >= 0) off += weight;
      else leg += weight;
    }
    const tot = off + leg || 1;
    return {
      offPct: Math.round((off / tot) * 100),
      legPct: Math.round((leg / tot) * 100),
    };
  }, [visibleLines]);

  if (!activePlayer) return null;

  const cx = 220;
  const cy = 220;
  const boundaryR = 178;

  const lineColor = (o: ShotLine["outcome"]) =>
    o === "six" ? "#E11D48" : o === "four" ? "#D97706" : o === "wicket" ? "#f43f5e" : "#0E7490";

  return (
    <section
      className={
        embedded
          ? "w-full"
          : "mx-auto max-w-[1440px] px-4 pb-6 sm:px-6 lg:px-8"
      }
    >
      <div className="rounded-2xl border border-[#D3DCE8] bg-white/88 p-5 backdrop-blur-md dark:border-white/10 dark:bg-[#11182C]/88">
        {/* Header */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#0E7490] dark:text-cyan-400">
              <span>Interactive Wagon Wheel</span>
              <span className="rounded-md border border-[#D97706]/35 bg-[#D97706]/12 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-[0.06em] text-[#D97706] dark:text-[#FBBF24]">
                Modeled Zones
              </span>
            </div>
            <h2 className="mt-0.5 font-display text-[20px] font-bold tracking-[-0.02em] text-[#11182C] dark:text-cyan-50">
              {activePlayer.player}{" "}
              <span className="font-mono text-[12px] font-normal text-[#64748B] dark:text-slate-200/55">
                {activePlayer.format} · {activePlayer.runs}r ({activePlayer.balls}b) · SR{" "}
                {activePlayer.strike_rate ?? "—"}
              </span>
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!embedded && (
              <>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#64748B]" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setSelectedIdx(0);
                    }}
                    placeholder="Filter batter..."
                    className="h-8 w-40 rounded-lg border border-[#D3DCE8] bg-white pl-8 pr-2.5 text-[12px] outline-none focus:border-[#0E7490] dark:border-white/12 dark:bg-[#18223D] dark:text-cyan-50"
                  />
                </div>

                <select
                  value={activePlayer.player}
                  onChange={(e) => {
                    const idx = filteredList.findIndex((p) => p.player === e.target.value);
                    setSelectedIdx(idx >= 0 ? idx : 0);
                    setHovered(null);
                  }}
                  aria-label="Select batter for wagon wheel"
                  className="h-8 rounded-lg border border-[#D3DCE8] bg-white px-2.5 text-[12px] font-medium text-[#11182C] outline-none focus:border-[#0E7490] dark:border-white/12 dark:bg-[#18223D] dark:text-cyan-50"
                >
                  {filteredList.slice(0, 40).map((p) => (
                    <option key={`${p.player}-${p.format}`} value={p.player}>
                      {p.player} ({p.format} · {p.runs}r)
                    </option>
                  ))}
                </select>
              </>
            )}

            <button
              type="button"
              onClick={() => setReplaySeed((s) => s + 1)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#D3DCE8] bg-white px-2.5 text-[12px] font-medium text-[#11182C] transition hover:border-[#0E7490] dark:border-white/12 dark:bg-[#18223D] dark:text-cyan-50"
              title="Replay animated shot spray"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Replay
            </button>
          </div>
        </div>

        {/* Main Wagon Wheel Layout */}
        <div className="mt-4 grid items-center gap-6 lg:grid-cols-12">
          {/* SVG Canvas */}
          <div className="flex flex-col items-center lg:col-span-6">
            <div className="mb-3 flex flex-wrap items-center justify-center gap-1 rounded-lg bg-[#EBF0F7] p-1 dark:bg-white/[0.06]">
              {(
                [
                  ["all", "All Shots"],
                  ["boundaries", "4s & 6s"],
                  ["sixes", "6s"],
                  ["fours", "4s"],
                  ["runs", "1s–3s"],
                  ["wickets", "Wickets"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                    filter === key
                      ? "bg-white text-[#11182C] shadow-xs dark:bg-[#1E293B] dark:text-cyan-50"
                      : "text-[#475569] hover:text-[#11182C] dark:text-slate-200/60 dark:hover:text-cyan-50"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <svg
              key={`${activePlayer.player}-${activePlayer.format}-${filter}-${replaySeed}`}
              viewBox="0 0 440 440"
              className="h-auto w-full max-w-[390px] select-none"
              role="img"
              aria-label={`Wagon wheel for ${activePlayer.player}`}
            >
              {/* Outfield circle */}
              <circle
                cx={cx}
                cy={cy}
                r={boundaryR + 12}
                className="fill-[#E4ECF6] dark:fill-[#0D1326]"
              />
              {/* Boundary rope */}
              <circle
                cx={cx}
                cy={cy}
                r={boundaryR}
                fill="none"
                className="stroke-[#0E7490]/50 dark:stroke-cyan-400/45"
                strokeWidth="1.5"
              />
              {/* 30-yard circle */}
              <circle
                cx={cx}
                cy={cy}
                r={86}
                fill="none"
                strokeDasharray="6 6"
                className="stroke-[#0E7490]/35 dark:stroke-cyan-300/30"
                strokeWidth="1.2"
              />
              {/* 22-yard pitch strip */}
              <rect
                x={cx - 8}
                y={cy - 24}
                width={16}
                height={48}
                rx={3}
                className="fill-[#DFD1B8] stroke-[#C2B092] dark:fill-[#3C362C] dark:stroke-[#5B5243]"
                strokeWidth="1"
              />

              {/* Field position labels */}
              {FIELD_POSITIONS.map((fp) => {
                const rad = (fp.angle * Math.PI) / 180;
                const x = cx + Math.sin(rad) * fp.r;
                const y = cy + Math.cos(rad) * fp.r;
                return (
                  <text
                    key={fp.label}
                    x={x}
                    y={y}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize="9"
                    fontFamily="monospace"
                    className="fill-[#475569]/75 dark:fill-slate-200/45"
                  >
                    {fp.label}
                  </text>
                );
              })}

              {/* Animated Shot Rays */}
              {visibleLines.map((line, i) => {
                const rad = (line.angle * Math.PI) / 180;
                const r = (line.distance / 100) * boundaryR;
                const x2 = cx + Math.sin(rad) * r;
                const y2 = cy + Math.cos(rad) * r;
                const isHov = hovered?.id === line.id;
                return (
                  <g
                    key={line.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHovered(line)}
                    onMouseLeave={() => setHovered(null)}
                  >
                    <line
                      x1={cx}
                      y1={cy}
                      x2={x2}
                      y2={y2}
                      stroke={lineColor(line.outcome)}
                      strokeWidth={isHov ? 3 : line.outcome === "six" ? 2.1 : 1.5}
                      strokeOpacity={isHov ? 1 : line.outcome === "rotation" ? 0.48 : 0.85}
                      strokeLinecap="round"
                      className="animate-draw-path"
                      style={{ animationDelay: `${Math.min(i * 12, 360)}ms` }}
                    />
                    <circle
                      cx={x2}
                      cy={y2}
                      r={isHov ? 5 : line.outcome === "six" || line.outcome === "wicket" ? 3.6 : 2.6}
                      fill={lineColor(line.outcome)}
                      className="animate-pop-point"
                      style={{ animationDelay: `${Math.min(i * 12, 360) + 120}ms` }}
                    />
                  </g>
                );
              })}

              {/* Batter center dot */}
              <circle cx={cx} cy={cy} r="4.5" className="fill-[#11182C] dark:fill-cyan-50" />
            </svg>
          </div>

          {/* Right Summary Panel */}
          <div className="space-y-4 lg:col-span-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: "Total 4s", value: activePlayer.fours, tone: "text-[#D97706] dark:text-cyan-400" },
                { label: "Total 6s", value: activePlayer.sixes, tone: "text-[#E11D48] dark:text-rose-400" },
                { label: "Dots", value: activePlayer.dots, tone: "text-[#475569] dark:text-slate-200/70" },
                { label: "Dismissals", value: activePlayer.dismissals, tone: "text-[#0E7490] dark:text-cyan-400" },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-lg border border-[#DBE5F2] bg-[#FFFFFF] p-3 dark:border-white/10 dark:bg-[#0A0F1E]/70"
                >
                  <div className="font-mono text-[9.5px] uppercase tracking-wider text-[#64748B] dark:text-slate-200/50">
                    {kpi.label}
                  </div>
                  <div className={`mt-1 font-mono text-[20px] font-bold tabular-nums ${kpi.tone}`}>
                    {kpi.value}
                  </div>
                </div>
              ))}
            </div>

            {/* Off-side vs Leg-side Split */}
            <div className="rounded-lg border border-[#DBE5F2] bg-[#FFFFFF] p-4 dark:border-white/10 dark:bg-[#0A0F1E]/70">
              <div className="mb-1.5 flex justify-between font-mono text-[11px] font-semibold tabular-nums">
                <span className="text-[#0E7490] dark:text-cyan-400">
                  Off-Side {offLeg.offPct}%
                </span>
                <span className="text-[#D97706] dark:text-cyan-400">
                  Leg-Side {offLeg.legPct}%
                </span>
              </div>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-[#D3DCE8] dark:bg-white/10">
                <div
                  className="bg-[#0E7490] transition-[width] duration-300 dark:bg-cyan-400"
                  style={{ width: `${offLeg.offPct}%` }}
                />
                <div
                  className="bg-[#D97706] transition-[width] duration-300 dark:bg-cyan-400"
                  style={{ width: `${offLeg.legPct}%` }}
                />
              </div>
            </div>

            {/* Hover Shot Inspector */}
            <div className="rounded-lg border border-[#DBE5F2] bg-[#FFFFFF] p-3.5 text-[12.5px] dark:border-white/10 dark:bg-[#0A0F1E]/70">
              {hovered ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#11182C] dark:text-cyan-50">
                    {hovered.zone}
                  </span>
                  <span className="font-mono text-[11.5px] text-[#475569] dark:text-slate-200/70">
                    {hovered.label}
                  </span>
                </div>
              ) : (
                <p className="text-[#64748B] dark:text-slate-200/55">
                  Hover any shot ray on the wheel to inspect zone &amp; outcome. Showing{" "}
                  <strong>{visibleLines.length}</strong> plotted events.
                </p>
              )}
            </div>

            {/* Legend + honest data provenance note */}
            <div className="flex flex-wrap items-center gap-4 font-mono text-[10px] uppercase tracking-[0.08em] text-[#64748B] dark:text-slate-200/55">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#E11D48]" /> Six (6)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#D97706]" /> Four (4)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#0E7490]" /> 1s–3s
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#f43f5e]" /> Wicket
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-[#64748B] dark:text-slate-200/55">
              <strong>Actual vs Modeled:</strong> 4s, 6s, dots, balls, and dismissal counts reflect
              real match records. Shot directions on the wheel are{" "}
              <strong>modeled across zones</strong> for visual exploration — not real ball-tracking
              coordinates.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
