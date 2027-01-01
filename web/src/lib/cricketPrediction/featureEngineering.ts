import { canonicalizeTeam } from "./eloEngine";
import {
  FormatBaseline,
  PhaseRateProfile,
  PredFormat,
  RawPredMatch,
  RawPredPlayerInning,
  TeamStrengthFeature,
} from "./types";

export function isRegularInningNum(format: PredFormat, inningNum: number): boolean {
  if (format === "TEST") return inningNum >= 1 && inningNum <= 4;
  return inningNum >= 1 && inningNum <= 2;
}

export function isDismissedKind(kind: string | null | undefined): boolean {
  const k = (kind || "").trim().toLowerCase();
  return Boolean(k && k !== "not out" && k !== "retired hurt" && k !== "retired not out");
}

/**
 * Detects BOTH explicit reduced `overs_limit` AND implicitly shortened/abandoned
 * first innings (because historical ingested rows store nominal 20/50 overs_limit).
 */
export function isShortenedPredMatch(m: RawPredMatch): boolean {
  const fmt = (m.match_type || "").toUpperCase();
  if (fmt === "TEST") return false;
  const std = fmt === "ODI" ? 50 : 20;
  if (Number.isFinite(Number(m.overs_limit)) && Number(m.overs_limit) > 0 && Number(m.overs_limit) < std) {
    return true;
  }
  const inns = Array.isArray(m.innings_summary) ? m.innings_summary : [];
  const inn1 = inns.find((s) => Number(s.inning) === 1);
  if (inn1) {
    const minCompleteOv = fmt === "ODI" ? 47 : 19;
    const w = Number(inn1.wickets || 0);
    const ov = Number(inn1.overs || 0);
    if (w < 10 && ov > 0 && ov < minCompleteOv) return true;
  }
  return false;
}

/** Strict chronological filter to prevent ANY future-data leakage during backtesting */
export function filterBeforeDate(matches: RawPredMatch[], cutoffDate: string | null): RawPredMatch[] {
  if (!cutoffDate) return matches;
  return matches.filter((m) => m.match_date !== null && m.match_date < cutoffDate);
}

export function filterPlayerInningsBeforeDate(
  rows: RawPredPlayerInning[],
  format: PredFormat,
  cutoffDate: string | null
): RawPredPlayerInning[] {
  return rows.filter((r) => {
    if ((r.match_type || "").toUpperCase() !== format) return false;
    if (!isRegularInningNum(format, Number(r.inning_number || 0))) return false;
    if (cutoffDate && (!r.match_date || r.match_date >= cutoffDate)) return false;
    return true;
  });
}

function mean(arr: number[], fallback: number): number {
  if (arr.length === 0) return fallback;
  return arr.reduce((s, x) => s + x, 0) / arr.length;
}

function stdDev(arr: number[], fallback: number): number {
  if (arr.length < 2) return fallback;
  const mu = mean(arr, 0);
  const sq = arr.reduce((s, x) => s + (x - mu) * (x - mu), 0);
  return Math.sqrt(sq / (arr.length - 1));
}

export function getBattingFirstTeam(m: RawPredMatch): string | null {
  const inns = Array.isArray(m.innings_summary) ? m.innings_summary : [];
  if (inns[0]?.team) return canonicalizeTeam(inns[0].team);
  if (!m.toss_winner || !m.toss_decision || !m.team_1 || !m.team_2) return null;
  const tw = canonicalizeTeam(m.toss_winner);
  const t1 = canonicalizeTeam(m.team_1);
  const t2 = canonicalizeTeam(m.team_2);
  if (m.toss_decision.toLowerCase() === "bat") return tw;
  return tw === t1 ? t2 : t1;
}

function makeFallbackPhaseRate(rpo: number, dotPct: number, bndPct: number, fourShare: number, wktPerInn: number, phaseOvers: number): PhaseRateProfile {
  return {
    rpo,
    dotPct,
    boundaryPct: bndPct,
    fourShare,
    wktPerBall: wktPerInn / Math.max(6, phaseOvers * 6),
    nonBndMean: 1.18,
    wktsPerInn: wktPerInn,
  };
}

