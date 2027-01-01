import { NextRequest, NextResponse } from "next/server";
import {
  loadBowlerOversForPlayers,
  loadBowlingStyleMap,
  loadDirectMatchup,
  loadMatchupsForBatters,
  loadPlayerInningsSingle,
  parseStratFormat,
  safeText,
} from "@/lib/cricketStrategy/dataLoader";
import { analyzeBatterBowlerMatchup } from "@/lib/cricketStrategy/matchupAnalysis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });

  const format = parseStratFormat(body.format);
  const batter = safeText(body.batter);
  const bowler = safeText(body.bowler);

  if (!batter || !bowler) {
    return NextResponse.json({ error: "Both batter and bowler are required." }, { status: 400 });
  }
  if (batter === bowler) {
    return NextResponse.json({ error: "Batter and bowler must be different players." }, { status: 400 });
  }

  try {
    const [directRow, batterInnings, bowlerOvers, styleMap, styleProxyRows] = await Promise.all([
      loadDirectMatchup(batter, bowler, format),
      loadPlayerInningsSingle(batter, format),
      loadBowlerOversForPlayers([bowler], format),
      loadBowlingStyleMap(),
      loadMatchupsForBatters([batter], format),
    ]);
    const result = analyzeBatterBowlerMatchup({
      batter,
      bowler,
      format,
      directRow,
      batterInnings,
      bowlerOvers,
      styleMap,
      styleProxyRows,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[Crease Strategy matchup]", err);
    return NextResponse.json({ error: "Unable to analyze matchup." }, { status: 500 });
  }
}
