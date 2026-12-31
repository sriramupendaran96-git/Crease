import { AnalyticsShowcase } from "@/components/AnalyticsShowcase";
import {
  RunRateTelemetryChart,
  TelemetryChartMatch,
} from "@/components/RunRateTelemetryChart";
import { Scoreboard } from "@/components/Scoreboard";
import { TacticalHero } from "@/components/TacticalHero";
import {
  WagonPlayerMetric,
  WagonWheelPanel,
} from "@/components/WagonWheelPanel";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { MatchRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabase = createBrowserSupabaseClient();

  if (!supabase) {
    return (
      <Scoreboard
        initialMatches={[]}
        initialError="Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in web/.env.local (and in Vercel Project Settings)."
        heroContent={<TacticalHero />}
      />
    );
  }

  const [matchesRes, csCountRes, muCountRes, chartMatchesRes, wagonRes] = await Promise.all([
    supabase
      .from("matches")
      .select("*")
      .order("starting_at", { ascending: false })
      .limit(100),
    supabase.from("cricsheet_matches").select("match_id", { count: "exact", head: true }),
    supabase.from("cricsheet_matchups").select("id", { count: "exact", head: true }),
    supabase
      .from("cricsheet_matches")
      .select("match_id,league,match_type,match_date,venue,team_1,team_2,result_text,over_progression")
      .in("match_type", ["T20", "IT20", "ODI"])
      .order("match_date", { ascending: false })
      .limit(8),
    supabase
      .from("player_batting_metrics")
      .select("player,format,runs,balls,fours,sixes,dots,dismissals,strike_rate")
      .gte("balls", 30)
      .order("runs", { ascending: false })
      .limit(60),
  ]);

  const matchesCount = csCountRes.count ?? 655;
  const matchupCount = muCountRes.count ?? 25928;
  const deliveriesLabel = `${matchesCount.toLocaleString()} Matches · ${matchupCount.toLocaleString()} Matchup Rows Indexed`;
  const chartMatches = ((chartMatchesRes.data as TelemetryChartMatch[]) || []).filter(
    (m) => Array.isArray(m.over_progression) && m.over_progression.length > 0
  );
  const wagonPlayers = (wagonRes.data as WagonPlayerMetric[]) || [];

  return (
    <Scoreboard
      initialMatches={(matchesRes.data as MatchRecord[]) || []}
      initialError={matchesRes.error?.message ?? null}
      heroContent={
        <>
          <TacticalHero
            matchesCount={matchesCount}
            deliveriesLabel={deliveriesLabel}
          />
          <RunRateTelemetryChart matches={chartMatches} />
          <WagonWheelPanel players={wagonPlayers} />
          <AnalyticsShowcase />
        </>
      }
    />
  );
}
