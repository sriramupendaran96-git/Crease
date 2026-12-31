import { Suspense } from "react";
import {
  MatchIntelligenceHub,
  MatchListItem,
} from "@/components/MatchIntelligenceHub";
import { createBrowserSupabaseClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Match Intelligence Centre — Crease Analytics",
  description:
    "Unified match intelligence integrating team comparisons, player history, head-to-head matchups, format-scoped venue reports, phase progression, and turning points.",
};

export default async function MatchesPage() {
  const supabase = createBrowserSupabaseClient();
  let totalMatches = 0;
  let initialMatches: MatchListItem[] = [];
  let availableYears: string[] = [];

  if (supabase) {
    const [countRes, listRes, datesRes] = await Promise.all([
      supabase
        .from("cricsheet_matches")
        .select("match_id", { count: "exact", head: true }),
      supabase
        .from("cricsheet_matches")
        .select(
          "match_id,league,match_type,season,event_name,match_date,venue,city,team_1,team_2,winner,result_text,innings_summary"
        )
        .order("match_date", { ascending: false })
        .limit(24),
      supabase
        .from("cricsheet_matches")
        .select("match_date")
        .order("match_date", { ascending: false })
        .limit(700),
    ]);

    totalMatches = countRes.count ?? 0;

    const yrSet = new Set<string>();
    for (const d of (datesRes.data as Array<{ match_date: string | null }>) || []) {
      if (d.match_date && d.match_date.length >= 4) yrSet.add(d.match_date.slice(0, 4));
    }
    availableYears = Array.from(yrSet).sort((a, b) => b.localeCompare(a));

    initialMatches = (
      (listRes.data as Array<{
        match_id: string;
        league: string;
        match_type: string | null;
        season: string | null;
        event_name: string | null;
        match_date: string | null;
        venue: string | null;
        city: string | null;
        team_1: string | null;
        team_2: string | null;
        winner: string | null;
        result_text: string | null;
        innings_summary: Array<{ team?: string; runs?: number; wickets?: number; overs?: number }> | null;
      }>) || []
    ).map((m) => ({
      matchId: m.match_id,
      league: m.league.toUpperCase(),
      format: (m.match_type || "T20").toUpperCase(),
      eventName: m.event_name || m.league.toUpperCase(),
      season: m.season,
      matchDate: m.match_date,
      venue: m.venue || "Unknown Venue",
      city: m.city,
      team1: m.team_1 || "Team 1",
      team2: m.team_2 || "Team 2",
      winner: m.winner,
      resultText: m.result_text || "Result unavailable",
      scores: (Array.isArray(m.innings_summary) ? m.innings_summary : [])
        .slice(0, 2)
        .map((x) => ({
          team: x.team || "",
          score: `${x.runs ?? 0}/${x.wickets ?? 0}`,
          overs: x.overs ?? null,
        })),
    }));
  }

  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="skeleton-shimmer h-40 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
        </div>
      }
    >
      <MatchIntelligenceHub
        totalIndexedMatches={totalMatches}
        initialMatches={initialMatches}
        availableYears={availableYears}
      />
    </Suspense>
  );
}