export function computeFormatBaseline(matches: RawPredMatch[], format: PredFormat): FormatBaseline {
  const scoped = matches.filter((m) => (m.match_type || "").toUpperCase() === format);
  let decided = 0;
  let draws = 0;
  let ties = 0;
  let noResults = 0;
  let batFirstWins = 0;
  let tossWins = 0;
  let tossTotal = 0;

  const inn1Scores: number[] = [];
  const inn2Scores: number[] = [];
  const inn1Wkts: number[] = [];
  let totalRuns = 0;
  let totalBalls = 0;
  let totalWkts = 0;
  let totalDots = 0;
  let totalFours = 0;
  let totalSixes = 0;
  let totalExtras = 0;

  const pRuns = { powerplay: 0, middle: 0, death: 0 };
  const pBalls = { powerplay: 0, middle: 0, death: 0 };
  const pWkts = { powerplay: 0, middle: 0, death: 0 };
  const pDots = { powerplay: 0, middle: 0, death: 0 };
  const pFours = { powerplay: 0, middle: 0, death: 0 };
  const pSixes = { powerplay: 0, middle: 0, death: 0 };
  const pInns = { powerplay: 0, middle: 0, death: 0 };

  for (const m of scoped) {
    const rt = (m.result_text || "").toLowerCase();
    const batFirst = getBattingFirstTeam(m);
    const w = canonicalizeTeam(m.winner);
    const tw = canonicalizeTeam(m.toss_winner);

    if (w) {
      decided += 1;
      if (batFirst && w === batFirst) batFirstWins += 1;
      if (tw) {
        tossTotal += 1;
        if (tw === w) tossWins += 1;
      }
    } else if (rt.includes("draw")) {
      draws += 1;
    } else if (rt.includes("tie")) {
      ties += 1;
    } else {
      noResults += 1;
    }

    const shortened = isShortenedPredMatch(m);
    const inns = Array.isArray(m.innings_summary) ? m.innings_summary : [];
    for (const s of inns) {
      const no = Number(s.inning || 0);
      if (!isRegularInningNum(format, no)) continue;
      if (!Number.isFinite(Number(s.runs))) continue;
      const ov = Number(s.overs || 0);
      const legalBalls = Math.floor(ov) * 6 + Math.round((ov - Math.floor(ov)) * 10);
      totalRuns += Number(s.runs || 0);
      totalBalls += legalBalls;
      totalWkts += Number(s.wickets || 0);
      totalExtras += Number(s.extras || 0);
      if (!shortened) {
        if (no === 1) {
          inn1Scores.push(Number(s.runs || 0));
          inn1Wkts.push(Number(s.wickets || 0));
        } else if (no === 2) {
          inn2Scores.push(Number(s.runs || 0));
        }
      }
    }

    const phases = Array.isArray(m.phase_pacing) ? m.phase_pacing : [];
    for (const p of phases) {
      if (!isRegularInningNum(format, Number(p.inning || 0)) || !p.phases) continue;
      if (shortened) continue;
      for (const k of ["powerplay", "middle", "death"] as const) {
        const b = p.phases[k];
        if (!b || Number(b.balls || 0) <= 0) continue;
        pRuns[k] += Number(b.runs || 0);
        pBalls[k] += Number(b.balls || 0);
        pWkts[k] += Number(b.wickets || 0);
        pDots[k] += Number(b.dots || 0);
        pFours[k] += Number(b.fours || 0);
        pSixes[k] += Number(b.sixes || 0);
        pInns[k] += 1;
        totalDots += Number(b.dots || 0);
        totalFours += Number(b.fours || 0);
        totalSixes += Number(b.sixes || 0);
      }
    }
  }

  const defaultScore = format === "TEST" ? 345 : format === "ODI" ? 258 : 167;
  const defaultStd = format === "TEST" ? 150 : format === "ODI" ? 68 : 36;
  const defaultRpo = format === "TEST" ? 3.4 : format === "ODI" ? 5.6 : 8.4;
  const n = Math.max(1, scoped.length);
  const sumBnd = totalFours + totalSixes;
  const extrasPerLegalBall = totalBalls > 0 ? Math.min(0.12, Math.max(0.015, totalExtras / totalBalls)) : format === "ODI" ? 0.05 : 0.07;

  // Exact split calibrated to empirical cricket extras composition:
  // ~62% re-bowled extras (wides/noballs, ~1.05 runs/event) + ~38% legal byes/leg-byes (~1.24 runs/event)
  const extraBallRate = Math.min(0.07, Math.max(0.01, (extrasPerLegalBall * 0.62) / 1.05));

  const buildPhase = (k: "powerplay" | "middle" | "death"): PhaseRateProfile => {
    const phaseOvers =
      format === "ODI" ? (k === "powerplay" ? 10 : k === "middle" ? 30 : 10) : k === "powerplay" ? 6 : k === "middle" ? 9 : 5;
    if (pBalls[k] <= 0) {
      if (format === "ODI") {
        return k === "powerplay"
          ? makeFallbackPhaseRate(4.71, 66.9, 11.0, 0.927, 1.24, 10)
          : k === "middle"
          ? makeFallbackPhaseRate(4.98, 51.2, 7.8, 0.853, 3.73, 30)
          : makeFallbackPhaseRate(7.54, 34.9, 13.3, 0.735, 3.07, 10);
      }
      return k === "powerplay"
        ? makeFallbackPhaseRate(7.87, 47.0, 19.5, 0.797, 1.42, 6)
        : k === "middle"
        ? makeFallbackPhaseRate(7.87, 32.1, 14.1, 0.66, 2.31, 9)
        : makeFallbackPhaseRate(10.12, 28.0, 20.9, 0.597, 2.58, 5);
    }
    const b = pBalls[k];
    const rpo = (pRuns[k] * 6) / b;
    const bndCount = pFours[k] + pSixes[k];
    const bnd = bndCount / b;
    const dot = pDots[k] / b;
    const fourShare = bndCount > 0 ? pFours[k] / bndCount : 0.7;
    const wktPerBall = pWkts[k] / b;
    const bndRunsPerBall = bnd * (fourShare * 4 + (1 - fourShare) * 6);
    const nonBndProb = Math.max(0.05, 1 - dot - bnd);
    const nonBndMean = Math.max(1.02, Math.min(1.55, (rpo / 6 - bndRunsPerBall - extrasPerLegalBall) / nonBndProb));
    return {
      rpo: Number(rpo.toFixed(2)),
      dotPct: Number((dot * 100).toFixed(1)),
      boundaryPct: Number((bnd * 100).toFixed(1)),
      fourShare: Number(fourShare.toFixed(3)),
      wktPerBall: Number(wktPerBall.toFixed(5)),
      nonBndMean: Number(nonBndMean.toFixed(3)),
      wktsPerInn: pInns[k] > 0 ? Number((pWkts[k] / pInns[k]).toFixed(2)) : 1.5,
    };
  };

  const phaseRates = {
    powerplay: buildPhase("powerplay"),
    middle: buildPhase("middle"),
    death: buildPhase("death"),
  };

  return {
    format,
    matches: scoped.length,
    decided,
    drawRate: Number((draws / n).toFixed(4)),
    tieRate: Number((ties / n).toFixed(4)),
    noResultRate: Number((noResults / n).toFixed(4)),
    avgFirstInningsScore: Number(mean(inn1Scores, defaultScore).toFixed(1)),
    stdFirstInningsScore: Number(stdDev(inn1Scores, defaultStd).toFixed(1)),
    avgSecondInningsScore: Number(mean(inn2Scores, defaultScore - 12).toFixed(1)),
    stdSecondInningsScore: Number(stdDev(inn2Scores, defaultStd).toFixed(1)),
    avgFirstInningsWickets: Number(mean(inn1Wkts, format === "TEST" ? 9 : 7).toFixed(1)),
    batFirstWinRate: decided > 0 ? Number((batFirstWins / decided).toFixed(4)) : 0.5,
    tossWinMatchWinRate: tossTotal > 0 ? Number((tossWins / tossTotal).toFixed(4)) : 0.5,
    phaseRpo: {
      powerplay: phaseRates.powerplay.rpo,
      middle: phaseRates.middle.rpo,
      death: phaseRates.death.rpo,
    },
    phaseWktsPerInn: {
      powerplay: phaseRates.powerplay.wktsPerInn,
      middle: phaseRates.middle.wktsPerInn,
      death: phaseRates.death.wktsPerInn,
    },
    phaseRates,
    boundaryPct: totalBalls > 0 ? Number(((sumBnd / totalBalls) * 100).toFixed(1)) : 14,
    dotPct: totalBalls > 0 ? Number(((totalDots / totalBalls) * 100).toFixed(1)) : 38,
    fourShareAmongBoundaries: sumBnd > 0 ? Number((totalFours / sumBnd).toFixed(3)) : 0.7,
    extraBallRate: Number(extraBallRate.toFixed(4)),
    extrasPerLegalBall: Number(extrasPerLegalBall.toFixed(4)),
    runsPerLegalBall: totalBalls > 0 ? Number((totalRuns / totalBalls).toFixed(4)) : defaultRpo / 6,
    wicketsPerLegalBall: totalBalls > 0 ? Number((totalWkts / totalBalls).toFixed(4)) : 0.055,
  };
}

