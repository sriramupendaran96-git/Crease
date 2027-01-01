import { canonicalizeTeam } from "./eloEngine";
import {
  computeFormatBaseline,
  computeTeamStrength,
  computeVenueFactor,
  filterBeforeDate,
} from "./featureEngineering";
import {
  DistributionPercentiles,
  FormatBaseline,
  PredFormat,
  RawPredMatch,
  SimulatedInningsSample,
  SimulationSummaryResult,
  TeamStrengthFeature,
} from "./types";

/** Seeded Mulberry32 PRNG for 100% reproducible simulations */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalSample(rng: () => number, mu = 0, sigma = 1): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  const z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  return mu + z * sigma;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function computeDistributionSummary(
  runs: number[],
  wkts: number[],
  extras: number[],
  fours: number[],
  sixes: number[]
): DistributionPercentiles {
  const sorted = [...runs].sort((a, b) => a - b);
  const avg = (arr: number[]) => (arr.length > 0 ? arr.reduce((s, x) => s + x, 0) / arr.length : 0);
  const mu = avg(runs);
  const sd =
    runs.length > 1
      ? Math.sqrt(runs.reduce((s, x) => s + (x - mu) ** 2, 0) / (runs.length - 1))
      : 0;
  const allOut = wkts.filter((w) => w >= 10).length;
  return {
    mean: Number(mu.toFixed(1)),
    median: Number(quantile(sorted, 0.5).toFixed(1)),
    std: Number(sd.toFixed(1)),
    p10: Number(quantile(sorted, 0.1).toFixed(1)),
    p25: Number(quantile(sorted, 0.25).toFixed(1)),
    p75: Number(quantile(sorted, 0.75).toFixed(1)),
    p90: Number(quantile(sorted, 0.9).toFixed(1)),
    allOutPct: runs.length > 0 ? Number(((allOut / runs.length) * 100).toFixed(1)) : 0,
    avgWickets: Number(avg(wkts).toFixed(2)),
    avgExtras: Number(avg(extras).toFixed(1)),
    avgFours: Number(avg(fours).toFixed(1)),
    avgSixes: Number(avg(sixes).toFixed(1)),
  };
}

/** Format-grounded hierarchical variance parameters (mean-preserving log-normal + AR(1)) */
const HIERARCHICAL_PARAMS: Readonly<
  Record<"T20" | "ODI", { sigmaPitch: number; sigmaWkt: number; arRho: number; arSigma: number }>
> = {
  T20: { sigmaPitch: 0.19, sigmaWkt: 0.18, arRho: 0.45, arSigma: 0.11 },
  ODI: { sigmaPitch: 0.20, sigmaWkt: 0.20, arRho: 0.50, arSigma: 0.11 },
};

function formatOversNum(legalBalls: number): number {
  return Number(`${Math.floor(legalBalls / 6)}.${legalBalls % 6}`);
}

/**
 * Hierarchical phase-specific LOI ball-by-ball simulator:
 * - Shared match-level latent pitch/conditions factor (mean-preserving log-normal)
 * - Correlated wicket-pressure factor (gentle negative correlation with flat pitch)
 * - AR(1) over-to-over momentum shock
 * - True per-phase dot%, boundary%, 4-vs-6 share, wicket rate, non-boundary run mix
 * - Exact extras split: re-bowled wides/no-balls vs legal byes/leg-byes
 * - Conditional probability correction (/ (1 - wktP - byeP)) to eliminate thinning bias
 */
