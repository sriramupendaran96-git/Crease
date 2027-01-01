import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);
const baseDir = path.resolve(process.cwd(), "src/lib/cricketPrediction");
const moduleCache = new Map();

function loadTs(relFile) {
  const full = path.resolve(baseDir, relFile.endsWith(".ts") ? relFile : `${relFile}.ts`);
  if (moduleCache.has(full)) return moduleCache.get(full).exports;
  const source = fs.readFileSync(full, "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      strict: true,
    },
  }).outputText;
  const mod = { exports: {} };
  moduleCache.set(full, mod);
  const localRequire = (spec) => {
    if (spec.startsWith("./")) return loadTs(path.relative(baseDir, path.resolve(path.dirname(full), spec)));
    return require(spec);
  };
  vm.runInNewContext(transpiled, { module: mod, exports: mod.exports, require: localRequire }, { filename: full });
  return mod.exports;
}

const { predictMatchWinner } = loadTs("predictionEngine.ts");
const { predictFirstInningsScore } = loadTs("scorePrediction.ts");
const { predictChaseProbability, oversToLegalBalls, estimateRemainingResourceFraction } = loadTs("chaseProbability.ts");
const { projectPlayerPerformance } = loadTs("playerProjection.ts");
const { runMatchSimulation } = loadTs("matchSimulator.ts");
const { runHistoricalValidation } = loadTs("historicalValidation.ts");
const { fitPlattScaling, computeLogLoss, computeBrierScore, classifyConfidence } = loadTs("probabilityCalibration.ts");
const { filterBeforeDate, isRegularInningNum } = loadTs("featureEngineering.ts");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

function mkMatch(overrides = {}) {
  const fmt = overrides.match_type || "T20";
  return {
    match_id: overrides.match_id || `m:${Math.random().toString(36).slice(2, 8)}`,
    match_type: fmt,
    match_date: overrides.match_date || "2026-01-01",
    venue: overrides.venue || "Ground A",
    team_1: overrides.team_1 || "India",
    team_2: overrides.team_2 || "Australia",
    toss_winner: overrides.toss_winner ?? "India",
    toss_decision: overrides.toss_decision ?? "bat",
    winner: "winner" in overrides ? overrides.winner : "India",
    result_text: overrides.result_text || "India won by 10 runs",
    overs_limit: overrides.overs_limit ?? (fmt === "ODI" ? 50 : fmt === "TEST" ? null : 20),
    innings_summary: overrides.innings_summary || [
      { inning: 1, team: "India", runs: 180, wickets: 6, overs: 20, extras: 8 },
      { inning: 2, team: "Australia", runs: 165, wickets: 8, overs: 20, extras: 6 },
    ],
    phase_pacing: overrides.phase_pacing || [
      {
        inning: 1,
        team: "India",
        phases: {
          powerplay: { runs: 54, balls: 36, wickets: 1, dots: 12, fours: 6, sixes: 2 },
          middle: { runs: 72, balls: 54, wickets: 2, dots: 16, fours: 5, sixes: 2 },
          death: { runs: 54, balls: 30, wickets: 3, dots: 6, fours: 4, sixes: 3 },
        },
      },
      {
        inning: 2,
        team: "Australia",
        phases: {
          powerplay: { runs: 48, balls: 36, wickets: 2, dots: 15, fours: 5, sixes: 1 },
          middle: { runs: 69, balls: 54, wickets: 3, dots: 18, fours: 4, sixes: 2 },
          death: { runs: 48, balls: 30, wickets: 3, dots: 9, fours: 3, sixes: 2 },
        },
      },
    ],
  };
}

