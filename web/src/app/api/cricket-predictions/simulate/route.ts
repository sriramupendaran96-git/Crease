import { NextRequest, NextResponse } from "next/server";
import { loadFormatMatches, parsePredFormat, safeName } from "@/lib/cricketPrediction/dataLoader";
import { runMatchSimulation } from "@/lib/cricketPrediction/matchSimulator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const format = parsePredFormat(body.format);
  const teamA = safeName(body.teamA);
  const teamB = safeName(body.teamB);
  const venue = safeName(body.venue, 120);
  const batFirstTeam = safeName(body.batFirstTeam);
  const simulations = Number(body.simulations ?? 1000);
  const seed = body.seed !== undefined && body.seed !== null ? Number(body.seed) : 20270101;

  if (!teamA || !teamB) {
    return NextResponse.json({ error: "Both teamA and teamB are required." }, { status: 400 });
  }
  if (teamA === teamB) {
    return NextResponse.json({ error: "Select two different teams." }, { status: 400 });
  }
  if (!Number.isFinite(simulations) || simulations < 10 || simulations > 5000) {
    return NextResponse.json(
      { error: "Simulation count must be between 10 and 5,000." },
      { status: 400 }
    );
  }
  if (!Number.isFinite(seed)) {
    return NextResponse.json({ error: "Seed must be a finite number." }, { status: 400 });
  }

  try {
    const matches = await loadFormatMatches(format);
    const result = runMatchSimulation({
      matches,
      format,
      teamA,
      teamB,
      venue,
      batFirstTeam: batFirstTeam || teamA,
      simulations: Math.floor(simulations),
      seed: Math.floor(seed),
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[Crease Predict simulate]", err);
    return NextResponse.json({ error: "Unable to run match simulation." }, { status: 500 });
  }
}
