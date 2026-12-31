import { Suspense } from "react";
import {
  DirectoryVenueCard,
  VenueIntelligenceHub,
} from "@/components/VenueIntelligenceHub";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import type { VenueBiasIndex, VenueBowlerTypeStat } from "@/lib/tacticalEngine";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Venue & Pitch Intelligence — Crease Analytics",
  description:
    "Search-first venue intelligence covering scoring averages, pace vs spin conditions, toss vs outcome associations, and reconciled chase difficulty.",
};

export default async function VenuesPage() {
  const supabase = createBrowserSupabaseClient();

  let biasRows: VenueBiasIndex[] = [];
  let bowlerRows: VenueBowlerTypeStat[] = [];
  let totalMatches = 0;

  if (supabase) {
    const [bRes, bwRes, mCount] = await Promise.all([
      supabase
        .from("venue_bias_index")
        .select("*")
        .order("matches_played", { ascending: false })
        .limit(250),
      supabase.from("venue_bowler_type_stats").select("*").limit(400),
      supabase
        .from("cricsheet_matches")
        .select("match_id", { count: "exact", head: true }),
    ]);
    biasRows = (bRes.data as VenueBiasIndex[]) || [];
    bowlerRows = (bwRes.data as VenueBowlerTypeStat[]) || [];
    totalMatches = mCount.count ?? 0;
  }

  const bwMap = new Map<
    string,
    { pace?: VenueBowlerTypeStat; spin?: VenueBowlerTypeStat }
  >();
  for (const r of bowlerRows) {
    const k = `${r.venue}|${r.format}`;
    const entry = bwMap.get(k) || {};
    if (r.bowler_type === "pace") entry.pace = r;
    if (r.bowler_type === "spin") entry.spin = r;
    bwMap.set(k, entry);
  }

  const uniqueVenues = new Set(biasRows.map((b) => b.venue)).size;
  const directoryCards: DirectoryVenueCard[] = biasRows.map((v) => {
    const bw = bwMap.get(`${v.venue}|${v.format}`);
    return {
      venue: v.venue,
      format: v.format,
      matches_played: v.matches_played,
      avg_total_runs: v.avg_total_runs,
      global_format_avg_runs: v.global_format_avg_runs,
      venue_bias_index: v.venue_bias_index,
      paceRpo: bw?.pace?.runs_per_over ?? null,
      paceWktPct: bw?.pace?.wicket_pct ?? null,
      spinRpo: bw?.spin?.runs_per_over ?? null,
      spinWktPct: bw?.spin?.wicket_pct ?? null,
    };
  });

  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="skeleton-shimmer h-40 rounded-2xl border border-[#D3DCE8] dark:border-white/10" />
        </div>
      }
    >
      <VenueIntelligenceHub
        totalUniqueVenues={uniqueVenues}
        totalIndexedMatches={totalMatches}
        directoryCards={directoryCards}
      />
    </Suspense>
  );
}
