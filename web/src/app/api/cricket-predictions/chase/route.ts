import { NextRequest, NextResponse } from "next/server";
import { predictChaseProbability } from "@/lib/cricketPrediction/chaseProbability";
import { loadFormatMatches, parsePredFormat, safeName } from "@/lib/cricketPrediction/dataLoader";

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
  const target = Number(body.target);
  const currentScore = Number(body.currentScore);
  const oversCompleted = Number(body.oversCompleted);
  const wicketsLost = Number(body.wicketsLost);

  if (!battingTeam || !bowlingTeam) {
    return NextResponse.json({ error: "Both teams are required." }, { status: 400 });
  }
  if (
    !Number.isFinite(target) || target < 1 || target > 900 ||
    !Number.isFinite(currentScore) || currentScore < 0 || currentScore > 900 ||
    !Number.isFinite(oversCompleted) || oversCompleted < 0 || oversCompleted > (format === "TEST" ? 150 : format === "ODI" ? 50 : 20) ||
    !Number.isFinite(wicketsLost) || wicketsLost < 0 || wicketsLost > 10
  ) {
    return NextResponse.json(
      { error: "Chase inputs are out of valid cricket bounds." },
      { status: 400 }
    );
  }

  try {
    const matches = await loadFormatMatches(format);
    const result = predictChaseProbability({
      matches,
      format,
      battingTeam,
      bowlingTeam,
      target: Math.floor(target),
      currentScore: Math.floor(currentScore),
      oversCompleted,
      wicketsLost: Math.floor(wicketsLost),
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[Crease Predict chase]", err);
    return NextResponse.json({ error: "Unable to calculate chase probability." }, { status: 500 });
  }
}
