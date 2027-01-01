import { NextRequest, NextResponse } from "next/server";
import { optimizeBowlingAllocation } from "@/lib/cricketStrategy/bowlingAllocation";
import {
  loadBowlerOversForPlayers,
  loadBowlingStyleMap,
  parseStratFormat,
  safeText,
} from "@/lib/cricketStrategy/dataLoader";
import { FORMAT_CONFIG } from "@/lib/cricketStrategy/historicalBenchmarks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });

  const format = parseStratFormat(body.format);
  const bowlers = Array.isArray(body.bowlers)
    ? Array.from(new Set(body.bowlers.map((x) => safeText(x)).filter((x): x is string => Boolean(x)))).slice(0, 11)
    : [];
  const rawOvers = body.oversLimit !== undefined && body.oversLimit !== null ? Number(body.oversLimit) : FORMAT_CONFIG[format].standardOvers;

  if (bowlers.length < 2) {
    return NextResponse.json({ error: "Select at least 2 unique bowlers." }, { status: 400 });
  }
  const maxAllowedOvers = format === "TEST" ? 150 : FORMAT_CONFIG[format].standardOvers;
  if (!Number.isFinite(rawOvers) || rawOvers < 5 || rawOvers > maxAllowedOvers) {
    return NextResponse.json({ error: `oversLimit must be between 5 and ${maxAllowedOvers} for ${format}.` }, { status: 400 });
  }
  const deathAllowedBowlers = Array.isArray(body.deathAllowedBowlers)
    ? Array.from(new Set(body.deathAllowedBowlers.map((x) => safeText(x)).filter((x): x is string => Boolean(x)))).slice(0, 11)
    : null;

  try {
    const [bowlerOversRows, styleMap] = await Promise.all([
      loadBowlerOversForPlayers(bowlers, format),
      loadBowlingStyleMap(),
    ]);
    const result = optimizeBowlingAllocation({
      format,
      bowlers,
      oversLimit: Math.floor(rawOvers),
      bowlerOversRows,
      styleMap,
      deathAllowedBowlers,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[Crease Strategy bowling-allocation]", err);
    return NextResponse.json({ error: "Unable to optimize bowling allocation." }, { status: 500 });
  }
}
