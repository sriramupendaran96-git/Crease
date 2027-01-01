import { NextRequest, NextResponse } from "next/server";
import { optimizeBattingOrder } from "@/lib/cricketStrategy/battingOrderOptimizer";
import {
  loadBowlingStyleMap,
  loadEntryPointsForPlayersMeta,
  loadMatchGenderIndex,
  loadMatchupsForBatters,
  loadTeamPlayerInnings,
  parseGenderScopeStrict,
  parseStratFormat,
  safeText,
} from "@/lib/cricketStrategy/dataLoader";
import { buildPlayerRoleProfiles } from "@/lib/cricketStrategy/playerRoleAnalysis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });

  const format = parseStratFormat(body.format);
  const team = safeText(body.team);
  const hasGenderParam = body.gender !== undefined && body.gender !== null && body.gender !== "";
  const requestedGender = parseGenderScopeStrict(body.gender);
  if (hasGenderParam && requestedGender === null) {
    return NextResponse.json({ error: "Invalid gender parameter. Use male, female, or all." }, { status: 400 });
  }
  const players = Array.isArray(body.players)
    ? Array.from(new Set(body.players.map((x) => safeText(x)).filter((x): x is string => Boolean(x)))).slice(0, 11)
    : [];

  if (!team) return NextResponse.json({ error: "Team is required." }, { status: 400 });
  if (players.length < 2) {
    return NextResponse.json({ error: "Provide at least 2 players for batting order analysis." }, { status: 400 });
  }

  try {
    const [loadedInnings, genderIdx, matchupRows, styleMap] = await Promise.all([
      loadTeamPlayerInnings({ team, format, gender: requestedGender }),
      loadMatchGenderIndex(format),
      loadMatchupsForBatters(players, format),
      loadBowlingStyleMap(),
    ]);
    const { rows: inningsRows, dataScope } = loadedInnings;
    const { rows: entryRows, isTruncated: entryPointsTruncated } = await loadEntryPointsForPlayersMeta(
      players,
      format,
      genderIdx,
      dataScope.genderScope
    );

    const profiles = buildPlayerRoleProfiles({ inningsRows, entryRows, styleMap, format });
    const result = optimizeBattingOrder({
      team,
      format,
      genderScope: dataScope.genderScope,
      players,
      profiles,
      entryRows,
      matchupRows,
      styleMap,
      dataScope,
      entryPointsTruncated,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[Crease Strategy batting-order]", err);
    return NextResponse.json({ error: "Unable to optimize batting order." }, { status: 500 });
  }
}
