import { NextRequest, NextResponse } from "next/server";
import {
  loadPlayerInningsForFormat,
  parsePredFormat,
  safeName,
} from "@/lib/cricketPrediction/dataLoader";
import { projectPlayerPerformance } from "@/lib/cricketPrediction/playerProjection";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const format = parsePredFormat(body.format);
  const player = safeName(body.player);
  const opposition = safeName(body.opposition);

  if (!player) {
    return NextResponse.json({ error: "Player name is required." }, { status: 400 });
  }

  try {
    const inningsRows = await loadPlayerInningsForFormat(player, format);
    const result = projectPlayerPerformance({
      inningsRows,
      player,
      format,
      opposition,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[Crease Predict player]", err);
    return NextResponse.json({ error: "Unable to project player performance." }, { status: 500 });
  }
}
