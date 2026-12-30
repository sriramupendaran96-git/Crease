import { AnalyticsShowcase } from "@/components/AnalyticsShowcase";
import { Scoreboard } from "@/components/Scoreboard";
import { TacticalHero } from "@/components/TacticalHero";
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

  const [matchesRes, csCountRes, muCountRes] = await Promise.all([
    supabase
      .from("matches")
      .select("*")
      .order("starting_at", { ascending: false })
      .limit(100),
    supabase.from("cricsheet_matches").select("match_id", { count: "exact", head: true }),
    supabase.from("cricsheet_matchups").select("id", { count: "exact", head: true }),
  ]);

  const matchesCount = csCountRes.count ?? 655;
  const matchupCount = muCountRes.count ?? 25928;
  const deliveriesLabel = `${matchesCount.toLocaleString()} Matches · ${matchupCount.toLocaleString()} Matchup Rows Indexed`;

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
          <AnalyticsShowcase />
        </>
      }
    />
  );
}
