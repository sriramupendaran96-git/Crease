import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);
const srcPath = path.resolve(process.cwd(), "src/lib/advancedAnalyticsEngine.ts");
const transpiled = ts.transpileModule(fs.readFileSync(srcPath, "utf8"), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    strict: true,
  },
}).outputText;

const mod = { exports: {} };
vm.runInNewContext(transpiled, { module: mod, exports: mod.exports, require }, { filename: "advancedAnalyticsEngine.ts" });

const {
  defaultConfigForFormat,
  isDismissed,
  isRegularInning,
  isTrueBattingInning,
  isShortenedMatch,
  computeBattingConsistency,
  computeBowlingConsistency,
  computeOppositionSplits,
  computeTeamTactical,
  computePlayerContributions,
  buildTacticalInsights,
  computePhasePerformers,
} = mod.exports;

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

function mkInning(overrides = {}) {
  return {
    id: overrides.id || Math.random().toString(36).slice(2),
    match_id: "t20s:1",
    league: "t20s",
    match_type: "T20",
    match_date: "2026-01-01",
    venue: "Test Ground",
    inning_number: 1,
    player: "Player A",
    team: "India",
    opponent: "Australia",
    bat_runs: 0,
    bat_balls: 0,
    fours: 0,
    sixes: 0,
    bat_dots: 0,
    dismissal_kind: null,
    pp_runs: 0,
    pp_balls: 0,
    mid_runs: 0,
    mid_balls: 0,
    death_runs: 0,
    death_balls: 0,
    bowl_balls: 0,
    bowl_maidens: 0,
    bowl_runs: 0,
    bowl_wickets: 0,
    bowl_dots: 0,
    bowl_wides: 0,
    bowl_noballs: 0,
    ...overrides,
  };
}

console.log("=== Module 06 Advanced Analytics Engine Unit Tests ===");

test("Dismissal rules handle retired hurt/not out vs retired out", () => {
  assert.equal(isDismissed(null), false);
  assert.equal(isDismissed("not out"), false);
  assert.equal(isDismissed("retired hurt"), false);
  assert.equal(isDismissed("retired not out"), false);
  assert.equal(isDismissed("retired out"), true);
  assert.equal(isDismissed("caught"), true);
  assert.equal(isDismissed("run out"), true);
});

test("isTrueBattingInning excludes bowler-only DNB rows", () => {
  assert.equal(isTrueBattingInning(mkInning({ bat_balls: 0, dismissal_kind: null, bowl_balls: 24 })), false);
  assert.equal(isTrueBattingInning(mkInning({ bat_balls: 1, dismissal_kind: null })), true);
  assert.equal(isTrueBattingInning(mkInning({ bat_balls: 0, dismissal_kind: "run out" })), true);
});

test("isShortenedMatch flags rain-reduced limited-overs matches only", () => {
  assert.equal(isShortenedMatch({ match_type: "T20", overs_limit: 15 }), true);
  assert.equal(isShortenedMatch({ match_type: "T20", overs_limit: 20 }), false);
  assert.equal(isShortenedMatch({ match_type: "ODI", overs_limit: 42 }), true);
  assert.equal(isShortenedMatch({ match_type: "TEST", overs_limit: 90 }), false);
});

test("Batting consistency differentiates steady vs volatile batter and avoids not-out duck", () => {
  const steady = [35, 38, 32, 36, 40, 34].map((r, i) =>
    mkInning({ player: "Steady", match_id: `t:${i}`, match_date: `2026-01-0${i + 1}`, bat_runs: r, bat_balls: 24, fours: 3, bat_dots: 6, dismissal_kind: "caught" })
  );
  const volatile = [0, 0, 95, 0, 80, 2].map((r, i) =>
    mkInning({ player: "Volatile", match_id: `t:${i}`, match_date: `2026-01-0${i + 1}`, bat_runs: r, bat_balls: 20, fours: r > 50 ? 8 : 0, bat_dots: 10, dismissal_kind: i === 1 ? null : "bowled" })
  );
  const res = computeBattingConsistency([...steady, ...volatile], "T20", defaultConfigForFormat("T20"));
  assert.equal(res.length, 2);
  assert.equal(res[0].player, "Steady");
  assert.ok(res[0].consistencyIndex > res[1].consistencyIndex);
  assert.equal(res[0].volatilityLabel, "Consistent");
  assert.equal(res[1].duckPct, 33.3); // 2 dismissed zeros out of 6 (index 1 was not out!)
  assert.ok(res[0].consistencyIndex >= 0 && res[0].consistencyIndex <= 100);
});

