import { canonicalizeTeam } from "./eloEngine";
import {
  computeFormatBaseline,
  computeTeamStrength,
  filterBeforeDate,
} from "./featureEngineering";
import { classifyConfidence, clampProb, sigmoid } from "./probabilityCalibration";
import {
  ChaseCurvePoint,
  ChasePredictionResult,
  PredFormat,
  RawPredMatch,
} from "./types";

const WICKET_RESOURCE_FACTOR = [
  1.0, 0.96, 0.91, 0.84, 0.75, 0.63, 0.49, 0.35, 0.22, 0.11, 0.0,
];

export function oversToLegalBalls(overs: number): number {
  const whole = Math.floor(Math.max(0, overs));
  const tenths = Math.round((Math.max(0, overs) - whole) * 10);
  const clampedBalls = Math.min(5, Math.max(0, tenths));
  return whole * 6 + clampedBalls;
}

/** Converts legal balls back to true cricket overs notation (e.g. 11 -> 1.5, NOT 1.8!) */
export function ballsToOversNotation(legalBalls: number): number {
  const b = Math.max(0, Math.round(legalBalls));
  return Number(`${Math.floor(b / 6)}.${b % 6}`);
}

export function estimateRemainingResourceFraction(
  format: PredFormat,
  ballsRemaining: number,
  wicketsLost: number
): number {
  const maxBalls = format === "ODI" ? 300 : 120;
  if (ballsRemaining <= 0 || wicketsLost >= 10) return 0;
  const ovFrac = Math.max(0, Math.min(1, ballsRemaining / maxBalls));
  const wFactor = WICKET_RESOURCE_FACTOR[Math.min(10, Math.max(0, wicketsLost))];
  const power = format === "ODI" ? 0.82 : 0.88;
  return Math.max(0, Math.min(1, Math.pow(ovFrac, power) * wFactor));
}

export interface PredictChaseInput {
  matches: RawPredMatch[];
  format: PredFormat;
  battingTeam: string;
  bowlingTeam: string;
  target: number;
  currentScore: number;
  oversCompleted: number;
  wicketsLost: number;
  cutoffDate?: string | null;
}