function simulateLoiInnings(params: {
  rng: () => number;
  format: "T20" | "ODI";
  battingTeam: string;
  batFeat: TeamStrengthFeature;
  bowlFeat: TeamStrengthFeature;
  baseline: FormatBaseline;
  venueScale: number;
  pitchFactor: number;
  wktMatchFactor: number;
  target: number | null;
}): SimulatedInningsSample {
  const {
    rng,
    format,
    battingTeam,
    batFeat,
    bowlFeat,
    baseline,
    venueScale,
    pitchFactor,
    wktMatchFactor,
    target,
  } = params;

  const hp = HIERARCHICAL_PARAMS[format];
  const maxOvers = format === "ODI" ? 50 : 20;
  const ppEnd = format === "ODI" ? 10 : 6;
  const midEnd = format === "ODI" ? 40 : 15;

  const exPerBall = Math.min(0.12, Math.max(0.02, baseline.extrasPerLegalBall));
  const rebowlP = (exPerBall * 0.62) / 1.05; // wides & no-balls (do NOT consume a legal delivery)
  const byeP = (exPerBall * 0.38) / 1.24; // byes & leg-byes (legal delivery, credited to extras)

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extras = 0;
  let fours = 0;
  let sixes = 0;
  let dots = 0;
  let ovMom = 0;
  const phaseRuns = { powerplay: 0, middle: 0, death: 0 };

  const arVar = (hp.arSigma * hp.arSigma) / Math.max(0.2, 1 - hp.arRho * hp.arRho);

  while (legalBalls < maxOvers * 6 && wickets < 10) {
    if (target !== null && runs >= target) break;

    if (legalBalls % 6 === 0) {
      ovMom = hp.arRho * ovMom + normalSample(rng, 0, hp.arSigma);
    }

    const over1 = Math.floor(legalBalls / 6) + 1;
    const phaseKey: "powerplay" | "middle" | "death" =
      over1 <= ppEnd ? "powerplay" : over1 <= midEnd ? "middle" : "death";
    const pr = baseline.phaseRates[phaseKey];

    // Wides & no-balls add extra runs without consuming a legal delivery!
    if (rng() < rebowlP) {
      const er = rng() < 0.95 ? 1 : 2;
      runs += er;
      extras += er;
      phaseRuns[phaseKey] += er;
      if (target !== null && runs >= target) break;
      continue;
    }

    legalBalls += 1;

    // Team vs opponent relative scoring strength in this phase (anchored around 1.0)
    const baseRpo = Math.max(2.5, pr.rpo);
    const teamExpectedRpo =
      (0.45 * batFeat.phaseRpo[phaseKey] +
        0.35 * bowlFeat.phaseBowlRpo[phaseKey] +
        0.2 * baseRpo) *
      venueScale;
    const teamRatio = Math.max(0.75, Math.min(1.3, teamExpectedRpo / baseRpo));

    // Wicket probability combines phase rate, latent bowling conditions & tail acceleration
    const wktMult = wickets >= 8 ? 1.12 : 1.0;
    const wktP = Math.max(
      0.005,
      Math.min(0.16, pr.wktPerBall * wktMatchFactor * wktMult * (1 / Math.sqrt(teamRatio)))
    );

    if (rng() < wktP) {
      wickets += 1;
      dots += 1;
      ovMom -= 0.08;
      continue;
    }

    // Byes / leg-byes consume a legal delivery (credited to extras, not batter)
    if (rng() < byeP) {
      const br = rng() < 0.92 ? 1 : 4;
      runs += br;
      extras += br;
      phaseRuns[phaseKey] += br;
      continue;
    }

    // Mean-preserving conditional scoring distribution (corrects thinning by 1 - wktP - byeP)
    const surv = Math.max(0.5, 1 - pr.wktPerBall - byeP);
    const ovMult = Math.exp(ovMom - 0.5 * arVar);
    const rateMult = Math.max(0.55, Math.min(1.85, teamRatio * pitchFactor * ovMult));

    const rawBnd = pr.boundaryPct / 100 / surv;
    const bndProb = Math.max(0.02, Math.min(0.42, rawBnd * Math.pow(rateMult, 1.08)));
    const rawDot = Math.max(0.08, (pr.dotPct / 100 - pr.wktPerBall) / surv);
    const dotProb = Math.max(0.06, Math.min(0.84, rawDot / Math.pow(rateMult, 0.72)));

    const u = rng();
    if (u < dotProb) {
      dots += 1;
    } else if (u < dotProb + bndProb) {
      if (rng() < pr.fourShare) {
        runs += 4;
        fours += 1;
        phaseRuns[phaseKey] += 4;
      } else {
        runs += 6;
        sixes += 1;
        phaseRuns[phaseKey] += 6;
      }
    } else {
      const p2 = Math.max(0.06, Math.min(0.32, pr.nonBndMean - 1.0 - 0.04));
      const v = rng();
      const nonBndR = v < 1 - p2 - 0.02 ? 1 : v < 1 - 0.02 ? 2 : 3;
      runs += nonBndR;
      phaseRuns[phaseKey] += nonBndR;
    }
  }

  return {
    battingTeam,
    runs,
    wickets,
    overs: formatOversNum(legalBalls),
    extras,
    fours,
    sixes,
    dots,
    phaseRuns,
  };
}

function buildDistribution(values: number[], bucketSize: number): Array<{ bucket: string; count: number; pct: number }> {
  if (values.length === 0) return [];
  const map = new Map<number, number>();
  for (const v of values) {
    const b = Math.floor(v / bucketSize) * bucketSize;
    map.set(b, (map.get(b) || 0) + 1);
  }
  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([start, count]) => ({
      bucket: `${start}–${start + bucketSize - 1}`,
      count,
      pct: Number(((count / values.length) * 100).toFixed(1)),
    }));
}