test("Bowling consistency excludes <6-ball cameos from economy SD and keeps unknown style", () => {
  const spells = [
    mkInning({ player: "Bowler X", match_id: "t:1", bowl_balls: 24, bowl_runs: 26, bowl_wickets: 2, bowl_dots: 10 }),
    mkInning({ player: "Bowler X", match_id: "t:2", bowl_balls: 24, bowl_runs: 28, bowl_wickets: 1, bowl_dots: 11 }),
    mkInning({ player: "Bowler X", match_id: "t:3", bowl_balls: 24, bowl_runs: 24, bowl_wickets: 1, bowl_dots: 12 }),
    mkInning({ player: "Bowler X", match_id: "t:4", bowl_balls: 24, bowl_runs: 30, bowl_wickets: 1, bowl_dots: 9 }),
    mkInning({ player: "Bowler X", match_id: "t:5", bowl_balls: 24, bowl_runs: 25, bowl_wickets: 2, bowl_dots: 11 }),
    mkInning({ player: "Bowler X", match_id: "t:6", bowl_balls: 1, bowl_runs: 6, bowl_wickets: 0, bowl_dots: 0 }),
  ];
  const res = computeBowlingConsistency(spells, new Map(), "T20", defaultConfigForFormat("T20"));
  assert.equal(res.length, 1);
  assert.equal(res[0].bowlStyle, "unknown");
  assert.equal(res[0].pctOnePlusWkt, 83.3);
  assert.ok(res[0].econStdDev !== null && res[0].econStdDev < 1.0); // 1-ball 36.0 econ cameo excluded!
});

test("Opposition splits group by opponent and flag small samples", () => {
  const rows = [
    mkInning({ player: "V Kohli", opponent: "Australia", bat_runs: 50, bat_balls: 35, fours: 5, dismissal_kind: "caught" }),
    mkInning({ player: "V Kohli", opponent: "Australia", bat_runs: 40, bat_balls: 28, fours: 4, dismissal_kind: "not out" }),
    mkInning({ player: "V Kohli", opponent: "Australia", bat_runs: 30, bat_balls: 22, fours: 3, dismissal_kind: "bowled" }),
    mkInning({ player: "V Kohli", opponent: "England", bat_runs: 12, bat_balls: 10, fours: 1, dismissal_kind: "lbw" }),
  ];
  const opp = computeOppositionSplits(rows, "V Kohli");
  assert.equal(opp.length, 2);
  const aus = opp.find((o) => o.opponent === "Australia");
  const eng = opp.find((o) => o.opponent === "England");
  assert.equal(aus.lowSampleBat, false);
  assert.equal(aus.batAvg, 60); // 120 / 2 dismissals
  assert.equal(eng.lowSampleBat, true);
});

