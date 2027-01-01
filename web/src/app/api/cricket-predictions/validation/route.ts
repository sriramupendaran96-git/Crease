import { NextRequest, NextResponse } from "next/server";
import { loadFormatValidation, parsePredFormat } from "@/lib/cricketPrediction/dataLoader";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

export async function GET(request: NextRequest) {
  const format = parsePredFormat(request.nextUrl.searchParams.get("format"));
  try {
    const validation = await loadFormatValidation(format);
    return NextResponse.json({ format, validation });
  } catch (err) {
    console.error("[Crease Predict validation]", err);
    return NextResponse.json(
      { error: "Unable to compute model validation right now." },
      { status: 500 }
    );
  }
}
