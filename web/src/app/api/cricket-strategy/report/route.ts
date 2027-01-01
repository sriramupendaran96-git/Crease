import { NextRequest, NextResponse } from "next/server";
import { optimizeBattingOrder } from "@/lib/cricketStrategy/battingOrderOptimizer";
import { optimizeBowlingAllocation } from "@/lib/cricketStrategy/bowlingAllocation";
import {
  loadBowlerOversForPlayers,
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
import { buildTacticalReport } from "@/lib/cricketStrategy/tacticalRecommendations";
import { analyzeTeamComposition } from "@/lib/cricketStrategy/teamComposition";
import { EvidenceRecommendation } from "@/lib/cricketStrategy/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });

  const format = parseStratFormat(body.format);
  const team = safeText(body.team);
  const opposition = safeText(body.opposition);
  const venue = safeText(body.venue, 120);
  const hasGenderParam = body.gender !== undefined && body.gender !== null && body.gender !== "";
  const requestedGender = parseGenderScopeStrict(body.gender);
  if (hasGenderParam && requestedGender === null) {
    return NextResponse.json({ error: "Invalid gender parameter. Use male, female, or all." }, { status: 400 });
  }

  if (!team) return NextResponse.json({ error: "Team is required." }, { status: 400 });

  try {
    const [loadedInnings, styleMap, genderIdx] = await Promise.all([
      loadTeamPlayerInnings({ team, format, gender: requestedGender }),
      loadBowlingStyleMap(),
      loadMatchGenderIndex(format),
    ]);
    const { rows: inningsRows, dataScope } = loadedInnings;

    const playerCounts = new Map<string, number>();
    for (const r of inningsRows) playerCounts.set(r.player, (playerCounts.get(r.player) || 0) + 1);
    const topPlayers = Array.from(playerCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 26)
      .map(([p]) => p);

    const { rows: entryRows, isTruncated: entryPointsTruncated } = await loadEntryPointsForPlayersMeta(
      topPlayers,
      format,
      genderIdx,
      dataScope.genderScope
    );
    const profiles = buildPlayerRoleProfiles({ inningsRows, entryRows, styleMap, format });
    const composition = analyzeTeamComposition({
      team,
      format,
      genderScope: dataScope.genderScope,
      opposition,
      venue,
      periodLabel: "All indexed years",
      profiles,
      dataScope,
    });

    const xiNames = composition.suggestedXI.map((p) => p.player);
    const xiBowlers = composition.suggestedXI
      .filter((p) => p.bowlSpells >= 3 && p.bowlBalls >= (format === "TEST" ? 60 : 36))
      .map((p) => p.player);

    const [matchupRows, bowlerOversRows] = await Promise.all([
      loadMatchupsForBatters(xiNames.slice(0, 8), format),
      loadBowlerOversForPlayers(xiBowlers, format),
    ]);

    const battingOrder = optimizeBattingOrder({
      team,
      format,
      genderScope: dataScope.genderScope,
      players: xiNames,
      profiles,
      entryRows,
      matchupRows,
      styleMap,
      dataScope,
      entryPointsTruncated,
    });

    const bowlingAllocation = optimizeBowlingAllocation({
      format,
      bowlers: xiBowlers.length >= 2 ? xiBowlers : xiNames.slice(0, 5),
      bowlerOversRows,
      styleMap,
    });

    // Top verified matchup edges (minimum sample enforced; explicitly global-format H2H!)
    const minB = format === "TEST" ? 24 : format === "ODI" ? 18 : 12;
    const notableMatchups: EvidenceRecommendation[] = matchupRows
      .filter((m) => Number(m.balls || 0) >= minB * 2)
      .sort((a, b) => Number(b.balls) - Number(a.balls))
      .slice(0, 3)
      .map((m) => ({
        id: `rep-mu-${m.batter}-${m.bowler}`,
        category: "matchup",
        recommendation: `${m.batter} vs ${m.bowler} (${m.format})`,
        evidence: `${m.runs}r / ${m.balls}b faced, ${m.dismissals} wkt(s), SR ${((m.runs * 100) / Math.max(1, m.balls)).toFixed(1)}.`,
        sampleSize: `${m.balls} balls faced`,
        format,
        assumptions: ["Direct H2H across all indexed venues/dates in format (global cricsheet_matchups table)."],
        confidence: m.balls >= minB * 3 ? "High" : "Moderate",
        confidenceScore: m.balls >= minB * 3 ? 78 : 58,
        limitations: ["Handedness unavailable; upstream pre-aggregated matchups include T20 Super Overs."],
        kind: "historical_evidence",
      }));

    const report = buildTacticalReport({
      team,
      opposition,
      format,
      genderScope: dataScope.genderScope,
      venue,
      composition,
      battingOrder,
      bowlingAllocation,
      topMatchups: notableMatchups,
      dataScope,
    });

    return NextResponse.json(report);
  } catch (err) {
    console.error("[Crease Strategy report]", err);
    return NextResponse.json({ error: "Unable to generate tactical report." }, { status: 500 });
  }
}
