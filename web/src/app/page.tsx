import { Scoreboard } from "@/components/Scoreboard";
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
      />
    );
  }

  const { data, error } = await supabase
    .from("matches")
    .select("*")
    .order("starting_at", { ascending: false })
    .limit(100);

  return (
    <Scoreboard
      initialMatches={(data as MatchRecord[]) || []}
      initialError={error?.message ?? null}
    />
  );
}