export function computeTeamStrength(
  matches: RawPredMatch[],
  teamRaw: string,
  format: PredFormat,
  baseline: FormatBaseline
): TeamStrengthFeature {
  const team = canonicalizeTeam(teamRaw);
  const scoped = matches
    .filter(
      (m) =>
        (m.match_type || "").toUpperCase() === format &&
        (canonicalizeTeam(m.team_1) === team || canonicalizeTeam(m.team_2) === team)
    )
    .sort((a, b) => (b.match_date || "").localeCompare(a.match_date || ""));

  let decided = 0;
  let wins = 0;
  let draws = 0;
  let ties = 0;
  let noResults = 0;
  let bfW = 0;
  let bfM = 0;
  let chW = 0;
  let chM = 0;

  const recentSlice = scoped.slice(0, 10);
  let recDec = 0;
  let recWins = 0;

  const batScores: number[] = [];
  let batRuns = 0;
  let batBalls = 0;
  let bowlRuns = 0;
  let bowlBalls = 0;
  let bowlWkts = 0;
  let bowlInns = 0;
  let bndCount = 0;
  let dotCount = 0;

  const pBatR = { powerplay: 0, middle: 0, death: 0 };
  const pBatB = { powerplay: 0, middle: 0, death: 0 };
  const pBatW = { powerplay: 0, middle: 0, death: 0 };
  const pBatI = { powerplay: 0, middle: 0, death: 0 };
  const pBowlR = { powerplay: 0, middle: 0, death: 0 };
  const pBowlB = { powerplay: 0, middle: 0, death: 0 };

  for (const m of scoped) {
    const rt = (m.result_text || "").toLowerCase();
    const batFirst = getBattingFirstTeam(m);
    const w = canonicalizeTeam(m.winner);
    if (w) {
      decided += 1;
      if (w === team) wins += 1;
      if (batFirst === team) {
        bfM += 1;
        if (w === team) bfW += 1;
      } else if (batFirst) {
        chM += 1;
        if (w === team) chW += 1;
      }
    } else if (rt.includes("draw")) draws += 1;
    else if (rt.includes("tie")) ties += 1;
    else noResults += 1;

    const shortened = isShortenedPredMatch(m);
    const inns = Array.isArray(m.innings_summary) ? m.innings_summary : [];
    for (const s of inns) {
      const no = Number(s.inning || 0);
      const st = canonicalizeTeam(s.team);
      if (!isRegularInningNum(format, no) || !st) continue;
      const ov = Number(s.overs || 0);
      const legalB = Math.floor(ov) * 6 + Math.round((ov - Math.floor(ov)) * 10);
      if (st === team) {
        if (!shortened && Number.isFinite(Number(s.runs))) batScores.push(Number(s.runs || 0));
        batRuns += Number(s.runs || 0);
        batBalls += legalB;
      } else {
        bowlRuns += Number(s.runs || 0);
        bowlBalls += legalB;
        bowlWkts += Number(s.wickets || 0);
        bowlInns += 1;
      }
    }

    const phases = Array.isArray(m.phase_pacing) ? m.phase_pacing : [];
    for (const p of phases) {
      const pt = canonicalizeTeam(p.team);
      if (!isRegularInningNum(format, Number(p.inning || 0)) || !pt || !p.phases) continue;
      for (const k of ["powerplay", "middle", "death"] as const) {
        const b = p.phases[k];
        if (!b || Number(b.balls || 0) <= 0) continue;
        if (pt === team) {
          pBatR[k] += Number(b.runs || 0);
          pBatB[k] += Number(b.balls || 0);
          pBatW[k] += Number(b.wickets || 0);
          pBatI[k] += 1;
          bndCount += Number(b.fours || 0) + Number(b.sixes || 0);
          dotCount += Number(b.dots || 0);
        } else {
          pBowlR[k] += Number(b.runs || 0);
          pBowlB[k] += Number(b.balls || 0);
        }
      }
    }
  }

  for (const m of recentSlice) {
    const w = canonicalizeTeam(m.winner);
    if (!w) continue;
    recDec += 1;
    if (w === team) recWins += 1;
  }

  const alpha = 4;
  const winRate = (wins + alpha * 0.5) / (decided + alpha);
  const recentWinRate = (recWins + 3 * 0.5) / (recDec + 3);
  const batFirstWinRate = (bfW + 3 * baseline.batFirstWinRate) / (bfM + 3);
  const chaseWinRate = (chW + 3 * (1 - baseline.batFirstWinRate)) / (chM + 3);

  const avgBatScore =
    batScores.length > 0
      ? (batScores.reduce((s, x) => s + x, 0) + 3 * baseline.avgFirstInningsScore) / (batScores.length + 3)
      : baseline.avgFirstInningsScore;

  return {
    team,
    matches: scoped.length,
    decided,
    wins,
    draws,
    ties,
    noResults,
    winRate: Number(winRate.toFixed(4)),
    recentMatches: recentSlice.length,
    recentWinRate: Number(recentWinRate.toFixed(4)),
    avgBatScore: Number(avgBatScore.toFixed(1)),
    stdBatScore: Number(stdDev(batScores, baseline.stdFirstInningsScore).toFixed(1)),
    avgBatRpo: batBalls > 0 ? Number(((batRuns * 6) / batBalls).toFixed(2)) : Number((baseline.runsPerLegalBall * 6).toFixed(2)),
    avgBowlRpo: bowlBalls > 0 ? Number(((bowlRuns * 6) / bowlBalls).toFixed(2)) : Number((baseline.runsPerLegalBall * 6).toFixed(2)),
    avgWktsTakenPerInn: bowlInns > 0 ? Number((bowlWkts / bowlInns).toFixed(2)) : baseline.avgFirstInningsWickets,
    batFirstWinRate: Number(batFirstWinRate.toFixed(4)),
    chaseWinRate: Number(chaseWinRate.toFixed(4)),
    phaseRpo: {
      powerplay: pBatB.powerplay > 0 ? Number(((pBatR.powerplay * 6) / pBatB.powerplay).toFixed(2)) : baseline.phaseRpo.powerplay,
      middle: pBatB.middle > 0 ? Number(((pBatR.middle * 6) / pBatB.middle).toFixed(2)) : baseline.phaseRpo.middle,
      death: pBatB.death > 0 ? Number(((pBatR.death * 6) / pBatB.death).toFixed(2)) : baseline.phaseRpo.death,
    },
    phaseBowlRpo: {
      powerplay: pBowlB.powerplay > 0 ? Number(((pBowlR.powerplay * 6) / pBowlB.powerplay).toFixed(2)) : baseline.phaseRpo.powerplay,
      middle: pBowlB.middle > 0 ? Number(((pBowlR.middle * 6) / pBowlB.middle).toFixed(2)) : baseline.phaseRpo.middle,
      death: pBowlB.death > 0 ? Number(((pBowlR.death * 6) / pBowlB.death).toFixed(2)) : baseline.phaseRpo.death,
    },
    phaseWktsPerInn: {
      powerplay: pBatI.powerplay > 0 ? Number((pBatW.powerplay / pBatI.powerplay).toFixed(2)) : baseline.phaseWktsPerInn.powerplay,
      middle: pBatI.middle > 0 ? Number((pBatW.middle / pBatI.middle).toFixed(2)) : baseline.phaseWktsPerInn.middle,
      death: pBatI.death > 0 ? Number((pBatW.death / pBatI.death).toFixed(2)) : baseline.phaseWktsPerInn.death,
    },
    boundaryRate:
      pBatB.powerplay + pBatB.middle + pBatB.death > 0
        ? Number(((bndCount / (pBatB.powerplay + pBatB.middle + pBatB.death)) * 100).toFixed(1))
        : baseline.boundaryPct,
    dotRate:
      pBatB.powerplay + pBatB.middle + pBatB.death > 0
        ? Number(((dotCount / (pBatB.powerplay + pBatB.middle + pBatB.death)) * 100).toFixed(1))
        : baseline.dotPct,
  };
}