export interface SimulateMatchInput {
  matches: RawPredMatch[];
  format: PredFormat;
  teamA: string;
  teamB: string;
  venue?: string | null;
  batFirstTeam?: string | null;
  simulations: number;
  seed?: number;
  cutoffDate?: string | null;
  precomputedBaseline?: FormatBaseline;
}

export function runMatchSimulation(input: SimulateMatchInput): SimulationSummaryResult {
  const {
    format,
    venue = null,
    cutoffDate = null,
  } = input;

  const teamA = canonicalizeTeam(input.teamA);
  const teamB = canonicalizeTeam(input.teamB);
  const batFirstTeam = canonicalizeTeam(input.batFirstTeam || teamA);

  // Hard computational guardrail: 10..5000 simulations
  const totalSimulations = Math.max(10, Math.min(5000, Math.floor(input.simulations || 1000)));
  const seed = Number.isFinite(input.seed) ? Math.floor(Number(input.seed)) : 20270101;
  const rng = createSeededRng(seed);

  const historical = filterBeforeDate(input.matches, cutoffDate);
  const baseline = input.precomputedBaseline ?? computeFormatBaseline(historical, format);
  const featA = computeTeamStrength(historical, teamA, format, baseline);
  const featB = computeTeamStrength(historical, teamB, format, baseline);
  const vf = computeVenueFactor(historical, venue, teamA, teamB, format, baseline);

  const venueScale =
    vf.venueMatches >= 3
      ? Math.max(0.85, Math.min(1.16, vf.venueAvgFirst / Math.max(100, baseline.avgFirstInningsScore)))
      : 1.0;

  let teamAWins = 0;
  let teamBWins = 0;
  let ties = 0;
  let draws = 0;
  const noResults = 0;
  const scoresA: number[] = [];
  const scoresB: number[] = [];
  const wktsA: number[] = [];
  const wktsB: number[] = [];
  const extrasA: number[] = [];
  const extrasB: number[] = [];
  const foursA: number[] = [];
  const foursB: number[] = [];
  const sixesA: number[] = [];
  const sixesB: number[] = [];
  const runMargins: number[] = [];
  const wktMargins: number[] = [];
  const marginCounts = new Map<string, number>();
  let sampleMatch: SimulationSummaryResult["sampleMatch"] = {
    winner: null,
    marginText: "",
    innings: [],
  };

  const firstBat = batFirstTeam === teamB ? teamB : teamA;
  const secondBat = firstBat === teamA ? teamB : teamA;

  if (format === "TEST") {
    // Separate session/innings-based simulator for TEST cricket (NOT LOI ball-by-ball!)
    const drawProb = Math.min(0.45, Math.max(0.08, baseline.drawRate));
    for (let i = 0; i < totalSimulations; i++) {
      // Shared match-day pitch factor creates realistic high/low scoring Test matches
      const matchPitch = Math.exp(normalSample(rng, 0, 0.14) - 0.5 * 0.14 * 0.14);
      const aInn1 = Math.max(65, Math.round(normalSample(rng, featA.avgBatScore * venueScale * matchPitch, featA.stdBatScore * 0.85)));
      const bInn1 = Math.max(65, Math.round(normalSample(rng, featB.avgBatScore * venueScale * matchPitch, featB.stdBatScore * 0.85)));
      const aInn2 = Math.max(55, Math.round(normalSample(rng, featA.avgBatScore * 0.86 * venueScale * matchPitch, featA.stdBatScore * 0.82)));
      const bInn2 = Math.max(55, Math.round(normalSample(rng, featB.avgBatScore * 0.86 * venueScale * matchPitch, featB.stdBatScore * 0.82)));

      const totA = aInn1 + aInn2;
      const totB = bInn1 + bInn2;
      scoresA.push(totA);
      scoresB.push(totB);
      wktsA.push(18);
      wktsB.push(18);
      extrasA.push(Math.round(totA * 0.045));
      extrasB.push(Math.round(totB * 0.045));
      foursA.push(Math.round(totA * 0.11));
      foursB.push(Math.round(totB * 0.11));
      sixesA.push(Math.round(totA * 0.008));
      sixesB.push(Math.round(totB * 0.008));

      let winner: string | null = null;
      let marginText = "Match drawn (approximate session model)";
      if (rng() < drawProb && Math.abs(totA - totB) < 180) {
        draws += 1;
        marginCounts.set("Match drawn", (marginCounts.get("Match drawn") || 0) + 1);
      } else if (totA > totB) {
        teamAWins += 1;
        winner = teamA;
        const m = Math.max(1, totA - totB);
        runMargins.push(m);
        marginText = `${teamA} wins by ${m} runs`;
        const bkt = `${teamA} wins (${Math.floor(m / 50) * 50 + 1}–${Math.floor(m / 50) * 50 + 50}r)`;
        marginCounts.set(bkt, (marginCounts.get(bkt) || 0) + 1);
      } else if (totB > totA) {
        teamBWins += 1;
        winner = teamB;
        const m = Math.max(1, totB - totA);
        runMargins.push(m);
        marginText = `${teamB} wins by ${m} runs`;
        const bkt = `${teamB} wins (${Math.floor(m / 50) * 50 + 1}–${Math.floor(m / 50) * 50 + 50}r)`;
        marginCounts.set(bkt, (marginCounts.get(bkt) || 0) + 1);
      } else {
        ties += 1;
        marginText = "Match tied";
        marginCounts.set("Match tied", (marginCounts.get("Match tied") || 0) + 1);
      }

      if (i === 0) {
        const s1 = firstBat === teamA ? aInn1 : bInn1;
        const s2 = secondBat === teamA ? aInn1 : bInn1;
        const s3 = firstBat === teamA ? aInn2 : bInn2;
        const s4 = secondBat === teamA ? aInn2 : bInn2;
        sampleMatch = {
          winner,
          marginText,
          innings: [
            { battingTeam: firstBat, runs: s1, wickets: 10, overs: Math.round(s1 / 3.4), extras: Math.round(s1 * 0.045), fours: Math.round(s1 * 0.11), sixes: Math.round(s1 * 0.008), dots: 0, phaseRuns: { powerplay: 0, middle: 0, death: 0 } },
            { battingTeam: secondBat, runs: s2, wickets: 10, overs: Math.round(s2 / 3.4), extras: Math.round(s2 * 0.045), fours: Math.round(s2 * 0.11), sixes: Math.round(s2 * 0.008), dots: 0, phaseRuns: { powerplay: 0, middle: 0, death: 0 } },
            { battingTeam: firstBat, runs: s3, wickets: 10, overs: Math.round(s3 / 3.4), extras: Math.round(s3 * 0.045), fours: Math.round(s3 * 0.11), sixes: Math.round(s3 * 0.008), dots: 0, phaseRuns: { powerplay: 0, middle: 0, death: 0 } },
            { battingTeam: secondBat, runs: s4, wickets: winner === secondBat ? 6 : 10, overs: Math.round(s4 / 3.4), extras: Math.round(s4 * 0.045), fours: Math.round(s4 * 0.11), sixes: Math.round(s4 * 0.008), dots: 0, phaseRuns: { powerplay: 0, middle: 0, death: 0 } },
          ],
        };
      }
    }
  } else {
    const hp = HIERARCHICAL_PARAMS[format];
    for (let i = 0; i < totalSimulations; i++) {
      // Shared match-level conditions (both teams face the same pitch/weather baseline!)
      const zP = normalSample(rng, 0, hp.sigmaPitch);
      const zW = normalSample(rng, 0, hp.sigmaWkt);
      const pitchFactor = Math.exp(zP - 0.5 * hp.sigmaPitch * hp.sigmaPitch);
      const wktMatchFactor = Math.exp(
        zW - 0.25 * zP - 0.5 * (hp.sigmaWkt * hp.sigmaWkt + 0.0625 * hp.sigmaPitch * hp.sigmaPitch)
      );

      const f1 = firstBat === teamA ? featA : featB;
      const b1 = firstBat === teamA ? featB : featA;
      const f2 = secondBat === teamA ? featA : featB;
      const b2 = secondBat === teamA ? featB : featA;

      const inn1 = simulateLoiInnings({
        rng,
        format,
        battingTeam: firstBat,
        batFeat: f1,
        bowlFeat: b1,
        baseline,
        venueScale,
        pitchFactor,
        wktMatchFactor,
        target: null,
      });
      // Slight independent innings variation on top of shared match conditions
      const zP2 = normalSample(rng, 0, hp.sigmaPitch * 0.45);
      const pitch2 = pitchFactor * Math.exp(zP2 - 0.5 * (hp.sigmaPitch * 0.45) ** 2);
      const inn2 = simulateLoiInnings({
        rng,
        format,
        battingTeam: secondBat,
        batFeat: f2,
        bowlFeat: b2,
        baseline,
        venueScale,
        pitchFactor: pitch2,
        wktMatchFactor,
        target: inn1.runs + 1,
      });

      const innA = firstBat === teamA ? inn1 : inn2;
      const innB = firstBat === teamA ? inn2 : inn1;
      scoresA.push(innA.runs);
      scoresB.push(innB.runs);
      wktsA.push(innA.wickets);
      wktsB.push(innB.wickets);
      extrasA.push(innA.extras);
      extrasB.push(innB.extras);
      foursA.push(innA.fours);
      foursB.push(innB.fours);
      sixesA.push(innA.sixes);
      sixesB.push(innB.sixes);

      let winner: string | null = null;
      let marginText = "";
      if (inn2.runs >= inn1.runs + 1) {
        winner = secondBat;
        const wkLeft = Math.max(1, 10 - inn2.wickets);
        wktMargins.push(wkLeft);
        marginText = `${secondBat} won by ${wkLeft} wicket(s)`;
        marginCounts.set(`${secondBat} wins (${wkLeft} wkts)`, (marginCounts.get(`${secondBat} wins (${wkLeft} wkts)`) || 0) + 1);
      } else if (inn1.runs > inn2.runs) {
        winner = firstBat;
        const rDiff = inn1.runs - inn2.runs;
        runMargins.push(rDiff);
        marginText = `${firstBat} won by ${rDiff} run(s)`;
        const bktStart = Math.floor(rDiff / 15) * 15 + 1;
        marginCounts.set(`${firstBat} wins (${bktStart}–${bktStart + 14}r)`, (marginCounts.get(`${firstBat} wins (${bktStart}–${bktStart + 14}r)`) || 0) + 1);
      } else {
        ties += 1;
        marginText = "Tied (Super Over not auto-decided)";
        marginCounts.set("Tie (Super Over)", (marginCounts.get("Tie (Super Over)") || 0) + 1);
      }

      if (winner === teamA) teamAWins += 1;
      else if (winner === teamB) teamBWins += 1;

      if (i === 0) {
        sampleMatch = { winner, marginText, innings: [inn1, inn2] };
      }
    }
  }

  const avg = (a: number[]) => (a.length > 0 ? a.reduce((s, x) => s + x, 0) / a.length : 0);
  const pctA = computeDistributionSummary(scoresA, wktsA, extrasA, foursA, sixesA);
  const pctB = computeDistributionSummary(scoresB, wktsB, extrasB, foursB, sixesB);

  const outcomeHistogram = Array.from(marginCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([label, count]) => ({
      label,
      count,
      pct: Number(((count / totalSimulations) * 100).toFixed(1)),
    }));

  const bSize = format === "TEST" ? 100 : format === "ODI" ? 30 : 20;

  return {
    format,
    teamA,
    teamB,
    venue,
    seed,
    totalSimulations,
    simulationModel: format === "TEST" ? "session-innings" : "hierarchical-ball-by-ball",
    teamAWins,
    teamBWins,
    ties,
    draws,
    noResults,
    teamAWinProb: Number(((teamAWins / totalSimulations) * 100).toFixed(1)),
    teamBWinProb: Number(((teamBWins / totalSimulations) * 100).toFixed(1)),
    drawOrTieProb: Number((((ties + draws + noResults) / totalSimulations) * 100).toFixed(1)),
    avgTeamAScore: pctA.mean,
    stdTeamAScore: pctA.std,
    avgTeamBScore: pctB.mean,
    stdTeamBScore: pctB.std,
    percentilesA: pctA,
    percentilesB: pctB,
    avgWinningMarginRuns: runMargins.length > 0 ? Number(avg(runMargins).toFixed(1)) : null,
    avgWinningMarginWickets: wktMargins.length > 0 ? Number(avg(wktMargins).toFixed(1)) : null,
    mostCommonOutcome: outcomeHistogram[0]?.label || "—",
    scoreDistributionA: buildDistribution(scoresA, bSize),
    scoreDistributionB: buildDistribution(scoresB, bSize),
    outcomeHistogram,
    sampleMatch,
    limitations: [
      format === "TEST"
        ? "TEST uses an approximate multi-innings session model (not ball-by-ball). Follow-ons, declarations, and day-5 pitch wear are not modeled individually."
        : "Ties are kept explicit; Super Overs are excluded from regular innings win tallies.",
      "Hierarchical simulator captures shared match-level pitch conditions, phase-specific rates, AR(1) over momentum, and wides/no-balls vs byes, but does not model individual batter-bowler matchups or live weather.",
    ],
  };
}
