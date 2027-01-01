import { NextRequest, NextResponse } from "next/server";
import { loadFormatMatches, parsePredFormat, safeName } from "@/lib/cricketPrediction/dataLoader";
import { predictFirstInningsScore } from "@/lib/cricketPrediction/scorePrediction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const format = parsePredFormat(body.format);
  const battingTeam = safeName(body.battingTeam);
  const bowlingTeam = safeName(body.bowlingTeam);
  const venue = safeName(body.venue, 120);

  if (!battingTeam || !bowlingTeam) {
    return NextResponse.json(
      { error: "Both battingTeam and bowlingTeam are required." },
      { status: 400 }
    );
  }
  if (battingTeam === bowlingTeam) {
    return NextResponse.json({ error: "Batting and bowling teams must differ." }, { status: 400 });
  }

  try {
    const matches = await loadFormatMatches(format);
    const result = predictFirstInningsScore({
      matches,
      format,
      battingTeam,
      bowlingTeam,
      venue,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[Crease Predict score]", err);
    return NextResponse.json({ error: "Unable to generate score prediction." }, { status: 500 });
  }
}