const sampleMatches = Array.from({ length: 60 }, (_, i) => {
  const day = String((i % 28) + 1).padStart(2, "0");
  const month = String(Math.floor(i / 28) + 1).padStart(2, "0");
  const indWins = i % 3 !== 0;
  return mkMatch({
    match_id: `t20s:${100 + i}`,
    match_date: `2025-${month}-${day}`,
    winner: indWins ? "India" : "Australia",
    result_text: indWins ? "India won by 15 runs" : "Australia won by 4 wickets",
    innings_summary: [
      { inning: 1, team: "India", runs: indWins ? 185 : 155, wickets: 6, overs: 20, extras: 7 },
      { inning: 2, team: "Australia", runs: indWins ? 170 : 158, wickets: indWins ? 8 : 6, overs: indWins ? 20 : 18.4, extras: 6 },
    ],
  });
});

console.log("=== Module 07 Crease Predict Automated Tests ===");

test("1. T20 win probabilities sum to exactly 100% (incl. tie/NR)", () => {
  const r = predictMatchWinner({ matches: sampleMatches, format: "T20", teamA: "India", teamB: "Australia", venue: "Ground A" });
  const sum = Number((r.teamAWinProb + r.teamBWinProb + r.drawProb + r.tieOrNoResultProb).toFixed(1));
  assert.equal(sum, 100);
  assert.ok(r.teamAWinProb > r.teamBWinProb);
});

test("2. TEST draws are modelled explicitly and sum to 100%", () => {
  const tests = Array.from({ length: 20 }, (_, i) =>
    mkMatch({
      match_id: `tests:${i}`,
      match_type: "TEST",
      match_date: `2024-01-${String((i % 28) + 1).padStart(2, "0")}`,
      winner: i % 4 === 0 ? null : i % 2 === 0 ? "India" : "Australia",
      result_text: i % 4 === 0 ? "Match drawn" : "India won",
    })
  );
  const r = predictMatchWinner({ matches: tests, format: "TEST", teamA: "India", teamB: "Australia" });
  assert.ok(r.drawProb >= 5);
  const sum = Number((r.teamAWinProb + r.teamBWinProb + r.drawProb + r.tieOrNoResultProb).toFixed(1));
  assert.equal(sum, 100);
});

test("3. Toss weight is strictly 0 before toss is known", () => {
  const r = predictMatchWinner({ matches: sampleMatches, format: "T20", teamA: "India", teamB: "Australia", tossWinner: null, tossDecision: null });
  assert.equal(r.features.some((f) => f.feature === "Toss Advantage"), false);
  const r2 = predictMatchWinner({ matches: sampleMatches, format: "T20", teamA: "India", teamB: "Australia", tossWinner: "India", tossDecision: "bat" });
  assert.equal(r2.features.some((f) => f.feature === "Toss Advantage"), true);
});

test("4. Missing historical data returns Insufficient Data confidence (separate from win prob)", () => {
  const r = predictMatchWinner({ matches: [], format: "T20", teamA: "Team X", teamB: "Team Y" });
  assert.equal(r.confidence, "Insufficient Data");
  assert.equal(Number((r.teamAWinProb + r.teamBWinProb + r.tieOrNoResultProb).toFixed(1)), 100);
  const c = classifyConfidence({ sampleSizeA: 1, sampleSizeB: 1, featureCompletenessPct: 50 });
  assert.equal(c.level, "Insufficient Data");
});

test("5. Score prediction boundaries are valid and data-derived across formats", () => {
  const t20 = predictFirstInningsScore({ matches: sampleMatches, format: "T20", battingTeam: "India", bowlingTeam: "Australia", venue: "Ground A" });
  assert.ok(t20.lowerScenario < t20.predictedScore && t20.predictedScore < t20.upperScenario);
  assert.equal(t20.phaseBreakdown.length, 3);
  const tst = predictFirstInningsScore({ matches: sampleMatches, format: "TEST", battingTeam: "India", bowlingTeam: "Australia" });
  assert.ok(tst.methodNote.toLowerCase().includes("session"));
});

