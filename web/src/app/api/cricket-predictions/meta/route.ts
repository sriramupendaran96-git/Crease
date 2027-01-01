import { NextRequest, NextResponse } from "next/server";
import {
  getCachedValidation,
  loadFormatValidation,
  loadSlimFormatMatches,
  parsePredFormat,
  searchIndexedPlayers,
} from "@/lib/cricketPrediction/dataLoader";
import { canonicalizeTeam } from "@/lib/cricketPrediction/eloEngine";
import { MODEL_VERSION } from "@/lib/cricketPrediction/predictionEngine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const format = parsePredFormat(sp.get("format"));
  const playerQ = sp.get("playerQ") || "";
  const wantValidation = sp.get("validate") === "1";

  try {
    const t0 = Date.now();
    const [{ rows: matches, cacheStatus }, players] = await Promise.all([
      loadSlimFormatMatches(format),
      searchIndexedPlayers(format, playerQ),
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
      .map(([name, count]) => ({ name, matches: count }));

    const venues = Array.from(venueCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 60)
      .map(([name, count]) => ({ name, matches: count }));

    // Lightweight by default: return cached validation instantly, compute only if explicitly asked!
    const validation = wantValidation
      ? await loadFormatValidation(format)
      : getCachedValidation(format);

    return NextResponse.json({
      format,
      modelVersion: MODEL_VERSION,
      cacheStatus,
      metaMs: Date.now() - t0,
      validationAvailable: Boolean(validation),
      coverage: {
        totalMatches: matches.length,
        uniqueTeams: teams.length,
        uniqueVenues: venueCounts.size,
        dateFrom: minDate || null,
        dateTo: maxDate || null,
      },
      teams,
      venues,
      players,
      validation,
    });
  } catch (err) {
    console.error("[Crease Predict meta]", err);
    return NextResponse.json(
      { error: "Unable to load prediction metadata right now." },
      { status: 500 }
    );
  }
}
