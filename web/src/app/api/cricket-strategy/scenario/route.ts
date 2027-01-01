import { NextRequest, NextResponse } from "next/server";
import {
  filterPredMatchesByGender,
  loadBowlerOversForPlayers,
  loadBowlingStyleMap,
  loadMatchGenderIndex,
  loadMatchupsForBatters,
  loadStrategyMatches,
  loadTeamPlayerInnings,
  parseGenderScopeStrict,
  parseStratFormat,
  resolveEffectiveGenderScope,
  safeText,
} from "@/lib/cricketStrategy/dataLoader";
import { canonicalizeTeam } from "@/lib/cricketPrediction/eloEngine";
import { isValidOversNotation, runTacticalScenario } from "@/lib/cricketStrategy/scenarioSimulator";
import { ScenarioType } from "@/lib/cricketStrategy/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const VALID_SCENARIOS = new Set<ScenarioType>([
  "death_bowling",
  "batting_accel",
  "spin_opposition",
  "defend_target",
]);

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });

  const format = parseStratFormat(body.format);
  const scRaw = String(body.scenarioType || "death_bowling") as ScenarioType;
  if (!VALID_SCENARIOS.has(scRaw)) {
    return NextResponse.json({ error: "Invalid scenarioType." }, { status: 400 });
  }
  const hasGenderParam = body.gender !== undefined && body.gender !== null && body.gender !== "";
  const requestedGender = parseGenderScopeStrict(body.gender);
  if (hasGenderParam && requestedGender === null) {
    return NextResponse.json({ error: "Invalid gender parameter. Use male, female, or all." }, { status: 400 });
  }

  const team = safeText(body.team) || "India";
  const opposition = safeText(body.opposition) || "Australia";
  const currentScore = Number(body.currentScore ?? 120);
  const wicketsLost = Number(body.wicketsLost ?? 4);
  const oversCompleted = Number(body.oversCompleted ?? (format === "ODI" ? 35 : format === "TEST" ? 60 : 15));
  const target = body.target !== undefined && body.target !== null && body.target !== "" ? Number(body.target) : null;
  const seedBaseRaw = body.seedBase !== undefined && body.seedBase !== null ? Number(body.seedBase) : 20270800;
  const selectedPlayers = Array.isArray(body.selectedPlayers)
    ? Array.from(new Set(body.selectedPlayers.map((x) => safeText(x)).filter((x): x is string => Boolean(x)))).slice(0, 11)
    : [];

  if (!Number.isFinite(currentScore) || currentScore < 0 || currentScore > 900) {
    return NextResponse.json({ error: "currentScore out of valid bounds (0–900)." }, { status: 400 });
  }
  if (!Number.isFinite(wicketsLost) || wicketsLost < 0 || wicketsLost >= 10) {
    return NextResponse.json({ error: "wicketsLost must be between 0 and 9 for an active innings scenario." }, { status: 400 });
  }
  const maxOv = format === "TEST" ? 90 : format === "ODI" ? 50 : 20;
  if (!isValidOversNotation(oversCompleted) || oversCompleted >= maxOv) {
    return NextResponse.json(
      { error: `oversCompleted must be valid cricket overs notation (.0–.5) strictly below ${maxOv}.` },
      { status: 400 }
    );
  }
  if (scRaw === "defend_target") {
    if (target === null || !Number.isFinite(target) || target < 1 || target > 900) {
      return NextResponse.json({ error: "target must be between 1 and 900 for defend_target." }, { status: 400 });
    }
    if (target <= currentScore) {
      return NextResponse.json({ error: "target must exceed currentScore for an active defence scenario." }, { status: 400 });
    }
  } else if (target !== null && (!Number.isFinite(target) || target < 1 || target > 900)) {
    return NextResponse.json({ error: "target must be between 1 and 900." }, { status: 400 });
  }

  try {
    const [styleMap, genderIdx, predMatchesRaw, loadedInnings, bowlerOversRows, matchupRows] = await Promise.all([
      loadBowlingStyleMap(),
      loadMatchGenderIndex(format),
      scRaw === "defend_target" ? loadStrategyMatches(format) : Promise.resolve([]),
      scRaw === "batting_accel" ? loadTeamPlayerInnings({ team, format, gender: requestedGender }) : Promise.resolve(null),
      scRaw === "death_bowling" ? loadBowlerOversForPlayers(selectedPlayers, format) : Promise.resolve([]),
      scRaw === "spin_opposition" ? loadMatchupsForBatters(selectedPlayers, format) : Promise.resolve([]),
    ]);

    const canonTeam = canonicalizeTeam(team);
    const availableGenders = genderIdx.availableByTeam.get(canonTeam) || [];
    const genderScope = loadedInnings
      ? loadedInnings.dataScope.genderScope
      : resolveEffectiveGenderScope(requestedGender, availableGenders);
    const predMatches =
      scRaw === "defend_target" ? filterPredMatchesByGender(predMatchesRaw, genderIdx, genderScope) : [];

    const result = runTacticalScenario({
      scenarioType: scRaw,
      format,
      genderScope,
      team,
      opposition,
      currentScore: Math.floor(currentScore),
      wicketsLost: Math.floor(wicketsLost),
      oversCompleted,
      target: target !== null ? Math.floor(target) : null,
      selectedPlayers,
      bowlerOversRows,
      playerInningsRows: loadedInnings?.rows || [],
      matchupRows,
      styleMap,
      predMatches,
      seedBase: Number.isFinite(seedBaseRaw) ? Math.floor(seedBaseRaw) : 20270800,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[Crease Strategy scenario]", err);
    return NextResponse.json({ error: "Unable to run tactical scenario." }, { status: 500 });
  }
}