export function predictChaseProbability(input: PredictChaseInput): ChasePredictionResult {
  const {
    format,
    target,
    currentScore,
    oversCompleted,
    wicketsLost,
    cutoffDate = null,
  } = input;

  const battingTeam = canonicalizeTeam(input.battingTeam);
  const bowlingTeam = canonicalizeTeam(input.bowlingTeam);

  if (format === "TEST") {
    const runsRequired = Math.max(0, target - currentScore);
    const maxBalls = 540; // Approximate 90-over final-day reference frame
    const ballsDone = Math.min(maxBalls, oversToLegalBalls(oversCompleted));
    const ballsRemaining = Math.max(0, maxBalls - ballsDone);
    const wktsRem = Math.max(0, 10 - wicketsLost);
    const rrr = ballsRemaining > 0 ? Number(((runsRequired * 6) / ballsRemaining).toFixed(2)) : 0;
    const crr = ballsDone > 0 ? Number(((currentScore * 6) / ballsDone).toFixed(2)) : 0;

    let state: "in_progress" | "won" | "lost" | "tied" = "in_progress";
    if (currentScore >= target) state = "won";
    else if (wicketsLost >= 10) state = currentScore === target - 1 ? "tied" : "lost";

    const p =
      state === "won"
        ? 100
        : state === "lost"
        ? 0
        : state === "tied"
        ? 50
        : Number(
            (clampProb(sigmoid((wktsRem - 4) * 0.38 - (runsRequired - 180) / 110)) * 100).toFixed(1)
          );

    const curve: ChaseCurvePoint[] = [];
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const frac = i / steps;
      const bAt = Math.round(ballsDone * frac);
      const scAt = Math.round(currentScore * frac);
      const wkAt = Math.min(wicketsLost, Math.round(wicketsLost * frac));
      const reqAt = Math.max(0, target - scAt);
      const ptProb =
        i === steps
          ? p
          : Number((clampProb(sigmoid((10 - wkAt - 4) * 0.38 - (reqAt - 180) / 110)) * 100).toFixed(1));
      curve.push({ over: ballsToOversNotation(bAt), score: scAt, wickets: wkAt, chaseProb: ptProb });
    }

    return {
      format,
      battingTeam,
      bowlingTeam,
      target,
      currentScore,
      oversCompleted,
      wicketsLost,
      runsRequired,
      ballsRemaining,
      wicketsRemaining: wktsRem,
      currentRunRate: crr,
      requiredRunRate: rrr,
      projectedFinalScore: Math.round(currentScore + (ballsRemaining / 6) * Math.max(2.6, crr || 3.2)),
      chaseProb: p,
      defenceProb: Number((100 - p).toFixed(1)),
      status: state,
      confidence: state === "in_progress" ? "Low" : "High",
      confidenceScore: state === "in_progress" ? 32 : 100,
      keyFactors: [
        "Approximate TEST 4th-innings model (90-over final-day reference frame — NOT a full multi-day Test simulation).",
        `Runs required: ${runsRequired} with ${wktsRem} wickets remaining.`,
      ],
      progressionCurve: curve,
      limitations: [
        "TEST chase intelligence is an approximate final-day benchmark only; draws, declarations, remaining sessions, and day-5 pitch wear are not separately simulated.",
      ],
    };
  }

  const maxBalls = format === "ODI" ? 300 : 120;
  const maxOvers = maxBalls / 6;
  const ballsDone = Math.min(maxBalls, oversToLegalBalls(oversCompleted));
  const ballsRemaining = Math.max(0, maxBalls - ballsDone);
  const runsRequired = Math.max(0, target - currentScore);
  const wicketsRemaining = Math.max(0, 10 - wicketsLost);
  const currentRunRate = ballsDone > 0 ? Number(((currentScore * 6) / ballsDone).toFixed(2)) : 0;
  const requiredRunRate = ballsRemaining > 0 ? Number(((runsRequired * 6) / ballsRemaining).toFixed(2)) : 0;

  let status: "in_progress" | "won" | "lost" | "tied" = "in_progress";
  if (currentScore >= target) status = "won";
  else if (wicketsLost >= 10 || ballsRemaining <= 0) {
    status = currentScore === target - 1 ? "tied" : "lost";
  }

  const historical = filterBeforeDate(input.matches, cutoffDate);
  const baseline = computeFormatBaseline(historical, format);
  const batFeat = computeTeamStrength(historical, battingTeam, format, baseline);
  const bowlFeat = computeTeamStrength(historical, bowlingTeam, format, baseline);

  const resourcesRemaining = estimateRemainingResourceFraction(format, ballsRemaining, wicketsLost);
  const parScore =
    0.5 * baseline.avgFirstInningsScore +
    0.25 * batFeat.avgBatScore +
    0.25 * (baseline.avgFirstInningsScore * (bowlFeat.avgBowlRpo / Math.max(4, baseline.runsPerLegalBall * 6)));
  const expectedAdditional = parScore * resourcesRemaining;
  const projectedFinalScore = Math.round(currentScore + expectedAdditional);

  let chaseProb = 50;
  if (status === "won") chaseProb = 100;
  else if (status === "lost") chaseProb = 0;
  else if (status === "tied") chaseProb = 50;
  else {
    const scale = format === "ODI" ? 36 : 20;
    const surplusTerm = (expectedAdditional - runsRequired) / scale;
    const wktTerm = (wicketsRemaining - 5) * 0.14;
    const teamChaseAdj = (batFeat.chaseWinRate - (1 - baseline.batFirstWinRate)) * 1.4;
    const rrBase = Math.max(4, baseline.runsPerLegalBall * 6);
    const rrrPressure = Math.max(-2.2, Math.min(2.2, (rrBase - requiredRunRate) * 0.24));
    const z = 0.95 * surplusTerm + wktTerm + teamChaseAdj + 0.55 * rrrPressure;
    chaseProb = Number((clampProb(sigmoid(z)) * 100).toFixed(1));
  }

  // Exact legal-ball progression curve converted cleanly to cricket overs notation
  const progressionCurve: ChaseCurvePoint[] = [];
  const steps = Math.max(4, Math.min(12, Math.ceil(maxOvers / 2)));
  for (let i = 0; i <= steps; i++) {
    const frac = i / steps;
    const bAt = Math.round(ballsDone * frac);
    const sc = Math.round(currentScore * frac);
    const wk = Math.min(wicketsLost, Math.round(wicketsLost * frac));
    const remB = Math.max(0, maxBalls - bAt);
    const expRem = parScore * estimateRemainingResourceFraction(format, remB, wk);
    const req = Math.max(0, target - sc);
    const zPt = ((expRem - req) / (format === "ODI" ? 36 : 20)) * 0.95 + (10 - wk - 5) * 0.12;
    const pPt =
      i === steps ? chaseProb : Number((clampProb(sigmoid(zPt)) * 100).toFixed(1));
    progressionCurve.push({ over: ballsToOversNotation(bAt), score: sc, wickets: wk, chaseProb: pPt });
  }

  const conf = classifyConfidence({
    sampleSizeA: batFeat.matches,
    sampleSizeB: bowlFeat.matches,
    featureCompletenessPct: status === "in_progress" ? 80 : 100,
  });

  const keyFactors: string[] = [
    `Resource-adjusted projection: ${projectedFinalScore} vs target ${target} (${expectedAdditional >= runsRequired ? "+" : ""}${Math.round(expectedAdditional - runsRequired)} runs buffer).`,
    `Wickets in hand: ${wicketsRemaining}/10 with ${ballsRemaining} legal balls left.`,
    `Required rate ${requiredRunRate} RPO vs current ${currentRunRate} RPO (${format} avg ${Number((baseline.runsPerLegalBall * 6).toFixed(2))}).`,
  ];

  return {
    format,
    battingTeam,
    bowlingTeam,
    target,
    currentScore,
    oversCompleted,
    wicketsLost,
    runsRequired,
    ballsRemaining,
    wicketsRemaining,
    currentRunRate,
    requiredRunRate,
    projectedFinalScore,
    chaseProb,
    defenceProb: Number((100 - chaseProb).toFixed(1)),
    status,
    confidence: status === "in_progress" ? conf.level : "High",
    confidenceScore: status === "in_progress" ? conf.score : 100,
    keyFactors,
    progressionCurve,
    limitations: [
      "State-based resource model does not account for individual batters currently at the crease, dew, or remaining bowler quotas.",
      "Chasing probability reflects historical format/team scoring capacity, not a guaranteed outcome.",
    ],
  };
}
