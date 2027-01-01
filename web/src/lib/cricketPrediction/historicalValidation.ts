import { predictChaseProbability } from "./chaseProbability";
import { canonicalizeTeam, DEFAULT_ELO_K, eloWinProb, FormatEloTracker, getMatchCompetition } from "./eloEngine";
import { computeFormatBaseline, getBattingFirstTeam, isShortenedPredMatch } from "./featureEngineering";
import { computeDistributionSummary, runMatchSimulation } from "./matchSimulator";
import { FORMAT_ELO_BLEND, MODEL_VERSION } from "./predictionEngine";
import {
  applyPlattScaling,
  computeBootstrapCI,
  computeBrierScore,
  computeCalibrationBins,
  computeLogLoss,
  computeMultiClassBrier,
  fitPlattScaling,
  logit,
  sigmoid,
} from "./probabilityCalibration";
import {
  CompetitionMetricRow,
  DistributionPercentiles,
  ModelComparisonRow,
  PredFormat,
  RawPredMatch,
  ValidationReport,
  WalkForwardFold,
} from "./types";

function computeWasserstein(a: number[], b: number[], steps = 160): number | null {
  if (a.length < 5 || b.length < 5) return null;
  const sa = [...a].sort((x, y) => x - y);
  const sb = [...b].sort((x, y) => x - y);
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const p = (i + 0.5) / steps;
    const qa = sa[Math.min(sa.length - 1, Math.floor(p * sa.length))];
    const qb = sb[Math.min(sb.length - 1, Math.floor(p * sb.length))];
    sum += Math.abs(qa - qb);
  }
  return Number((sum / steps).toFixed(2));
}

function computeKsStatistic(a: number[], b: number[]): number | null {
  if (a.length < 5 || b.length < 5) return null;
  const sa = [...a].sort((x, y) => x - y);
  const sb = [...b].sort((x, y) => x - y);
  let i = 0;
  let j = 0;
  let maxD = 0;
  while (i < sa.length && j < sb.length) {
    if (sa[i] <= sb[j]) i++;
    else j++;
    const d = Math.abs(i / sa.length - j / sb.length);
    if (d > maxD) maxD = d;
  }
  return Number(maxD.toFixed(3));
}

function extractHistoricalInn1Dist(rows: RawPredMatch[], format: PredFormat): {
  runs: number[];
  stats: DistributionPercentiles | null;
} {
  const runs: number[] = [];
  const wkts: number[] = [];
  const extras: number[] = [];
  const fours: number[] = [];
  const sixes: number[] = [];
  for (const m of rows) {
    if (isShortenedPredMatch(m)) continue;
    const inns = Array.isArray(m.innings_summary) ? m.innings_summary : [];
    const inn1 = inns.find((x) => Number(x.inning) === 1);
    if (!inn1 || !Number.isFinite(Number(inn1.runs))) continue;
    runs.push(Number(inn1.runs));
    wkts.push(Number(inn1.wickets || 0));
    extras.push(Number(inn1.extras || 0));
    const p1 = (Array.isArray(m.phase_pacing) ? m.phase_pacing : []).find((x) => Number(x.inning) === 1);
    if (p1?.phases && format !== "TEST") {
      let sf = 0;
      let ss = 0;
      for (const k of ["powerplay", "middle", "death"] as const) {
        sf += Number(p1.phases[k]?.fours || 0);
        ss += Number(p1.phases[k]?.sixes || 0);
      }
      fours.push(sf);
      sixes.push(ss);
    } else {
      fours.push(Math.round(Number(inn1.runs) * (format === "TEST" ? 0.11 : 0.085)));
      sixes.push(Math.round(Number(inn1.runs) * (format === "TEST" ? 0.008 : 0.025)));
    }
  }
  return {
    runs,
    stats: runs.length > 0 ? computeDistributionSummary(runs, wkts, extras, fours, sixes) : null,
  };
}

/**
 * O(N) single-pass chronological walk-forward backtest:
 * - Strict same-day isolation: predicts ALL matches on date D BEFORE updating state with date D.
 * - Zero future-data leakage in Elo, team stats, venue stats, H2H, competition form, or Platt scaling.
 * - Platt scaling is fit strictly on the chronological pre-evaluation window!
 * - Compares 4 models side-by-side: Weighted-Logit, Pure Elo, Elo+Comp, and Hybrid 50/50.
 * - Evaluates across real yearly walk-forward folds (e.g. 2021–2026 T20, 2020–2026 ODI/TEST).
 */