test("Team tactical mirrors opponent batting phase as bowling phase and skips super overs", () => {
  const matches = [
    {
      match_id: "t20s:1",
      match_type: "T20",
      match_date: "2026-01-01",
      season: "2026",
      venue: "G1",
      team_1: "India",
      team_2: "Australia",
      toss_winner: "India",
      toss_decision: "bat",
      winner: "India",
      result_text: "India won",
      overs_limit: 20,
      innings_summary: [
        { inning: 1, team: "India", runs: 180, wickets: 5, overs: 20 },
        { inning: 2, team: "Australia", runs: 160, wickets: 8, overs: 20 },
        { inning: 3, team: "India", runs: 15, wickets: 0, overs: 1 }, // super over ignored!
      ],
      phase_pacing: [
        { inning: 1, team: "India", phases: { powerplay: { runs: 54, balls: 36, wickets: 1, dots: 12, fours: 6, sixes: 2 }, middle: { runs: 72, balls: 54, wickets: 2, dots: 15, fours: 5, sixes: 2 }, death: { runs: 54, balls: 30, wickets: 2, dots: 6, fours: 4, sixes: 3 } } },
        { inning: 2, team: "Australia", phases: { powerplay: { runs: 42, balls: 36, wickets: 2, dots: 18, fours: 4, sixes: 1 }, middle: { runs: 66, balls: 54, wickets: 3, dots: 20, fours: 4, sixes: 1 }, death: { runs: 52, balls: 30, wickets: 3, dots: 8, fours: 3, sixes: 2 } } },
      ],
    },
  ];
  const t = computeTeamTactical(matches, 1);
  const ind = t.find((x) => x.team === "India");
  const aus = t.find((x) => x.team === "Australia");
  assert.equal(ind.battingPhases.powerplay.rpo, 9);
  assert.equal(aus.bowlingPhases.powerplay.rpo, 9); // mirrored from India batting!
  assert.equal(ind.bowlingPhases.powerplay.rpo, 7); // mirrored from Australia batting!
  assert.equal(ind.batFirst.avgScore, 180); // super over 15 ignored!
  assert.equal(ind.batFirst.winPct, 100);
});

test("Player contribution keeps batting/bowling separate before heuristic combined score", () => {
  const rows = [];
  for (let i = 1; i <= 6; i++) {
    rows.push(
      mkInning({ match_id: `m:${i}`, team: "India", opponent: "NZ", player: "AR", bat_runs: 30, bat_balls: 20, fours: 3, sixes: 1, dismissal_kind: "caught", bowl_balls: 24, bowl_runs: 28, bowl_wickets: 2, bowl_dots: 10 }),
      mkInning({ match_id: `m:${i}`, team: "India", opponent: "NZ", player: "Mate", bat_runs: 90, bat_balls: 70, fours: 8, dismissal_kind: "caught", bowl_balls: 24, bowl_runs: 36, bowl_wickets: 1, bowl_dots: 6 })
    );
  }
  const c = computePlayerContributions(rows, "T20", defaultConfigForFormat("T20"));
  const ar = c.find((x) => x.player === "AR");
  assert.equal(ar.teamRunSharePct, 25); // 180 / 720
  assert.equal(ar.teamWicketSharePct, 66.7); // 12 / 18
  assert.ok(ar.teamRelativeSr > 0);
  assert.ok(ar.teamRelativeEcon > 0); // teammate econ 9.0 - AR econ 7.0 = +2.0
  assert.equal(ar.combinedScore, Number(((ar.batImpactScore + ar.bowlImpactScore) / 2).toFixed(1)));
});

test("Tactical insights emit required provenance fields with zero empty fields", () => {
  const rows = [1, 2, 3, 4, 5, 6].map((i) =>
    mkInning({ match_id: `m:${i}`, player: "Star", bat_runs: 35, bat_balls: 24, mid_runs: 25, mid_balls: 16, bowl_balls: 24, bowl_runs: 24, bowl_wickets: 1, bowl_dots: 12 })
  );
  const cfg = defaultConfigForFormat("T20");
  const bat = computeBattingConsistency(rows, "T20", cfg);
  const bowl = computeBowlingConsistency(rows, new Map(), "T20", cfg);
  const phases = computePhasePerformers(rows, [], "T20", 36);
  const insights = buildTacticalInsights({ format: "T20", period: "2026–2026", battingConsistency: bat, bowlingConsistency: bowl, teams: [], phases });
  assert.ok(insights.length >= 3);
  for (const ins of insights) {
    assert.ok(ins.headline && ins.evidence && ins.sample && ins.scope && ins.explanation && ins.limitation && ins.href);
  }
});