test("6. Chase probability responds correctly to wickets, runs, and terminal states", () => {
  assert.equal(oversToLegalBalls(13.2), 80);
  const easy = predictChaseProbability({ matches: sampleMatches, format: "T20", battingTeam: "India", bowlingTeam: "Australia", target: 150, currentScore: 120, oversCompleted: 14, wicketsLost: 1 });
  const hard = predictChaseProbability({ matches: sampleMatches, format: "T20", battingTeam: "India", bowlingTeam: "Australia", target: 150, currentScore: 120, oversCompleted: 14, wicketsLost: 8 });
  assert.ok(easy.chaseProb > hard.chaseProb);
  assert.ok(estimateRemainingResourceFraction("T20", 36, 2) > estimateRemainingResourceFraction("T20", 36, 7));

  const won = predictChaseProbability({ matches: sampleMatches, format: "T20", battingTeam: "India", bowlingTeam: "Australia", target: 150, currentScore: 152, oversCompleted: 18, wicketsLost: 4 });
  assert.equal(won.status, "won");
  assert.equal(won.chaseProb, 100);

  const allOut = predictChaseProbability({ matches: sampleMatches, format: "T20", battingTeam: "India", bowlingTeam: "Australia", target: 150, currentScore: 130, oversCompleted: 17.3, wicketsLost: 10 });
  assert.equal(allOut.status, "lost");
  assert.equal(allOut.chaseProb, 0);

  const tied = predictChaseProbability({ matches: sampleMatches, format: "T20", battingTeam: "India", bowlingTeam: "Australia", target: 150, currentScore: 149, oversCompleted: 20, wicketsLost: 6 });
  assert.equal(tied.status, "tied");
});

test("7. Super Over isolation blocks inning > 2 in LOI and > 4 in TEST", () => {
  assert.equal(isRegularInningNum("T20", 2), true);
  assert.equal(isRegularInningNum("T20", 3), false);
  assert.equal(isRegularInningNum("ODI", 3), false);
  assert.equal(isRegularInningNum("TEST", 4), true);
  assert.equal(isRegularInningNum("TEST", 5), false);
});

test("8. Player projection handles insufficient history cleanly", () => {
  const ins = projectPlayerPerformance({
    inningsRows: [
      { id: "1", match_id: "m:1", match_type: "T20", match_date: "2026-01-01", venue: "G", inning_number: 1, player: "Newbie", team: "India", opponent: "AUS", bat_runs: 10, bat_balls: 8, fours: 1, sixes: 0, bat_dots: 3, dismissal_kind: "caught", bowl_balls: 0, bowl_runs: 0, bowl_wickets: 0, bowl_dots: 0, bowl_wides: 0, bowl_noballs: 0 },
    ],
    player: "Newbie",
    format: "T20",
  });
  assert.equal(ins.role, "insufficient");
  assert.equal(ins.confidence, "Insufficient Data");
  assert.equal(ins.batting, null);
});

test("9. Player projection computes realistic batting & bowling distributions", () => {
  const rows = [45, 52, 18, 60, 34, 71, 22, 48].map((r, i) => ({
    id: `r:${i}`, match_id: `m:${i}`, match_type: "T20", match_date: `2026-01-0${i + 1}`, venue: "G", inning_number: 1,
    player: "Star", team: "India", opponent: "Australia", bat_runs: r, bat_balls: Math.max(10, Math.round(r * 0.72)),
    fours: Math.floor(r / 12), sixes: r >= 50 ? 2 : 0, bat_dots: 5, dismissal_kind: i === 2 ? "retired hurt" : "caught",
    bowl_balls: 24, bowl_runs: 28, bowl_wickets: i % 2, bowl_dots: 9, bowl_wides: 1, bowl_noballs: 0,
  }));
  const p = projectPlayerPerformance({ inningsRows: rows, player: "Star", format: "T20", opposition: "Australia" });
  assert.equal(p.role, "all-rounder");
  assert.ok(p.batting && p.batting.prob30Plus > p.batting.prob50Plus && p.batting.prob50Plus > p.batting.prob100Plus);
  assert.ok(p.bowling && p.bowling.expectedEconomy > 0);
});

