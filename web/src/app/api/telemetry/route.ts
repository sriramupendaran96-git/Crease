import { NextResponse } from "next/server";
import { createBrowserSupabaseClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ matches: [] });
  }

  const { data } = await supabase
    .from("matches")
    .select(
      "match_id,league_name,match_type,status,note,starting_at,localteam_id,localteam_name,localteam_code,visitorteam_id,visitorteam_name,visitorteam_code,venue_name,runs"
    )
    .order("starting_at", { ascending: false })
    .limit(24);

  return NextResponse.json({ matches: data || [] });
}
