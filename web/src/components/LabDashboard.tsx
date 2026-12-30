"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Award,
  Crosshair,
  Flame,
  Grid3X3,
  Info,
  MapPin,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import { AppNavbar } from "./AppNavbar";
import { DeliveryLabPanel } from "./DeliveryLabPanel";
import type { PlayerBattingMetric } from "@/lib/tacticalEngine";

interface VenueRow {
  venue: string;
  matchesPlayed: number;
  avgTotalRuns: number | null;
  globalFormatAvgRuns: number | null;
  venueBiasIndex: number | null;
  paceRpo: number | null;
  paceWktPct: number | null;
  paceBalls: number;
  spinRpo: number | null;
  spinWktPct: number | null;
  spinBalls: number;
  batFirstWinPct: number | null;
  chaseWinPct: number | null;
  decidedMatches: number;
}

interface ImpactKnock {
  player: string;
  team: string;
  opponent: string;
  venue: string;
  matchDate: string | null;
  runs: number;
  balls: number;
  sr: number;
  matchParRpo: number;
  impactScore: number;
}

interface PlayerDeepDive {
  player: string;
  format: string;
  target: PlayerBattingMetric | null;
  similar: Array<{
    player: string;
    similarityPct: number;
    runs: number;
    balls: number;
    sr: number | null;
    bpd: number | null;
    bpb: number | null;
    rotationIdx: number | null;
    dotPct: number | null;
  }>;
  dismissals: {
    buckets: Record<string, number>;
    totalDismissals: number;
    notOuts: number;
  };
  rollingForm: Array<{
    date: string | null;
    opponent: string;
    runs: number;
    balls: number;
    sr: number;
    rollingAvg: number;
  }>;
}

const DISMISSAL_COLORS: Record<string, string> = {
  Caught: "#ff6a00",
  "Bowled / LBW": "#ef4444",
  "Run Out": "#f59e0b",
  Stumped: "#38bdf8",
  Other: "#64748b",
};

function fmt(n: number | null | undefined, d = 1, suffix = ""): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  return `${Number(n).toFixed(d)}${suffix}`;
}

