import { Suspense } from "react";
import { MatchupIntelligenceHub } from "@/components/MatchupIntelligenceHub";
import { createBrowserSupabaseClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Matchup Intelligence — Crease Analytics",
  description:
    "Analyze how batters perform against individual bowlers, pace vs spin styles, head-to-head duels, and high-pressure match situations.",
};

export default async function MatchupsPage() {
  const supabase = createBrowserSupabaseClient();
  let totalPairs = 0;
  let totalMatches = 0;

  if (supabase) {
    const [pairsRes, matchesRes] = await Promise.all([
      supabase
        .from("cricsheet_matchups")
        .select("batter", { count: "exact", head: true }),
      supabase
        .from("cricsheet_matches")
        .select("match_id", { count: "exact", head: true }),
    ]);
    totalPairs = pairsRes.count ?? 0;
    totalMatches = matchesRes.count ?? 0;
  }

  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="skeleton-shimmer h-40 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
        </div>
      }
    >
      <MatchupIntelligenceHub
        totalIndexedPairs={totalPairs}
        totalIndexedMatches={totalMatches}
      />
    </Suspense>
  );
}
