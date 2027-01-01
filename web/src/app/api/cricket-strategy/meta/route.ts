import { NextRequest, NextResponse } from "next/server";
import { canonicalizeTeam } from "@/lib/cricketPrediction/eloEngine";
import {
  loadMatchGenderIndex,
  loadStrategyMatches,
  loadTeamSquadLite,
  parseGenderScopeStrict,
  parseStratFormat,
  safeText,
} from "@/lib/cricketStrategy/dataLoader";
import { FORMAT_CONFIG } from "@/lib/cricketStrategy/historicalBenchmarks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const format = parseStratFormat(sp.get("format"));
  const team = safeText(sp.get("team"));
  const rawGender = sp.get("gender");
  const requestedGender = parseGenderScopeStrict(rawGender);
  if (rawGender !== null && rawGender !== "" && requestedGender === null) {
    return NextResponse.json({ error: "Invalid gender parameter. Use male, female, or all." }, { status: 400 });
  }

  try {
    const t0 = Date.now();
    const [matches, genderIdx] = await Promise.all([
      loadStrategyMatches(format),
      loadMatchGenderIndex(format),
    ]);

    const teamCounts = new Map<string, number>();
    const venueCounts = new Map<string, number>();
    let minDate = "";
    let maxDate = "";
    for (const m of matches) {
      const t1 = canonicalizeTeam(m.team_1);
      const t2 = canonicalizeTeam(m.team_2);
      if (t1) teamCounts.set(t1, (teamCounts.get(t1) || 0) + 1);
      if (t2) teamCounts.set(t2, (teamCounts.get(t2) || 0) + 1);
      if (m.venue) venueCounts.set(m.venue, (venueCounts.get(m.venue) || 0) + 1);
      if (m.match_date) {
        if (!minDate || m.match_date < minDate) minDate = m.match_date;
        if (!maxDate || m.match_date > maxDate) maxDate = m.match_date;
      }
    }

    const teams = Array.from(teamCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({
        name,
        matches: count,
        availableGenders: genderIdx.availableByTeam.get(name) || [],
      }));

    const venues = Array.from(venueCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 60)
      .map(([name, count]) => ({ name, matches: count }));

    const selectedTeam = team ? canonicalizeTeam(team) : teams[0]?.name || "";
    const loaded = selectedTeam
      ? await loadTeamSquadLite(selectedTeam, format, requestedGender)
      : { squad: [], dataScope: null };

    return NextResponse.json({
      format,
      metaMs: Date.now() - t0,
      benchmarks: FORMAT_CONFIG[format],
      coverage: {
        totalMatches: matches.length,
        uniqueTeams: teams.length,
        uniqueVenues: venueCounts.size,
        dateFrom: minDate || null,
        dateTo: maxDate || null,
        unknownGenderMatches: genderIdx.unknownGenderCount,
        unavailableFields: [
          "Left/right-handedness (LHB/RHB)",
          "Wicketkeeper role flags",
          "Per-phase bowler boundary-conceded%",
          "Gender/date/venue breakdown in pre-aggregated cricsheet_matchups & cricsheet_bowler_overs",
        ],
      },
      teams,
      venues,
      selectedTeam,
      genderScope: loaded.dataScope?.genderScope || requestedGender || "all",
      availableGenders: loaded.dataScope?.availableGenders || [],
      dataScope: loaded.dataScope,
      squad: loaded.squad,
    });
  } catch (err) {
    console.error("[Crease Strategy meta]", err);
    return NextResponse.json({ error: "Unable to load strategy metadata." }, { status: 500 });
  }
}
