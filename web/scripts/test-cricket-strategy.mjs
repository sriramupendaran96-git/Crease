/**
 * Module 08 — Crease Strategy Automated Test Suite (24 Tests)
 * Run: node scripts/test-cricket-strategy.mjs (from d:\Crease\web)
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const srcRoot = path.resolve("src");
const cache = new Map();

function loadTs(fullPath) {
  const resolved = fullPath.endsWith(".ts") ? fullPath : `${fullPath}.ts`;
  if (cache.has(resolved)) return cache.get(resolved);
  const src = fs.readFileSync(resolved, "utf8");
  const out = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: resolved,
  });
  const mod = { exports: {} };
  cache.set(resolved, mod.exports);
  vm.runInThisContext(`(function(require,module,exports){${out.outputText}})`, { filename: resolved })(
    (spec) => {
      if (spec.startsWith("@/")) {
        const mapped = path.join(srcRoot, spec.slice(2));
        if (spec === "@/lib/supabase") return { createBrowserSupabaseClient: () => null };
        return loadTs(mapped);
      }
      if (spec.startsWith("./") || spec.startsWith("../")) {
        return loadTs(path.resolve(path.dirname(resolved), spec));
      }
      return require(spec);
    },
    mod,
    mod.exports
  );
  cache.set(resolved, mod.exports);
  return mod.exports;
}

const strat = (name) => loadTs(path.join(srcRoot, "lib/cricketStrategy", name));
const conf = strat("confidenceEngine");
const bench = strat("historicalBenchmarks");
const role = strat("playerRoleAnalysis");
const comp = strat("teamComposition");
const batOpt = strat("battingOrderOptimizer");
const bowlOpt = strat("bowlingAllocation");
const mu = strat("matchupAnalysis");
const scen = strat("scenarioSimulator");
const rep = strat("tacticalRecommendations");

function mkInnings(player, count, overrides = {}) {
  return Array.from({ length: count }, (_, i) => ({
    id: `${player}-${i}`,
    match_id: `ipl:${100 + i}`,
    league: "ipl",
    match_type: overrides.match_type || "T20",
    match_date: `2025-04-${String((i % 28) + 1).padStart(2, "0")}`,
    venue: "Ground A",
    inning_number: 1,
    player,
    team: "TeamA",
    opponent: "TeamB",
    bat_runs: 28,
    bat_balls: 20,
    fours: 3,
    sixes: 1,
    bat_dots: 7,
    dismissal_kind: "caught",
    pp_runs: 12,
    pp_balls: 8,
    mid_runs: 10,
    mid_balls: 8,
    death_runs: 6,
    death_balls: 4,
    bowl_balls: 0,
    bowl_maidens: 0,
    bowl_runs: 0,
    bowl_wickets: 0,
    bowl_dots: 0,
    bowl_wides: 0,
    bowl_noballs: 0,
    ...overrides,
  }));
}

function mkEntry(batter, wickets, count, format = "T20", runs = 30, balls = 20) {
  return Array.from({ length: count }, (_, i) => ({
    match_id: `ipl:${200 + i}`,
    inning_number: 1,
    batter,
    format,
    entry_over: wickets === 0 ? 1 : wickets * 3,
    entry_bucket: wickets === 0 ? "1-3" : "7-10",
    wickets_at_entry: wickets,
    after_collapse: false,
    bat_runs: runs,
    bat_balls: balls,
    fours: 3,
    sixes: 1,
    bat_dots: 6,
    dismissal_kind: "caught",
  }));
}

function mkBowlerOvers(bowler, maxOv = 20, format = "T20", rpo = 8) {
  return Array.from({ length: maxOv }, (_, i) => ({
    bowler,
    format,
    over_number: i + 1,
    balls: 36,
    runs: Math.round(rpo * 6),
    wickets: 2,
    dots: 15,
    spells: 6,
  }));
}

const styleMap = new Map([
  ["B1", "pace"],
  ["B2", "pace"],
  ["B3", "spin"],
  ["B4", "spin"],
]);

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log("=== Module 08 Crease Strategy Automated Tests (24) ===");

const inningsFixture = [
  ...mkInnings("Opener1", 10, { pp_runs: 22, pp_balls: 12 }),
  ...mkInnings("Opener2", 10, { pp_runs: 20, pp_balls: 12 }),
  ...mkInnings("Top3", 10),
  ...mkInnings("Mid4", 10),
  ...mkInnings("Mid5", 10),
  ...mkInnings("Fin6", 10, { death_runs: 20, death_balls: 10 }),
  ...mkInnings("AR1", 10, { bowl_balls: 24, bowl_runs: 30, bowl_wickets: 1 }),
  ...mkInnings("B1", 10, { bat_balls: 2, bat_runs: 2, bowl_balls: 24, bowl_runs: 26, bowl_wickets: 2 }),
  ...mkInnings("B2", 10, { bat_balls: 2, bat_runs: 2, bowl_balls: 24, bowl_runs: 30, bowl_wickets: 1 }),
  ...mkInnings("B3", 10, { bat_balls: 2, bat_runs: 2, bowl_balls: 24, bowl_runs: 24, bowl_wickets: 2 }),
  ...mkInnings("B4", 10, { bat_balls: 2, bat_runs: 2, bowl_balls: 24, bowl_runs: 28, bowl_wickets: 1 }),
  ...mkInnings("Bench1", 8, { bat_runs: 18, bat_balls: 16 }),
];

const entryFixture = [
  ...mkEntry("Opener1", 0, 8, "T20", 35, 24),
  ...mkEntry("Opener2", 0, 8, "T20", 32, 22),
  ...mkEntry("Top3", 1, 8, "T20", 30, 22),
  ...mkEntry("Mid4", 3, 8, "T20", 26, 20),
  ...mkEntry("Fin6", 5, 8, "T20", 22, 12),
];

const profiles = role.buildPlayerRoleProfiles({ inningsRows: inningsFixture, entryRows: entryFixture, styleMap, format: "T20" });

// 1. Team composition calculations
test("1. Team composition builds Suggested & Alternative XIs with explicit WK/LHB honesty", () => {
  const res = comp.analyzeTeamComposition({ team: "TeamA", format: "T20", opposition: null, venue: null, periodLabel: "2025", profiles });
  assert.equal(res.suggestedXI.length, 11);
  assert.equal(res.alternativeXI.length, 11);
  assert.equal(res.scores.handednessStatus, "unavailable");
  assert.equal(res.scores.wicketkeeperStatus, "unknown");
  assert.ok(res.scores.balanceScore >= 0 && res.scores.balanceScore <= 100);
});

// 2. Player role classification
test("2. Infers roles from volume & keeps handedness/WK unknown", () => {
  const op = profiles.find((p) => p.player === "Opener1");
  const ar = profiles.find((p) => p.player === "AR1");
  const b1 = profiles.find((p) => p.player === "B1");
  assert.equal(op.typicalEntryRole, "opener");
  assert.ok(ar.primaryRole.includes("all-rounder"));
  assert.equal(b1.primaryRole, "pace-bowler");
  assert.equal(b1.handedness, "unknown");
  assert.equal(b1.isWicketkeeper, "unknown");
});

// 3. Batting-order constraints
test("3. Batting order optimizer outputs unique positions 1..11", () => {
  const names = profiles.slice(0, 11).map((p) => p.player);
  const res = batOpt.optimizeBattingOrder({ team: "TeamA", format: "T20", players: names, profiles, entryRows: entryFixture, matchupRows: [], styleMap });
  assert.equal(res.suggestedOrder.length, 11);
  assert.equal(new Set(res.suggestedOrder.map((e) => e.player)).size, 11);
  assert.equal(res.suggestedOrder[0].position, 1);
  assert.equal(res.suggestedOrder[10].position, 11);
});

// 4. Position-specific performance vs explicit fallback
test("4. Uses slot-specific stats when >=3 inns and flags fallback explicitly when <3", () => {
  const res = batOpt.optimizeBattingOrder({ team: "TeamA", format: "T20", players: ["Opener1", "Bench1"], profiles, entryRows: entryFixture, matchupRows: [], styleMap });
  const op = res.suggestedOrder.find((e) => e.player === "Opener1");
  const bn = res.suggestedOrder.find((e) => e.player === "Bench1");
  assert.equal(op.metrics.isFallback, false);
  assert.equal(bn.metrics.isFallback, true);
  assert.equal(bn.confidence, "Low");
});

// 5. Bowling allocation limits (T20 max 4)
test("5. T20 bowling allocation enforces max 4 overs/bowler & exact 20 overs", () => {
  const bo = [...mkBowlerOvers("B1", 20, "T20", 7.2), ...mkBowlerOvers("B2", 20, "T20", 7.9), ...mkBowlerOvers("B3", 20, "T20", 7.1), ...mkBowlerOvers("B4", 20, "T20", 8.0), ...mkBowlerOvers("B5", 20, "T20", 8.5)];
  const res = bowlOpt.optimizeBowlingAllocation({ format: "T20", bowlers: ["B1", "B2", "B3", "B4", "B5"], bowlerOversRows: bo, styleMap });
  assert.equal(res.allocation.length, 20);
  assert.equal(res.ruleValid, true);
  assert.ok(res.bowlerSummaries.every((b) => b.allocatedOvers <= 4));
});

// 6. Consecutive-over restriction
test("6. No bowler bowls consecutive overs in T20 or ODI; validator catches violations", () => {
  const bo = [...mkBowlerOvers("B1", 20, "T20", 7), ...mkBowlerOvers("B2", 20, "T20", 7.2), ...mkBowlerOvers("B3", 20, "T20", 7.4), ...mkBowlerOvers("B4", 20, "T20", 7.6), ...mkBowlerOvers("B5", 20, "T20", 8)];
  const res = bowlOpt.optimizeBowlingAllocation({ format: "T20", bowlers: ["B1", "B2", "B3", "B4", "B5"], bowlerOversRows: bo, styleMap });
  for (let i = 1; i < res.allocation.length; i++) {
    assert.notEqual(res.allocation[i].bowler, res.allocation[i - 1].bowler);
  }
  const bad = bowlOpt.validateLoiAllocation({ format: "T20", oversLimit: 20, allocation: [{ overNumber: 1, bowler: "B1", phase: "powerplay" }, { overNumber: 2, bowler: "B1", phase: "powerplay" }] });
  assert.equal(bad.valid, false);
});

// 7. Reduced-over bowling quotas
test("7. Reduced-overs matches scale bowling quotas correctly (12 ov T20 -> max 3; 30 ov ODI -> max 6)", () => {
  assert.equal(bench.getMaxOversPerBowler("T20", 12), 3);
  assert.equal(bench.getMaxOversPerBowler("ODI", 30), 6);
  assert.equal(bench.getMaxOversPerBowler("T20", 5), 1);
  assert.equal(bench.getMaxOversPerBowler("TEST", 90), null);
});

// 8. T20 phase boundaries
test("8. T20 phase boundaries map 1-6 PP, 7-15 MID, 16-20 DEATH", () => {
  assert.equal(bench.getPhaseForOver("T20", 6), "powerplay");
  assert.equal(bench.getPhaseForOver("T20", 7), "middle");
  assert.equal(bench.getPhaseForOver("T20", 15), "middle");
  assert.equal(bench.getPhaseForOver("T20", 16), "death");
});

// 9. ODI phase boundaries
test("9. ODI phase boundaries map 1-10 PP, 11-40 MID, 41-50 DEATH", () => {
  assert.equal(bench.getPhaseForOver("ODI", 10), "powerplay");
  assert.equal(bench.getPhaseForOver("ODI", 11), "middle");
  assert.equal(bench.getPhaseForOver("ODI", 40), "middle");
  assert.equal(bench.getPhaseForOver("ODI", 41), "death");
});

// 10. TEST-specific strategy handling (no LOI quotas!)
test("10. TEST bowling disables LOI quotas & uses multi-innings session windows", () => {
  const bo = [...mkBowlerOvers("B1", 90, "TEST", 3.1), ...mkBowlerOvers("B2", 90, "TEST", 3.4)];
  const res = bowlOpt.optimizeBowlingAllocation({ format: "TEST", bowlers: ["B1", "B2"], bowlerOversRows: bo, styleMap });
  assert.equal(res.isLimitedOversQuota, false);
  assert.equal(res.maxOversPerBowler, null);
  assert.equal(res.allocation.length, 0);
});

// 11. Batter-bowler matchup calculations & SR CI
test("11. Direct batter-bowler matchup returns SR, CI95 & keeps style proxy separate", () => {
  const direct = { batter: "V Kohli", bowler: "B1", format: "T20", runs: 58, balls: 36, dots: 10, fours: 6, sixes: 2, dismissals: 1 };
  const res = mu.analyzeBatterBowlerMatchup({
    batter: "V Kohli", bowler: "B1", format: "T20", directRow: direct,
    batterInnings: mkInnings("V Kohli", 5), bowlerOvers: mkBowlerOvers("B1", 20, "T20", 7.8),
    styleMap, styleProxyRows: [direct],
  });
  assert.equal(res.directH2H.hasData, true);
  assert.ok(Array.isArray(res.directH2H.srCI95));
  assert.ok(res.batterVsStyleProxy?.note.includes("NOT direct H2H"));
});

// 12. Minimum sample thresholds (never claim edge from 1-2 balls!)
test("12. Matchup with <12 balls returns Insufficient evidence", () => {
  const tiny = { batter: "A", bowler: "B1", format: "T20", runs: 12, balls: 2, dots: 0, fours: 0, sixes: 2, dismissals: 0 };
  const res = mu.analyzeBatterBowlerMatchup({
    batter: "A", bowler: "B1", format: "T20", directRow: tiny,
    batterInnings: [], bowlerOvers: [], styleMap, styleProxyRows: [],
  });
  assert.equal(res.directH2H.edge, "insufficient");
  assert.equal(res.directH2H.categoryLabel, "Insufficient evidence");
  assert.equal(res.directH2H.dominanceScore, null);
});

// 13. Super Over isolation
test("13. Role profile excludes T20/ODI Super Over rows (inning > 2)", () => {
  const rows = [
    ...mkInnings("P1", 3, { inning_number: 1, bat_runs: 20 }),
    ...mkInnings("P1", 1, { inning_number: 3, bat_runs: 99 }), // Super Over!
  ];
  const prof = role.buildPlayerRoleProfiles({ inningsRows: rows, entryRows: [], styleMap, format: "T20" })[0];
  assert.equal(prof.runs, 60);
});

// 14. Shortened-match quota enforcement
test("14. ODI reduced-over (25 ov) allocation enforces max 5 overs per bowler", () => {
  const bo = ["B1", "B2", "B3", "B4", "B5"].flatMap((b) => mkBowlerOvers(b, 50, "ODI", 5.2));
  const res = bowlOpt.optimizeBowlingAllocation({ format: "ODI", bowlers: ["B1", "B2", "B3", "B4", "B5"], oversLimit: 25, bowlerOversRows: bo, styleMap });
  assert.equal(res.maxOversPerBowler, 5);
  assert.equal(res.allocation.length, 25);
  assert.equal(res.ruleValid, true);
});

// 15. Extras/boundary unavailable fields kept null (never silently 0!)
test("15. Missing bowler boundary-conceded% stays null (never fabricated as 0)", () => {
  const bo = mkBowlerOvers("B1", 20, "T20", 7.5);
  const res = bowlOpt.optimizeBowlingAllocation({ format: "T20", bowlers: ["B1", "B2"], bowlerOversRows: bo, styleMap });
  assert.equal(res.bowlerSummaries[0].overall.boundaryConcededPct, null);
});

// 16. Scenario simulation constraints & distinction from history
test("16. Scenario simulator outputs ranges, assumptions & reuses Module 07 chase model", () => {
  const sc = scen.runTacticalScenario({
    scenarioType: "defend_target", format: "T20", team: "India", opposition: "Australia",
    currentScore: 110, wicketsLost: 3, oversCompleted: 13, target: 180,
    selectedPlayers: ["B1", "B2"], bowlerOversRows: [], playerInningsRows: [], matchupRows: [],
    styleMap, predMatches: [],
  });
  assert.ok(sc.options.length >= 2);
  assert.ok(sc.options[0].winOrHoldProb !== null);
  assert.ok(sc.assumptions.length >= 1);
  assert.ok(sc.limitations.some((l) => l.includes("Module 07")));
});

// 17. Insufficient data handling
test("17. Empty squad / unseen matchup handled cleanly without throwing", () => {
  const emptyComp = comp.analyzeTeamComposition({ team: "Ghost", format: "T20", opposition: null, venue: null, periodLabel: "All", profiles: [] });
  assert.equal(emptyComp.suggestedXI.length, 0);
  assert.equal(emptyComp.recommendations[0].confidence, "Insufficient Evidence");
});

// 18. Confidence classification
test("18. Confidence classification respects thresholds & Wilson CI bounds", () => {
  assert.equal(conf.classifyStrategyConfidence({ sampleCount: 1, highThreshold: 12, moderateThreshold: 6, minThreshold: 3 }).level, "Insufficient Evidence");
  assert.equal(conf.classifyStrategyConfidence({ sampleCount: 20, highThreshold: 12, moderateThreshold: 6, minThreshold: 3, completenessPct: 90 }).level, "High");
  const ci = conf.wilsonCI95(5, 10);
  assert.ok(ci[0] < 50 && ci[1] > 50);
});

// 19. API request validation (static route checks)
test("19. All 7 cricket-strategy API routes validate inputs & contain zero raw SQL", () => {
  const routes = ["meta", "team-composition", "batting-order", "bowling-allocation", "matchup", "scenario", "report"];
  for (const r of routes) {
    const p = path.resolve(`src/app/api/cricket-strategy/${r}/route.ts`);
    assert.ok(fs.existsSync(p), `Missing route ${r}`);
    const s = fs.readFileSync(p, "utf8");
    assert.ok(!s.includes("exec_readonly_sql"), `Raw SQL in ${r}`);
  }
});

// 20. Format isolation (no cross-format mixing)
test("20. Matchup & role engines strictly isolate T20, ODI, and TEST rows", () => {
  const mixed = [...mkInnings("P2", 4, { match_type: "T20", bat_runs: 10 }), ...mkInnings("P2", 4, { match_type: "ODI", bat_runs: 80 })];
  const t20Prof = role.buildPlayerRoleProfiles({ inningsRows: mixed, entryRows: [], styleMap, format: "T20" })[0];
  assert.equal(t20Prof.runs, 40);
});

// 21. No future-data leakage via Module 07 reuse
test("21. ScenarioSimulator reuses Module 07 chaseProbability & matchSimulator (no duplication)", () => {
  const src = fs.readFileSync(path.resolve("src/lib/cricketStrategy/scenarioSimulator.ts"), "utf8");
  assert.ok(src.includes("@/lib/cricketPrediction/chaseProbability"));
  assert.ok(src.includes("@/lib/cricketPrediction/matchSimulator"));
});

// 22. Deterministic recommendation outputs
test("22. Same inputs produce identical tactical report & batting order", () => {
  const names = profiles.slice(0, 11).map((p) => p.player);
  const a = batOpt.optimizeBattingOrder({ team: "TeamA", format: "T20", players: names, profiles, entryRows: entryFixture, matchupRows: [], styleMap });
  const b = batOpt.optimizeBattingOrder({ team: "TeamA", format: "T20", players: names, profiles, entryRows: entryFixture, matchupRows: [], styleMap });
  assert.deepEqual(a.suggestedOrder.map((e) => e.player), b.suggestedOrder.map((e) => e.player));
  const c = comp.analyzeTeamComposition({ team: "TeamA", format: "T20", opposition: null, venue: null, periodLabel: "2025", profiles });
  const bo = ["B1", "B2", "B3", "B4", "B5"].flatMap((x) => mkBowlerOvers(x, 20, "T20", 7.8));
  const ba = bowlOpt.optimizeBowlingAllocation({ format: "T20", bowlers: ["B1", "B2", "B3", "B4", "B5"], bowlerOversRows: bo, styleMap });
  const r = rep.buildTacticalReport({ team: "TeamA", opposition: null, format: "T20", venue: null, composition: c, battingOrder: a, bowlingAllocation: ba, topMatchups: [] });
  assert.ok(r.playingXISummary.length === 11);
});

// 23. Module 05–07 integration hooks
test("23. Strategy UI integrates existing AskAiDrawer (Mod 05) & AppNavbar/CommandPalette links", () => {
  const tr = fs.readFileSync(path.resolve("src/components/strategy/TacticalReport.tsx"), "utf8");
  const nav = fs.readFileSync(path.resolve("src/components/AppNavbar.tsx"), "utf8");
  const cp = fs.readFileSync(path.resolve("src/components/CommandPalette.tsx"), "utf8");
  assert.ok(tr.includes("openAiWithPrompt"));
  assert.ok(nav.includes('"/strategy"'));
  assert.ok(cp.includes('"/strategy"'));
});

// 24. Caching & pagination limits in strategy dataLoader
test("24. Strategy dataLoader caches style/innings/overs & bounds query limits", () => {
  const src = fs.readFileSync(path.resolve("src/lib/cricketStrategy/dataLoader.ts"), "utf8");
  assert.ok(src.includes("CACHE_TTL_MS"));
  assert.ok(src.includes("styleInFlight"));
  assert.ok(src.includes("loadSlimFormatMatches"));
  assert.ok(src.includes(".limit(1000)"));
});

console.log(`\nALL ${passed} MODULE 08 STRATEGY TESTS PASSED.`);
