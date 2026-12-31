"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export interface TelemetryMatch {
  match_id: number;
  league: string;
  localteam: string;
  localcode: string;
  visitorteam: string;
  visitorcode: string;
  localScore: string;
  visitorScore: string;
  status: string;
  isLive: boolean;
  venue: string;
  note: string;
  winProbHome: number;
}

interface TelemetryContextValue {
  matches: TelemetryMatch[];
  activeMatchId: number | null;
  activeMatch: TelemetryMatch | null;
  setActiveMatchId: (id: number) => void;
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  aiDrawerOpen: boolean;
  setAiDrawerOpen: (open: boolean) => void;
  pendingAiPrompt: string | null;
  openAiWithPrompt: (prompt?: string) => void;
  clearPendingAiPrompt: () => void;
  loading: boolean;
}

const TelemetryContext = createContext<TelemetryContextValue>({
  matches: [],
  activeMatchId: null,
  activeMatch: null,
  setActiveMatchId: () => {},
  paletteOpen: false,
  setPaletteOpen: () => {},
  aiDrawerOpen: false,
  setAiDrawerOpen: () => {},
  pendingAiPrompt: null,
  openAiWithPrompt: () => {},
  clearPendingAiPrompt: () => {},
  loading: true,
});

function extractScore(runs: unknown, teamId: number | null | undefined, inningFallback: number): string {
  if (!Array.isArray(runs) || runs.length === 0) return "—";
  const found =
    runs.find((r) => teamId !== null && teamId !== undefined && Number(r?.team_id) === Number(teamId)) ||
    runs.find((r) => Number(r?.inning) === inningFallback);
  if (!found || found.score === undefined || found.score === null) return "—";
  const w = found.wickets !== undefined && found.wickets !== null ? `/${found.wickets}` : "";
  return `${found.score}${w}`;
}

function estimateWinProb(localScore: string, visitorScore: string, isLive: boolean, note: string, winnerHint: string, localName: string): number {
  const n = note.toLowerCase();
  if (!isLive && n.includes(localName.toLowerCase()) && n.includes("won")) return 100;
  if (!isLive && winnerHint && n.includes("won") && !n.includes(localName.toLowerCase())) return 0;
  const parse = (s: string) => {
    const m = s.match(/^(\d+)(?:\/(\d+))?/);
    return m ? { r: Number(m[1]), w: Number(m[2] ?? 0) } : null;
  };
  const h = parse(localScore);
  const a = parse(visitorScore);
  if (!h && !a) return 52;
  if (h && !a) return Math.max(25, Math.min(82, Math.round(52 + (h.r - h.w * 14) / 8)));
  if (h && a) {
    const diff = (h.r - a.r) * 0.25 + (a.w - h.w) * 3.5;
    return Math.max(8, Math.min(92, Math.round(50 + diff)));
  }
  return 50;
}

export function TelemetryProvider({ children }: { children: ReactNode }) {
  const [matches, setMatches] = useState<TelemetryMatch[]>([]);
  const [activeMatchId, setActiveMatchIdState] = useState<number | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [pendingAiPrompt, setPendingAiPrompt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/telemetry");
        if (!res.ok) return;
        const json = await res.json();
        const rawList = Array.isArray(json.matches) ? json.matches : [];
        const mapped: TelemetryMatch[] = rawList.map((m: Record<string, unknown>) => {
          const status = String(m.status || "NS");
          const isLive = ["1st Innings", "2nd Innings", "Innings Break", "Live", "LIVE", "Tea Break", "Lunch", "Dinner", "Stumps"].some((s) =>
            status.toLowerCase().includes(s.toLowerCase())
          );
          const localName = String(m.localteam_name || "Home");
          const visitorName = String(m.visitorteam_name || "Away");
          const localScore = extractScore(m.runs, m.localteam_id as number | null, 1);
          const visitorScore = extractScore(m.runs, m.visitorteam_id as number | null, 2);
          const note = String(m.note || "");
          return {
            match_id: Number(m.match_id),
            league: String(m.league_name || m.match_type || "Cricket"),
            localteam: localName,
            localcode: String(m.localteam_code || localName.slice(0, 3).toUpperCase()),
            visitorteam: visitorName,
            visitorcode: String(m.visitorteam_code || visitorName.slice(0, 3).toUpperCase()),
            localScore,
            visitorScore,
            status,
            isLive,
            venue: String(m.venue_name || "TBD Venue"),
            note,
            winProbHome: estimateWinProb(localScore, visitorScore, isLive, note, visitorName, localName),
          };
        });
        if (!alive) return;
        setMatches(mapped);
        const firstLive = mapped.find((x) => x.isLive) || mapped.find((x) => x.localScore !== "—") || mapped[0];
        if (firstLive) setActiveMatchIdState(firstLive.match_id);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Global Cmd+K / Ctrl+K (Search) and Cmd+J / Ctrl+J (Ask AI Drawer) shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setAiDrawerOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
        setAiDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const setActiveMatchId = useCallback((id: number) => {
    setActiveMatchIdState(id);
  }, []);

  const openAiWithPrompt = useCallback((prompt?: string) => {
    if (prompt && prompt.trim()) {
      setPendingAiPrompt(prompt.trim());
    }
    setAiDrawerOpen(true);
  }, []);

  const clearPendingAiPrompt = useCallback(() => {
    setPendingAiPrompt(null);
  }, []);

  const activeMatch = useMemo(() => {
    if (!matches.length) return null;
    return matches.find((m) => m.match_id === activeMatchId) || matches[0];
  }, [matches, activeMatchId]);

  const value = useMemo(
    () => ({
      matches,
      activeMatchId,
      activeMatch,
      setActiveMatchId,
      paletteOpen,
      setPaletteOpen,
      aiDrawerOpen,
      setAiDrawerOpen,
      pendingAiPrompt,
      openAiWithPrompt,
      clearPendingAiPrompt,
      loading,
    }),
    [
      matches,
      activeMatchId,
      activeMatch,
      setActiveMatchId,
      paletteOpen,
      aiDrawerOpen,
      pendingAiPrompt,
      openAiWithPrompt,
      clearPendingAiPrompt,
      loading,
    ]
  );

  return <TelemetryContext.Provider value={value}>{children}</TelemetryContext.Provider>;
}

export function useTelemetry() {
  return useContext(TelemetryContext);
}
