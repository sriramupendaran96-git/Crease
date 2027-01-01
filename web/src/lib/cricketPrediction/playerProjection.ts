import { canonicalizeTeam } from "./eloEngine";
import {
  filterPlayerInningsBeforeDate,
  isDismissedKind,
} from "./featureEngineering";
import { classifyConfidence } from "./probabilityCalibration";
import {
  ConfidenceLevel,
  PlayerProjectionResult,
  PredFormat,
  RawPredMatchup,
  RawPredPlayerInning,
} from "./types";

function mean(arr: number[]): number {
  return arr.length > 0 ? arr.reduce((s, x) => s + x, 0) / arr.length : 0;
}

function quantile(arr: number[], q: number): number {
  if (arr.length === 0) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/** Converts mean legal balls to valid cricket overs (fixes Math.round(5.8)=6 -> 3.6 bug!) */
function formatBallsToOvers(avgBalls: number): number {
  const rounded = Math.max(0, Math.round(avgBalls));
  return Number(`${Math.floor(rounded / 6)}.${rounded % 6}`);
}

export interface ProjectPlayerInput {
  inningsRows: RawPredPlayerInning[];
  matchups?: RawPredMatchup[];
  player: string;
  format: PredFormat;
  opposition?: string | null;
  cutoffDate?: string | null;
}

export function projectPlayerPerformance(input: ProjectPlayerInput): PlayerProjectionResult {
  const { player, format, cutoffDate = null } = input;
  const opposition = input.opposition ? canonicalizeTeam(input.opposition) : null;

  // Strictly regular innings only (Super Overs excluded!) & strictly before cutoffDate
  const scoped = filterPlayerInningsBeforeDate(input.inningsRows, format, cutoffDate)
    .filter((r) => r.player === player)
    .sort((a, b) => (b.match_date || "").localeCompare(a.match_date || ""));

  const batRows = scoped.filter((r) => Number(r.bat_balls || 0) > 0 || isDismissedKind(r.dismissal_kind));
  const bowlRows = scoped.filter((r) => Number(r.bowl_balls || 0) > 0);

  if (batRows.length < 3 && bowlRows.length < 3) {
    return {
      player,
      format,
      role: "insufficient",
      opposition,
      confidence: "Insufficient Data",
      confidenceScore: Math.min(20, (batRows.length + bowlRows.length) * 5),
      battingConfidence: "Insufficient Data",
      bowlingConfidence: "Insufficient Data",
      sampleInningsBat: batRows.length,
      sampleInningsBowl: bowlRows.length,
      batting: null,
      bowling: null,
      keyFactors: [
        `Insufficient indexed ${format} history (${batRows.length} bat inns, ${bowlRows.length} bowl spells). Minimum 3 innings required.`,
      ],
      limitations: [
        "Numerical projections are intentionally withheld when sample size is too small to build a reliable empirical distribution.",
        "Super Over innings are excluded from regular player projections.",
      ],
    };
  }

  let batting: PlayerProjectionResult["batting"] = null;
  let bowling: PlayerProjectionResult["bowling"] = null;
  let battingConfidence: ConfidenceLevel = "Insufficient Data";
  let bowlingConfidence: ConfidenceLevel = "Insufficient Data";
  const keyFactors: string[] = [];
  const limitations: string[] = [
    "Projections represent empirical historical distributions (Super Overs excluded), not guaranteed future performances.",
  ];

  if (batRows.length >= 3) {
    const runs = batRows.map((r) => Number(r.bat_runs || 0));
    const balls = batRows.map((r) => Number(r.bat_balls || 0));
    const bnds = batRows.map((r) => Number(r.fours || 0) + Number(r.sixes || 0));
    const recentSlice = runs.slice(0, Math.min(6, runs.length));
    const oppRows = opposition ? batRows.filter((r) => canonicalizeTeam(r.opponent) === opposition) : [];

    // Blend career mean (70%) + recent up to 6 innings (30%) so small recency streaks don't swing wildly
    const careerMean = mean(runs);
    const recMean = mean(recentSlice);
    let oppFactor = 1.0;

    if (oppRows.length >= 3 && careerMean > 0) {
      // Empirical Bayes shrinkage toward career mean (prior weight k=5 innings)
      const k = 5;
      const oppSum = oppRows.reduce((s, r) => s + Number(r.bat_runs || 0), 0);
      const shrunkOppMean = (oppSum + k * careerMean) / (oppRows.length + k);
      oppFactor = Math.max(0.8, Math.min(1.2, shrunkOppMean / careerMean));
      keyFactors.push(
        `Shrunk opposition adjustment vs ${opposition}: ${oppFactor >= 1 ? "+" : ""}${Math.round((oppFactor - 1) * 100)}% (${oppRows.length} inns).`
      );
    } else if (opposition) {
      limitations.push(`Limited batting history vs ${opposition} (${oppRows.length} inns < 3) — neutral adjustment used.`);
    }

    const expectedRuns = Number(((0.7 * careerMean + 0.3 * recMean) * oppFactor).toFixed(1));
    const lowerRuns = Math.max(0, Math.round(quantile(runs, 0.25) * oppFactor));
    const medianRuns = Math.round(quantile(runs, 0.5) * oppFactor);
    const upperRuns = Math.max(lowerRuns, Math.round(quantile(runs, 0.75) * oppFactor));
    const totR = runs.reduce((s, x) => s + x, 0);
    const totB = balls.reduce((s, x) => s + x, 0);
    const outs = batRows.filter((r) => isDismissedKind(r.dismissal_kind)).length;

    const p30 = ((runs.filter((x) => x >= 30).length + 0.5) / (runs.length + 1)) * 100;
    const p50 = ((runs.filter((x) => x >= 50).length + 0.35) / (runs.length + 1)) * 100;
    const p100 = ((runs.filter((x) => x >= 100).length + 0.15) / (runs.length + 1)) * 100;

    batting = {
      expectedRuns,
      lowerRuns,
      medianRuns,
      upperRuns,
      expectedBalls: Math.round(mean(balls)),
      expectedStrikeRate: totB > 0 ? Number(((totR / totB) * 100).toFixed(1)) : 0,
      expectedBoundaries: Number(mean(bnds).toFixed(1)),
      dismissalProbability: Number(((outs / batRows.length) * 100).toFixed(1)),
      prob30Plus: Number(p30.toFixed(1)),
      prob50Plus: Number(p50.toFixed(1)),
      prob100Plus: Number(p100.toFixed(1)),
    };
    battingConfidence = classifyConfidence({
      sampleSizeA: batRows.length,
      featureCompletenessPct: oppRows.length >= 3 ? 85 : 70,
    }).level;
    keyFactors.push(
      `Batting projection blends ${batRows.length} indexed ${format} innings (70% career / 30% recent 6; median ${medianRuns}, IQR ${lowerRuns}–${upperRuns}).`
    );
  } else if (batRows.length > 0) {
    limitations.push(`Batting projection withheld (${batRows.length} ${format} inns < 3 minimum).`);
  }

  if (bowlRows.length >= 3) {
    const balls = bowlRows.map((r) => Number(r.bowl_balls || 0));
    const runs = bowlRows.map((r) => Number(r.bowl_runs || 0));
    const wkts = bowlRows.map((r) => Number(r.bowl_wickets || 0));
    const oppRows = opposition ? bowlRows.filter((r) => canonicalizeTeam(r.opponent) === opposition) : [];

    let oppWktFactor = 1.0;
    const careerW = mean(wkts);
    if (oppRows.length >= 3 && careerW > 0) {
      const k = 5;
      const oppSum = oppRows.reduce((s, r) => s + Number(r.bowl_wickets || 0), 0);
      const shrunkOppW = (oppSum + k * careerW) / (oppRows.length + k);
      oppWktFactor = Math.max(0.8, Math.min(1.2, shrunkOppW / careerW));
      keyFactors.push(
        `Shrunk bowling adjustment vs ${opposition}: ${oppWktFactor >= 1 ? "+" : ""}${Math.round((oppWktFactor - 1) * 100)}% (${oppRows.length} spells).`
      );
    } else if (opposition) {
      limitations.push(`Limited bowling history vs ${opposition} (${oppRows.length} spells < 3) — neutral adjustment used.`);
    }

    const avgBalls = mean(balls);
    const totB = balls.reduce((s, x) => s + x, 0);
    const totR = runs.reduce((s, x) => s + x, 0);
    const expectedEcon = totB > 0 ? (totR * 6) / totB : 0;
    const expectedWkts = Number(((0.75 * careerW + 0.25 * mean(wkts.slice(0, 6))) * oppWktFactor).toFixed(2));
    const expOvers = formatBallsToOvers(avgBalls);

    const p1w = ((wkts.filter((x) => x >= 1).length + 0.5) / (wkts.length + 1)) * 100;
    const p2w = ((wkts.filter((x) => x >= 2).length + 0.3) / (wkts.length + 1)) * 100;

    bowling = {
      expectedOvers: expOvers,
      expectedWickets: expectedWkts,
      expectedRunsConceded: Number(mean(runs).toFixed(1)),
      expectedEconomy: Number(expectedEcon.toFixed(2)),
      expectedImpactScore: Number(
        Math.min(
          100,
          Math.max(0, expectedWkts * 28 + Math.max(0, (format === "TEST" ? 3.5 : format === "ODI" ? 5.5 : 8.5) - expectedEcon) * 10)
        ).toFixed(1)
      ),
      probOnePlusWkt: Number(p1w.toFixed(1)),
      probTwoPlusWkt: Number(p2w.toFixed(1)),
    };
    bowlingConfidence = classifyConfidence({
      sampleSizeA: bowlRows.length,
      featureCompletenessPct: oppRows.length >= 3 ? 85 : 70,
    }).level;
    keyFactors.push(
      `Bowling projection draws on ${bowlRows.length} indexed ${format} spells (75% career / 25% recent 6; avg ${expOvers} ov, econ ${expectedEcon.toFixed(2)}).`
    );
  } else if (bowlRows.length > 0) {
    limitations.push(`Bowling projection withheld (${bowlRows.length} ${format} spells < 3 minimum).`);
  }

  const role: PlayerProjectionResult["role"] =
    batting && bowling ? "all-rounder" : batting ? "batter" : "bowler";

  const confSample =
    role === "all-rounder"
      ? Math.min(batRows.length, bowlRows.length)
      : role === "batter"
      ? batRows.length
      : bowlRows.length;

  const conf = classifyConfidence({
    sampleSizeA: confSample,
    featureCompletenessPct: opposition ? 85 : 70,
  });

  if (confSample < 6) {
    limitations.push(`Low sample size (${confSample} ${format} innings/spells) — interpret distribution with caution.`);
  }

  return {
    player,
    format,
    role,
    opposition,
    confidence: conf.level,
    confidenceScore: conf.score,
    battingConfidence,
    bowlingConfidence,
    sampleInningsBat: batRows.length,
    sampleInningsBowl: bowlRows.length,
    batting,
    bowling,
    keyFactors,
    limitations,
  };
}
