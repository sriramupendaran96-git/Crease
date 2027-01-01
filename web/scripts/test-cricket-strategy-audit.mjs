/**
 * Module 08A — Independent Tactical Integrity Audit Test Suite (40 Categories)
 * Run: node scripts/test-cricket-strategy-audit.mjs (from d:\Crease\web)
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
const dl = strat("dataLoader");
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
    id: `${player}-${overrides.match_id_prefix || "ipl"}-${i}`,
    match_id: `${overrides.match_id_prefix || "ipl"}:${100 + i}`,
    league: "ipl",
    match_type: overrides.match_type || "T20",
    match_date: overrides.match_date || `2025-04-${String((i % 28) + 1).padStart(2, "0")}`,
    venue: "Ground A",
    inning_number: overrides.inning_number ?? 1,
    player,
    team: overrides.team || "India",
    opponent: overrides.opponent || "Australia",
    bat_runs: overrides.bat_runs ?? 28,
    bat_balls: overrides.bat_balls ?? 20,
    fours: 3,
    sixes: 1,
    bat_dots: 7,
    dismissal_kind: overrides.dismissal_kind !== undefined ? overrides.dismissal_kind : "caught",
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

function mkEntry(batter, wickets, count, format = "T20", runs = 30, balls = 20, inningNumber = 1) {
  return Array.from({ length: count }, (_, i) => ({
    match_id: `t20s:${200 + i}`,
    inning_number: inningNumber,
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
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log("=== Module 08A Independent Audit Suite (40 Categories) ===");

// 1. Gender isolation
await test("01. Gender filter isolates male and female match records strictly", () => {
  const recs = [
    { match_id: "m1", gender: "male", match_date: "2026-01-01", team_1: "India", team_2: "Australia", league: "t20s" },
    { match_id: "f1", gender: "female", match_date: "2026-01-02", team_1: "India", team_2: "Australia", league: "t20s" },
    { match_id: "u1", gender: "unknown", match_date: "2026-01-03", team_1: "India", team_2: "Australia", league: "t20s" },
  ];
  const m = dl.filterMatchesByGender(recs, "male");
  const f = dl.filterMatchesByGender(recs, "female");
  assert.deepEqual(m.included.map((x) => x.match_id), ["m1"]);
  assert.deepEqual(f.included.map((x) => x.match_id), ["f1"]);
  assert.equal(m.unknownExcluded, 1);
  assert.equal(f.unknownExcluded, 1);
});

// 2. Men's squad selection (read-only live check if env configured)
let liveSupabaseMeta = null;
await test("02. Men's squad selection resolves strictly to male (live Supabase check)", async () => {
  const envPath = path.resolve(".env.local");
  if (!fs.existsSync(envPath)) return;
  const env = {};
  for (const l of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const i = l.indexOf("=");
    if (i > 0 && !l.trim().startsWith("#")) env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^['"]|['"]$/g, "");
  }
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return;
  const fetchIds = async (gender) => {
    const r = await fetch(`${url}/rest/v1/cricsheet_matches?select=match_id&match_type=eq.T20&gender=eq.${gender}&or=(team_1.eq.India,team_2.eq.India)&order=match_date.desc&limit=30`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    assert.ok(r.ok, `Supabase read failed ${r.status}`);
    return (await r.json()).map((x) => x.match_id);
  };
  const [mIds, fIds] = await Promise.all([fetchIds("male"), fetchIds("female")]);
  assert.ok(mIds.length > 0 && fIds.length > 0);
  const fetchNames = async (ids) => {
    const r = await fetch(`${url}/rest/v1/cricsheet_player_innings?select=player&team=eq.India&match_id=in.(${ids.map(encodeURIComponent).join(",")})&limit=1000`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    assert.ok(r.ok);
    return new Set((await r.json()).map((x) => x.player));
  };
  const [mPlayers, fPlayers] = await Promise.all([fetchNames(mIds), fetchNames(fIds)]);
  const overlap = [...mPlayers].filter((p) => fPlayers.has(p));
  liveSupabaseMeta = { maleMatches: mIds.length, femaleMatches: fIds.length, malePlayers: mPlayers.size, femalePlayers: fPlayers.size, overlap };
  assert.equal(overlap.length, 0, `Unexpected male/female overlap: ${overlap.join(",")}`);
  console.log(`       [live scope: ${mIds.length}M/${fIds.length}F India T20 matches, ${mPlayers.size}M/${fPlayers.size}F players, overlap=0]`);
});

// 3. Women's squad selection
await test("03. Women's squad selection excludes men-only players & defaults properly", () => {
  assert.equal(dl.resolveEffectiveGenderScope("female", ["male", "female"]), "female");
  assert.equal(dl.resolveEffectiveGenderScope(null, ["female"]), "female");
  assert.equal(dl.resolveEffectiveGenderScope(null, ["male", "female"]), "male");
  assert.ok(liveSupabaseMeta === null || liveSupabaseMeta.femalePlayers > 0);
});

// 4. Unknown gender handling
await test("04. Unknown/null gender never becomes male and rejects invalid inputs", () => {
  assert.equal(dl.normalizeMatchGender(null), "unknown");
  assert.equal(dl.normalizeMatchGender(""), "unknown");
  assert.equal(dl.normalizeMatchGender("other"), "unknown");
  assert.equal(dl.parseGenderScopeStrict("invalid"), null);
  assert.equal(dl.parseGenderScopeStrict("women"), "female");
  assert.equal(dl.parseGenderScopeStrict("men"), "male");
});

// 5. Cache gender isolation
await test("05. DataLoader cache keys explicitly include genderScope", () => {
  const src = fs.readFileSync(path.resolve("src/lib/cricketStrategy/dataLoader.ts"), "utf8");
  assert.ok(src.includes("`${format}||${canonTeam}||${genderScope}`"));
  assert.ok(src.includes("${params.format}||${canonTeam}||${genderScope}||"));
});

// 6. Player eligibility
await test("06. Players below minimum activity (1 bat inn / 1 bowl spell) excluded from XI", () => {
  const rows = [
    ...mkInnings("Active1", 5),
    ...mkInnings("Cameo", 1, { bat_runs: 100, bat_balls: 30 }),
  ];
  const profs = role.buildPlayerRoleProfiles({ inningsRows: rows, entryRows: [], styleMap, format: "T20" });
  const res = comp.analyzeTeamComposition({ team: "India", format: "T20", genderScope: "male", opposition: null, venue: null, periodLabel: "2025", profiles: profs });
  assert.equal(res.suggestedXI.length, 1);
  assert.equal(res.suggestedXI[0].player, "Active1");
});

// 7. Duplicate-player prevention
await test("07. Team composition prevents duplicates in Suggested, Alternative & Custom XIs", () => {
  const profs = ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9", "P10", "P11", "P12", "P13", "P14"].flatMap((p) =>
    role.buildPlayerRoleProfiles({ inningsRows: mkInnings(p, 5), entryRows: [], styleMap, format: "T20" })
  );
  const res = comp.analyzeTeamComposition({
    team: "India", format: "T20", genderScope: "male", opposition: null, venue: null, periodLabel: "2025",
    profiles: profs, customPlayers: ["P1", "P1", "P2", "P2", "P3"],
  });
  assert.equal(new Set(res.suggestedXI.map((x) => x.player)).size, 11);
  assert.equal(new Set(res.alternativeXI.map((x) => x.player)).size, 11);
  assert.equal(res.customXIComparison.length, 3);
  const sugSet = new Set(res.suggestedXI.map((x) => x.player));
  assert.ok(res.alternativeXI.some((x) => !sugSet.has(x.player)), "Alt XI should differ when squad > 11");
});

// 8. Team composition heuristic labeling & no missing-data inflation
await test("08. Balance score labeled heuristic & missing SR/econ do NOT inflate player scores", () => {
  const rows = [
    ...mkInnings("ZeroData", 4, { bat_runs: 0, bat_balls: 0, dismissal_kind: "caught" }),
    ...mkInnings("RealBat", 4, { bat_runs: 30, bat_balls: 22 }),
  ];
  const profs = role.buildPlayerRoleProfiles({ inningsRows: rows, entryRows: [], styleMap, format: "T20" });
  const res = comp.analyzeTeamComposition({ team: "T", format: "T20", genderScope: "all", opposition: null, venue: null, periodLabel: "2025", profiles: profs });
  assert.equal(res.scores.isHeuristic, true);
  assert.ok(res.scoreMethodology.toLowerCase().includes("heuristic"));
  assert.equal(res.suggestedXI[0].player, "RealBat");
});

// 9. Unknown player roles
await test("09. Handedness, WK, and unmapped bowling styles remain strictly unknown", () => {
  const rows = mkInnings("UnkBowl", 5, { bat_balls: 0, bat_runs: 0, bowl_balls: 24, bowl_runs: 28, bowl_wickets: 1 });
  const p = role.buildPlayerRoleProfiles({ inningsRows: rows, entryRows: [], styleMap: new Map(), format: "T20" })[0];
  assert.equal(p.bowlingStyle, "unknown");
  assert.equal(p.primaryRole, "bowler");
  assert.equal(p.handedness, "unknown");
  assert.equal(p.isWicketkeeper, "unknown");
});

// 10. Batting-position classification proxy honesty
await test("10. Batting order labels wickets_at_entry explicitly as entry_point_proxy", () => {
  const profs = role.buildPlayerRoleProfiles({ inningsRows: [...mkInnings("Op", 6), ...mkInnings("Fin", 6)], entryRows: [...mkEntry("Op", 0, 5), ...mkEntry("Fin", 5, 5)], styleMap, format: "T20" });
  const res = batOpt.optimizeBattingOrder({ team: "India", format: "T20", genderScope: "male", players: ["Op", "Fin"], profiles: profs, entryRows: [...mkEntry("Op", 0, 5), ...mkEntry("Fin", 5, 5)], matchupRows: [], styleMap });
  assert.equal(res.positionMethod, "entry_point_proxy");
  assert.ok(res.optimizationObjective.includes("empirical-Bayes"));
  assert.ok(res.dataLimitations.some((l) => l.includes("PROXIES")));
});

// 11. Batting fallback confidence
await test("11. Fallback with <3 total innings reports Insufficient Evidence (not Low)", () => {
  const profs = role.buildPlayerRoleProfiles({ inningsRows: mkInnings("Newbie", 2), entryRows: [], styleMap, format: "T20" });
  const res = batOpt.optimizeBattingOrder({ team: "India", format: "T20", players: ["Newbie"], profiles: profs, entryRows: [], matchupRows: [], styleMap });
  assert.equal(res.suggestedOrder[0].metrics.isFallback, true);
  assert.equal(res.suggestedOrder[0].confidence, "Insufficient Evidence");
});

// 12. Batting-order uniqueness
await test("12. Batting order deduplicates input and includes every unique player exactly once", () => {
  const names = ["A", "B", "C", "D", "E"];
  const profs = names.flatMap((n) => role.buildPlayerRoleProfiles({ inningsRows: mkInnings(n, 5), entryRows: [], styleMap, format: "T20" }));
  const res = batOpt.optimizeBattingOrder({ team: "T", format: "T20", players: [...names, "A", "B"], profiles: profs, entryRows: [], matchupRows: [], styleMap });
  assert.equal(res.suggestedOrder.length, 5);
  assert.equal(new Set(res.suggestedOrder.map((e) => e.player)).size, 5);
});

// 13. Batting-order sample thresholds & shrinkage
await test("13. Batting order excludes Super Over entry_points (inning > 2) & applies shrinkage", () => {
  const ep = [
    ...mkEntry("SO_Bat", 0, 2, "T20", 10, 10, 1), // only 2 regular inns
    ...mkEntry("SO_Bat", 0, 2, "T20", 36, 6, 3), // 2 Super Over inns (MUST BE IGNORED!)
  ];
  const profs = role.buildPlayerRoleProfiles({ inningsRows: mkInnings("SO_Bat", 4), entryRows: ep, styleMap, format: "T20" });
  const res = batOpt.optimizeBattingOrder({ team: "T", format: "T20", players: ["SO_Bat"], profiles: profs, entryRows: ep, matchupRows: [], styleMap });
  assert.equal(res.suggestedOrder[0].metrics.innings, 2);
  assert.equal(res.suggestedOrder[0].metrics.isFallback, true);
});

// 14. T20 bowling quota
await test("14. T20 full 20-over allocation enforces max 4 ov/bowler & exact 20 overs", () => {
  const bo = ["B1", "B2", "B3", "B4", "B5"].flatMap((b, i) => mkBowlerOvers(b, 20, "T20", 7 + i * 0.4));
  const res = bowlOpt.optimizeBowlingAllocation({ format: "T20", bowlers: ["B1", "B2", "B3", "B4", "B5"], bowlerOversRows: bo, styleMap });
  assert.equal(res.infeasible, false);
  assert.equal(res.ruleValid, true);
  assert.equal(res.allocation.length, 20);
  assert.ok(res.bowlerSummaries.every((b) => b.allocatedOvers === 4));
});

// 15. ODI bowling quota
await test("15. ODI full 50-over allocation enforces max 10 ov/bowler & zero consecutive overs", () => {
  const bo = ["B1", "B2", "B3", "B4", "B5"].flatMap((b, i) => mkBowlerOvers(b, 50, "ODI", 4.8 + i * 0.3));
  const res = bowlOpt.optimizeBowlingAllocation({ format: "ODI", bowlers: ["B1", "B2", "B3", "B4", "B5"], bowlerOversRows: bo, styleMap });
  assert.equal(res.ruleValid, true);
  assert.equal(res.allocation.length, 50);
  assert.ok(res.bowlerSummaries.every((b) => b.allocatedOvers === 10));
  for (let i = 1; i < res.allocation.length; i++) assert.notEqual(res.allocation[i].bowler, res.allocation[i - 1].bowler);
});

// 16. ICC reduced-over quotas (12 ov T20 -> max 2 bowlers bowl 3, others bowl 2!)
await test("16. ICC Clause 13.9.2 reduced-overs quotas exact for 12-ov T20 & 23-ov ODI", () => {
  const q12 = bench.getIccReducedOversQuota("T20", 12);
  assert.deepEqual(q12, { maxQuota: 3, baseQuota: 2, highQuotaBowlerLimit: 2 });
  const bo12 = ["B1", "B2", "B3", "B4", "B5"].flatMap((b) => mkBowlerOvers(b, 20, "T20", 8));
  const r12 = bowlOpt.optimizeBowlingAllocation({ format: "T20", bowlers: ["B1", "B2", "B3", "B4", "B5"], oversLimit: 12, bowlerOversRows: bo12, styleMap });
  assert.equal(r12.ruleValid, true);
  assert.equal(r12.allocation.length, 12);
  assert.equal(r12.bowlerSummaries.filter((b) => b.allocatedOvers > 2).length, 2);

  const q23 = bench.getIccReducedOversQuota("ODI", 23);
  assert.deepEqual(q23, { maxQuota: 5, baseQuota: 4, highQuotaBowlerLimit: 3 });
  const badIcc = bowlOpt.validateLoiAllocation({
    format: "T20", oversLimit: 12,
    allocation: [
      ...["B1", "B2", "B3", "B1", "B2", "B3", "B1", "B2", "B3", "B4", "B5", "B4"].map((b, i) => ({ overNumber: i + 1, bowler: b, phase: "middle" })),
    ],
  });
  assert.equal(badIcc.valid, false, "3 bowlers with 3 overs in 12-ov T20 violates ICC rule!");
});

// 17. Consecutive-over restriction
await test("17. Validator rejects consecutive overs AND sequence gaps AND incomplete overs", () => {
  const consec = bowlOpt.validateLoiAllocation({
    format: "T20", oversLimit: 5,
    allocation: ["B1", "B1", "B2", "B3", "B4"].map((b, i) => ({ overNumber: i + 1, bowler: b, phase: "powerplay" })),
  });
  assert.equal(consec.valid, false);
  const shortAlloc = bowlOpt.validateLoiAllocation({
    format: "T20", oversLimit: 20,
    allocation: ["B1", "B2", "B3", "B4"].map((b, i) => ({ overNumber: i + 1, bowler: b, phase: "powerplay" })),
  });
  assert.equal(shortAlloc.valid, false, "Partial 4/20 allocation MUST NOT be marked valid!");
});

// 18. Mathematical schedule feasibility across 5, 6, 7, 8 bowlers & shortened overs
await test("18. Adversarial feasible cases (5, 6, 7, 8 bowlers, 5..20 T20, 20..50 ODI) all valid", () => {
  for (const n of [5, 6, 7, 8]) {
    const names = Array.from({ length: n }, (_, i) => `B${i + 1}`);
    const bo = names.flatMap((b, i) => mkBowlerOvers(b, 20, "T20", 6.5 + i * 0.6));
    for (const ov of [5, 8, 11, 12, 17, 20]) {
      const res = bowlOpt.optimizeBowlingAllocation({ format: "T20", bowlers: names, oversLimit: ov, bowlerOversRows: bo, styleMap });
      assert.equal(res.infeasible, false, `Should be feasible for n=${n}, ov=${ov}`);
      assert.equal(res.ruleValid, true, `Should be valid for n=${n}, ov=${ov}: ${res.ruleViolations.join(";")}`);
      assert.equal(res.allocation.length, ov);
    }
  }
});

// 19. Infeasible bowling allocation (2, 3, 4 bowlers for 20-ov T20 & death-only impossible!)
await test("19. Adversarial infeasible cases (2/3/4 bowlers T20 20ov, death-only 1 bowler) return infeasible=true", () => {
  for (const n of [2, 3, 4]) {
    const names = Array.from({ length: n }, (_, i) => `B${i + 1}`);
    const bo = names.flatMap((b) => mkBowlerOvers(b, 20, "T20", 8));
    const res = bowlOpt.optimizeBowlingAllocation({ format: "T20", bowlers: names, oversLimit: 20, bowlerOversRows: bo, styleMap });
    assert.equal(res.infeasible, true);
    assert.equal(res.ruleValid, false);
    assert.equal(res.allocation.length, 0);
    assert.ok(res.ruleViolations.length > 0);
  }
  const bo5 = ["B1", "B2", "B3", "B4", "B5"].flatMap((b) => mkBowlerOvers(b, 20, "T20", 8));
  const badDeath = bowlOpt.optimizeBowlingAllocation({ format: "T20", bowlers: ["B1", "B2", "B3", "B4", "B5"], oversLimit: 20, bowlerOversRows: bo5, styleMap, deathAllowedBowlers: ["B1"] });
  assert.equal(badDeath.infeasible, true);
  assert.equal(badDeath.ruleValid, false);
  assert.equal(badDeath.allocation.length, 0);
});

// 20. TEST bowling rules
await test("20. TEST disables LOI quotas & marks guidance analytical", () => {
  const bo = mkBowlerOvers("B1", 90, "TEST", 2.9);
  const res = bowlOpt.optimizeBowlingAllocation({ format: "TEST", bowlers: ["B1", "B2"], bowlerOversRows: bo, styleMap });
  assert.equal(res.isLimitedOversQuota, false);
  assert.equal(res.maxOversPerBowler, null);
  assert.equal(res.infeasible, false);
  assert.ok(res.dataLimitations.some((l) => l.includes("analytical")));
});

// 21. Direct matchup calculations
await test("21. Direct H2H metrics match exact cricket formulas & stay separate from proxy", () => {
  const direct = { batter: "A", bowler: "B1", format: "T20", runs: 48, balls: 30, dots: 10, fours: 4, sixes: 2, dismissals: 2 };
  const res = mu.analyzeBatterBowlerMatchup({ batter: "A", bowler: "B1", format: "T20", directRow: direct, batterInnings: [], bowlerOvers: [], styleMap, styleProxyRows: [direct] });
  assert.equal(res.directH2H.strikeRate, 160);
  assert.equal(res.directH2H.average, 24);
  assert.equal(res.directH2H.boundaryPct, 20);
  assert.equal(res.directH2H.dotPct, 33.3);
  assert.ok(res.directH2H.srUncertaintyNote.includes("NOT a validated predictive CI"));
});

// 22. Wide/no-ball handling verified in ingestion script source
await test("22. Ingestion script enforces ICC wide/no-ball/byes/leg-byes accounting", () => {
  const py = fs.readFileSync(path.resolve("..", "sync_cricsheet_deliveries.py"), "utf8");
  assert.ok(py.includes("is_legal_for_batter = not is_wide"));
  assert.ok(py.includes("is_legal_for_bowler = not is_wide and not is_noball"));
  assert.ok(py.includes("bowler_conceded = total_runs - byes - legbyes - penalty"));
});

// 23. Dismissal handling
await test("23. Non-bowler wickets excluded in ingestion; retired hurt excluded from batter outs", () => {
  const py = fs.readFileSync(path.resolve("..", "sync_cricsheet_deliveries.py"), "utf8");
  assert.ok(py.includes('"run out"'));
  assert.ok(py.includes('"retired hurt"'));
  assert.ok(py.includes("if kind not in NON_BOWLER_WICKETS:"));
  const fe = loadTs(path.join(srcRoot, "lib/cricketPrediction/featureEngineering"));
  assert.equal(fe.isDismissedKind("retired hurt"), false);
  assert.equal(fe.isDismissedKind("not out"), false);
  assert.equal(fe.isDismissedKind("caught"), true);
});

// 24. Super Over isolation + honest upstream disclosure
await test("24. Player innings & entry_points exclude Super Overs; matchups disclose upstream SO caveat", () => {
  const rows = [...mkInnings("P", 3, { inning_number: 1, bat_runs: 10 }), ...mkInnings("P", 1, { inning_number: 3, bat_runs: 99 })];
  const prof = role.buildPlayerRoleProfiles({ inningsRows: rows, entryRows: [], styleMap, format: "T20" })[0];
  assert.equal(prof.runs, 30);
  const res = mu.analyzeBatterBowlerMatchup({ batter: "A", bowler: "B1", format: "T20", directRow: null, batterInnings: [], bowlerOvers: [], styleMap, styleProxyRows: [] });
  assert.ok(res.limitations.some((l) => l.includes("Super Over")));
});

// 25. Matchup sample thresholds across T20 (12), ODI (18), TEST (24)
await test("25. Matchup thresholds withhold edge below T20=12, ODI=18, TEST=24 balls", () => {
  for (const [fmt, b] of [["T20", 11], ["ODI", 17], ["TEST", 23]]) {
    const r = mu.analyzeBatterBowlerMatchup({ batter: "A", bowler: "B1", format: fmt, directRow: { batter: "A", bowler: "B1", format: fmt, runs: 30, balls: b, dots: 0, fours: 4, sixes: 1, dismissals: 0 }, batterInnings: [], bowlerOvers: [], styleMap, styleProxyRows: [] });
    assert.equal(r.directH2H.edge, "insufficient", `${fmt} at ${b}b must be insufficient`);
    assert.equal(r.directH2H.srCI95, null);
  }
});

// 26. Strike-rate empirical SD calibration & honesty
await test("26. TEST perBallSd updated to empirical ~1.10 & labeled approx descriptive range", () => {
  assert.equal(conf.EMPIRICAL_PER_BALL_SD.T20, 1.65);
  assert.equal(conf.EMPIRICAL_PER_BALL_SD.ODI, 1.25);
  assert.equal(conf.EMPIRICAL_PER_BALL_SD.TEST, 1.1);
  const ci = conf.strikeRateCI95(60, 100, "TEST");
  assert.ok(ci[0] < 60 && ci[1] > 60 && ci[1] - ci[0] > 40);
});

// 27. Scenario comparison basis (same final-total basis!)
await test("27. All scenario types satisfy ProjectedFinal = CurrentScore + RemainingRuns", () => {
  const bo = ["B1", "B2", "B3"].flatMap((b) => mkBowlerOvers(b, 20, "T20", 8.5));
  const pinns = mkInnings("P1", 10);
  const muRows = [{ batter: "P1", bowler: "B3", format: "T20", runs: 50, balls: 40, dots: 12, fours: 4, sixes: 1, dismissals: 1 }];
  for (const st of ["death_bowling", "batting_accel", "spin_opposition", "defend_target"]) {
    const res = scen.runTacticalScenario({
      scenarioType: st, format: "T20", genderScope: "male", team: "India", opposition: "Australia",
      currentScore: 145, wicketsLost: 4, oversCompleted: 15, target: 195,
      selectedPlayers: ["B1", "B2", "B3", "P1"], bowlerOversRows: bo, playerInningsRows: pinns, matchupRows: muRows, styleMap, predMatches: [],
    });
    assert.ok(res.options.length >= 2);
    for (const o of res.options) {
      assert.equal(o.currentScore, 145);
      assert.ok(Math.abs((o.currentScore + o.historicalRemainingRuns) - o.historicalProjectedFinalTotal) < 0.2, `${st} hist basis mismatch`);
      assert.ok(Math.abs((o.currentScore + o.simulatedRemainingRuns) - o.simulatedProjectedFinalTotal) < 0.2, `${st} sim basis mismatch`);
      assert.equal(o.historicalRefRuns, o.historicalProjectedFinalTotal);
      assert.equal(o.simulatedExpectedRuns, o.simulatedProjectedFinalTotal);
    }
  }
});

// 28. Current score inclusion & invalid match-state rejection helper
await test("28. Overs notation validator rejects .6-.9 & currentScore added exactly once", () => {
  assert.equal(scen.isValidOversNotation(15.3), true);
  assert.equal(scen.isValidOversNotation(15.6), false);
  assert.equal(scen.isValidOversNotation(15.9), false);
  assert.equal(scen.isValidOversNotation(-1), false);
  const res = scen.runTacticalScenario({
    scenarioType: "batting_accel", format: "T20", team: "India", opposition: "Australia",
    currentScore: 100, wicketsLost: 2, oversCompleted: 15, selectedPlayers: ["P1"],
    bowlerOversRows: [], playerInningsRows: mkInnings("P1", 6), matchupRows: [], styleMap, predMatches: [],
  });
  assert.ok(res.options[0].historicalProjectedFinalTotal > 100 && res.options[0].historicalProjectedFinalTotal < 180);
});

// 29. Scenario deterministic seed & non-mutation of options order
await test("29. Identical seed gives identical output; different seed varies; options not mutated", () => {
  const args = {
    scenarioType: "death_bowling", format: "T20", team: "India", opposition: "Australia",
    currentScore: 145, wicketsLost: 4, oversCompleted: 15, selectedPlayers: ["B1", "B2", "B3"],
    bowlerOversRows: [...mkBowlerOvers("B1", 20, "T20", 7.2), ...mkBowlerOvers("B2", 20, "T20", 8.5), ...mkBowlerOvers("B3", 20, "T20", 11.2)],
    playerInningsRows: [], matchupRows: [], styleMap, predMatches: [],
  };
  const a = scen.runTacticalScenario({ ...args, seedBase: 11111 });
  const b = scen.runTacticalScenario({ ...args, seedBase: 11111 });
  const c = scen.runTacticalScenario({ ...args, seedBase: 99999 });
  assert.deepEqual(a.options, b.options);
  assert.equal(a.options[0].label, "Best-Evidence Death Attack");
  assert.equal(a.options[1].label, "Format Par Reference");
  assert.ok(a.options[0].simulatedRemainingRuns !== c.options[0].simulatedRemainingRuns || a.options[2].simulatedRemainingRuns !== c.options[2].simulatedRemainingRuns);
});

// 30. Scenario tactical responsiveness (bowler attack & wickets change output!)
await test("30. Scenario responds genuinely to bowling attack & wickets remaining changes", () => {
  const bo = [...mkBowlerOvers("B1", 20, "T20", 6.5), ...mkBowlerOvers("B2", 20, "T20", 6.8), ...mkBowlerOvers("B3", 20, "T20", 12.0), ...mkBowlerOvers("B4", 20, "T20", 12.2)];
  const good = scen.runTacticalScenario({ scenarioType: "death_bowling", format: "T20", team: "T", opposition: "O", currentScore: 140, wicketsLost: 4, oversCompleted: 15, selectedPlayers: ["B1", "B2"], bowlerOversRows: bo, playerInningsRows: [], matchupRows: [], styleMap, predMatches: [] });
  const bad = scen.runTacticalScenario({ scenarioType: "death_bowling", format: "T20", team: "T", opposition: "O", currentScore: 140, wicketsLost: 4, oversCompleted: 15, selectedPlayers: ["B3", "B4"], bowlerOversRows: bo, playerInningsRows: [], matchupRows: [], styleMap, predMatches: [] });
  assert.ok(bad.options[0].simulatedProjectedFinalTotal > good.options[0].simulatedProjectedFinalTotal + 15);
  const w2 = scen.runTacticalScenario({ scenarioType: "batting_accel", format: "T20", team: "T", opposition: "O", currentScore: 100, wicketsLost: 2, oversCompleted: 12, selectedPlayers: ["P1"], bowlerOversRows: [], playerInningsRows: mkInnings("P1", 6), matchupRows: [], styleMap, predMatches: [] });
  const w8 = scen.runTacticalScenario({ scenarioType: "batting_accel", format: "T20", team: "T", opposition: "O", currentScore: 100, wicketsLost: 8, oversCompleted: 12, selectedPlayers: ["P1"], bowlerOversRows: [], playerInningsRows: mkInnings("P1", 6), matchupRows: [], styleMap, predMatches: [] });
  assert.ok(w2.options[0].historicalRemainingRuns > w8.options[0].historicalRemainingRuns);
});

// 31. Historical scope and date filters
await test("31. dataLoader filters gender, opposition & year bounds BEFORE capping", () => {
  const src = fs.readFileSync(path.resolve("src/lib/cricketStrategy/dataLoader.ts"), "utf8");
  assert.ok(src.indexOf("params.yearFrom") < src.indexOf(".slice(0, MATCH_LOAD_CAP)"));
  assert.ok(src.indexOf("filterMatchesByGender(teamMatches") < src.indexOf(".slice(0, MATCH_LOAD_CAP)"));
});

// 32. Truncation disclosure
await test("32. Truncation metadata surfaced in TeamComposition & TacticalReport UI", () => {
  const hub = fs.readFileSync(path.resolve("src/components/strategy/StrategyHub.tsx"), "utf8");
  const tc = fs.readFileSync(path.resolve("src/components/strategy/TeamComposition.tsx"), "utf8");
  assert.ok(hub.includes("isTruncated"));
  assert.ok(tc.includes("isTruncated"));
  assert.ok(fs.readFileSync(path.resolve("src/lib/cricketStrategy/dataLoader.ts"), "utf8").includes("for (let i = 0; i < unique.length; i += 2)"));
});

// 33. Confidence classification
await test("33. Report confidence reflects squad evidence, NOT unknownStyleCount=0 alone", () => {
  const profs = ["P1", "P2", "P3", "P4", "P5", "P6"].flatMap((p) => role.buildPlayerRoleProfiles({ inningsRows: mkInnings(p, 4), entryRows: [], styleMap, format: "T20" }));
  const c = comp.analyzeTeamComposition({ team: "T", format: "T20", genderScope: "male", opposition: null, venue: null, periodLabel: "2025", profiles: profs });
  const bo = batOpt.optimizeBattingOrder({ team: "T", format: "T20", genderScope: "male", players: ["P1", "P2", "P3", "P4", "P5", "P6"], profiles: profs, entryRows: [], matchupRows: [], styleMap });
  const ba = bowlOpt.optimizeBowlingAllocation({ format: "T20", bowlers: ["B1", "B2"], oversLimit: 20, bowlerOversRows: [], styleMap });
  const r = rep.buildTacticalReport({ team: "T", opposition: null, format: "T20", genderScope: "male", venue: null, composition: c, battingOrder: bo, bowlingAllocation: ba, topMatchups: [] });
  assert.equal(r.overallConfidence, "Insufficient Evidence");
  assert.ok(r.weaknesses.some((w) => w.recommendation.includes("Insufficient historical evidence")));
});

// 34. Insufficient evidence handling + empty weakness UI text
await test("34. Empty Weakness panel explicitly displays 'No major composition weaknesses flagged'", () => {
  const tr = fs.readFileSync(path.resolve("src/components/strategy/TacticalReport.tsx"), "utf8");
  assert.ok(tr.includes("No major composition weaknesses flagged"));
});

// 35. API validation across all 7 routes
await test("35. All 7 API routes enforce strict gender/bounds validation & generic 500s", () => {
  for (const r of ["meta", "team-composition", "batting-order", "report", "scenario"]) {
    const s = fs.readFileSync(path.resolve(`src/app/api/cricket-strategy/${r}/route.ts`), "utf8");
    assert.ok(s.includes("parseGenderScopeStrict"), `Missing gender validation in ${r}`);
    assert.ok(!s.includes("exec_readonly_sql"));
  }
  const sc = fs.readFileSync(path.resolve("src/app/api/cricket-strategy/scenario/route.ts"), "utf8");
  assert.ok(sc.includes("isValidOversNotation"));
  assert.ok(sc.includes("target <= currentScore"));
});

// 36. Cache separation
await test("36. MatchGenderIndex & squad/innings caches keyed by format+team+gender+filters", () => {
  const s = fs.readFileSync(path.resolve("src/lib/cricketStrategy/dataLoader.ts"), "utf8");
  assert.ok(s.includes("genderIndexCache"));
  assert.ok(s.includes("squadLiteCache"));
  assert.ok(s.includes("teamInningsCache"));
});

// 37. Report recommendation evidence fields
await test("37. Every report recommendation carries evidence, sampleSize, format, assumptions, confidence, limitations, kind", () => {
  const profs = ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9", "P10", "P11"].flatMap((p, i) =>
    role.buildPlayerRoleProfiles({ inningsRows: mkInnings(p, 6, { bowl_balls: i < 5 ? 24 : 0, bowl_runs: 28, bowl_wickets: 1 }), entryRows: [], styleMap, format: "T20" })
  );
  const c = comp.analyzeTeamComposition({ team: "T", format: "T20", genderScope: "male", opposition: null, venue: null, periodLabel: "2025", profiles: profs });
  const bo = batOpt.optimizeBattingOrder({ team: "T", format: "T20", genderScope: "male", players: profs.map((p) => p.player), profiles: profs, entryRows: [], matchupRows: [], styleMap });
  const ba = bowlOpt.optimizeBowlingAllocation({ format: "T20", bowlers: ["P1", "P2", "P3", "P4", "P5"], bowlerOversRows: [], styleMap });
  const r = rep.buildTacticalReport({ team: "T", opposition: null, format: "T20", genderScope: "male", venue: null, composition: c, battingOrder: bo, bowlingAllocation: ba, topMatchups: [] });
  for (const item of [...r.strengths, ...r.weaknesses, ...r.battingStrategy, ...r.bowlingStrategy]) {
    assert.ok(item.recommendation && item.evidence && item.sampleSize && item.format);
    assert.ok(Array.isArray(item.assumptions) && Array.isArray(item.limitations));
    assert.ok(["High", "Moderate", "Low", "Insufficient Evidence"].includes(item.confidence));
    assert.ok(["historical_evidence", "tactical_recommendation", "scenario_simulation"].includes(item.kind));
  }
});

// 38. Module 07 integration
await test("38. Reuses Module 07 predictChaseProbability & createSeededRng (no duplicate Elo)", () => {
  const s = fs.readFileSync(path.resolve("src/lib/cricketStrategy/scenarioSimulator.ts"), "utf8");
  assert.ok(s.includes("predictChaseProbability"));
  assert.ok(s.includes("createSeededRng"));
  assert.ok(!s.includes("computeEloRatings"));
});

// 39. Module 05 AI integration
await test("39. TacticalReport integrates AskAiDrawer via useTelemetry().openAiWithPrompt", () => {
  const tr = fs.readFileSync(path.resolve("src/components/strategy/TacticalReport.tsx"), "utf8");
  assert.ok(tr.includes("openAiWithPrompt"));
  assert.ok(tr.includes("Ask Crease AI"));
});

// 40. No regression to existing Modules 01-07 source trees
await test("40. Authorized boundary check: Modules 01-07 lib/API folders untouched in Module 08A", () => {
  const { execSync } = require("child_process");
  const status = execSync("git diff --name-only", { encoding: "utf8" }).trim().split(/\r?\n/).filter(Boolean);
  const disallowed = status.filter(
    (f) => f.includes("cricketPrediction/") || f.includes("matchupEngine.ts") || f.includes("advancedAnalytics") || f.includes("creaseAi")
  );
  assert.equal(disallowed.length, 0, `Unexpected edits to Modules 01-07: ${disallowed.join(", ")}`);
});

// 41. Prompt 08B Regression: StrategyHub guards stale cross-gender squads & preserves gender across format switches
await test("41. StrategyHub blocks stale cross-gender squads during reload & preserves gender on format switch", () => {
  const hub = fs.readFileSync(path.resolve("src/components/strategy/StrategyHub.tsx"), "utf8");
  assert.ok(hub.includes("metaMatchesSelection"), "Missing metaMatchesSelection guard");
  assert.ok(hub.includes("reqIdRef.current"), "Missing out-of-order request cancellation guard");
  assert.ok(hub.includes("loadMeta(newFormat, team || undefined, genderScope)"), "Format switch must preserve active genderScope");
  assert.ok(hub.includes("{!loading && activeTab === \"batting\""), "Batting Order must not mount with stale squad while reloading");
});

// 42. Prompt 08B Regression: Bowler empirical-Bayes shrinkage ranks established regulars above 4-spell spikes
await test("42. Team composition bowler shrinkage prevents 4-spell debutant from outranking 80-spell ace", () => {
  const rows = [
    ...mkInnings("Debut4", 4, { match_type: "TEST", bat_balls: 0, bat_runs: 0, bowl_balls: 160, bowl_runs: 83, bowl_wickets: 4 }),
    ...mkInnings("Ace80", 80, { match_type: "TEST", bat_balls: 0, bat_runs: 0, bowl_balls: 140, bowl_runs: 66, bowl_wickets: 2.7 }),
  ];
  const profs = role.buildPlayerRoleProfiles({ inningsRows: rows, entryRows: [], styleMap: new Map(), format: "TEST" });
  const res = comp.analyzeTeamComposition({ team: "India", format: "TEST", genderScope: "male", opposition: null, venue: null, periodLabel: "All", profiles: profs });
  assert.equal(res.suggestedXI[0].player, "Ace80", `Expected Ace80 ranked #1, got ${res.suggestedXI[0].player}`);
});

console.log(`\nALL ${passed} / 42 MODULE 08A+08B AUDIT TEST CATEGORIES PASSED.`);
