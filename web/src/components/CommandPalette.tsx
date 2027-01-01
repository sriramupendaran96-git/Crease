"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Compass,
  FlaskConical,
  MapPin,
  Radio,
  Search,
  Sparkles,
  Swords,
  TrendingUp,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { useTelemetry } from "./TelemetryProvider";

interface PaletteItem {
  id: string;
  group: "Navigate" | "Live Matches" | "Players";
  label: string;
  sub: string;
  href: string;
}

const STATIC_NAV: PaletteItem[] = [
  { id: "nav-home", group: "Navigate", label: "Match Center", sub: "Playable hero & live fixtures", href: "/" },
  { id: "nav-matches", group: "Navigate", label: "Match Intelligence", sub: "Historical matches, teams, players, matchups & momentum", href: "/matches" },
  { id: "nav-lab", group: "Navigate", label: "Analytics Lab", sub: "BPD/BPB, Impact, Matchups & Heatmap", href: "/lab" },
  { id: "nav-analytics", group: "Navigate", label: "Advanced Analytics", sub: "Consistency, opposition splits, team tactics & contribution", href: "/analytics" },
  { id: "nav-analysis", group: "Navigate", label: "Pacing & Teams", sub: "Phase run rates & over progression", href: "/analysis" },
  { id: "nav-players", group: "Navigate", label: "Player Index", sub: "Full searchable batting & bowling stats", href: "/players" },
  { id: "nav-matchups", group: "Navigate", label: "Matchups Engine", sub: "Batter vs bowler, pace vs spin & situations", href: "/matchups" },
  { id: "nav-venues", group: "Navigate", label: "Pitch Reports", sub: "Venue intelligence, toss bias, pace vs spin & chases", href: "/venues" },
  { id: "nav-predictions", group: "Navigate", label: "Crease Predict", sub: "Elo win probabilities, score projection, chase model & simulator", href: "/predictions" },
  { id: "nav-strategy", group: "Navigate", label: "Crease Strategy", sub: "Playing XI, batting order, bowling allocation & tactical scenarios", href: "/strategy" },
  { id: "nav-scout", group: "Navigate", label: "AI Scout", sub: "Instant scouting reports & cricket Q&A", href: "/scout" },
];

export function CommandPalette() {
  const router = useRouter();
  const { paletteOpen, setPaletteOpen, matches, setActiveMatchId } = useTelemetry();
  const [query, setQuery] = useState("");
  const [players, setPlayers] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!paletteOpen) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [paletteOpen]);

  // Fuzzy live player search against /api/scout?mode=search
  useEffect(() => {
    const q = query.trim();
    if (!paletteOpen || q.length < 2) {
      setPlayers([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/scout?mode=search&format=ALL&q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const j = await res.json();
          setPlayers((j.players || []).slice(0, 6));
        }
      } catch {
        // Ignore transient search errors
      }
    }, 160);
    return () => clearTimeout(timer);
  }, [query, paletteOpen]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const navItems = STATIC_NAV.filter(
      (i) => !q || i.label.toLowerCase().includes(q) || i.sub.toLowerCase().includes(q)
    );
    const matchItems: PaletteItem[] = matches
      .filter(
        (m) =>
          !q ||
          m.localteam.toLowerCase().includes(q) ||
          m.visitorteam.toLowerCase().includes(q) ||
          m.venue.toLowerCase().includes(q) ||
          m.league.toLowerCase().includes(q)
      )
      .slice(0, 5)
      .map((m) => ({
        id: `m-${m.match_id}`,
        group: "Live Matches",
        label: `${m.localteam} vs ${m.visitorteam}`,
        sub: `${m.league} · ${m.localScore} / ${m.visitorScore} · ${m.venue}`,
        href: `/match/${m.match_id}`,
      }));
    const playerItems: PaletteItem[] = players.map((p) => ({
      id: `p-${p}`,
      group: "Players",
      label: p,
      sub: "Open in AI Scout & Metrics",
      href: `/scout?player=${encodeURIComponent(p)}`,
    }));
    return [...navItems, ...matchItems, ...playerItems];
  }, [query, matches, players]);

  useEffect(() => {
    setActiveIndex(0);
  }, [items.length]);

  if (!paletteOpen) return null;

  const choose = (item: PaletteItem) => {
    if (item.id.startsWith("m-")) {
      setActiveMatchId(Number(item.id.slice(2)));
    }
    setPaletteOpen(false);
    router.push(item.href);
  };

  const getIcon = (item: PaletteItem) => {
    if (item.group === "Live Matches") return <Radio className="h-4 w-4 text-rose-400" />;
    if (item.group === "Players") return <Users className="h-4 w-4 text-cyan-400" />;
    if (item.href === "/lab") return <FlaskConical className="h-4 w-4 text-cyan-400" />;
    if (item.href === "/matches") return <Trophy className="h-4 w-4 text-cyan-400" />;
    if (item.href === "/matchups") return <Swords className="h-4 w-4 text-cyan-400" />;
    if (item.href === "/venues") return <MapPin className="h-4 w-4 text-cyan-400" />;
    if (item.href === "/predictions") return <TrendingUp className="h-4 w-4 text-cyan-400" />;
    if (item.href === "/strategy") return <Compass className="h-4 w-4 text-cyan-400" />;
    if (item.href === "/scout") return <Sparkles className="h-4 w-4 text-cyan-400" />;
    return <BarChart3 className="h-4 w-4 text-zinc-400" />;
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-sm"
      onClick={() => setPaletteOpen(false)}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-zinc-800 px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-cyan-400" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((i) => Math.min(i + 1, Math.max(items.length - 1, 0)));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter" && items[activeIndex]) {
                choose(items[activeIndex]);
              }
            }}
            placeholder="Jump to players (Kohli, Bumrah), matches, venues, or modules…"
            className="w-full bg-transparent text-sm text-zinc-100 outline-none placeholder:text-zinc-500"
          />
          <button
            type="button"
            onClick={() => setPaletteOpen(false)}
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            aria-label="Close command palette"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2">
          {items.length === 0 ? (
            <p className="py-8 text-center font-mono text-xs text-zinc-500">
              No matching commands, players, or fixtures.
            </p>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => choose(item)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                  idx === activeIndex
                    ? "bg-cyan-500/15 text-zinc-100"
                    : "text-zinc-300 hover:bg-zinc-900"
                }`}
              >
                {getIcon(item)}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{item.label}</div>
                  <div className="truncate font-mono text-[11px] text-zinc-500">{item.sub}</div>
                </div>
                <span className="shrink-0 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-wider text-zinc-400">
                  {item.group}
                </span>
              </button>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-zinc-800 px-4 py-2 font-mono text-[10px] text-zinc-500">
          <span>↑↓ Navigate · Enter Open</span>
          <span>ESC Close</span>
        </div>
      </div>
    </div>
  );
}
