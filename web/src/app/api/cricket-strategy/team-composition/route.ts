import { NextRequest, NextResponse } from "next/server";
import {
  loadBowlingStyleMap,
  loadEntryPointsForPlayersMeta,
  loadMatchGenderIndex,
  loadTeamPlayerInnings,
  parseGenderScopeStrict,
  parseStratFormat,
  parseYearBound,
  safeText,
} from "@/lib/cricketStrategy/dataLoader";
import { buildPlayerRoleProfiles } from "@/lib/cricketStrategy/playerRoleAnalysis";
import { analyzeTeamComposition } from "@/lib/cricketStrategy/teamComposition";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });

  const format = parseStratFormat(body.format);
  const team = safeText(body.team);
  const opposition = safeText(body.opposition);
  const venue = safeText(body.venue, 120);
  const yearFrom = parseYearBound(body.yearFrom);
  const yearTo = parseYearBound(body.yearTo);
  const hasGenderParam = body.gender !== undefined && body.gender !== null && body.gender !== "";
  const requestedGender = parseGenderScopeStrict(body.gender);
  if (hasGenderParam && requestedGender === null) {
    return NextResponse.json({ error: "Invalid gender parameter. Use male, female, or all." }, { status: 400 });
  }

  const customPlayers = Array.isArray(body.customPlayers)
    ? Array.from(new Set(body.customPlayers.map((x) => safeText(x)).filter((x): x is string => Boolean(x)))).slice(0, 11)
    : null;

  if (!team) return NextResponse.json({ error: "Team is required." }, { status: 400 });
  if (yearFrom && yearTo && yearFrom > yearTo) {
    return NextResponse.json({ error: "yearFrom cannot exceed yearTo." }, { status: 400 });
  }

  try {
    const [loadedInnings, styleMap, genderIdx] = await Promise.all([
      loadTeamPlayerInnings({ team, format, gender: requestedGender, opposition, yearFrom, yearTo }),
      loadBowlingStyleMap(),
      loadMatchGenderIndex(format),
    ]);
    const { rows: inningsRows, dataScope } = loadedInnings;

    const playerCounts = new Map<string, number>();
    for (const r of inningsRows) playerCounts.set(r.player, (playerCounts.get(r.player) || 0) + 1);
    const topPlayers = Array.from(playerCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 32)
      .map(([p]) => p);

    const { rows: entryRows } = await loadEntryPointsForPlayersMeta(
      topPlayers,
      format,
      genderIdx,
      dataScope.genderScope
    );
    const profiles = buildPlayerRoleProfiles({ inningsRows, entryRows, styleMap, format });
    const periodLabel =
      yearFrom || yearTo ? `${yearFrom || "start"}–${yearTo || "present"}` : "All indexed years";

    const result = analyzeTeamComposition({
      team,
      format,
      genderScope: dataScope.genderScope,
      opposition,
      venue,
      periodLabel,
      profiles,
      customPlayers,
      dataScope,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[Crease Strategy team-composition]", err);
    return NextResponse.json({ error: "Unable to analyze team composition." }, { status: 500 });
  }
}
