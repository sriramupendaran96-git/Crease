import { AnalyticsDashboard } from "@/components/AnalyticsDashboard";
import { CricsheetMatch, PlayerInningRow } from "@/lib/analysis";
import { createBrowserSupabaseClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export default async function AnalysisPage() {
  const supabase = createBrowserSupabaseClient();

  if (!supabase) {
    return (
      <AnalyticsDashboard
        initialMatches={[]}
        initialPlayerRows={[]}
        initialError="Live analytics connection is not configured yet."
      />
    );
  }

  const [matchesRes, playersRes] = await Promise.all([
    supabase
      .from("cricsheet_matches")
      .select(
        "match_id, league, match_type, gender, season, event_name, match_date, venue, city, team_1, team_2, toss_winner, toss_decision, winner, result_text, overs_limit, innings_summary, phase_pacing, over_progression"
      )
      .order("match_date", { ascending: false })
      .limit(700),
    supabase
      .from("cricsheet_player_innings")
      .select("*")
      .order("match_date", { ascending: false })
      .limit(1000),
  ]);

  return (
    <AnalyticsDashboard
      initialMatches={(matchesRes.data as CricsheetMatch[]) || []}
      initialPlayerRows={(playersRes.data as PlayerInningRow[]) || []}
      initialError={matchesRes.error?.message ?? playersRes.error?.message ?? null}
    />
  );
}