export function computeHeadToHeadFeature(
  matches: RawPredMatch[],
  teamARaw: string,
  teamBRaw: string,
  format: PredFormat
): { total: number; decided: number; aWins: number; bWins: number; aRate: number } {
  const teamA = canonicalizeTeam(teamARaw);
  const teamB = canonicalizeTeam(teamBRaw);
  let total = 0;
  let decided = 0;
  let aWins = 0;
  let bWins = 0;
  for (const m of matches) {
    if ((m.match_type || "").toUpperCase() !== format) continue;
    const t1 = canonicalizeTeam(m.team_1);
    const t2 = canonicalizeTeam(m.team_2);
    const isPair = (t1 === teamA && t2 === teamB) || (t1 === teamB && t2 === teamA);
    if (!isPair) continue;
    total += 1;
    const w = canonicalizeTeam(m.winner);
    if (w) {
      decided += 1;
      if (w === teamA) aWins += 1;
      else if (w === teamB) bWins += 1;
    }
  }
  return {
    total,
    decided,
    aWins,
    bWins,
    aRate: (aWins + 2 * 0.5) / (decided + 2),
  };
}

export function computeVenueFactor(
  matches: RawPredMatch[],
  venue: string | null,
  teamARaw: string,
  teamBRaw: string,
  format: PredFormat,
  baseline: FormatBaseline
): {
  venueMatches: number;
  venueAvgFirst: number;
  venueStdFirst: number;
  venueBatFirstWinRate: number;
  teamAAdv: number;
  teamBAdv: number;
} {
  if (!venue) {
    return {
      venueMatches: 0,
      venueAvgFirst: baseline.avgFirstInningsScore,
      venueStdFirst: baseline.stdFirstInningsScore,
      venueBatFirstWinRate: baseline.batFirstWinRate,
      teamAAdv: 0.5,
      teamBAdv: 0.5,
    };
  }
  const teamA = canonicalizeTeam(teamARaw);
  const teamB = canonicalizeTeam(teamBRaw);
  const vMatches = matches.filter(
    (m) => (m.match_type || "").toUpperCase() === format && m.venue === venue
  );
  const inn1: number[] = [];
  let dec = 0;
  let bfW = 0;
  let aDec = 0;
  let aW = 0;
  let bDec = 0;
  let bW = 0;
  for (const m of vMatches) {
    const bf = getBattingFirstTeam(m);
    const w = canonicalizeTeam(m.winner);
    const t1 = canonicalizeTeam(m.team_1);
    const t2 = canonicalizeTeam(m.team_2);
    if (w) {
      dec += 1;
      if (bf && w === bf) bfW += 1;
      if (t1 === teamA || t2 === teamA) {
        aDec += 1;
        if (w === teamA) aW += 1;
      }
      if (t1 === teamB || t2 === teamB) {
        bDec += 1;
        if (w === teamB) bW += 1;
      }
    }
    const inns = Array.isArray(m.innings_summary) ? m.innings_summary : [];
    if (!isShortenedPredMatch(m) && inns[0] && Number.isFinite(Number(inns[0].runs))) {
      inn1.push(Number(inns[0].runs));
    }
  }
  return {
    venueMatches: vMatches.length,
    venueAvgFirst:
      inn1.length > 0
        ? Number(((inn1.reduce((s, x) => s + x, 0) + 3 * baseline.avgFirstInningsScore) / (inn1.length + 3)).toFixed(1))
        : baseline.avgFirstInningsScore,
    venueStdFirst: Number(stdDev(inn1, baseline.stdFirstInningsScore).toFixed(1)),
    venueBatFirstWinRate: Number(((bfW + 3 * baseline.batFirstWinRate) / (dec + 3)).toFixed(4)),
    teamAAdv: Number(((aW + 2 * 0.5) / (aDec + 2)).toFixed(4)),
    teamBAdv: Number(((bW + 2 * 0.5) / (bDec + 2)).toFixed(4)),
  };
}
