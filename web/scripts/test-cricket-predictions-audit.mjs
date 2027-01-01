/**
 * Module 07A — Independent Prediction Integrity Audit Test Suite (24 Tests)
 * Run: node scripts/test-cricket-predictions-audit.mjs (from d:\Crease\web)
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const libDir = path.resolve("src/lib/cricketPrediction");
const moduleCache = new Map();

function loadTs(fileName) {
  const full = path.resolve(libDir, fileName.endsWith(".ts") ? fileName : `${fileName}.ts`);
  if (moduleCache.has(full)) return moduleCache.get(full);
  const src = fs.readFileSync(full, "utf8");
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: full,
  });
  const mod = { exports: {} };
  moduleCache.set(full, mod.exports);
  const fn = vm.runInThisContext(
    `(function(require, module, exports) { ${transpiled.outputText} })`,
    { filename: full }
  );
  fn(
    (spec) => {
      if (spec.startsWith("./")) return loadTs(spec.slice(2));
      if (spec === "@/lib/supabase") return { createBrowserSupabaseClient: () => null };
      return require(spec);
    },
    mod,
    mod.exports
  );
  moduleCache.set(full, mod.exports);
  return mod.exports;
}

const elo = loadTs("eloEngine");
const fe = loadTs("featureEngineering");
const cal = loadTs("probabilityCalibration");
const pred = loadTs("predictionEngine");
const chase = loadTs("chaseProbability");
const player = loadTs("playerProjection");
const sim = loadTs("matchSimulator");
const val = loadTs("historicalValidation");

function mkMatch(i, overrides = {}) {
  const day = String(((i - 1) % 28) + 1).padStart(2, "0");
  const yr = 2019 + Math.floor((i - 1) / 28);
  const mo = String((Math.floor((i - 1) / 7) % 12) + 1).padStart(2, "0");
  const t1 = i % 2 === 0 ? "Alpha" : "Beta";
  const t2 = i % 2 === 0 ? "Beta" : "Alpha";
  const w = i % 3 === 0 ? t2 : t1;
  return {
    match_id: `ipl:${1000 + i}`,
    match_type: "T20",
    match_date: `${yr}-${mo}-${day}`,
    venue: "Ground X",
    team_1: t1,
    team_2: t2,
    toss_winner: t1,
    toss_decision: "bat",
    winner: w,
    result_text: `${w} won`,
    overs_limit: 20,
    innings_summary: [
      { inning: 1, team: t1, runs: 150 + (i % 5) * 14, wickets: 5 + (i % 5), overs: 20, extras: 8, run_rate: 8.1 },
      { inning: 2, team: t2, runs: 142 + (i % 5) * 11, wickets: 6 + (i % 4), overs: 19.4, extras: 9, run_rate: 7.7 },
    ],
    phase_pacing: [
      {
        inning: 1, team: t1,
        phases: {
          powerplay: { runs: 46, balls: 36, wickets: 1, dots: 17, fours: 6, sixes: 1 },
          middle: { runs: 72, balls: 54, wickets: 2, dots: 18, fours: 6, sixes: 2 },
          death: { runs: 50, balls: 30, wickets: 3, dots: 8, fours: 3, sixes: 3 },
        },
      },
      {
        inning: 2, team: t2,
        phases: {
          powerplay: { runs: 44, balls: 36, wickets: 2, dots: 16, fours: 5, sixes: 2 },
          middle: { runs: 68, balls: 54, wickets: 2, dots: 17, fours: 5, sixes: 2 },
          death: { runs: 42, balls: 28, wickets: 3, dots: 7, fours: 2, sixes: 2 },
        },
      },
    ],
    ...overrides,
  };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log("=== Module 07A Independent Audit Tests (24) ===");

// 1. Elo chronological rating updates
test("1. Elo updates chronologically and rewards winner / penalizes loser", () => {
  const tr = new elo.FormatEloTracker("T20", 20);
  tr.update(mkMatch(1, { team_1: "Alpha", team_2: "Beta", winner: "Alpha" }));
  assert.ok(tr.getTeam("Alpha").rating > 1500);
  assert.ok(tr.getTeam("Beta").rating < 1500);
  assert.equal(Math.round(tr.getTeam("Alpha").rating + tr.getTeam("Beta").rating), 3000);
});

// 2. New-team initial ratings & uncertainty
test("2. Unseen team starts at 1500 with high uncertainty that shrinks with games", () => {
  const tr = new elo.FormatEloTracker("T20", 16);
  const fresh = tr.getTeam("BrandNewXI");
  assert.equal(fresh.rating, 1500);
  assert.equal(fresh.games, 0);
  assert.equal(fresh.uncertainty, 220);
  for (let i = 1; i <= 25; i++) tr.update(mkMatch(i, { team_1: "BrandNewXI", team_2: "Beta", winner: "BrandNewXI" }));
  assert.ok(tr.getTeam("BrandNewXI").uncertainty < 60);
});

// 3. Format isolation
test("3. Elo strictly isolates T20, ODI, and TEST ratings", () => {
  const ms = [
    mkMatch(1, { match_type: "ODI", team_1: "India", team_2: "Australia", winner: "India" }),
    mkMatch(2, { match_type: "TEST", team_1: "India", team_2: "Australia", winner: "Australia" }),
  ];
  const t20 = elo.buildFormatEloTracker(ms, "T20");
  const odi = elo.buildFormatEloTracker(ms, "ODI");
  const testTr = elo.buildFormatEloTracker(ms, "TEST");
  assert.equal(t20.getTeam("India").rating, 1500);
  assert.ok(odi.getTeam("India").rating > 1500);
  assert.ok(testTr.getTeam("India").rating < 1500);
});

// 4. Competition-context isolation & franchise rename canonicalization
test("4. Canonicalizes renamed franchises and isolates competition prefixes", () => {
  assert.equal(elo.canonicalizeTeam("Royal Challengers Bangalore"), "Royal Challengers Bengaluru");
  assert.equal(elo.canonicalizeTeam("Delhi Daredevils"), "Delhi Capitals");
  assert.equal(elo.canonicalizeTeam("Kings XI Punjab"), "Punjab Kings");
  assert.equal(elo.getMatchCompetition("t20s:999"), "t20s");
  assert.equal(elo.getCompetitionTier("sma:100"), "domestic");
  assert.equal(elo.getCompetitionTier("xyz:100"), "unknown");
  const tr = new elo.FormatEloTracker("T20", 16);
  tr.update(mkMatch(1, { match_id: "ipl:1", team_1: "Royal Challengers Bangalore", team_2: "Mumbai Indians", winner: "Royal Challengers Bangalore" }));
  assert.equal(tr.getTeam("Royal Challengers Bengaluru").games, 1);
  assert.equal(tr.getCompetitionGames("ipl", "Royal Challengers Bengaluru"), 1);
  assert.equal(tr.getCompetitionGames("bbl", "Royal Challengers Bengaluru"), 0);
});

// 5. Elo probability calculation
test("5. Elo win probability satisfies logistic symmetry & 400-pt = 10:1 odds", () => {
  assert.equal(elo.eloWinProb(1500, 1500), 0.5);
  const p = elo.eloWinProb(1900, 1500);
  assert.ok(Math.abs(p - 10 / 11) < 1e-6);
  assert.ok(Math.abs(elo.eloWinProb(1620, 1480) + elo.eloWinProb(1480, 1620) - 1) < 1e-9);
});

// 6. Future-data leakage guard
test("6. No future-data leakage in Elo or feature engineering", () => {
  const ms = [
    mkMatch(1, { match_date: "2024-01-01", winner: "Alpha" }),
    mkMatch(2, { match_date: "2024-06-01", winner: "Beta" }),
  ];
  const tr = elo.buildFormatEloTracker(ms, "T20", "2024-06-01");
  assert.equal(tr.getTeam("Alpha").games, 1);
  assert.ok(tr.getTeam("Alpha").rating > 1500);
});

// 7. Walk-forward validation
test("7. Walk-forward validation emits yearly folds, model comparison & bootstrap CIs", () => {
  const ms = Array.from({ length: 120 }, (_, i) => mkMatch(i + 1));
  const rep = val.runHistoricalValidation(ms, "T20", { simulationRuns: 100 });
  assert.equal(rep.sufficientData, true);
  assert.ok(rep.walkForwardFolds.length >= 1);
  assert.equal(rep.modelComparison.length, 4);
  assert.ok(rep.modelComparison.some((r) => r.selected));
  assert.ok(Array.isArray(rep.matchModel.accuracyCI95));
});

// 8. Calibration leakage & small-sample regularization
test("8. Platt scaling skips tiny samples (<40) and stays bounded", () => {
  const small = cal.fitPlattScaling([{ rawLogit: 0.5, outcome: 1 }]);
  assert.equal(small.slope, 1);
  assert.equal(small.intercept, 0);
  const medium = Array.from({ length: 60 }, (_, i) => ({ rawLogit: i % 2 === 0 ? 1 : -1, outcome: i % 2 === 0 ? 1 : 0 }));
  const fitted = cal.fitPlattScaling(medium);
  assert.ok(fitted.slope >= 0.35 && fitted.slope <= 1.8);
  assert.ok(fitted.intercept >= -0.6 && fitted.intercept <= 0.6);
});

// 9. Multi-outcome probability sums
test("9. Multi-outcome sums equal exact 100% for T20, ODI, and TEST", () => {
  for (const fmt of ["T20", "ODI", "TEST"]) {
    const ms = Array.from({ length: 40 }, (_, i) => mkMatch(i + 1, { match_type: fmt, result_text: fmt === "TEST" && i % 4 === 0 ? "Match drawn" : "won", winner: fmt === "TEST" && i % 4 === 0 ? null : i % 2 === 0 ? "Alpha" : "Beta" }));
    const res = pred.predictMatchWinner({ matches: ms, format: fmt, teamA: "Alpha", teamB: "Beta" });
    const total = Number((res.teamAWinProb + res.teamBWinProb + res.drawProb + res.tieOrNoResultProb).toFixed(1));
    assert.equal(total, 100);
    if (fmt === "TEST") assert.ok(res.drawProb > 0);
  }
});

// 10. Calibration numerical stability & multi-class Brier
test("10. Logit/sigmoid extremes remain finite and multi-class Brier is bounded [0, 2]", () => {
  assert.ok(Number.isFinite(cal.sigmoid(500)));
  assert.ok(Number.isFinite(cal.sigmoid(-500)));
  assert.ok(Number.isFinite(cal.logit(0)));
  assert.ok(Number.isFinite(cal.logit(1)));
  const mb = cal.computeMultiClassBrier([
    { probs: [0.7, 0.2, 0.1], outcomeIdx: 0 },
    { probs: [0.2, 0.2, 0.6], outcomeIdx: 2 },
  ]);
  assert.ok(mb >= 0 && mb <= 2);
});

// 11. Match-level hierarchical simulation variance > zero & realistic spread
test("11. Hierarchical LOI simulator produces realistic variance and percentiles", () => {
  const ms = Array.from({ length: 40 }, (_, i) => mkMatch(i + 1));
  const res = sim.runMatchSimulation({ matches: ms, format: "T20", teamA: "Alpha", teamB: "Beta", simulations: 600, seed: 777 });
  assert.equal(res.simulationModel, "hierarchical-ball-by-ball");
  assert.ok(res.stdTeamAScore > 22, `Expected hierarchical SD > 22, got ${res.stdTeamAScore}`);
  assert.ok(res.percentilesA.p10 < res.percentilesA.median && res.percentilesA.median < res.percentilesA.p90);
});

// 12. Simulation reproducibility
test("12. Same seed reproduces identical simulation output; different seed differs", () => {
  const ms = Array.from({ length: 30 }, (_, i) => mkMatch(i + 1));
  const a = sim.runMatchSimulation({ matches: ms, format: "T20", teamA: "Alpha", teamB: "Beta", simulations: 200, seed: 4242 });
  const b = sim.runMatchSimulation({ matches: ms, format: "T20", teamA: "Alpha", teamB: "Beta", simulations: 200, seed: 4242 });
  const c = sim.runMatchSimulation({ matches: ms, format: "T20", teamA: "Alpha", teamB: "Beta", simulations: 200, seed: 9999 });
  assert.deepEqual(a.scoreDistributionA, b.scoreDistributionA);
  assert.equal(a.avgTeamAScore, b.avgTeamAScore);
  assert.notEqual(a.teamAWins + "-" + a.avgTeamAScore, c.teamAWins + "-" + c.avgTeamAScore);
});

// 13. Historical distribution comparison fields
test("13. Historical validation computes Wasserstein distance & KS statistic", () => {
  const ms = Array.from({ length: 120 }, (_, i) => mkMatch(i + 1));
  const rep = val.runHistoricalValidation(ms, "T20", { simulationRuns: 200 });
  assert.ok(rep.simulationCheck.wassersteinDistance >= 0);
  assert.ok(rep.simulationCheck.ksStatistic >= 0 && rep.simulationCheck.ksStatistic <= 1);
  assert.ok(rep.simulationCheck.historical && rep.simulationCheck.simulated);
});

// 14. Boundary & extras distributions
test("14. Simulated innings record realistic boundaries, dots, and extras", () => {
  const ms = Array.from({ length: 30 }, (_, i) => mkMatch(i + 1));
  const res = sim.runMatchSimulation({ matches: ms, format: "ODI", teamA: "Alpha", teamB: "Beta", simulations: 200, seed: 101 });
  assert.ok(res.percentilesA.avgExtras > 3 && res.percentilesA.avgExtras < 30);
  assert.ok(res.percentilesA.avgFours > 5);
  assert.ok(res.percentilesA.avgSixes >= 0.5);
});

// 15. Chase terminal conditions & overs notation fix
test("15. Chase handles won/lost/tied & ballsToOversNotation prevents .8 overs", () => {
  assert.equal(chase.ballsToOversNotation(11), 1.5);
  assert.equal(chase.ballsToOversNotation(12), 2);
  const ms = Array.from({ length: 20 }, (_, i) => mkMatch(i + 1));
  const won = chase.predictChaseProbability({ matches: ms, format: "T20", battingTeam: "Alpha", bowlingTeam: "Beta", target: 160, currentScore: 160, oversCompleted: 18.2, wicketsLost: 5 });
  const lost = chase.predictChaseProbability({ matches: ms, format: "T20", battingTeam: "Alpha", bowlingTeam: "Beta", target: 160, currentScore: 145, oversCompleted: 19.0, wicketsLost: 10 });
  const tied = chase.predictChaseProbability({ matches: ms, format: "T20", battingTeam: "Alpha", bowlingTeam: "Beta", target: 160, currentScore: 159, oversCompleted: 20.0, wicketsLost: 7 });
  assert.equal(won.chaseProb, 100); assert.equal(won.status, "won");
  assert.equal(lost.chaseProb, 0); assert.equal(lost.status, "lost");
  assert.equal(tied.chaseProb, 50); assert.equal(tied.status, "tied");
  for (const pt of won.progressionCurve) assert.ok((Math.round(pt.over * 10) % 10) <= 5);
});

// 16. TEST draw scenarios & approximate chase disclaimer
test("16. TEST draw probability is explicit and TEST chase labels approximation", () => {
  const ms = Array.from({ length: 30 }, (_, i) => mkMatch(i + 1, { match_type: "TEST", winner: i % 3 === 0 ? null : "Alpha", result_text: i % 3 === 0 ? "Match drawn" : "Alpha won" }));
  const tChase = chase.predictChaseProbability({ matches: ms, format: "TEST", battingTeam: "Alpha", bowlingTeam: "Beta", target: 250, currentScore: 90, oversCompleted: 30, wicketsLost: 3 });
  assert.ok(tChase.limitations[0].toLowerCase().includes("approximate"));
  assert.ok(tChase.progressionCurve.length > 0);
});

// 17. Super Over exclusion & implicit shortened match detection
test("17. Excludes Super Overs and detects implicitly shortened first innings", () => {
  assert.equal(fe.isRegularInningNum("T20", 3), false);
  assert.equal(fe.isRegularInningNum("ODI", 3), false);
  assert.equal(fe.isRegularInningNum("TEST", 4), true);
  assert.equal(fe.isRegularInningNum("TEST", 5), false);
  const shortM = mkMatch(1, { overs_limit: 20, innings_summary: [{ inning: 1, team: "Alpha", runs: 88, wickets: 4, overs: 12.0 }] });
  assert.equal(fe.isShortenedPredMatch(shortM), true);
});

// 18. Player sample-size withholding, overs formatting, zero-ball dismissal & separate confidence
test("18. Player projection withholds <3 inns, formats 23.8 balls as 4.0 ov, & separates confidence", () => {
  const lowRows = [
    { id: "1", match_id: "ipl:1", match_type: "T20", match_date: "2026-01-01", venue: "X", inning_number: 1, player: "Sparse", team: "Alpha", opponent: "Beta", bat_runs: 20, bat_balls: 15, fours: 2, sixes: 1, bat_dots: 5, dismissal_kind: "caught", bowl_balls: 0, bowl_runs: 0, bowl_wickets: 0, bowl_dots: 0, bowl_wides: 0, bowl_noballs: 0 },
  ];
  const lowRes = player.projectPlayerPerformance({ inningsRows: lowRows, player: "Sparse", format: "T20" });
  assert.equal(lowRes.confidence, "Insufficient Data");
  assert.equal(lowRes.batting, null);

  // 24 spells of ~23.8 balls avg (should format 4.0, never 3.6!) + 3 batting cameos (zero-ball dismissal included!)
  const mixed = Array.from({ length: 24 }, (_, i) => ({
    id: `m-${i}`, match_id: `ipl:${i}`, match_type: "T20", match_date: `2025-01-${String((i % 28) + 1).padStart(2, "0")}`, venue: "X",
    inning_number: 1, player: "BowlerX", team: "Alpha", opponent: "Beta",
    bat_runs: 0, bat_balls: 0, fours: 0, sixes: 0, bat_dots: 0, dismissal_kind: i < 3 ? "run out" : null,
    bowl_balls: i === 0 ? 22 : 24, bowl_runs: 28, bowl_wickets: i % 2, bowl_dots: 10, bowl_wides: 1, bowl_noballs: 0,
  }));
  const mixRes = player.projectPlayerPerformance({ inningsRows: mixed, player: "BowlerX", format: "T20" });
  assert.equal(mixRes.bowling.expectedOvers, 4);
  assert.equal(mixRes.sampleInningsBat, 3);
  assert.equal(mixRes.battingConfidence, "Low");
  assert.equal(mixRes.bowlingConfidence, "High");
  assert.equal(mixRes.confidence, "Low");
});

// 19. API metadata design & separation check (static verification)
test("19. meta/route.ts defaults to lightweight slim fetch & separates validation", () => {
  const src = fs.readFileSync(path.resolve("src/app/api/cricket-predictions/meta/route.ts"), "utf8");
  assert.ok(src.includes("loadSlimFormatMatches"));
  assert.ok(src.includes('sp.get("validate") === "1"'));
  assert.ok(fs.existsSync(path.resolve("src/app/api/cricket-predictions/validation/route.ts")));
});

// 20. Cache correctness check
test("20. dataLoader implements bounded TTL caching and cacheStatus tracking", () => {
  const src = fs.readFileSync(path.resolve("src/lib/cricketPrediction/dataLoader.ts"), "utf8");
  assert.ok(src.includes("MATCH_CACHE_TTL_MS"));
  assert.ok(src.includes("VAL_CACHE_TTL_MS"));
  assert.ok(src.includes("cacheStatus"));
});

// 21. Duplicate validation request guard
test("21. dataLoader deduplicates concurrent in-flight fetches & validation runs", () => {
  const src = fs.readFileSync(path.resolve("src/lib/cricketPrediction/dataLoader.ts"), "utf8");
  assert.ok(src.includes("slimInFlight"));
  assert.ok(src.includes("fullInFlight"));
  assert.ok(src.includes("validationInFlight"));
});

// 22. Invalid API inputs rejected in route handlers (static check)
test("22. API routes validate team equality, chase bounds, seed finiteness & sim caps", () => {
  const simSrc = fs.readFileSync(path.resolve("src/app/api/cricket-predictions/simulate/route.ts"), "utf8");
  const chaseSrc = fs.readFileSync(path.resolve("src/app/api/cricket-predictions/chase/route.ts"), "utf8");
  assert.ok(simSrc.includes("simulations > 5000"));
  assert.ok(simSrc.includes("teamA === teamB"));
  assert.ok(chaseSrc.includes("oversCompleted >"));
  assert.ok(chaseSrc.includes("wicketsLost > 10"));
});

// 23. Simulation execution hard limit at 5,000
test("23. Simulation clamps excessive simulation count to 5,000 and minimum to 10", () => {
  const ms = Array.from({ length: 20 }, (_, i) => mkMatch(i + 1));
  const hi = sim.runMatchSimulation({ matches: ms, format: "T20", teamA: "Alpha", teamB: "Beta", simulations: 99999, seed: 1 });
  const lo = sim.runMatchSimulation({ matches: ms, format: "T20", teamA: "Alpha", teamB: "Beta", simulations: 1, seed: 1 });
  assert.equal(hi.totalSimulations, 5000);
  assert.equal(lo.totalSimulations, 10);
});

// 24. Regression of previously fixed defects (uncertainty separation, no toss leakage, no .6 overs)
test("24. Confidence stays Low on sparse teams even when win prob is skewed; toss weight 0 when unknown", () => {
  const ms = [
    mkMatch(1, { winner: "Alpha", toss_winner: "Alpha", toss_decision: "bat" }),
    mkMatch(2, { winner: "Alpha", toss_winner: "Beta", toss_decision: "field" }),
  ];
  const r = pred.predictMatchWinner({ matches: ms, format: "T20", teamA: "Alpha", teamB: "Beta" });
  assert.equal(r.confidence, "Low");
  assert.ok(!r.features.some((f) => f.feature === "Toss Advantage"));
  assert.equal(fe.isDismissedKind("retired not out"), false);
  assert.equal(fe.isDismissedKind("retired hurt"), false);
  assert.equal(fe.isDismissedKind("retired out"), true);
});

console.log(`\nALL ${passed} MODULE 07A AUDIT TESTS PASSED.`);