function BpdBpbScatter({
  data,
  selectedPlayer,
  onSelect,
}: {
  data: PlayerBattingMetric[];
  selectedPlayer: string;
  onSelect: (name: string) => void;
}) {
  const [hovered, setHovered] = useState<PlayerBattingMetric | null>(null);

  if (data.length === 0) {
    return (
      <p className="py-12 text-center text-[13px] text-[var(--text-faint)]">
        No batters match the minimum balls filter for this format.
      </p>
    );
  }

  const W = 720;
  const H = 360;
  const P = { top: 28, right: 26, bottom: 44, left: 52 };
  const plotW = W - P.left - P.right;
  const plotH = H - P.top - P.bottom;

  const bpds = data.map((d) => Number(d.bpd || 0));
  const bpbs = data.map((d) => Number(d.bpb || 0));
  const maxBpd = Math.min(Math.max(...bpds, 30) * 1.05, 110);
  const minBpd = Math.max(0, Math.min(...bpds) * 0.85);
  const maxBpb = Math.min(Math.max(...bpbs, 10) * 1.08, 30);
  const minBpb = Math.max(0, Math.min(...bpbs) * 0.85);

  const avgBpd = bpds.reduce((a, b) => a + b, 0) / bpds.length;
  const avgBpb = bpbs.reduce((a, b) => a + b, 0) / bpbs.length;

  const toX = (bpd: number) =>
    P.left + ((Math.min(bpd, maxBpd) - minBpd) / Math.max(maxBpd - minBpd, 1)) * plotW;
  // Invert Y so LOWER BPB (more frequent boundaries) is HIGHER on chart
  const toY = (bpb: number) =>
    P.top + ((Math.min(bpb, maxBpb) - minBpb) / Math.max(maxBpb - minBpb, 1)) * plotH;

  const midX = toX(avgBpd);
  const midY = toY(avgBpb);

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible">
        {/* Background Quadrant Highlight (Top-Right = Elite) */}
        <rect
          x={midX}
          y={P.top}
          width={Math.max(0, P.left + plotW - midX)}
          height={Math.max(0, midY - P.top)}
          fill="rgba(255,106,0,0.06)"
        />
        {/* Axes & Quadrant guides */}
        <line
          x1={P.left}
          y1={H - P.bottom}
          x2={W - P.right}
          y2={H - P.bottom}
          stroke="var(--card-border)"
        />
        <line
          x1={P.left}
          y1={P.top}
          x2={P.left}
          y2={H - P.bottom}
          stroke="var(--card-border)"
        />
        <line
          x1={midX}
          y1={P.top}
          x2={midX}
          y2={H - P.bottom}
          stroke="var(--card-border)"
          strokeDasharray="4 4"
        />
        <line
          x1={P.left}
          y1={midY}
          x2={W - P.right}
          y2={midY}
          stroke="var(--card-border)"
          strokeDasharray="4 4"
        />

        {/* Quadrant labels */}
        <text
          x={W - P.right - 8}
          y={P.top + 14}
          textAnchor="end"
          fill="#ff8c42"
          fontSize="10"
          fontFamily="monospace"
        >
          ELITE (HIGH BPD · LOW BPB)
        </text>
        <text
          x={P.left + 8}
          y={P.top + 14}
          fill="var(--text-faint)"
          fontSize="9.5"
          fontFamily="monospace"
        >
          BOOM OR BUST
        </text>
        <text
          x={W - P.right - 8}
          y={H - P.bottom - 8}
          textAnchor="end"
          fill="var(--text-faint)"
          fontSize="9.5"
          fontFamily="monospace"
        >
          ANCHORS
        </text>

        {/* Data points */}
        {data.map((d) => {
          const cx = toX(Number(d.bpd || 0));
          const cy = toY(Number(d.bpb || 0));
          const active = d.player === selectedPlayer || d.player === hovered?.player;
          const r = active ? 6.5 : Math.min(5.5, Math.max(3, Math.sqrt(d.runs) * 0.14));
          return (
            <circle
              key={`${d.player}-${d.format}`}
              cx={cx}
              cy={cy}
              r={r}
              fill={active ? "#ff6a00" : d.rotation_index && Number(d.rotation_index) >= 0.52 ? "#ff8c42" : "#64748b"}
              fillOpacity={active ? 1 : 0.72}
              stroke={active ? "#fff" : "transparent"}
              strokeWidth={active ? 1.5 : 0}
              className="cursor-pointer transition-all"
              onMouseEnter={() => setHovered(d)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => onSelect(d.player)}
            />
          );
        })}

        {/* Axis labels */}
        <text
          x={P.left + plotW / 2}
          y={H - 10}
          textAnchor="middle"
          fill="var(--text-muted)"
          fontSize="11"
        >
          Balls Per Dismissal (BPD) → harder to get out
        </text>
        <text
          x={14}
          y={P.top + plotH / 2}
          textAnchor="middle"
          fill="var(--text-muted)"
          fontSize="11"
          transform={`rotate(-90 14 ${P.top + plotH / 2})`}
        >
          Balls Per Boundary (BPB) ↑ faster boundaries
        </text>
      </svg>

      {hovered && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#ff6a00]/35 bg-[#ff6a00]/10 px-3.5 py-2 text-[12px]">
          <span className="font-semibold text-[var(--text)]">{hovered.player}</span>
          <span className="font-mono text-[11px] text-[var(--text-muted)]">
            {hovered.runs} runs ({hovered.balls}b) · SR {fmt(hovered.strike_rate, 1)} · BPD{" "}
            {fmt(hovered.bpd, 1)} · BPB {fmt(hovered.bpb, 1)} · Rot{" "}
            {fmt(hovered.rotation_index, 3)}
          </span>
        </div>
      )}
    </div>
  );
}

