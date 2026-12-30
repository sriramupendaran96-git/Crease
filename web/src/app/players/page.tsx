import { PlayersDashboard } from "@/components/PlayersDashboard";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { PlayerInningRow } from "@/lib/analysis";

export const dynamic = "force-dynamic";

export default async function PlayersPage() {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return (
      <PlayersDashboard
        availableLeagues={[]}
        initialPlayers={[]}
        initialTotalRows={0}
        initialTotalPlayers={0}
        initialError="Database connection is not configured yet."
      />
    );
  }

  // Grab distinct leagues quickly from cricsheet_matches (only ~300 rows)
  const { data: matchLeagues, error } = await supabase
    .from("cricsheet_matches")
    .select("league")
    .limit(1000);

  const availableLeagues = Array.from(
    new Set(((matchLeagues as { league: string }[]) || []).map((m) => m.league))
  ).sort();

  // Initial first page load (PlayersDashboard immediately fetches full paginated aggregates via /api/players)
  const { data: sample } = await supabase
    .from("cricsheet_player_innings")
    .select("player")
    .limit(1);

  return (
    <PlayersDashboard
      availableLeagues={availableLeagues}
      initialPlayers={[]}
      initialTotalRows={(sample as PlayerInningRow[] | null)?.length || 0}
      initialTotalPlayers={0}
      initialError={error?.message ?? null}
    />
  );
}