export function runHistoricalValidation(
  allMatches: RawPredMatch[],
  format: PredFormat,
  opts?: { simulationRuns?: number }
): ValidationReport {
  const tStart = Date.now();
  const scoped = allMatches
    .filter((m) => (m.match_type || "").toUpperCase() === format && m.match_date && m.team_1 && m.team_2)
    .sort((a, b) => (a.match_date || "").localeCompare(b.match_date || "") || a.match_id.localeCompare(b.match_id));

  if (scoped.length < 40) {
    return {
      format,
      modelVersion: MODEL_VERSION,
      selectedModel: "Insufficient Data",
      sufficientData: false,
      message: "Insufficient historical data for reliable model validation.",
      totalMatches: scoped.length,
      trainingMatches: 0,
      testingMatches: 0,
      trainingPeriod: "N/A",
      testingPeriod: "N/A",
      computeMs: Date.now() - tStart,
      cacheStatus: "miss",
      matchModel: {
        accuracy: null,
        baselineAccuracy: null,
        accuracyCI95: null,
        logLoss: null,
        brierScore: null,
        multiClassBrier: null,
        ece: null,
        plattSlope: 1,
        plattIntercept: 0,
        calibrationBins: [],
        predictionCoverage: 0,
      },
      walkForwardFolds: [],
      modelComparison: [],
      competitionBreakdown: [],
      scoreModel: { testedInnings: 0, mae: null, rmse: null, intervalCoveragePct: null },
      chaseModel: { testedStates: 0, accuracy: null, logLoss: null, brierScore: null },
      simulationCheck: {
        runs: 0,
        historicalAvgScore: null,
        simulatedAvgScore: null,
        historicalStdScore: null,
        simulatedStdScore: null,
        scoreMeanDiff: null,
        wassersteinDistance: null,
        ksStatistic: null,
        historical: null,
        simulated: null,
      },
    };
  }

  // Chronological split: evaluate walk-forward across the final ~30–40% by real year
  const splitIdx = Math.floor(scoped.length * 0.65);
  const splitDate = scoped[splitIdx]?.match_date || "2020-01-01";
  const calStartIdx = Math.floor(scoped.length * 0.35);

  // O(1) incremental state trackers (strictly zero-leakage)
  const kFactor = DEFAULT_ELO_K[format];
  const eloTracker = new FormatEloTracker(format, kFactor);
  const wins = new Map<string, number>();
  const decs = new Map<string, number>();
  const rec = new Map<string, number[]>();
  const batR = new Map<string, number>();
  const batB = new Map<string, number>();
  const bowlR = new Map<string, number>();
  const bowlB = new Map<string, number>();
  const h2hW = new Map<string, number>();
  const h2hD = new Map<string, number>();
  const venD = new Map<string, number>();
  const venTeamW = new Map<string, number>();
  const venTeamD = new Map<string, number>();
  const compTeamW = new Map<string, number>();
  const compTeamD = new Map<string, number>();
  const batInnRuns = new Map<string, number[]>();

  let totMatchesSeen = 0;
  let totDec = 0;
  let totBfW = 0;
  let totDraws = 0;
  let totTieNr = 0;
  let inn1Sum = 0;
  let inn1Cnt = 0;
  let inn1SqErr = 0;

  const rpoScale = format === "TEST" ? 1.4 : format === "ODI" ? 2.0 : 2.8;
  const pairKey = (a: string, b: string) => (a < b ? `${a}||${b}` : `${b}||${a}`);

  const defaultScore = format === "TEST" ? 345 : format === "ODI" ? 258 : 167;
  const defaultStd = format === "TEST" ? 150 : format === "ODI" ? 68 : 36;
  const defaultRpo = format === "TEST" ? 3.4 : format === "ODI" ? 5.6 : 8.4;

  // Buffers for calibration (pre-eval only!) & out-of-sample evaluation
  const calPairs: Array<{ rawLogit: number; outcome: 0 | 1 }> = [];
  const selectedRaw: Array<{
    rawLogit: number;
    y: 0 | 1;
    yr: number;
    comp: string;
    baseHit: 0 | 1;
    est: boolean;
    drawOrTieNrShare: number;
    outcomeIdx: 0 | 1 | 2;
  }> = [];

  const modelBuckets: Record<"Weighted-Logit" | "Chronological Elo" | "Elo + Comp Context" | "Hybrid 50/50", Array<{ prob: number; outcome: 0 | 1 }>> = {
    "Weighted-Logit": [],
    "Chronological Elo": [],
    "Elo + Comp Context": [],
    "Hybrid 50/50": [],
  };
  let baseCorrect = 0;
  let totalEvalMatches = 0;

  const scoreAbsErrs: number[] = [];
  const scoreSqErrs: number[] = [];
  let inInterval = 0;
  const chasePairs: Array<{ prob: number; outcome: 0 | 1 }> = [];
  let chaseCorrect = 0;

  const eloAlpha = FORMAT_ELO_BLEND[format];
  const selectedLabel =
    eloAlpha >= 1 ? "Chronological Elo" : "Hybrid 50/50";

  // Walk chronologically grouped by match_date (same-day isolation!)
  let idx = 0;
  let testFirstDate = "";
  let testLastDate = "";
  let trainCount = 0;

  while (idx < scoped.length) {
    const dt = scoped[idx].match_date || "";
    let end = idx;
    while (end < scoped.length && (scoped[end].match_date || "") === dt) end++;
    const dayBatch = scoped.slice(idx, end);
    const yr = Number(dt.slice(0, 4)) || 0;
    const isEval = idx >= splitIdx || dt >= splitDate;
    const isCal = !isEval && idx >= calStartIdx;

    if (!isEval) trainCount += dayBatch.length;
    else {
      if (!testFirstDate) testFirstDate = dt;
      testLastDate = dt;
      totalEvalMatches += dayBatch.length;
    }

    // Phase A: Predict all matches on `dt` BEFORE updating state with `dt`
    for (const m of dayBatch) {
      const t1 = canonicalizeTeam(m.team_1);
      const t2 = canonicalizeTeam(m.team_2);
      const w = canonicalizeTeam(m.winner);
      const comp = getMatchCompetition(m.match_id);
      const rt = (m.result_text || "").toLowerCase();
      const isDraw = !w && rt.includes("draw");
      const isTie = !w && rt.includes("tie");
      const outcomeIdx: 0 | 1 | 2 = w === t1 ? 0 : w === t2 ? 1 : 2;

      const ePred = eloTracker.predict(t1, t2);
      const zElo = logit(Math.max(0.02, Math.min(0.98, ePred.probA)));

      const wr1 = ((wins.get(t1) || 0) + 2) / ((decs.get(t1) || 0) + 4);
      const wr2 = ((wins.get(t2) || 0) + 2) / ((decs.get(t2) || 0) + 4);
      const rc1 = rec.get(t1) || [];
      const rc2 = rec.get(t2) || [];
      const rwr1 = (rc1.reduce((s, x) => s + x, 0) + 1.5) / (rc1.length + 3);
      const rwr2 = (rc2.reduce((s, x) => s + x, 0) + 1.5) / (rc2.length + 3);
      const bRpo1 = (batB.get(t1) || 0) > 0 ? (batR.get(t1)! * 6) / batB.get(t1)! : defaultRpo;
      const bRpo2 = (batB.get(t2) || 0) > 0 ? (batR.get(t2)! * 6) / batB.get(t2)! : defaultRpo;
      const blRpo1 = (bowlB.get(t1) || 0) > 0 ? (bowlR.get(t1)! * 6) / bowlB.get(t1)! : defaultRpo;
      const blRpo2 = (bowlB.get(t2) || 0) > 0 ? (bowlR.get(t2)! * 6) / bowlB.get(t2)! : defaultRpo;

      const overallSig = Math.max(-1, Math.min(1, (wr1 - wr2) * 2.5));
      const recentSig = Math.max(-1, Math.min(1, (rwr1 - rwr2) * 2.5));
      const batSig = Math.max(-1, Math.min(1, (bRpo1 - bRpo2) / rpoScale));
      const bowlSig = Math.max(-1, Math.min(1, (blRpo2 - blRpo1) / rpoScale));

      const pk = pairKey(t1, t2);
      const hd = h2hD.get(pk) || 0;
      const h2hSig = hd >= 2 ? Math.max(-1, Math.min(1, (((h2hW.get(`${t1}||${t2}`) || 0) + 1) / (hd + 2) - 0.5) * 2.2)) : 0;

      const vd = m.venue ? venD.get(m.venue) || 0 : 0;
      const vSig =
        m.venue && vd >= 3
          ? Math.max(
              -1,
              Math.min(
                1,
                ((((venTeamW.get(`${m.venue}||${t1}`) || 0) + 1) / ((venTeamD.get(`${m.venue}||${t1}`) || 0) + 2)) -
                  (((venTeamW.get(`${m.venue}||${t2}`) || 0) + 1) / ((venTeamD.get(`${m.venue}||${t2}`) || 0) + 2))) *
                  2.2
              )
            )
          : 0;
      const wV = vd >= 3 ? 0.1 : 0;
      const wH = hd >= 2 ? 0.1 : 0;
      const wSum = 0.25 + 0.2 + 0.15 + 0.15 + wV + wH;
      const zWeighted =
        ((0.25 * overallSig + 0.2 * recentSig + 0.15 * batSig + 0.15 * bowlSig + wV * vSig + wH * h2hSig) / wSum) * 2.4;

      const cw1 = compTeamW.get(`${comp}||${t1}`) || 0;
      const cd1 = compTeamD.get(`${comp}||${t1}`) || 0;
      const cw2 = compTeamW.get(`${comp}||${t2}`) || 0;
      const cd2 = compTeamD.get(`${comp}||${t2}`) || 0;
      const zComp = ((cw1 + 2.5) / (cd1 + 5) - (cw2 + 2.5) / (cd2 + 5)) * 1.8 * (cd1 >= 2 || cd2 >= 2 ? 1 : 0);

      const zHybrid = 0.5 * zElo + 0.5 * zWeighted;
      const zSelected = eloAlpha * zElo + (1 - eloAlpha) * zWeighted;

      if (isCal && w) {
        calPairs.push({ rawLogit: zSelected, outcome: w === t1 ? 1 : 0 });
      }

      if (isEval) {
        // Multi-outcome tracking (includes draws & ties/NR for multi-class Brier)
        const baseRateOther =
          format === "TEST"
            ? Math.min(0.45, Math.max(0.05, totMatchesSeen > 0 ? totDraws / totMatchesSeen : 0.25))
            : Math.min(0.08, totMatchesSeen > 0 ? totTieNr / totMatchesSeen : 0.02);

        if (w) {
          const y: 0 | 1 = w === t1 ? 1 : 0;
          modelBuckets["Weighted-Logit"].push({ prob: Math.max(0.02, Math.min(0.98, sigmoid(zWeighted))), outcome: y });
          modelBuckets["Chronological Elo"].push({ prob: Math.max(0.02, Math.min(0.98, sigmoid(zElo))), outcome: y });
          modelBuckets["Elo + Comp Context"].push({ prob: Math.max(0.02, Math.min(0.98, sigmoid(zElo + 0.35 * zComp))), outcome: y });
          modelBuckets["Hybrid 50/50"].push({ prob: Math.max(0.02, Math.min(0.98, sigmoid(zHybrid))), outcome: y });

          const bf = getBattingFirstTeam(m);
          const priorBfRate = totDec > 0 ? totBfW / totDec : 0.5;
          const basePred = priorBfRate >= 0.5 ? bf : bf === t1 ? t2 : t1;
          const baseHit: 0 | 1 = basePred && w === basePred ? 1 : 0;
          if (baseHit) baseCorrect += 1;

          selectedRaw.push({
            rawLogit: zSelected,
            y,
            yr,
            comp,
            baseHit,
            est: ePred.gamesA >= 5 && ePred.gamesB >= 5,
            drawOrTieNrShare: baseRateOther,
            outcomeIdx,
          });
        } else if (isDraw || isTie) {
          selectedRaw.push({
            rawLogit: zSelected,
            y: 0,
            yr,
            comp,
            baseHit: 0,
            est: ePred.gamesA >= 5 && ePred.gamesB >= 5,
            drawOrTieNrShare: baseRateOther,
            outcomeIdx: 2,
          });
        }

        // Score backtest (O(1) running prior)
        const inns = Array.isArray(m.innings_summary) ? m.innings_summary : [];
        const inn1 = inns.find((s) => Number(s.inning) === 1);
        if (!isShortenedPredMatch(m) && inn1 && inn1.team && Number.isFinite(Number(inn1.runs))) {
          const bt = canonicalizeTeam(inn1.team);
          const arr = batInnRuns.get(bt) || [];
          const baseMean = inn1Cnt > 0 ? inn1Sum / inn1Cnt : defaultScore;
          const baseSd = inn1Cnt > 4 ? Math.sqrt(Math.max(100, inn1SqErr / inn1Cnt)) : defaultStd;
          const predMean = arr.length > 0 ? (arr.reduce((s, x) => s + x, 0) + 3 * baseMean) / (arr.length + 3) : baseMean;
          const spread = Math.round(baseSd * 0.674);
          const actual = Number(inn1.runs);
          const err = Math.round(predMean) - actual;
          scoreAbsErrs.push(Math.abs(err));
          scoreSqErrs.push(err * err);
          if (actual >= predMean - spread && actual <= predMean + spread) inInterval += 1;
        }

        // Chase powerplay midpoint backtest (limited-overs only)
        if (format !== "TEST" && w && !isShortenedPredMatch(m)) {
          const inn2 = inns.find((s) => Number(s.inning) === 2);
          const p2 = (Array.isArray(m.phase_pacing) ? m.phase_pacing : []).find(
            (x) => Number(x.inning) === 2 && x.phases?.powerplay
          );
          if (inn1 && inn2 && inn2.team && p2?.phases?.powerplay && Number(p2.phases.powerplay.balls || 0) > 0) {
            const bt2 = canonicalizeTeam(inn2.team);
            const ch = predictChaseProbability({
              matches: scoped.slice(Math.max(0, idx - 250), idx),
              format,
              battingTeam: bt2,
              bowlingTeam: bt2 === t1 ? t2 : t1,
              target: Number(inn1.runs || 0) + 1,
              currentScore: Number(p2.phases.powerplay.runs || 0),
              oversCompleted: format === "ODI" ? 10 : 6,
              wicketsLost: Math.min(9, Number(p2.phases.powerplay.wickets || 0)),
              cutoffDate: m.match_date,
            });
            const y2: 0 | 1 = w === bt2 ? 1 : 0;
            const pr = Math.max(0.01, Math.min(0.99, ch.chaseProb / 100));
            chasePairs.push({ prob: pr, outcome: y2 });
            if ((pr >= 0.5 && y2 === 1) || (pr < 0.5 && y2 === 0)) chaseCorrect += 1;
          }
        }
      }
    }

    // Phase B: Update ALL running trackers with date `dt`
    for (const m of dayBatch) {
      totMatchesSeen += 1;
      const t1 = canonicalizeTeam(m.team_1);
      const t2 = canonicalizeTeam(m.team_2);
      const w = canonicalizeTeam(m.winner);
      const comp = getMatchCompetition(m.match_id);
      const rt = (m.result_text || "").toLowerCase();

      eloTracker.update(m);

      if (w) {
        totDec += 1;
        const bf = getBattingFirstTeam(m);
        if (bf && w === bf) totBfW += 1;
        decs.set(t1, (decs.get(t1) || 0) + 1);
        decs.set(t2, (decs.get(t2) || 0) + 1);
        wins.set(w, (wins.get(w) || 0) + 1);
        const r1 = rec.get(t1) || [];
        r1.push(w === t1 ? 1 : 0);
        if (r1.length > 10) r1.shift();
        rec.set(t1, r1);
        const r2 = rec.get(t2) || [];
        r2.push(w === t2 ? 1 : 0);
        if (r2.length > 10) r2.shift();
        rec.set(t2, r2);
        const pk = pairKey(t1, t2);
        h2hD.set(pk, (h2hD.get(pk) || 0) + 1);
        const loser = w === t1 ? t2 : t1;
        h2hW.set(`${w}||${loser}`, (h2hW.get(`${w}||${loser}`) || 0) + 1);
        if (m.venue) {
          venD.set(m.venue, (venD.get(m.venue) || 0) + 1);
          venTeamD.set(`${m.venue}||${t1}`, (venTeamD.get(`${m.venue}||${t1}`) || 0) + 1);
          venTeamD.set(`${m.venue}||${t2}`, (venTeamD.get(`${m.venue}||${t2}`) || 0) + 1);
          venTeamW.set(`${m.venue}||${w}`, (venTeamW.get(`${m.venue}||${w}`) || 0) + 1);
        }
        compTeamD.set(`${comp}||${t1}`, (compTeamD.get(`${comp}||${t1}`) || 0) + 1);
        compTeamD.set(`${comp}||${t2}`, (compTeamD.get(`${comp}||${t2}`) || 0) + 1);
        compTeamW.set(`${comp}||${w}`, (compTeamW.get(`${comp}||${w}`) || 0) + 1);
      } else if (rt.includes("draw")) {
        totDraws += 1;
      } else {
        totTieNr += 1;
      }

      const shortened = isShortenedPredMatch(m);
      const inns = Array.isArray(m.innings_summary) ? m.innings_summary : [];
      for (const s of inns) {
        const no = Number(s.inning || 0);
        if (format === "TEST" ? no < 1 || no > 4 : no < 1 || no > 2) continue;
        const bt = canonicalizeTeam(s.team);
        if (!bt) continue;
        const btOpp = bt === t1 ? t2 : t1;
        const ov = Number(s.overs || 0);
        const lb = Math.floor(ov) * 6 + Math.round((ov - Math.floor(ov)) * 10);
        const rn = Number(s.runs || 0);
        batR.set(bt, (batR.get(bt) || 0) + rn);
        batB.set(bt, (batB.get(bt) || 0) + lb);
        bowlR.set(btOpp, (bowlR.get(btOpp) || 0) + rn);
        bowlB.set(btOpp, (bowlB.get(btOpp) || 0) + lb);
        if (no === 1 && !shortened && Number.isFinite(rn)) {
          const prevMean = inn1Cnt > 0 ? inn1Sum / inn1Cnt : rn;
          inn1Sum += rn;
          inn1Cnt += 1;
          inn1SqErr += (rn - prevMean) * (rn - inn1Sum / inn1Cnt);
          const arr = batInnRuns.get(bt) || [];
          arr.push(rn);
          batInnRuns.set(bt, arr);
        }
      }
    }

    idx = end;
  }

  // Fit Platt scaling STRICTLY on chronological pre-eval calibration pairs!
  const plattParams = fitPlattScaling(calPairs);

  // Build final calibrated out-of-sample evaluation metrics
  const matchPairs: Array<{ prob: number; outcome: 0 | 1 }> = [];
  const multiClassRows: Array<{ probs: [number, number, number]; outcomeIdx: 0 | 1 | 2 }> = [];
  const hits: number[] = [];
  let matchCorrect = 0;
  let estN = 0;
  let estHit = 0;
  let newN = 0;
  let newHit = 0;

  const byYear = new Map<number, { pairs: Array<{ prob: number; outcome: 0 | 1 }>; hit: number; baseHit: number }>();
  const byComp = new Map<string, { pairs: Array<{ prob: number; outcome: 0 | 1 }>; hit: number }>();

  for (const r of selectedRaw) {
    const pCal = applyPlattScaling(r.rawLogit, plattParams);
    const rem = 1 - r.drawOrTieNrShare;
    multiClassRows.push({
      probs: [pCal * rem, (1 - pCal) * rem, r.drawOrTieNrShare],
      outcomeIdx: r.outcomeIdx,
    });
    if (r.outcomeIdx === 2) continue;

    matchPairs.push({ prob: pCal, outcome: r.y });
    const hit = (pCal >= 0.5 ? 1 : 0) === r.y ? 1 : 0;
    hits.push(hit);
    matchCorrect += hit;
    if (r.est) {
      estN += 1;
      estHit += hit;
    } else {
      newN += 1;
      newHit += hit;
    }

    if (!byYear.has(r.yr)) byYear.set(r.yr, { pairs: [], hit: 0, baseHit: 0 });
    const yb = byYear.get(r.yr)!;
    yb.pairs.push({ prob: pCal, outcome: r.y });
    yb.hit += hit;
    yb.baseHit += r.baseHit;

    if (!byComp.has(r.comp)) byComp.set(r.comp, { pairs: [], hit: 0 });
    const cb = byComp.get(r.comp)!;
    cb.pairs.push({ prob: pCal, outcome: r.y });
    cb.hit += hit;
  }

  const walkForwardFolds: WalkForwardFold[] = Array.from(byYear.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([year, b]) => ({
      year,
      testedMatches: b.pairs.length,
      accuracy: Number(((b.hit / b.pairs.length) * 100).toFixed(1)),
      baselineAccuracy: Number(((b.baseHit / b.pairs.length) * 100).toFixed(1)),
      logLoss: computeLogLoss(b.pairs) ?? 0,
      brierScore: computeBrierScore(b.pairs) ?? 0,
    }));

  const baseAccVal = matchPairs.length > 0 ? Number(((baseCorrect / matchPairs.length) * 100).toFixed(1)) : 0;
  const modelComparison: ModelComparisonRow[] = (
    ["Weighted-Logit", "Chronological Elo", "Elo + Comp Context", "Hybrid 50/50"] as const
  ).map((name) => {
    const arr = modelBuckets[name];
    const c = arr.filter((x) => (x.prob >= 0.5 ? 1 : 0) === x.outcome).length;
    const cal = computeCalibrationBins(arr, 5);
    return {
      model: name,
      testedMatches: arr.length,
      accuracy: arr.length > 0 ? Number(((c / arr.length) * 100).toFixed(1)) : 0,
      baselineAccuracy: baseAccVal,
      logLoss: computeLogLoss(arr) ?? 0,
      brierScore: computeBrierScore(arr) ?? 0,
      ece: cal.ece ?? 0,
      selected: name === selectedLabel,
    };
  });

  const competitionBreakdown: CompetitionMetricRow[] = Array.from(byComp.entries())
    .sort((a, b) => b[1].pairs.length - a[1].pairs.length)
    .map(([competition, b]) => ({
      competition,
      testedMatches: b.pairs.length,
      accuracy: Number(((b.hit / b.pairs.length) * 100).toFixed(1)),
      logLoss: computeLogLoss(b.pairs) ?? 0,
      brierScore: computeBrierScore(b.pairs) ?? 0,
    }));

  // Step 3: Hierarchical Simulation Distribution Validation (train -> test, default 500 or user-passed 1,000+)
  const simRuns = Math.max(100, Math.min(2000, opts?.simulationRuns ?? 500));
  const trainSet = scoped.slice(0, splitIdx);
  const testSet = scoped.slice(splitIdx);
  const trainHist = extractHistoricalInn1Dist(trainSet, format);
  const testHist = extractHistoricalInn1Dist(testSet, format);
  const trainBaseline = computeFormatBaseline(trainSet, format);

  const teamFreq = new Map<string, number>();
  for (const m of trainSet) {
    const a = canonicalizeTeam(m.team_1);
    const b = canonicalizeTeam(m.team_2);
    if (a) teamFreq.set(a, (teamFreq.get(a) || 0) + 1);
    if (b) teamFreq.set(b, (teamFreq.get(b) || 0) + 1);
  }
  const topTeams = Array.from(teamFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([t]) => t);

  let simStats: DistributionPercentiles | null = null;
  let wDist: number | null = null;
  let ks: number | null = null;

  if (topTeams.length >= 2) {
    const sim = runMatchSimulation({
      matches: trainSet,
      format,
      teamA: topTeams[0],
      teamB: topTeams[1],
      simulations: simRuns,
      seed: 20270101,
      precomputedBaseline: trainBaseline,
    });
    simStats = sim.percentilesA || null;
    if (format === "TEST" && simStats) {
      // Normalize 2-innings match total down to single-innings basis so it matches `testHist`!
      simStats = {
        ...simStats,
        mean: Number((simStats.mean / 2).toFixed(1)),
        median: Number((simStats.median / 2).toFixed(1)),
        std: Number((simStats.std / Math.SQRT2).toFixed(1)),
        p10: Number((simStats.p10 / 2).toFixed(1)),
        p25: Number((simStats.p25 / 2).toFixed(1)),
        p75: Number((simStats.p75 / 2).toFixed(1)),
        p90: Number((simStats.p90 / 2).toFixed(1)),
        avgWickets: Number((simStats.avgWickets / 2).toFixed(2)),
        avgExtras: Number((simStats.avgExtras / 2).toFixed(1)),
        avgFours: Number((simStats.avgFours / 2).toFixed(1)),
        avgSixes: Number((simStats.avgSixes / 2).toFixed(1)),
      };
    }
    if (format !== "TEST" && sim.scoreDistributionA.length > 0 && trainHist.runs.length > 0) {
      // Approximate reconstructed sample from histogram buckets for Wasserstein/KS
      const approxSim: number[] = [];
      for (const b of sim.scoreDistributionA) {
        const mid = Number(b.bucket.split("–")[0]) + (format === "ODI" ? 15 : 10);
        for (let k = 0; k < b.count; k++) approxSim.push(mid);
      }
      wDist = computeWasserstein(trainHist.runs, approxSim);
      ks = computeKsStatistic(trainHist.runs, approxSim);
    }
  }

  const calResult = computeCalibrationBins(matchPairs, 5);
  const avg = (a: number[]) => (a.length > 0 ? a.reduce((s, x) => s + x, 0) / a.length : 0);

  void eloWinProb;

  return {
    format,
    modelVersion: MODEL_VERSION,
    selectedModel: `${selectedLabel} (K=${kFactor})`,
    sufficientData: matchPairs.length >= 20,
    message:
      matchPairs.length >= 20
        ? null
        : "Insufficient decided test matches for high-reliability validation.",
    totalMatches: scoped.length,
    trainingMatches: trainCount,
    testingMatches: matchPairs.length,
    trainingPeriod: `${scoped[0]?.match_date || "—"} → ${scoped[Math.max(0, splitIdx - 1)]?.match_date || "—"}`,
    testingPeriod: `${testFirstDate || "—"} → ${testLastDate || "—"}`,
    computeMs: Date.now() - tStart,
    cacheStatus: "miss",
    matchModel: {
      accuracy: matchPairs.length > 0 ? Number(((matchCorrect / matchPairs.length) * 100).toFixed(1)) : null,
      baselineAccuracy: matchPairs.length > 0 ? baseAccVal : null,
      accuracyCI95: computeBootstrapCI(hits, 2027, 400),
      logLoss: computeLogLoss(matchPairs),
      brierScore: computeBrierScore(matchPairs),
      multiClassBrier: computeMultiClassBrier(multiClassRows),
      ece: calResult.ece,
      plattSlope: plattParams.slope,
      plattIntercept: plattParams.intercept,
      calibrationBins: calResult.bins,
      predictionCoverage:
        totalEvalMatches > 0 ? Number(((matchPairs.length / totalEvalMatches) * 100).toFixed(1)) : 0,
      establishedAcc: estN > 0 ? Number(((estHit / estN) * 100).toFixed(1)) : null,
      establishedCount: estN,
      newTeamAcc: newN > 0 ? Number(((newHit / newN) * 100).toFixed(1)) : null,
      newTeamCount: newN,
    },
    walkForwardFolds,
    modelComparison,
    competitionBreakdown,
    scoreModel: {
      testedInnings: scoreAbsErrs.length,
      mae: scoreAbsErrs.length > 0 ? Number(avg(scoreAbsErrs).toFixed(1)) : null,
      rmse: scoreSqErrs.length > 0 ? Number(Math.sqrt(avg(scoreSqErrs)).toFixed(1)) : null,
      intervalCoveragePct:
        scoreAbsErrs.length > 0 ? Number(((inInterval / scoreAbsErrs.length) * 100).toFixed(1)) : null,
    },
    chaseModel: {
      testedStates: chasePairs.length,
      accuracy: chasePairs.length > 0 ? Number(((chaseCorrect / chasePairs.length) * 100).toFixed(1)) : null,
      logLoss: computeLogLoss(chasePairs),
      brierScore: computeBrierScore(chasePairs),
    },
    simulationCheck: {
      runs: topTeams.length >= 2 ? simRuns : 0,
      historicalAvgScore: testHist.stats?.mean ?? null,
      simulatedAvgScore: simStats ? simStats.mean : null,
      historicalStdScore: testHist.stats?.std ?? null,
      simulatedStdScore: simStats ? simStats.std : null,
      scoreMeanDiff:
        simStats && testHist.stats
          ? Number((simStats.mean - testHist.stats.mean).toFixed(1))
          : null,
      wassersteinDistance: wDist,
      ksStatistic: ks,
      historical: testHist.stats,
      simulated: simStats,
    },
  };
}
