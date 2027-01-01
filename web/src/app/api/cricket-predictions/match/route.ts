import { NextRequest, NextResponse } from "next/server";
import {
  loadFormatValidation,
  loadSlimFormatMatches,
  parsePredFormat,
  safeName,
} from "@/lib/cricketPrediction/dataLoader";
import { predictMatchWinner } from "@/lib/cricketPrediction/predictionEngine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const format = parsePredFormat(body.format);
  const teamA = safeName(body.teamA);
  const teamB = safeName(body.teamB);
  const venue = safeName(body.venue, 120);
  const tossWinner = safeName(body.tossWinner);
  const tossDecisionRaw = String(body.tossDecision || "").toLowerCase();
  const tossDecision: "bat" | "field" | null =
    tossDecisionRaw === "bat" || tossDecisionRaw === "field" ? tossDecisionRaw : null;

  if (!teamA || !teamB) {
    return NextResponse.json({ error: "Both teamA and teamB are required." }, { status: 400 });
  }
  if (teamA === teamB) {
    return NextResponse.json({ error: "Select two different teams." }, { status: 400 });
  }

  try {
    const [{ rows: matches }, val] = await Promise.all([
      loadSlimFormatMatches(format),
      loadFormatValidation(format),
    ]);

    const result = predictMatchWinner({
      matches,
      format,
      teamA,
      teamB,
      venue,
      tossWinner,
      tossDecision,
      plattParams: {
        slope: val.matchModel.plattSlope,
        intercept: val.matchModel.plattIntercept,
      },
      validationAccuracy: val.matchModel.accuracy,
      validationEce: val.matchModel.ece,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("[Crease Predict match]", err);
    return NextResponse.json({ error: "Unable to generate match prediction." }, { status: 500 });
  }
}