// Prompt 06A Audit Regression Tests
test("Excludes T20/ODI Super Over rows (inning > 2) and allows Test innings 1-4", () => {
  assert.equal(isRegularInning({ match_type: "T20", inning_number: 2 }), true);
  assert.equal(isRegularInning({ match_type: "T20", inning_number: 3 }), false);
  assert.equal(isRegularInning({ match_type: "ODI", inning_number: 4 }), false);
  assert.equal(isRegularInning({ match_type: "TEST", inning_number: 4 }), true);
  assert.equal(isRegularInning({ match_type: "TEST", inning_number: 5 }), false);

  const batRows = [
    ...[30, 32, 34, 31, 33].map((r, i) =>
      mkInning({ player: "SO Batter", match_id: `m:${i}`, match_date: `2026-01-0${i + 1}`, inning_number: 1, bat_runs: r, bat_balls: 20, dismissal_kind: "caught" })
    ),
    mkInning({ player: "SO Batter", match_id: "m:so", match_date: "2026-01-09", inning_number: 3, bat_runs: 0, bat_balls: 1, dismissal_kind: "bowled" }),
  ];
  const res = computeBattingConsistency(batRows, "T20", defaultConfigForFormat("T20"));
  assert.equal(res[0].innings, 5); // Super Over row excluded!
  assert.equal(res[0].duckPct, 0);
});

test("Handles obstructing the field, timed out, zero-ball dismissal, and all-zero SR stability", () => {
  assert.equal(isDismissed("obstructing the field"), true);
  assert.equal(isDismissed("timed out"), true);

  const zeroRows = [1, 2, 3, 4, 5].map((i) =>
    mkInning({ player: "Zero", match_id: `z:${i}`, match_date: `2026-02-0${i}`, bat_runs: 0, bat_balls: 8, dismissal_kind: "bowled" })
  );
  // Add a 0-ball run out too
  zeroRows.push(mkInning({ player: "Zero", match_id: "z:6", match_date: "2026-02-06", bat_runs: 0, bat_balls: 0, dismissal_kind: "run out" }));
  const zCfg = { ...defaultConfigForFormat("T20"), minBatBalls: 12 };
  const res = computeBattingConsistency(zeroRows, "T20", zCfg);
  assert.equal(res[0].innings, 6);
  assert.equal(res[0].duckPct, 100);
  assert.equal(res[0].components.srStability, 0); // NOT neutral 50!
  assert.equal(res[0].consistencyIndex, 0);
});

test("Excludes self-opponent rows from Opposition Intelligence", () => {
  const rows = [
    mkInning({ player: "V Kohli", team: "India", opponent: "Australia", bat_runs: 50, bat_balls: 35, dismissal_kind: "caught" }),
    mkInning({ player: "V Kohli", team: "India", opponent: "India", bat_runs: 99, bat_balls: 50, dismissal_kind: "not out" }),
  ];
  const opp = computeOppositionSplits(rows, "V Kohli");
  assert.equal(opp.length, 1);
  assert.equal(opp[0].opponent, "Australia");
});

test("Recent form orders chronologically (newest 3 vs earlier innings) in batting & bowling", () => {
  const batRows = [10, 12, 11, 45, 50, 48].map((r, i) =>
    mkInning({ player: "Form Batter", match_id: `f:${i}`, match_date: `2026-03-0${i + 1}`, bat_runs: r, bat_balls: 30, dismissal_kind: "caught" })
  );
  const res = computeBattingConsistency(batRows, "T20", defaultConfigForFormat("T20"));
  assert.equal(res[0].trendLabel, "Improving");
  assert.ok(res[0].trendDelta > 30);

  // Bowling: economy drops from 10.0 to 6.0 => Improving!
  const bowlRows = [40, 40, 40, 24, 24, 24].map((runs, i) =>
    mkInning({ player: "Form Bowler", match_id: `b:${i}`, match_date: `2026-03-0${i + 1}`, bowl_balls: 24, bowl_runs: runs, bowl_wickets: 1, bowl_dots: 8 })
  );
  const bRes = computeBowlingConsistency(bowlRows, new Map(), "T20", defaultConfigForFormat("T20"));
  assert.equal(bRes[0].trendLabel, "Improving");
  assert.equal(bRes[0].trendDelta, -4);
});