function RollingFormSparkline({
  points,
}: {
  points: PlayerDeepDive["rollingForm"];
}) {
  if (points.length === 0) {
    return (
      <p className="py-6 text-center text-[12px] text-[var(--text-faint)]">
        No batting innings found for this player in this format.
      </p>
    );
  }

  const W = 520;
  const H = 160;
  const P = { top: 18, right: 16, bottom: 26, left: 32 };
  const plotW = W - P.left - P.right;
  const plotH = H - P.top - P.bottom;
  const maxY = Math.max(...points.map((p) => Math.max(p.runs, p.rollingAvg)), 30) * 1.1;

  const toX = (i: number) =>
    points.length === 1 ? P.left + plotW / 2 : P.left + (i / (points.length - 1)) * plotW;
  const toY = (v: number) => P.top + plotH - (v / maxY) * plotH;

  const rollPath = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${toX(i).toFixed(1)},${toY(p.rollingAvg).toFixed(1)}`)
    .join(" ");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
      <line
        x1={P.left}
        y1={H - P.bottom}
        x2={W - P.right}
        y2={H - P.bottom}
        stroke="var(--card-border)"
      />
      {points.map((p, i) => {
        const x = toX(i);
        const h = Math.max(2, (p.runs / maxY) * plotH);
        return (
          <g key={`${p.date}-${i}`}>
            <rect
              x={x - 6}
              y={H - P.bottom - h}
              width={12}
              height={h}
              rx={3}
              fill="rgba(255,140,66,0.28)"
            />
            <text
              x={x}
              y={H - 8}
              textAnchor="middle"
              fontSize="9"
              fill="var(--text-faint)"
              fontFamily="monospace"
            >
              {p.runs}
            </text>
          </g>
        );
      })}
      <path d={rollPath} fill="none" stroke="#ff6a00" strokeWidth="2.5" strokeLinecap="round" />
      {points.map((p, i) => (
        <circle key={`c-${i}`} cx={toX(i)} cy={toY(p.rollingAvg)} r={3.5} fill="#ff6a00" />
      ))}
    </svg>
  );
}

export function LabDashboard() {
  const [tab, setTab] = useState<"intent" | "venues" | "impact" | "scouting" | "deliveries">("intent");
  const [format, setFormat] = useState<"T20" | "ODI" | "TEST">("T20");
  const [phase, setPhase] = useState<"all" | "pp" | "mid" | "death">("all");
  const [loading, setLoading] = useState(true);
  const [scatter, setScatter] = useState<PlayerBattingMetric[]>([]);
  const [venues, setVenues] = useState<VenueRow[]>([]);
  const [impactKnocks, setImpactKnocks] = useState<ImpactKnock[]>([]);

  // Player deep-dive state
  const [selectedPlayer, setSelectedPlayer] = useState("");
  const [playerSearch, setPlayerSearch] = useState("");
  const [deepDive, setDeepDive] = useState<PlayerDeepDive | null>(null);
  const [deepLoading, setDeepLoading] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/insights?mode=overview&format=${format}`);
      if (!res.ok) return;
      const json = await res.json();
      setScatter(json.scatter || []);
      setVenues(json.venues || []);
      setImpactKnocks(json.impactKnocks || []);
      if (!selectedPlayer && json.scatter?.length) {
        setSelectedPlayer(json.scatter[0].player);
      }
    } finally {
      setLoading(false);
    }
  }, [format, selectedPlayer]);

  useEffect(() => {
    loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [format]);

  const loadPlayerDeepDive = useCallback(
    async (name: string) => {
      if (!name) return;
      setDeepLoading(true);
      try {
        const res = await fetch(
          `/api/insights?mode=player&format=${format}&player=${encodeURIComponent(name)}`
        );
        if (res.ok) setDeepDive(await res.json());
      } finally {
        setDeepLoading(false);
      }
    },
    [format]
  );

  useEffect(() => {
    if (tab === "scouting" && selectedPlayer) {
      loadPlayerDeepDive(selectedPlayer);
    }
  }, [tab, selectedPlayer, loadPlayerDeepDive]);

  const rankedBatters = useMemo(() => {
    const list = [...scatter];
    if (phase === "pp") return list.sort((a, b) => Number(b.pp_sr ?? -1) - Number(a.pp_sr ?? -1));
    if (phase === "mid") return list.sort((a, b) => Number(b.mid_sr ?? -1) - Number(a.mid_sr ?? -1));
    if (phase === "death")
      return list.sort((a, b) => Number(b.death_sr ?? -1) - Number(a.death_sr ?? -1));
    return list.sort((a, b) => Number(b.rotation_index ?? -1) - Number(a.rotation_index ?? -1));
  }, [scatter, phase]);

  const handleSelectFromScatter = (name: string) => {
    setSelectedPlayer(name);
    setTab("scouting");
  };

  const handlePlayerSearch = async () => {
    const q = playerSearch.trim();
    if (!q) return;
    const res = await fetch(`/api/scout?mode=search&format=${format}&q=${encodeURIComponent(q)}`);
    if (!res.ok) return;
    const json = await res.json();
    if (json.players?.length) {
      setSelectedPlayer(json.players[0]);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <AppNavbar onRefresh={loadOverview} isRefreshing={loading} />

      <main className="mx-auto max-w-[1440px] px-4 pb-16 pt-6 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-6 flex flex-col gap-4 rounded-[18px] border border-[var(--card-border)] bg-[var(--card)]/90 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-1 inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#ff6a00]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Tiers 1–3 · Zero Extra API Calls</span>
            </div>
            <h1 className="text-[22px] font-semibold tracking-[-0.03em]">
              Crease Analytics Lab
            </h1>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">
              BPD vs BPB scatter, Rotation Index, Venue &amp; Toss Bias, Context-Adjusted Impact Score (0–100), Dismissal breakdown, Rolling Form, and Similarity Scouting.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {(["T20", "ODI", "TEST"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFormat(f)}
                className={`rounded-[9px] border px-3 py-1.5 font-mono text-[11px] font-medium transition ${
                  format === f
                    ? "border-[#ff6a00] bg-[#ff6a00]/15 text-[#ff8c42]"
                    : "border-[var(--card-border)] bg-[var(--bg)] text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mb-6 flex flex-wrap gap-1 rounded-[12px] border border-[var(--card-border)] bg-[var(--card)] p-1 w-fit">
          {[
            { id: "intent" as const, label: "Intent & Phases", icon: Crosshair },
            { id: "venues" as const, label: "Venue & Toss Bias", icon: MapPin },
            { id: "impact" as const, label: "Impact Score", icon: Flame },
            { id: "scouting" as const, label: "Similarity & Form", icon: Users },
            { id: "deliveries" as const, label: "Matchups & Heatmap", icon: Grid3X3 },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-[9px] px-3.5 text-[12px] font-medium transition ${
                  active
                    ? "bg-gradient-to-r from-[#ff6a00] to-[#ff8c42] text-white"
                    : "text-[var(--text-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--text)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {loading && (
          <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-10 text-center text-[13px] text-[var(--text-muted)]">
            Calculating {format} analytics from Supabase...
          </div>
        )}

        {/* TAB 1: INTENT & PHASES (TIER 1) */}
        {!loading && tab === "intent" && (
          <div className="space-y-5">
            <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[16px] font-semibold">
                    BPD vs BPB Scatter ({format})
                  </h2>
                  <p className="text-[12px] text-[var(--text-muted)]">
                    Click any dot to open their Similarity Twins, Dismissal breakdown, and Rolling Form sparkline.
                  </p>
                </div>
                <span className="font-mono text-[10.5px] text-[var(--text-faint)]">
                  {scatter.length} batters plotted
                </span>
              </div>
              <BpdBpbScatter
                data={scatter}
                selectedPlayer={selectedPlayer}
                onSelect={handleSelectFromScatter}
              />
            </div>

            {/* Phase Toggle + Leaderboard */}
            <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[16px] font-semibold">
                  Phase-by-Phase &amp; Rotation Index Leaderboard
                </h2>
                <div className="inline-flex items-center gap-1 rounded-[10px] border border-[var(--card-border)] bg-[var(--bg)] p-1">
                  {[
                    { id: "all" as const, label: "Rotation Idx" },
                    {
                      id: "pp" as const,
                      label: format === "ODI" ? "PP (1–10)" : format === "TEST" ? "Early (1–25)" : "PP (1–6)",
                    },
                    {
                      id: "mid" as const,
                      label: format === "ODI" ? "Mid (11–40)" : format === "TEST" ? "Mid (26–65)" : "Mid (7–15)",
                    },
                    {
                      id: "death" as const,
                      label: format === "ODI" ? "Death (41–50)" : format === "TEST" ? "Late (66+)" : "Death (16–20)",
                    },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPhase(p.id)}
                      className={`rounded-[7px] px-2.5 py-1 text-[11px] font-medium transition ${
                        phase === p.id
                          ? "bg-[#ff6a00]/15 text-[#ff8c42]"
                          : "text-[var(--text-muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12.5px]">
                  <thead className="border-b border-[var(--card-border)] font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-faint)]">
                    <tr>
                      <th className="py-2.5 pr-3">Player</th>
                      <th className="px-2 py-2.5 text-right">Runs (B)</th>
                      <th className="px-2 py-2.5 text-right">SR</th>
                      <th className="px-2 py-2.5 text-right">BPD</th>
                      <th className="px-2 py-2.5 text-right">BPB</th>
                      <th className="px-2 py-2.5 text-right">Dot %</th>
                      <th className="px-2 py-2.5 text-right">Bnd %</th>
                      <th className="px-2 py-2.5 text-right">Rotation</th>
                      <th className="px-2 py-2.5 text-right">PP SR</th>
                      <th className="px-2 py-2.5 text-right">Mid SR</th>
                      <th className="pl-2 py-2.5 text-right">Death SR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--card-border)]/60">
                    {rankedBatters.slice(0, 25).map((b) => (
                      <tr
                        key={`${b.player}-${b.format}`}
                        onClick={() => handleSelectFromScatter(b.player)}
                        className="cursor-pointer transition hover:bg-[var(--card-hover)]"
                      >
                        <td className="py-2.5 pr-3 font-medium text-[var(--text)]">{b.player}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-[var(--text-muted)]">
                          {b.runs} ({b.balls})
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{fmt(b.strike_rate, 1)}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{fmt(b.bpd, 1)}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{fmt(b.bpb, 1)}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{fmt(b.dot_ball_pct, 1, "%")}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{fmt(b.boundary_pct, 1, "%")}</td>
                        <td className="px-2 py-2.5 text-right font-semibold tabular-nums text-[#ff8c42]">
                          {fmt(b.rotation_index, 3)}
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{fmt(b.pp_sr, 1)}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{fmt(b.mid_sr, 1)}</td>
                        <td className="pl-2 py-2.5 text-right tabular-nums">{fmt(b.death_sr, 1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: VENUE & TOSS BIAS INDEX (TIER 2) */}
        {!loading && tab === "venues" && (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {venues.slice(0, 24).map((v) => {
                const bias = Number(v.venueBiasIndex ?? 1);
                const biasColor =
                  bias >= 1.07
                    ? "text-[#ff8c42] border-[#ff6a00]/40 bg-[#ff6a00]/10"
                    : bias <= 0.93
                    ? "text-[#38bdf8] border-[#38bdf8]/40 bg-[#38bdf8]/10"
                    : "text-[#16a34a] border-[#16a34a]/35 bg-[#16a34a]/10";
                return (
                  <div
                    key={v.venue}
                    className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-[14px] font-semibold leading-snug">{v.venue}</h3>
                        <p className="font-mono text-[10px] text-[var(--text-faint)]">
                          {v.matchesPlayed} {format} matches · Avg {fmt(v.avgTotalRuns, 0)} vs Par{" "}
                          {fmt(v.globalFormatAvgRuns, 0)}
                        </p>
                      </div>
                      <span className={`shrink-0 rounded-[8px] border px-2 py-0.5 font-mono text-[11px] font-semibold ${biasColor}`}>
                        {fmt(v.venueBiasIndex, 3)}
                      </span>
                    </div>

                    {/* Pace vs Spin Split */}
                    <div className="mt-3.5 grid grid-cols-2 gap-2.5 text-[11.5px]">
                      <div className="rounded-[10px] border border-[var(--card-border)] bg-[var(--bg)]/60 p-2.5">
                        <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[#ff8c42]">
                          Pace
                        </div>
                        <div className="mt-0.5 font-semibold tabular-nums">
                          {fmt(v.paceRpo, 2)} RPO
                        </div>
                        <div className="text-[10.5px] text-[var(--text-faint)]">
                          {fmt(v.paceWktPct, 2)}% wkt · {v.paceBalls}b
                        </div>
                      </div>
                      <div className="rounded-[10px] border border-[var(--card-border)] bg-[var(--bg)]/60 p-2.5">
                        <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[#38bdf8]">
                          Spin
                        </div>
                        <div className="mt-0.5 font-semibold tabular-nums">
                          {fmt(v.spinRpo, 2)} RPO
                        </div>
                        <div className="text-[10.5px] text-[var(--text-faint)]">
                          {fmt(v.spinWktPct, 2)}% wkt · {v.spinBalls}b
                        </div>
                      </div>
                    </div>

                    {/* Win % Bat First vs Chase */}
                    {v.batFirstWinPct !== null && v.chaseWinPct !== null && (
                      <div className="mt-3">
                        <div className="mb-1 flex justify-between font-mono text-[10px] text-[var(--text-muted)]">
                          <span>Bat 1st {v.batFirstWinPct}%</span>
                          <span>Chase {v.chaseWinPct}%</span>
                        </div>
                        <div className="flex h-2 overflow-hidden rounded-full bg-[var(--card-border)]">
                          <div
                            className="bg-gradient-to-r from-[#ff6a00] to-[#ff8c42]"
                            style={{ width: `${v.batFirstWinPct}%` }}
                          />
                          <div
                            className="bg-[#38bdf8]"
                            style={{ width: `${v.chaseWinPct}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: CONTEXT-ADJUSTED IMPACT SCORE (TIER 3) */}
        {!loading && tab === "impact" && (
          <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-5">
            <div className="mb-4 flex items-center gap-2">
              <Award className="h-4.5 w-4.5 text-[#ff6a00]" />
              <div>
                <h2 className="text-[16px] font-semibold">
                  Context-Adjusted Impact Knocks (0–100 · {format})
                </h2>
                <p className="text-[12px] text-[var(--text-muted)]">
                  Weights each knock by share of match par score and strike rate relative to the pitch scoring rate that exact day.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12.5px]">
                <thead className="border-b border-[var(--card-border)] font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-faint)]">
                  <tr>
                    <th className="py-2.5 pr-3">Player</th>
                    <th className="px-2 py-2.5">Matchup</th>
                    <th className="px-2 py-2.5">Venue</th>
                    <th className="px-2 py-2.5 text-right">Score</th>
                    <th className="px-2 py-2.5 text-right">SR</th>
                    <th className="px-2 py-2.5 text-right">Match Par</th>
                    <th className="pl-2 py-2.5 text-right">Impact</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--card-border)]/60">
                  {impactKnocks.map((k, idx) => (
                    <tr
                      key={`${k.player}-${k.matchDate}-${idx}`}
                      onClick={() => handleSelectFromScatter(k.player)}
                      className="cursor-pointer transition hover:bg-[var(--card-hover)]"
                    >
                      <td className="py-2.5 pr-3 font-medium text-[var(--text)]">{k.player}</td>
                      <td className="px-2 py-2.5 text-[var(--text-muted)]">
                        {k.team} vs {k.opponent}
                      </td>
                      <td className="max-w-[200px] truncate px-2 py-2.5 text-[var(--text-faint)]">
                        {k.venue}
                      </td>
                      <td className="px-2 py-2.5 text-right font-semibold tabular-nums">
                        {k.runs} ({k.balls})
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{fmt(k.sr, 1)}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-[var(--text-muted)]">
                        {fmt(k.matchParRpo, 2)} RPO
                      </td>
                      <td className="pl-2 py-2.5 text-right">
                        <span className="inline-flex rounded-[8px] bg-gradient-to-r from-[#ff6a00] to-[#ff8c42] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                          {k.impactScore}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: SIMILARITY ENGINE, DISMISSALS & ROLLING FORM */}
        {!loading && tab === "scouting" && (
          <div className="space-y-5">
            <div className="flex flex-col gap-3 rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-4 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-faint)]" />
                <input
                  type="text"
                  value={playerSearch}
                  onChange={(e) => setPlayerSearch(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handlePlayerSearch()}
                  placeholder="Search surname (e.g. Kohli, Yadav, Allen, Gill) & press Enter"
                  className="w-full rounded-[10px] border border-[var(--card-border)] bg-[var(--bg)] py-2 pl-9 pr-3 text-[12.5px] text-[var(--text)] outline-none focus:border-[#ff6a00]"
                />
              </div>
              <button
                type="button"
                onClick={handlePlayerSearch}
                className="rounded-[10px] bg-gradient-to-r from-[#ff6a00] to-[#ff8c42] px-4 py-2 text-[12px] font-medium text-white"
              >
                Load Player
              </button>
            </div>

            {deepLoading ? (
              <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-10 text-center text-[13px] text-[var(--text-muted)]">
                Computing similarity profile &amp; rolling form for {selectedPlayer}...
              </div>
            ) : deepDive ? (
              <div className="grid gap-5 lg:grid-cols-2">
                {/* Rolling Form Sparkline */}
                <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-5">
                  <div className="mb-3 flex items-center gap-2">
                    <Activity className="h-4 w-4 text-[#ff6a00]" />
                    <h2 className="text-[15px] font-semibold">
                      Rolling Form — {deepDive.player} ({format})
                    </h2>
                  </div>
                  <p className="mb-3 text-[11.5px] text-[var(--text-muted)]">
                    Bars = innings runs · Orange line = rolling 5-innings average.
                  </p>
                  <RollingFormSparkline points={deepDive.rollingForm} />
                </div>

                {/* Dismissal Breakdown Stacked Bar */}
                <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-5">
                  <h2 className="mb-1 text-[15px] font-semibold">
                    Dismissal Mode Breakdown
                  </h2>
                  <p className="mb-4 text-[11.5px] text-[var(--text-muted)]">
                    {deepDive.dismissals.totalDismissals} dismissals ·{" "}
                    {deepDive.dismissals.notOuts} not out innings
                  </p>

                  {deepDive.dismissals.totalDismissals > 0 ? (
                    <>
                      <div className="flex h-6 w-full overflow-hidden rounded-[8px] bg-[var(--bg)]">
                        {Object.entries(deepDive.dismissals.buckets)
                          .filter(([, count]) => count > 0)
                          .map(([label, count]) => {
                            const pct = (count / deepDive.dismissals.totalDismissals) * 100;
                            return (
                              <div
                                key={label}
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: DISMISSAL_COLORS[label] || "#64748b",
                                }}
                                title={`${label}: ${count} (${pct.toFixed(1)}%)`}
                              />
                            );
                          })}
                      </div>
                      <div className="mt-4 grid grid-cols-2 gap-2 text-[12px]">
                        {Object.entries(deepDive.dismissals.buckets).map(([label, count]) => {
                          const pct =
                            deepDive.dismissals.totalDismissals > 0
                              ? ((count / deepDive.dismissals.totalDismissals) * 100).toFixed(1)
                              : "0.0";
                          return (
                            <div
                              key={label}
                              className="flex items-center justify-between rounded-[8px] border border-[var(--card-border)] bg-[var(--bg)]/50 px-3 py-1.5"
                            >
                              <span className="flex items-center gap-2">
                                <span
                                  className="h-2.5 w-2.5 rounded-full"
                                  style={{ backgroundColor: DISMISSAL_COLORS[label] }}
                                />
                                {label}
                              </span>
                              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                                {count} ({pct}%)
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <p className="text-[12.5px] text-[var(--text-faint)]">
                      No recorded dismissals in this sample.
                    </p>
                  )}
                </div>

                {/* Similarity Scouting Twins */}
                <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-5 lg:col-span-2">
                  <div className="mb-3 flex items-center justify-between">
                    <div>
                      <h2 className="text-[15px] font-semibold">
                        Similarity / Scouting Twins for {deepDive.player}
                      </h2>
                      <p className="text-[12px] text-[var(--text-muted)]">
                        Standardized Euclidean distance across SR, BPD, BPB, Dot %, Boundary %, Rotation Index, and Phase SRs.
                      </p>
                    </div>
                  </div>
                  <div className="grid gap-3 md:grid-cols-5">
                    {deepDive.similar.map((sim) => (
                      <button
                        key={sim.player}
                        type="button"
                        onClick={() => setSelectedPlayer(sim.player)}
                        className="rounded-[14px] border border-[var(--card-border)] bg-[var(--bg)]/60 p-3.5 text-left transition hover:border-[#ff6a00]/60"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[13px] font-semibold text-[var(--text)]">
                            {sim.player}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] font-semibold text-[#ff8c42]">
                            {sim.similarityPct}%
                          </span>
                        </div>
                        <div className="mt-2 space-y-0.5 font-mono text-[10.5px] text-[var(--text-muted)]">
                          <div>SR {fmt(sim.sr, 1)} · {sim.runs}r ({sim.balls}b)</div>
                          <div>BPD {fmt(sim.bpd, 1)} · BPB {fmt(sim.bpb, 1)}</div>
                          <div>Rot {fmt(sim.rotationIdx, 3)} · Dot {fmt(sim.dotPct, 1)}%</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* TAB 5: DELIVERY-LEVEL LAB (MATCHUPS, ENTRY POINTS, OVER HEATMAP) */}
        {!loading && tab === "deliveries" && <DeliveryLabPanel format={format} />}

        {/* Transparent Data Roadmap Note */}
        <div className="mt-6 flex items-start gap-2.5 rounded-[12px] border border-[var(--card-border)] bg-[var(--card)]/60 px-4 py-3 text-[12px] text-[var(--text-muted)]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#ff8c42]" />
          <span>
            <strong className="text-[var(--text)]">Next ingestion upgrade (delivery-level):</strong>{" "}
            <em>Batter × Bowler Individual Matchup Matrix</em>, <em>Entry-Point Over Buckets</em>,{" "}
            <em>Archetype Splits (RHB vs LHB × pace/spin)</em>, and the{" "}
            <em>Bowling Over-Distribution 1–20 Heatmap</em> only need one compact Cricsheet re-parse into Supabase — zero extra API calls.
          </span>
        </div>
      </main>
    </div>
  );
}
