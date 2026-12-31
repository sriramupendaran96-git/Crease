import { PlayerIntelligenceHub } from "@/components/PlayerIntelligenceHub";
import { createBrowserSupabaseClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Player Intelligence — Crease Analytics",
  description:
    "Complete player profiles, Player DNA radar, phase-wise batting and bowling analytics, head-to-head comparison, adaptability splits, and AI scouting reports.",
};

export default async function PlayersPage() {
  const supabase = createBrowserSupabaseClient();
  let totalMatches = 0;

  if (supabase) {
    const { count } = await supabase
      .from("cricsheet_matches")
      .select("match_id", { count: "exact", head: true });
    totalMatches = count ?? 0;
  }

  return <PlayerIntelligenceHub totalMatchesAvailable={totalMatches} />;
}