test("10. Simulation is 100% reproducible given same seed and respects cricket rules", () => {
  const s1 = runMatchSimulation({ matches: sampleMatches, format: "T20", teamA: "India", teamB: "Australia", simulations: 200, seed: 12345 });
  const s2 = runMatchSimulation({ matches: sampleMatches, format: "T20", teamA: "India", teamB: "Australia", simulations: 200, seed: 12345 });
  assert.deepEqual(s1, s2);
  assert.equal(s1.teamAWins + s1.teamBWins + s1.ties + s1.draws + s1.noResults, 200);
  for (const inn of s1.sampleMatch.innings) {
    assert.ok(inn.wickets <= 10);
    assert.ok(inn.overs <= 20);
  }
});

test("11. Simulation caps excessive simulation count at 5,000", () => {
  const s = runMatchSimulation({ matches: sampleMatches, format: "T20", teamA: "India", teamB: "Australia", simulations: 999999, seed: 7 });
  assert.equal(s.totalSimulations, 5000);
});

test("12. TEST simulation uses separate session-innings model (not T20 ball-by-ball)", () => {
  const s = runMatchSimulation({ matches: sampleMatches, format: "TEST", teamA: "India", teamB: "Australia", simulations: 100, seed: 99 });
  assert.equal(s.simulationModel, "session-innings");
  assert.equal(s.sampleMatch.innings.length, 4);
});

test("13. No future-data leakage: filterBeforeDate strictly excludes match_date >= cutoff", () => {
  const filtered = filterBeforeDate(sampleMatches, "2025-02-01");
  assert.ok(filtered.length > 0 && filtered.every((m) => m.match_date < "2025-02-01"));
});

test("14. Platt calibration, Log Loss, and Brier Score produce valid bounded metrics", () => {
  const pairs = Array.from({ length: 40 }, (_, i) => ({ rawLogit: (i - 20) * 0.12, outcome: i >= 20 ? 1 : 0 }));
  const platt = fitPlattScaling(pairs);
  assert.ok(Number.isFinite(platt.slope) && platt.slope >= 0.25 && platt.slope <= 2.2);
  const ll = computeLogLoss([{ prob: 0.7, outcome: 1 }, { prob: 0.3, outcome: 0 }]);
  const bs = computeBrierScore([{ prob: 0.7, outcome: 1 }, { prob: 0.3, outcome: 0 }]);
  assert.ok(ll > 0 && ll < 0.5);
  assert.equal(bs, 0.09);
});

test("15. Historical backtesting runs chronologically and flags insufficient datasets", () => {
  const small = runHistoricalValidation(sampleMatches.slice(0, 10), "T20");
  assert.equal(small.sufficientData, false);
  const eighty = Array.from({ length: 80 }, (_, i) => {
    const day = String((i % 28) + 1).padStart(2, "0");
    const month = String(Math.floor(i / 28) + 1).padStart(2, "0");
    const indWins = i % 3 !== 0;
    return mkMatch({
      match_id: `t20s:${300 + i}`,
      match_date: `2025-${month}-${day}`,
      winner: indWins ? "India" : "Australia",
      result_text: indWins ? "India won by 15 runs" : "Australia won by 4 wickets",
    });
  });
  const full = runHistoricalValidation(eighty, "T20");
  assert.equal(full.sufficientData, true);
  assert.ok(full.trainingPeriod <= full.testingPeriod);
  assert.ok(full.matchModel.logLoss !== null && full.matchModel.brierScore !== null);
  assert.ok(full.scoreModel.mae !== null && full.scoreModel.rmse !== null);
});

console.log(`\nALL ${passed} MODULE 07 TESTS PASSED.`);
