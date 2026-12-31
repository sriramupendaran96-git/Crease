"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Flame, Grid3X3, Search, Swords } from "lucide-react";

interface MatchupRow {
  batter: string;
  bowler: string;
  runs: number;
  balls: number;
  dots: number;
  fours: number;
  sixes: number;
  dismissals: number;
  sr: number;
  dotPct: number;
}

interface EntryBucket {
  bucket: string;
  inns: number;
  runs: number;
  balls: number;
  avg: number | null;
  sr: number;
  dotPct: number;
  bndPct: number;
}

interface OverCell {
  over: number;
  balls: number;
  runs: number;
  wickets: number;
  spells: number;
  economy: number | null;
}

export function DeliveryLabPanel({ format }: { format: "T20" | "ODI" | "TEST" }) {
  const [subTab, setSubTab] = useState<"matchups" | "entry" | "heatmap">("matchups");
  const [missing, setMissing] = useState(false);

  // Matchup Matrix
  const [batterQuery, setBatterQuery] = useState("V Kohli");
  const [batterSuggested, setBatterSuggested] = useState<string[]>([]);
  const [matchups, setMatchups] = useState<MatchupRow[]>([]);
  const [bowlerFilter, setBowlerFilter] = useState("");
  const [loadingMatchups, setLoadingMatchups] = useState(false);

  // Entry Points
  const [entryPlayer, setEntryPlayer] = useState("");
  const [entryBuckets, setEntryBuckets] = useState<EntryBucket[]>([]);
  const [collapse, setCollapse] = useState<{
    inns: number;
    runs: number;
    balls: number;
    avg: number | null;
    sr: number;
  } | null>(null);
  const [loadingEntry, setLoadingEntry] = useState(false);

  // Bowler Over Heatmap
  const [bowlerQuery, setBowlerQuery] = useState("JJ Bumrah");
  const [bowlerSuggested, setBowlerSuggested] = useState<string[]>([]);
  const [overCells, setOverCells] = useState<OverCell[]>([]);
  const [bowlerRole, setBowlerRole] = useState("");
  const [loadingHeatmap, setLoadingHeatmap] = useState(false);

  const loadSuggestions = useCallback(async () => {
    const [mRes, hRes] = await Promise.all([
      fetch(`/api/deliveries?mode=matchups&format=${format}`),
      fetch(`/api/deliveries?mode=heatmap&format=${format}`),
    ]);
    if (mRes.ok) {
      const mj = await mRes.json();
      if (mj.missing) {
        setMissing(true);
        return;
      }
      setMissing(false);
      setBatterSuggested(mj.suggested || []);
    }
    if (hRes.ok) {
      const hj = await hRes.json();
      if (!hj.missing) setBowlerSuggested(hj.suggested || []);
    }
  }, [format]);

  const loadMatchups = useCallback(
    async (name: string) => {
      if (!name.trim()) return;
      setLoadingMatchups(true);
      try {
        const res = await fetch(
          `/api/deliveries?mode=matchups&format=${format}&player=${encodeURIComponent(name.trim())}`
        );
        if (res.ok) {
          const json = await res.json();
          setMissing(Boolean(json.missing));
          setMatchups(json.rows || []);
        }
      } finally {
        setLoadingMatchups(false);
      }
    },
    [format]
  );

  const loadEntry = useCallback(
    async (name: string) => {
      setLoadingEntry(true);
      try {
        const res = await fetch(
          `/api/deliveries?mode=entry&format=${format}&player=${encodeURIComponent(name.trim())}`
        );
        if (res.ok) {
          const json = await res.json();
          setMissing(Boolean(json.missing));
          setEntryBuckets(json.buckets || []);
          setCollapse(json.collapse || null);
        }
      } finally {
        setLoadingEntry(false);
      }
    },
    [format]
  );

  const loadHeatmap = useCallback(
    async (name: string) => {
      if (!name.trim()) return;
      setLoadingHeatmap(true);
      try {
        const res = await fetch(
          `/api/deliveries?mode=heatmap&format=${format}&player=${encodeURIComponent(name.trim())}`
        );
        if (res.ok) {
          const json = await res.json();
          setMissing(Boolean(json.missing));
          setOverCells(json.overs || []);
          setBowlerRole(json.role || "");
        }
      } finally {
        setLoadingHeatmap(false);
      }
    },
    [format]
  );

  useEffect(() => {
    loadSuggestions();
  }, [loadSuggestions]);

  useEffect(() => {
    if (subTab === "matchups") loadMatchups(batterQuery);
    if (subTab === "entry") loadEntry(entryPlayer);
    if (subTab === "heatmap") loadHeatmap(bowlerQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab, format]);

  if (missing) {
    return (
      <div className="rounded-[16px] border border-[#1B5E3F]/35 bg-[#1B5E3F]/8 p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#34d399]" />
          <div>
            <h3 className="text-[15px] font-semibold text-[var(--text)]">
              Delivery-level tables not activated in Supabase yet
            </h3>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">
              Run <code className="rounded bg-[var(--bg)] px-1.5 py-0.5 font-mono text-[11px] text-[#34d399]">delivery_analytics_schema.sql</code> in Supabase SQL Editor, then run{" "}
              <code className="rounded bg-[var(--bg)] px-1.5 py-0.5 font-mono text-[11px] text-[#34d399]">.\.venv\Scripts\python.exe sync_cricsheet_deliveries.py</code>{" "}
              to unlock Individual Matchup Matrix, Entry-Point Analysis, and the Bowling Over-Distribution Heatmap.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const filteredMatchups = matchups.filter((m) =>
    m.bowler.toLowerCase().includes(bowlerFilter.trim().toLowerCase())
  );
  const maxSpells = Math.max(...overCells.map((c) => c.spells), 1);

  return (
    <div className="space-y-5">
      <div className="inline-flex flex-wrap gap-1 rounded-[12px] border border-[var(--card-border)] bg-[var(--card)] p-1">
        {[
          { id: "matchups" as const, label: "Matchup Matrix", icon: Swords },
          { id: "entry" as const, label: "Entry-Point Analysis", icon: Flame },
          { id: "heatmap" as const, label: "Over Heatmap", icon: Grid3X3 },
        ].map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-[9px] px-3 text-[12px] font-medium transition ${
                active
                  ? "bg-[var(--text)] text-[var(--bg)]"
                  : "text-[var(--text-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--text)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1) Individual Matchup Matrix */}
      {subTab === "matchups" && (
        <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-faint)]" />
              <input
                type="text"
                value={batterQuery}
                onChange={(e) => setBatterQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && loadMatchups(batterQuery)}
                placeholder="Exact Cricsheet batter name (e.g. V Kohli, RG Sharma, SA Yadav)"
                className="w-full rounded-[10px] border border-[var(--card-border)] bg-[var(--bg)] py-2 pl-9 pr-3 text-[12.5px] outline-none focus:border-[#1B5E3F]"
              />
            </div>
            <input
              type="text"
              value={bowlerFilter}
              onChange={(e) => setBowlerFilter(e.target.value)}
              placeholder="Filter bowler..."
              className="rounded-[10px] border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 text-[12.5px] outline-none focus:border-[#1B5E3F] sm:w-52"
            />
            <button
              type="button"
              onClick={() => loadMatchups(batterQuery)}
              className="rounded-[10px] bg-gradient-to-r from-[#1B5E3F] to-[#2d7a55] px-4 py-2 text-[12px] font-medium text-white"
            >
              Load Matrix
            </button>
          </div>

          {batterSuggested.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-1.5">
              {batterSuggested.slice(0, 8).map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    setBatterQuery(name);
                    loadMatchups(name);
                  }}
                  className="rounded-full border border-[var(--card-border)] bg-[var(--bg)]/60 px-2.5 py-1 text-[11px] text-[var(--text-muted)] transition hover:border-[#1B5E3F]/50 hover:text-[var(--text)]"
                >
                  {name}
                </button>
              ))}
            </div>
          )}

          {loadingMatchups ? (
            <p className="py-8 text-center text-[13px] text-[var(--text-muted)]">
              Loading head-to-head matrix...
            </p>
          ) : filteredMatchups.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12.5px]">
                <thead className="border-b border-[var(--card-border)] font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-faint)]">
                  <tr>
                    <th className="py-2 pr-3">Bowler</th>
                    <th className="px-2 py-2 text-right">Runs (B)</th>
                    <th className="px-2 py-2 text-right">SR</th>
                    <th className="px-2 py-2 text-right">Dots %</th>
                    <th className="px-2 py-2 text-right">4s / 6s</th>
                    <th className="pl-2 py-2 text-right">Outs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--card-border)]/60">
                  {filteredMatchups.map((m) => (
                    <tr key={m.bowler} className="hover:bg-[var(--card-hover)]">
                      <td className="py-2 pr-3 font-medium">{m.bowler}</td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {m.runs} ({m.balls})
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">{m.sr.toFixed(1)}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-[var(--text-muted)]">
                        {m.dotPct.toFixed(1)}%
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {m.fours} / {m.sixes}
                      </td>
                      <td
                        className={`pl-2 py-2 text-right font-semibold tabular-nums ${
                          m.dismissals > 0 ? "text-[#B83232]" : "text-[var(--text-faint)]"
                        }`}
                      >
                        {m.dismissals}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="py-8 text-center text-[12.5px] text-[var(--text-faint)]">
              No matchup rows found for &ldquo;{batterQuery}&rdquo; in {format}.
            </p>
          )}
        </div>
      )}

      {/* 2) Entry-Point Analysis */}
      {subTab === "entry" && (
        <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={entryPlayer}
              onChange={(e) => setEntryPlayer(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && loadEntry(entryPlayer)}
              placeholder="Leave blank for all batters, or enter name (e.g. V Kohli)"
              className="flex-1 rounded-[10px] border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 text-[12.5px] outline-none focus:border-[#1B5E3F]"
            />
            <button
              type="button"
              onClick={() => loadEntry(entryPlayer)}
              className="rounded-[10px] bg-gradient-to-r from-[#1B5E3F] to-[#2d7a55] px-4 py-2 text-[12px] font-medium text-white"
            >
              Analyze Entry Points
            </button>
          </div>

          {loadingEntry ? (
            <p className="py-8 text-center text-[13px] text-[var(--text-muted)]">
              Calculating entry-point splits...
            </p>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {entryBuckets.map((b) => (
                  <div
                    key={b.bucket}
                    className="rounded-[14px] border border-[var(--card-border)] bg-[var(--bg)]/60 p-4"
                  >
                    <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#34d399]">
                      Overs {b.bucket}
                    </div>
                    <div className="mt-1 text-[22px] font-semibold tabular-nums">
                      {b.sr.toFixed(1)} SR
                    </div>
                    <div className="mt-1 space-y-0.5 text-[11.5px] text-[var(--text-muted)]">
                      <div>{b.inns} inn · {b.runs}r ({b.balls}b)</div>
                      <div>Avg {b.avg ?? "—"} · Dots {b.dotPct}% · Bnd {b.bndPct}%</div>
                    </div>
                  </div>
                ))}
              </div>

              {collapse && collapse.inns > 0 && (
                <div className="rounded-[12px] border border-[#B83232]/30 bg-[#B83232]/8 p-4 text-[13px]">
                  <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#B83232]">
                    After Collapse (≥2 wickets in prior 18 balls)
                  </span>
                  <div className="mt-1 font-medium">
                    {collapse.inns} innings · {collapse.runs} runs ({collapse.balls} balls) · Avg{" "}
                    {collapse.avg ?? "—"} · SR {collapse.sr.toFixed(1)}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3) Bowling Over-Distribution Heatmap */}
      {subTab === "heatmap" && (
        <div className="rounded-[16px] border border-[var(--card-border)] bg-[var(--card)] p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={bowlerQuery}
              onChange={(e) => setBowlerQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && loadHeatmap(bowlerQuery)}
              placeholder="Bowler name (e.g. JJ Bumrah, RA Jadeja, MA Starc)"
              className="flex-1 rounded-[10px] border border-[var(--card-border)] bg-[var(--bg)] px-3 py-2 text-[12.5px] outline-none focus:border-[#1B5E3F]"
            />
            <button
              type="button"
              onClick={() => loadHeatmap(bowlerQuery)}
              className="rounded-[10px] bg-gradient-to-r from-[#1B5E3F] to-[#2d7a55] px-4 py-2 text-[12px] font-medium text-white"
            >
              Load Heatmap
            </button>
          </div>

          {bowlerSuggested.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-1.5">
              {bowlerSuggested.slice(0, 8).map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    setBowlerQuery(name);
                    loadHeatmap(name);
                  }}
                  className="rounded-full border border-[var(--card-border)] bg-[var(--bg)]/60 px-2.5 py-1 text-[11px] text-[var(--text-muted)] transition hover:border-[#1B5E3F]/50 hover:text-[var(--text)]"
                >
                  {name}
                </button>
              ))}
            </div>
          )}

          {loadingHeatmap ? (
            <p className="py-8 text-center text-[13px] text-[var(--text-muted)]">
              Loading over-by-over distribution...
            </p>
          ) : overCells.length > 0 ? (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[14px] font-semibold">
                  {bowlerQuery} ({format})
                </span>
                {bowlerRole && (
                  <span className="rounded-[8px] border border-[#1B5E3F]/35 bg-[#1B5E3F]/12 px-2.5 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#34d399]">
                    {bowlerRole}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
                {overCells.map((cell) => {
                  const intensity = cell.spells / maxSpells;
                  const bg =
                    cell.spells === 0
                      ? "rgba(100,116,139,0.08)"
                      : `rgba(255,106,0,${(0.16 + intensity * 0.72).toFixed(2)})`;
                  return (
                    <div
                      key={cell.over}
                      style={{ backgroundColor: bg }}
                      className="rounded-[10px] border border-[var(--card-border)] p-2 text-center"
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
            </>
          ) : (
            <p className="py-8 text-center text-[12.5px] text-[var(--text-faint)]">
              No over distribution rows found for &ldquo;{bowlerQuery}&rdquo; in {format}.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