test("Team tactical tracks ties/draws/NR separately and excludes shortened matches from avg scores", () => {
  const matches = [
    {
      match_id: "t20s:1", match_type: "T20", match_date: "2026-01-01", season: "2026", venue: "G",
      team_1: "India", team_2: "Australia", toss_winner: "India", toss_decision: "bat",
      winner: "India", result_text: "India won", overs_limit: 20,
      innings_summary: [{ inning: 1, team: "India", runs: 200, wickets: 4, overs: 20 }, { inning: 2, team: "Australia", runs: 180, wickets: 8, overs: 20 }],
      phase_pacing: [],
    },
    {
      match_id: "t20s:2", match_type: "T20", match_date: "2026-01-02", season: "2026", venue: "G",
      team_1: "India", team_2: "Australia", toss_winner: "India", toss_decision: "bat",
      winner: null, result_text: "Match tied", overs_limit: 20,
      innings_summary: [{ inning: 1, team: "India", runs: 160, wickets: 6, overs: 20 }, { inning: 2, team: "Australia", runs: 160, wickets: 6, overs: 20 }],
      phase_pacing: [],
    },
    {
      match_id: "t20s:3", match_type: "T20", match_date: "2026-01-03", season: "2026", venue: "G",
      team_1: "India", team_2: "Australia", toss_winner: "India", toss_decision: "bat",
      winner: "Australia", result_text: "Australia won (DLS)", overs_limit: 10,
      innings_summary: [{ inning: 1, team: "India", runs: 90, wickets: 5, overs: 10 }, { inning: 2, team: "Australia", runs: 94, wickets: 2, overs: 9.2 }],
      phase_pacing: [],
    },
  ];
  const t = computeTeamTactical(matches, 1);
  const ind = t.find((x) => x.team === "India");
  assert.equal(ind.matches, 3);
  assert.equal(ind.decidedMatches, 2);
  assert.equal(ind.tiesOrNoResult, 1);
  assert.equal(ind.shortenedMatches, 1);
  assert.equal(ind.batFirst.avgScore, 180); // avg of 200 and 160 — shortened 90 excluded!
});

test("Multi-innings Test bowling aggregates all 4 regular innings accurately", () => {
  const rows = [1, 2, 3, 4, 5].map((i) =>
    mkInning({ match_type: "TEST", player: "Test Pacer", match_id: `tst:${Math.ceil(i / 2)}`, match_date: `2026-01-0${i}`, inning_number: ((i - 1) % 4) + 1, bowl_balls: 90, bowl_runs: 45, bowl_wickets: 2, bowl_dots: 65 })
  );
  const res = computeBowlingConsistency(rows, new Map(), "TEST", defaultConfigForFormat("TEST"));
  assert.equal(res.length, 1);
  assert.equal(res[0].innings, 5);
  assert.equal(res[0].totalWickets, 10);
  assert.equal(res[0].economy, 3);
});

test("Small-sample tactical insights emit explicit warning text", () => {
  const rows = [1, 2, 3, 4, 5].map((i) =>
    mkInning({ match_id: `m:${i}`, player: "Emerging", bat_runs: 28, bat_balls: 20, bowl_balls: 24, bowl_runs: 26, bowl_wickets: 1, bowl_dots: 10 })
  );
  const cfg = defaultConfigForFormat("T20");
  const insights = buildTacticalInsights({
    format: "T20",
    period: "2026–2026",
    battingConsistency: computeBattingConsistency(rows, "T20", cfg),
    bowlingConsistency: computeBowlingConsistency(rows, new Map(), "T20", cfg),
    teams: [],
    phases: computePhasePerformers(rows, [], "T20", 36),
  });
  const bc = insights.find((x) => x.id === "bat-consistency");
  assert.ok(bc.limitation.toLowerCase().includes("small sample"));
});

console.log(`\nALL ${passed} MODULE 06 UNIT TESTS PASSED.`);
