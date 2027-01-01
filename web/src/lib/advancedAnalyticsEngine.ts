export type AdvFormat = "T20" | "ODI" | "TEST";
export type AdvPhase = "powerplay" | "middle" | "death";

export interface RawPlayerInning {
  id: string;
  match_id: string;
  league: string;
  match_type: string;
  match_date: string | null;
  venue: string | null;
  inning_number: number;
  player: string;
  team: string;
  opponent: string;
  bat_runs: number;
  bat_balls: number;
  fours: number;
  sixes: number;
  bat_dots: number;
  dismissal_kind: string | null;
  pp_runs: number;
  pp_balls: number;
  mid_runs: number;
  mid_balls: number;
  death_runs: number;
  death_balls: number;
  bowl_balls: number;
  bowl_maidens: number;
  bowl_runs: number;
  bowl_wickets: number;
  bowl_dots: number;
  bowl_wides: number;
  bowl_noballs: number;
}

export interface RawPhaseBucket {
  runs?: number;
  balls?: number;
  wickets?: number;
  dots?: number;
  fours?: number;
  sixes?: number;
  run_rate?: number;
}

export interface RawMatchPhaseEntry {
  inning?: number;
  team?: string;
  phases?: {
    powerplay?: RawPhaseBucket;
    middle?: RawPhaseBucket;
    death?: RawPhaseBucket;
  };
}

export interface RawMatchSummaryEntry {
  inning?: number;
  team?: string;
  runs?: number;
  wickets?: number;
  overs?: number;
  extras?: number;
  run_rate?: number;
}

export interface RawAdvMatch {
  match_id: string;
  match_type: string;
  match_date: string | null;
  season: string | null;
  venue: string | null;
  team_1: string | null;
  team_2: string | null;
  toss_winner: string | null;
  toss_decision: string | null;
  winner: string | null;
  result_text: string | null;
  overs_limit: number | null;
  innings_summary: RawMatchSummaryEntry[] | null;
  phase_pacing: RawMatchPhaseEntry[] | null;
}

export interface RawBowlerOver {
  id: string;
  bowler: string;
  format: string;
  over_number: number;
  balls: number;
  runs: number;
  wickets: number;
  dots: number;
  spells: number;
}

export type VolatilityLabel =
  | "Consistent"
  | "High-Impact Volatile"
  | "Volatile"
  | "Steady";

export type TrendLabel = "Improving" | "Declining" | "Stable" | "Insufficient";

export interface ConsistencyConfig {
  minBatInnings: number;
  minBatBalls: number;
  minBowlInnings: number;
  minOversBowled: number;
  batThreshold: number;
}

export interface BattingConsistencyRow {
  player: string;
  team: string;
  innings: number;
  dismissals: number;
  totalRuns: number;
  totalBalls: number;
  average: number | null;
  meanRuns: number;
  medianRuns: number;
  stdDevRuns: number;
  cvRuns: number | null;
  strikeRate: number | null;
  srStdDev: number | null;
  srCv: number | null;
  boundaryPct: number | null;
  dotPct: number | null;
  pctAboveThreshold: number;
  pct30Plus: number;
  pct50Plus: number;
  duckPct: number;
  consistencyIndex: number;
  volatilityLabel: VolatilityLabel;
  trendLabel: TrendLabel;
  trendDelta: number | null;
  recentRuns: number[];
  components: {
    reliability: number;
    cvStability: number;
    duckAvoidance: number;
    srStability: number;
  };
  lowSample: boolean;
}

export interface BowlingConsistencyRow {
  player: string;
  team: string;
  bowlStyle: "pace" | "spin" | "unknown";
  innings: number;
  totalOvers: number;
  totalBalls: number;
  totalRuns: number;
  totalWickets: number;
  economy: number | null;
  bowlingAvg: number | null;
  bowlingSr: number | null;
  avgWktsPerInn: number;
  stdDevRuns: number;
  econStdDev: number | null;
  econCv: number | null;
  pctOnePlusWkt: number;
  pctTwoPlusWkt: number;
  dotPct: number | null;
  consistencyIndex: number;
  volatilityLabel: VolatilityLabel;
  trendLabel: TrendLabel;
  trendDelta: number | null;
  recentEcon: number[];
  components: {
    econStability: number;
    wicketFreq: number;
    dotControl: number;
    runsStability: number;
  };
  lowSample: boolean;
}

export interface PhasePerformerRow {
  player: string;
  team: string;
  balls: number;
  runs: number;
  strikeRate: number;
  boundaryPct: number | null;
  role: "batter" | "bowler";
  economy?: number | null;
  wickets?: number;
  dotPct?: number | null;
}

export interface OppositionSplitRow {
  opponent: string;
  batInnings: number;
  batRuns: number;
  batBalls: number;
  batDismissals: number;
  batAvg: number | null;
  batSr: number | null;
  dismissalRatePct: number | null;
  boundaryPct: number | null;
  bowlInnings: number;
  bowlOvers: number;
  bowlBalls: number;
  bowlRuns: number;
  bowlWickets: number;
  bowlEcon: number | null;
  bowlAvg: number | null;
  bowlSr: number | null;
  bowlDotPct: number | null;
  lowSampleBat: boolean;
  lowSampleBowl: boolean;
}

export interface TeamPhaseMetrics {
  innings: number;
  runs: number;
  balls: number;
  wickets: number;
  dots: number;
  fours: number;
  sixes: number;
  rpo: number | null;
  dotPct: number | null;
  boundaryPct: number | null;
  wktsPerInn: number | null;
}

export interface TeamTacticalRow {
  team: string;
  matches: number;
  decidedMatches: number;
  tiesOrNoResult: number;
  wins: number;
  losses: number;
  winPct: number | null;
  batFirst: {
    matches: number;
    wins: number;
    winPct: number | null;
    avgScore: number | null;
  };
  chasing: {
    matches: number;
    wins: number;
    winPct: number | null;
    avgScore: number | null;
  };
  battingPhases: Record<AdvPhase, TeamPhaseMetrics>;
  bowlingPhases: Record<AdvPhase, TeamPhaseMetrics>;
  shortenedMatches: number;
  lowSample: boolean;
}

export interface PlayerContributionRow {
  player: string;
  team: string;
  hasBatting: boolean;
  hasBowling: boolean;
  batInnings: number;
  batRuns: number;
  batBalls: number;
  batSr: number | null;
  batAvg: number | null;
  teamRunSharePct: number | null;
  boundaryRunSharePct: number | null;
  teamRelativeSr: number | null;
  batImpactScore: number | null;
  ppSharePct: number | null;
  midSharePct: number | null;
  deathSharePct: number | null;
  bowlInnings: number;
  bowlOvers: number;
  bowlBalls: number;
  bowlWickets: number;
  bowlRuns: number;
  bowlEcon: number | null;
  teamWicketSharePct: number | null;
  teamRelativeEcon: number | null;
  bowlDotPct: number | null;
  bowlImpactScore: number | null;
  combinedScore: number | null;
  lowSample: boolean;
}

export interface TacticalInsight {
  id: string;
  category: "batting" | "bowling" | "team";
  headline: string;
  evidence: string;
  sample: string;
  scope: string;
  explanation: string;
  limitation: string;
  href: string;
}

export function defaultConfigForFormat(format: AdvFormat): ConsistencyConfig {
  if (format === "TEST") {
    return {
      minBatInnings: 6,
      minBatBalls: 120,
      minBowlInnings: 5,
      minOversBowled: 30,
      batThreshold: 30,
    };
  }
  if (format === "ODI") {
    return {
      minBatInnings: 5,
      minBatBalls: 90,
      minBowlInnings: 5,
      minOversBowled: 18,
      batThreshold: 30,
    };
  }
  return {
    minBatInnings: 5,
    minBatBalls: 60,
    minBowlInnings: 5,
    minOversBowled: 10,
    batThreshold: 20,
  };
}

export function isDismissed(kind: string | null | undefined): boolean {
  const k = (kind || "").trim().toLowerCase();
  return Boolean(k && k !== "not out" && k !== "retired hurt" && k !== "retired not out");
}

export function isRegularInning(r: Pick<RawPlayerInning, "match_type" | "inning_number">): boolean {
  const fmt = (r.match_type || "").toUpperCase();
  const inn = Number(r.inning_number || 0);
  if (fmt === "TEST") return inn >= 1 && inn <= 4;
  return inn >= 1 && inn <= 2;
}

export function isTrueBattingInning(r: RawPlayerInning): boolean {
  return isRegularInning(r) && (Number(r.bat_balls || 0) > 0 || isDismissed(r.dismissal_kind));
}

export function isShortenedMatch(m: RawAdvMatch): boolean {
  const fmt = (m.match_type || "").toUpperCase();
  if (fmt === "TEST") return false;
  const stdOvers = fmt === "ODI" ? 50 : 20;
  return Number.isFinite(Number(m.overs_limit)) && Number(m.overs_limit) > 0 && Number(m.overs_limit) < stdOvers;
}

function clamp(v: number, lo = 0, hi = 100): number {
  return Math.max(lo, Math.min(hi, v));
}

function round1(v: number): number {
  return Number(v.toFixed(1));
}

function round2(v: number): number {
  return Number(v.toFixed(2));
}

function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((s, x) => s + x, 0) / arr.length;
}

function median(arr: number[]): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function sampleStdDev(arr: number[]): number {
  if (arr.length < 2) return 0;
  const mu = mean(arr);
  const sq = arr.reduce((s, x) => s + (x - mu) * (x - mu), 0);
  return Math.sqrt(sq / (arr.length - 1));
}

export function ballsToOvers(balls: number): number {
  const comp = Math.floor(balls / 6);
  const rem = balls % 6;
  return Number(`${comp}.${rem}`);
}

export function formatPhaseBounds(format: AdvFormat): Record<AdvPhase, { start: number; end: number }> {
  if (format === "ODI") {
    return {
      powerplay: { start: 1, end: 10 },
      middle: { start: 11, end: 40 },
      death: { start: 41, end: 50 },
    };
  }
  return {
    powerplay: { start: 1, end: 6 },
    middle: { start: 7, end: 15 },
    death: { start: 16, end: 20 },
  };
}

function emptyPhase(): TeamPhaseMetrics {
  return {
    innings: 0,
    runs: 0,
    balls: 0,
    wickets: 0,
    dots: 0,
    fours: 0,
    sixes: 0,
    rpo: null,
    dotPct: null,
    boundaryPct: null,
    wktsPerInn: null,
  };
}

function finalizePhase(p: TeamPhaseMetrics): TeamPhaseMetrics {
  return {
    ...p,
    rpo: p.balls > 0 ? round2((p.runs * 6) / p.balls) : null,
    dotPct: p.balls > 0 ? round1((p.dots / p.balls) * 100) : null,
    boundaryPct: p.balls > 0 ? round1(((p.fours + p.sixes) / p.balls) * 100) : null,
    wktsPerInn: p.innings > 0 ? round2(p.wickets / p.innings) : null,
  };
}

function primaryTeam(teams: Map<string, number>): string {
  let best = "";
  let max = -1;
  for (const [t, c] of teams.entries()) {
    if (c > max) {
      max = c;
      best = t;
    }
  }
  return best || "Unknown";
}

function sortByDateDesc(rows: RawPlayerInning[]): RawPlayerInning[] {
  return [...rows].sort((a, b) => {
    const dCmp = (b.match_date || "").localeCompare(a.match_date || "");
    if (dCmp !== 0) return dCmp;
    const mCmp = b.match_id.localeCompare(a.match_id);
    if (mCmp !== 0) return mCmp;
    return Number(b.inning_number || 0) - Number(a.inning_number || 0);
  });
}

export function computeBattingConsistency(
  inningsRows: RawPlayerInning[],
  format: AdvFormat,
  cfg: ConsistencyConfig
): BattingConsistencyRow[] {
  const byPlayer = new Map<string, RawPlayerInning[]>();
  for (const r of inningsRows) {
    if (!isTrueBattingInning(r)) continue;
    const arr = byPlayer.get(r.player) || [];
    arr.push(r);
    byPlayer.set(r.player, arr);
  }

  const highAvgBench = format === "TEST" ? 38 : format === "ODI" ? 35 : 26;
  const results: BattingConsistencyRow[] = [];

  for (const [player, rawList] of byPlayer.entries()) {
    const list = sortByDateDesc(rawList);
    const totalBalls = list.reduce((s, r) => s + Number(r.bat_balls || 0), 0);
    if (list.length < cfg.minBatInnings || totalBalls < cfg.minBatBalls) continue;

    const runsArr = list.map((r) => Number(r.bat_runs || 0));
    const totalRuns = runsArr.reduce((s, x) => s + x, 0);
    const dismissals = list.filter((r) => isDismissed(r.dismissal_kind)).length;
    const fours = list.reduce((s, r) => s + Number(r.fours || 0), 0);
    const sixes = list.reduce((s, r) => s + Number(r.sixes || 0), 0);
    const dots = list.reduce((s, r) => s + Number(r.bat_dots || 0), 0);
    const ducks = list.filter((r) => Number(r.bat_runs || 0) === 0 && isDismissed(r.dismissal_kind)).length;

    const mu = mean(runsArr);
    const med = median(runsArr);
    const sd = sampleStdDev(runsArr);
    const cv = mu > 0 ? sd / mu : null;

    const eligibleSr = list
      .filter((r) => Number(r.bat_balls || 0) >= 6)
      .map((r) => (Number(r.bat_runs || 0) / Number(r.bat_balls || 1)) * 100);
    const srMu = eligibleSr.length >= 2 ? mean(eligibleSr) : null;
    const srSd = eligibleSr.length >= 2 ? sampleStdDev(eligibleSr) : null;
    const srCv = srMu && srMu > 0 && srSd !== null ? srSd / srMu : null;

    const pctAbove = (runsArr.filter((x) => x >= cfg.batThreshold).length / list.length) * 100;
    const pct30 = (runsArr.filter((x) => x >= 30).length / list.length) * 100;
    const pct50 = (runsArr.filter((x) => x >= 50).length / list.length) * 100;
    const duckPct = (ducks / list.length) * 100;

    // Documented 0–100 Consistency Index (separate from overall quality!)
    const reliability = clamp(pctAbove);
    const cvStability = cv !== null ? clamp(100 * (1 - Math.min(cv, 1.8) / 1.8)) : 0;
    const duckAvoidance = clamp(100 * (1 - duckPct / 50));
    const srStability =
      srCv !== null
        ? clamp(100 * (1 - Math.min(srCv, 1.0) / 1.0))
        : srMu === 0 && eligibleSr.length >= 2
        ? 0
        : 50;
    const index =
      0.35 * reliability +
      0.3 * cvStability +
      0.2 * duckAvoidance +
      0.15 * srStability;

    const effCv = cv ?? 1.8;
    let volatilityLabel: VolatilityLabel = "Steady";
    if (index >= 68 && effCv <= 0.78) volatilityLabel = "Consistent";
    else if (mu >= highAvgBench && effCv > 0.78) volatilityLabel = "High-Impact Volatile";
    else if (effCv > 0.95) volatilityLabel = "Volatile";

    // Trend: newest 3 innings vs earlier innings
    let trendLabel: TrendLabel = "Insufficient";
    let trendDelta: number | null = null;
    if (list.length >= 6) {
      const rec = mean(runsArr.slice(0, 3));
      const prior = mean(runsArr.slice(3));
      trendDelta = round1(rec - prior);
      const tol = format === "TEST" ? 8 : 5;
      trendLabel = trendDelta > tol ? "Improving" : trendDelta < -tol ? "Declining" : "Stable";
    }

    const teamCounts = new Map<string, number>();
    for (const r of list) teamCounts.set(r.team, (teamCounts.get(r.team) || 0) + 1);

    results.push({
      player,
      team: primaryTeam(teamCounts),
      innings: list.length,
      dismissals,
      totalRuns,
      totalBalls,
      average: dismissals > 0 ? round2(totalRuns / dismissals) : null,
      meanRuns: round1(mu),
      medianRuns: round1(med),
      stdDevRuns: round1(sd),
      cvRuns: cv !== null ? round2(cv) : null,
      strikeRate: totalBalls > 0 ? round1((totalRuns / totalBalls) * 100) : null,
      srStdDev: srSd !== null ? round1(srSd) : null,
      srCv: srCv !== null ? round2(srCv) : null,
      boundaryPct: totalBalls > 0 ? round1(((fours + sixes) / totalBalls) * 100) : null,
      dotPct: totalBalls > 0 ? round1((dots / totalBalls) * 100) : null,
      pctAboveThreshold: round1(pctAbove),
      pct30Plus: round1(pct30),
      pct50Plus: round1(pct50),
      duckPct: round1(duckPct),
      consistencyIndex: round1(index),
      volatilityLabel,
      trendLabel,
      trendDelta,
      recentRuns: runsArr.slice(0, 6),
      components: {
        reliability: round1(reliability),
        cvStability: round1(cvStability),
        duckAvoidance: round1(duckAvoidance),
        srStability: round1(srStability),
      },
      lowSample: list.length < Math.max(8, cfg.minBatInnings + 2),
    });
  }

  return results.sort((a, b) => b.consistencyIndex - a.consistencyIndex || b.innings - a.innings);
}

export function computeBowlingConsistency(
  inningsRows: RawPlayerInning[],
  styleMap: Map<string, "pace" | "spin">,
  format: AdvFormat,
  cfg: ConsistencyConfig
): BowlingConsistencyRow[] {
  const byBowler = new Map<string, RawPlayerInning[]>();
  for (const r of inningsRows) {
    if (!isRegularInning(r) || Number(r.bowl_balls || 0) <= 0) continue;
    const arr = byBowler.get(r.player) || [];
    arr.push(r);
    byBowler.set(r.player, arr);
  }

  const dotBench = format === "TEST" ? 75 : format === "ODI" ? 55 : 40;
  const minBallsReq = cfg.minOversBowled * 6;
  const results: BowlingConsistencyRow[] = [];

  for (const [player, rawList] of byBowler.entries()) {
    const list = sortByDateDesc(rawList);
    const totalBalls = list.reduce((s, r) => s + Number(r.bowl_balls || 0), 0);
    if (list.length < cfg.minBowlInnings || totalBalls < minBallsReq) continue;

    const totalRuns = list.reduce((s, r) => s + Number(r.bowl_runs || 0), 0);
    const totalWickets = list.reduce((s, r) => s + Number(r.bowl_wickets || 0), 0);
    const totalDots = list.reduce((s, r) => s + Number(r.bowl_dots || 0), 0);
    const dotPct = totalBalls > 0 ? (totalDots / totalBalls) * 100 : null;

    // Use >=6-ball spells for economy stability so 1-ball cameos don't skew SD/CV
    const eligibleSpells = list.filter((r) => Number(r.bowl_balls || 0) >= 6);
    const econArr = eligibleSpells.map((r) => (Number(r.bowl_runs || 0) * 6) / Number(r.bowl_balls || 1));
    const runsArr = list.map((r) => Number(r.bowl_runs || 0));
    const wktsArr = list.map((r) => Number(r.bowl_wickets || 0));

    const econMu = econArr.length >= 2 ? mean(econArr) : null;
    const econSd = econArr.length >= 2 ? sampleStdDev(econArr) : null;
    const econCv = econMu && econMu > 0 && econSd !== null ? econSd / econMu : null;
    const runsMu = mean(runsArr);
    const runsSd = sampleStdDev(runsArr);
    const runsCv = runsMu > 0 ? runsSd / runsMu : null;

    const pct1 = (wktsArr.filter((w) => w >= 1).length / list.length) * 100;
    const pct2 = (wktsArr.filter((w) => w >= 2).length / list.length) * 100;
    const avgWkts = totalWickets / list.length;

    const econStability = econCv !== null ? clamp(100 * (1 - Math.min(econCv, 0.8) / 0.8)) : 50;
    const wicketFreq = clamp(pct1);
    const dotControl = dotPct !== null ? clamp((dotPct / dotBench) * 100) : 0;
    const runsStability = runsCv !== null ? clamp(100 * (1 - Math.min(runsCv, 0.9) / 0.9)) : 50;
    const index =
      0.35 * econStability +
      0.3 * wicketFreq +
      0.2 * dotControl +
      0.15 * runsStability;

    const effEconCv = econCv ?? 0.5;
    let volatilityLabel: VolatilityLabel = "Steady";
    if (index >= 68 && effEconCv <= 0.34) volatilityLabel = "Consistent";
    else if (avgWkts >= 1.5 && effEconCv > 0.34) volatilityLabel = "High-Impact Volatile";
    else if (effEconCv > 0.44) volatilityLabel = "Volatile";

    let trendLabel: TrendLabel = "Insufficient";
    let trendDelta: number | null = null;
    if (eligibleSpells.length >= 6) {
      const rec = mean(econArr.slice(0, 3));
      const prior = mean(econArr.slice(3));
      trendDelta = round2(rec - prior); // negative econ delta = improving!
      const tol = format === "TEST" ? 0.45 : 0.6;
      trendLabel = trendDelta < -tol ? "Improving" : trendDelta > tol ? "Declining" : "Stable";
    }

    const teamCounts = new Map<string, number>();
    for (const r of list) teamCounts.set(r.team, (teamCounts.get(r.team) || 0) + 1);

    results.push({
      player,
      team: primaryTeam(teamCounts),
      bowlStyle: styleMap.get(player) || "unknown",
      innings: list.length,
      totalOvers: ballsToOvers(totalBalls),
      totalBalls,
      totalRuns,
      totalWickets,
      economy: totalBalls > 0 ? round2((totalRuns * 6) / totalBalls) : null,
      bowlingAvg: totalWickets > 0 ? round2(totalRuns / totalWickets) : null,
      bowlingSr: totalWickets > 0 ? round1(totalBalls / totalWickets) : null,
      avgWktsPerInn: round2(avgWkts),
      stdDevRuns: round1(runsSd),
      econStdDev: econSd !== null ? round2(econSd) : null,
      econCv: econCv !== null ? round2(econCv) : null,
      pctOnePlusWkt: round1(pct1),
      pctTwoPlusWkt: round1(pct2),
      dotPct: dotPct !== null ? round1(dotPct) : null,
      consistencyIndex: round1(index),
      volatilityLabel,
      trendLabel,
      trendDelta,
      recentEcon: econArr.slice(0, 6).map((x) => round2(x)),
      components: {
        econStability: round1(econStability),
        wicketFreq: round1(wicketFreq),
        dotControl: round1(dotControl),
        runsStability: round1(runsStability),
      },
      lowSample: list.length < Math.max(8, cfg.minBowlInnings + 2),
    });
  }

  return results.sort((a, b) => b.consistencyIndex - a.consistencyIndex || b.totalBalls - a.totalBalls);
}

export function computePhasePerformers(
  inningsRows: RawPlayerInning[],
  bowlerOvers: RawBowlerOver[],
  format: AdvFormat,
  minBalls = 36
): {
  powerplayBatters: PhasePerformerRow[];
  middleBatters: PhasePerformerRow[];
  deathBatters: PhasePerformerRow[];
  deathBowlers: PhasePerformerRow[];
} {
  const agg = new Map<
    string,
    { team: Map<string, number>; ppR: number; ppB: number; midR: number; midB: number; dR: number; dB: number }
  >();
  for (const r of inningsRows) {
    if (!isRegularInning(r)) continue;
    let cur = agg.get(r.player);
    if (!cur) {
      cur = { team: new Map(), ppR: 0, ppB: 0, midR: 0, midB: 0, dR: 0, dB: 0 };
      agg.set(r.player, cur);
    }
    cur.team.set(r.team, (cur.team.get(r.team) || 0) + 1);
    cur.ppR += Number(r.pp_runs || 0);
    cur.ppB += Number(r.pp_balls || 0);
    cur.midR += Number(r.mid_runs || 0);
    cur.midB += Number(r.mid_balls || 0);
    cur.dR += Number(r.death_runs || 0);
    cur.dB += Number(r.death_balls || 0);
  }

  const pickBat = (phase: AdvPhase): PhasePerformerRow[] => {
    const out: PhasePerformerRow[] = [];
    for (const [player, a] of agg.entries()) {
      const b = phase === "powerplay" ? a.ppB : phase === "middle" ? a.midB : a.dB;
      const r = phase === "powerplay" ? a.ppR : phase === "middle" ? a.midR : a.dR;
      if (b < minBalls) continue;
      out.push({
        player,
        team: primaryTeam(a.team),
        balls: b,
        runs: r,
        strikeRate: round1((r / b) * 100),
        boundaryPct: null,
        role: "batter",
      });
    }
    return out.sort((a, b) => b.strikeRate - a.strikeRate || b.runs - a.runs).slice(0, 8);
  };

  // Death-over bowlers strictly from aggregated cricsheet_bowler_overs (no fake per-inning splits!)
  const deathBowlers: PhasePerformerRow[] = [];
  if (format !== "TEST") {
    const bounds = formatPhaseBounds(format);
    const bAgg = new Map<string, { b: number; r: number; w: number; d: number }>();
    for (const o of bowlerOvers) {
      if ((o.format || "").toUpperCase() !== format) continue;
      if (Number(o.over_number) < bounds.death.start) continue;
      const cur = bAgg.get(o.bowler) || { b: 0, r: 0, w: 0, d: 0 };
      cur.b += Number(o.balls || 0);
      cur.r += Number(o.runs || 0);
      cur.w += Number(o.wickets || 0);
      cur.d += Number(o.dots || 0);
      bAgg.set(o.bowler, cur);
    }
    for (const [bowler, x] of bAgg.entries()) {
      if (x.b < minBalls) continue;
      deathBowlers.push({
        player: bowler,
        team: "—",
        balls: x.b,
        runs: x.r,
        strikeRate: x.w > 0 ? round1(x.b / x.w) : 0,
        boundaryPct: null,
        role: "bowler",
        economy: round2((x.r * 6) / x.b),
        wickets: x.w,
        dotPct: round1((x.d / x.b) * 100),
      });
    }
    deathBowlers.sort((a, b) => (a.economy ?? 99) - (b.economy ?? 99) || (b.wickets ?? 0) - (a.wickets ?? 0));
  }

  return {
    powerplayBatters: format === "TEST" ? [] : pickBat("powerplay"),
    middleBatters: format === "TEST" ? [] : pickBat("middle"),
    deathBatters: format === "TEST" ? [] : pickBat("death"),
    deathBowlers: deathBowlers.slice(0, 8),
  };
}

export function computeOppositionSplits(
  inningsRows: RawPlayerInning[],
  player: string
): OppositionSplitRow[] {
  const byOpp = new Map<string, RawPlayerInning[]>();
  for (const r of inningsRows) {
    if (!isRegularInning(r) || r.player !== player || !r.opponent || r.opponent === r.team) continue;
    const arr = byOpp.get(r.opponent) || [];
    arr.push(r);
    byOpp.set(r.opponent, arr);
  }

  const out: OppositionSplitRow[] = [];
  for (const [opponent, rows] of byOpp.entries()) {
    const batRows = rows.filter(isTrueBattingInning);
    const bowlRows = rows.filter((r) => Number(r.bowl_balls || 0) > 0);

    const batRuns = batRows.reduce((s, r) => s + Number(r.bat_runs || 0), 0);
    const batBalls = batRows.reduce((s, r) => s + Number(r.bat_balls || 0), 0);
    const batOuts = batRows.filter((r) => isDismissed(r.dismissal_kind)).length;
    const fours = batRows.reduce((s, r) => s + Number(r.fours || 0), 0);
    const sixes = batRows.reduce((s, r) => s + Number(r.sixes || 0), 0);

    const bowlBalls = bowlRows.reduce((s, r) => s + Number(r.bowl_balls || 0), 0);
    const bowlRuns = bowlRows.reduce((s, r) => s + Number(r.bowl_runs || 0), 0);
    const bowlWkts = bowlRows.reduce((s, r) => s + Number(r.bowl_wickets || 0), 0);
    const bowlDots = bowlRows.reduce((s, r) => s + Number(r.bowl_dots || 0), 0);

    out.push({
      opponent,
      batInnings: batRows.length,
      batRuns,
      batBalls,
      batDismissals: batOuts,
      batAvg: batOuts > 0 ? round2(batRuns / batOuts) : null,
      batSr: batBalls > 0 ? round1((batRuns / batBalls) * 100) : null,
      dismissalRatePct: batRows.length > 0 ? round1((batOuts / batRows.length) * 100) : null,
      boundaryPct: batBalls > 0 ? round1(((fours + sixes) / batBalls) * 100) : null,
      bowlInnings: bowlRows.length,
      bowlOvers: ballsToOvers(bowlBalls),
      bowlBalls,
      bowlRuns,
      bowlWickets: bowlWkts,
      bowlEcon: bowlBalls > 0 ? round2((bowlRuns * 6) / bowlBalls) : null,
      bowlAvg: bowlWkts > 0 ? round2(bowlRuns / bowlWkts) : null,
      bowlSr: bowlWkts > 0 ? round1(bowlBalls / bowlWkts) : null,
      bowlDotPct: bowlBalls > 0 ? round1((bowlDots / bowlBalls) * 100) : null,
      lowSampleBat: batRows.length < 3 || batBalls < 30,
      lowSampleBowl: bowlRows.length < 3 || bowlBalls < 30,
    });
  }

  return out.sort((a, b) => b.batRuns + b.bowlWickets * 20 - (a.batRuns + a.bowlWickets * 20));
}

export function computeTeamTactical(
  matches: RawAdvMatch[],
  minMatches = 3
): TeamTacticalRow[] {
  interface TeamAcc {
    matches: number;
    decided: number;
    wins: number;
    shortened: number;
    bfM: number;
    bfW: number;
    bfRuns: number;
    bfInns: number;
    chM: number;
    chW: number;
    chRuns: number;
    chInns: number;
    batPh: Record<AdvPhase, TeamPhaseMetrics>;
    bowlPh: Record<AdvPhase, TeamPhaseMetrics>;
  }
  const makeAcc = (): TeamAcc => ({
    matches: 0,
    decided: 0,
    wins: 0,
    shortened: 0,
    bfM: 0,
    bfW: 0,
    bfRuns: 0,
    bfInns: 0,
    chM: 0,
    chW: 0,
    chRuns: 0,
    chInns: 0,
    batPh: { powerplay: emptyPhase(), middle: emptyPhase(), death: emptyPhase() },
    bowlPh: { powerplay: emptyPhase(), middle: emptyPhase(), death: emptyPhase() },
  });

  const accMap = new Map<string, TeamAcc>();
  const get = (t: string) => {
    let cur = accMap.get(t);
    if (!cur) {
      cur = makeAcc();
      accMap.set(t, cur);
    }
    return cur;
  };

  for (const m of matches) {
    const t1 = m.team_1;
    const t2 = m.team_2;
    if (!t1 || !t2) continue;
    const a1 = get(t1);
    const a2 = get(t2);
    a1.matches += 1;
    a2.matches += 1;
    const shortened = isShortenedMatch(m);
    if (shortened) {
      a1.shortened += 1;
      a2.shortened += 1;
    }

    const inns = Array.isArray(m.innings_summary) ? m.innings_summary : [];
    const batFirst =
      inns[0]?.team ||
      (m.toss_decision?.toLowerCase() === "bat"
        ? m.toss_winner
        : m.toss_winner === t1
        ? t2
        : t1);
    const chaser = batFirst === t1 ? t2 : batFirst === t2 ? t1 : null;

    if (m.winner) {
      a1.decided += 1;
      a2.decided += 1;
      if (m.winner === t1) a1.wins += 1;
      if (m.winner === t2) a2.wins += 1;
      if (batFirst) {
        const bfAcc = get(batFirst);
        bfAcc.bfM += 1;
        if (m.winner === batFirst) bfAcc.bfW += 1;
      }
      if (chaser) {
        const chAcc = get(chaser);
        chAcc.chM += 1;
        if (m.winner === chaser) chAcc.chW += 1;
      }
    }

    // Track batting-first & chasing innings scores (skip super overs >=5 for Test / >=3 for LOI)
    const fmt = (m.match_type || "").toUpperCase();
    for (const s of inns) {
      const innNo = Number(s.inning || 0);
      if ((fmt !== "TEST" && innNo > 2) || (fmt === "TEST" && innNo > 4)) continue;
      if (!s.team || !Number.isFinite(Number(s.runs))) continue;
      if (fmt !== "TEST" && !shortened) {
        if (innNo === 1) {
          const acc = get(s.team);
          acc.bfRuns += Number(s.runs || 0);
          acc.bfInns += 1;
        } else if (innNo === 2) {
          const acc = get(s.team);
          acc.chRuns += Number(s.runs || 0);
          acc.chInns += 1;
        }
      } else if (fmt === "TEST") {
        if (s.team === batFirst) {
          const acc = get(s.team);
          acc.bfRuns += Number(s.runs || 0);
          acc.bfInns += 1;
        } else {
          const acc = get(s.team);
          acc.chRuns += Number(s.runs || 0);
          acc.chInns += 1;
        }
      }
    }

    // Exact phase-wise batting & bowling (opponent batting phase = team bowling phase!)
    const phases = Array.isArray(m.phase_pacing) ? m.phase_pacing : [];
    for (const p of phases) {
      const innNo = Number(p.inning || 0);
      if (fmt !== "TEST" && innNo > 2) continue;
      if (!p.team || !p.phases) continue;
      const batTeam = p.team;
      const bowlTeam = batTeam === t1 ? t2 : batTeam === t2 ? t1 : null;
      const batAcc = get(batTeam);
      const bowlAcc = bowlTeam ? get(bowlTeam) : null;

      for (const phKey of ["powerplay", "middle", "death"] as const) {
        const b = p.phases[phKey];
        if (!b || Number(b.balls || 0) <= 0) continue;
        const bp = batAcc.batPh[phKey];
        bp.innings += 1;
        bp.runs += Number(b.runs || 0);
        bp.balls += Number(b.balls || 0);
        bp.wickets += Number(b.wickets || 0);
        bp.dots += Number(b.dots || 0);
        bp.fours += Number(b.fours || 0);
        bp.sixes += Number(b.sixes || 0);

        if (bowlAcc) {
          const bwp = bowlAcc.bowlPh[phKey];
          bwp.innings += 1;
          bwp.runs += Number(b.runs || 0);
          bwp.balls += Number(b.balls || 0);
          bwp.wickets += Number(b.wickets || 0);
          bwp.dots += Number(b.dots || 0);
          bwp.fours += Number(b.fours || 0);
          bwp.sixes += Number(b.sixes || 0);
        }
      }
    }
  }

  const out: TeamTacticalRow[] = [];
  for (const [team, a] of accMap.entries()) {
    if (a.matches < minMatches) continue;
    out.push({
      team,
      matches: a.matches,
      decidedMatches: a.decided,
      tiesOrNoResult: a.matches - a.decided,
      wins: a.wins,
      losses: a.decided - a.wins,
      winPct: a.decided > 0 ? round1((a.wins / a.decided) * 100) : null,
      batFirst: {
        matches: a.bfM,
        wins: a.bfW,
        winPct: a.bfM > 0 ? round1((a.bfW / a.bfM) * 100) : null,
        avgScore: a.bfInns > 0 ? round1(a.bfRuns / a.bfInns) : null,
      },
      chasing: {
        matches: a.chM,
        wins: a.chW,
        winPct: a.chM > 0 ? round1((a.chW / a.chM) * 100) : null,
        avgScore: a.chInns > 0 ? round1(a.chRuns / a.chInns) : null,
      },
      battingPhases: {
        powerplay: finalizePhase(a.batPh.powerplay),
        middle: finalizePhase(a.batPh.middle),
        death: finalizePhase(a.batPh.death),
      },
      bowlingPhases: {
        powerplay: finalizePhase(a.bowlPh.powerplay),
        middle: finalizePhase(a.bowlPh.middle),
        death: finalizePhase(a.bowlPh.death),
      },
      shortenedMatches: a.shortened,
      lowSample: a.matches < 6,
    });
  }

  return out.sort((a, b) => b.matches - a.matches || (b.winPct ?? 0) - (a.winPct ?? 0));
}

export function computePlayerContributions(
  inningsRows: RawPlayerInning[],
  format: AdvFormat,
  cfg: ConsistencyConfig
): PlayerContributionRow[] {
  // Team-inning totals so we measure true share of team runs/wickets & teammate-relative SR/Econ
  const teamInnAgg = new Map<
    string,
    { batRuns: number; batBalls: number; bowlWkts: number; bowlRuns: number; bowlBalls: number }
  >();
  for (const r of inningsRows) {
    if (!isRegularInning(r)) continue;
    const k = `${r.match_id}|${r.inning_number}|${r.team}`;
    const cur = teamInnAgg.get(k) || { batRuns: 0, batBalls: 0, bowlWkts: 0, bowlRuns: 0, bowlBalls: 0 };
    cur.batRuns += Number(r.bat_runs || 0);
    cur.batBalls += Number(r.bat_balls || 0);
    cur.bowlWkts += Number(r.bowl_wickets || 0);
    cur.bowlRuns += Number(r.bowl_runs || 0);
    cur.bowlBalls += Number(r.bowl_balls || 0);
    teamInnAgg.set(k, cur);
  }

  interface PAcc {
    team: Map<string, number>;
    batInn: number;
    batRuns: number;
    batBalls: number;
    batOuts: number;
    fours: number;
    sixes: number;
    ppR: number;
    midR: number;
    dR: number;
    teamBatRunsSum: number;
    otherBatRunsSum: number;
    otherBatBallsSum: number;
    bowlInn: number;
    bowlBalls: number;
    bowlRuns: number;
    bowlWkts: number;
    bowlDots: number;
    teamBowlWktsSum: number;
    otherBowlRunsSum: number;
    otherBowlBallsSum: number;
  }

  const byPlayer = new Map<string, PAcc>();
  for (const r of inningsRows) {
    if (!isRegularInning(r)) continue;
    let a = byPlayer.get(r.player);
    if (!a) {
      a = {
        team: new Map(),
        batInn: 0,
        batRuns: 0,
        batBalls: 0,
        batOuts: 0,
        fours: 0,
        sixes: 0,
        ppR: 0,
        midR: 0,
        dR: 0,
        teamBatRunsSum: 0,
        otherBatRunsSum: 0,
        otherBatBallsSum: 0,
        bowlInn: 0,
        bowlBalls: 0,
        bowlRuns: 0,
        bowlWkts: 0,
        bowlDots: 0,
        teamBowlWktsSum: 0,
        otherBowlRunsSum: 0,
        otherBowlBallsSum: 0,
      };
      byPlayer.set(r.player, a);
    }
    a.team.set(r.team, (a.team.get(r.team) || 0) + 1);
    const ti = teamInnAgg.get(`${r.match_id}|${r.inning_number}|${r.team}`);

    if (isTrueBattingInning(r)) {
      a.batInn += 1;
      a.batRuns += Number(r.bat_runs || 0);
      a.batBalls += Number(r.bat_balls || 0);
      if (isDismissed(r.dismissal_kind)) a.batOuts += 1;
      a.fours += Number(r.fours || 0);
      a.sixes += Number(r.sixes || 0);
      a.ppR += Number(r.pp_runs || 0);
      a.midR += Number(r.mid_runs || 0);
      a.dR += Number(r.death_runs || 0);
      if (ti) {
        a.teamBatRunsSum += ti.batRuns;
        a.otherBatRunsSum += Math.max(0, ti.batRuns - Number(r.bat_runs || 0));
        a.otherBatBallsSum += Math.max(0, ti.batBalls - Number(r.bat_balls || 0));
      }
    }

    if (Number(r.bowl_balls || 0) > 0) {
      a.bowlInn += 1;
      a.bowlBalls += Number(r.bowl_balls || 0);
      a.bowlRuns += Number(r.bowl_runs || 0);
      a.bowlWkts += Number(r.bowl_wickets || 0);
      a.bowlDots += Number(r.bowl_dots || 0);
      if (ti) {
        a.teamBowlWktsSum += ti.bowlWkts;
        a.otherBowlRunsSum += Math.max(0, ti.bowlRuns - Number(r.bowl_runs || 0));
        a.otherBowlBallsSum += Math.max(0, ti.bowlBalls - Number(r.bowl_balls || 0));
      }
    }
  }

  const avgBench = format === "TEST" ? 45 : format === "ODI" ? 45 : 32;
  const dotBench = format === "TEST" ? 75 : format === "ODI" ? 55 : 40;
  const out: PlayerContributionRow[] = [];

  for (const [player, a] of byPlayer.entries()) {
    const hasBatting = a.batInn >= cfg.minBatInnings && a.batBalls >= cfg.minBatBalls;
    const hasBowling = a.bowlInn >= cfg.minBowlInnings && a.bowlBalls >= cfg.minOversBowled * 6;
    if (!hasBatting && !hasBowling) continue;

    const batSr = a.batBalls > 0 ? (a.batRuns / a.batBalls) * 100 : null;
    const batAvg = a.batOuts > 0 ? a.batRuns / a.batOuts : null;
    const teamRunShare = a.teamBatRunsSum > 0 ? (a.batRuns / a.teamBatRunsSum) * 100 : null;
    const bndRunShare = a.batRuns > 0 ? ((a.fours * 4 + a.sixes * 6) / a.batRuns) * 100 : null;
    const otherSr = a.otherBatBallsSum > 0 ? (a.otherBatRunsSum / a.otherBatBallsSum) * 100 : null;
    const relSr = batSr !== null && otherSr !== null ? batSr - otherSr : null;

    const batImpact = hasBatting
      ? round1(
          0.45 * clamp(((teamRunShare ?? 0) / 28) * 100) +
            0.3 * clamp(50 + (relSr ?? 0) * 1.2) +
            0.25 * clamp(((batAvg ?? (a.batRuns / Math.max(1, a.batInn))) / avgBench) * 100)
        )
      : null;

    const bowlEcon = a.bowlBalls > 0 ? (a.bowlRuns * 6) / a.bowlBalls : null;
    const teamWktShare = a.teamBowlWktsSum > 0 ? (a.bowlWkts / a.teamBowlWktsSum) * 100 : null;
    const otherEcon = a.otherBowlBallsSum > 0 ? (a.otherBowlRunsSum * 6) / a.otherBowlBallsSum : null;
    const relEcon = bowlEcon !== null && otherEcon !== null ? otherEcon - bowlEcon : null;
    const bowlDotPct = a.bowlBalls > 0 ? (a.bowlDots / a.bowlBalls) * 100 : null;

    const bowlImpact = hasBowling
      ? round1(
          0.45 * clamp(((teamWktShare ?? 0) / 30) * 100) +
            0.35 * clamp(50 + (relEcon ?? 0) * 20) +
            0.2 * clamp(((bowlDotPct ?? 0) / dotBench) * 100)
        )
      : null;

    const combinedScore =
      hasBatting && hasBowling && batImpact !== null && bowlImpact !== null
        ? round1(0.5 * batImpact + 0.5 * bowlImpact)
        : null;

    out.push({
      player,
      team: primaryTeam(a.team),
      hasBatting,
      hasBowling,
      batInnings: a.batInn,
      batRuns: a.batRuns,
      batBalls: a.batBalls,
      batSr: batSr !== null ? round1(batSr) : null,
      batAvg: batAvg !== null ? round2(batAvg) : null,
      teamRunSharePct: teamRunShare !== null ? round1(teamRunShare) : null,
      boundaryRunSharePct: bndRunShare !== null ? round1(bndRunShare) : null,
      teamRelativeSr: relSr !== null ? round1(relSr) : null,
      batImpactScore: batImpact,
      ppSharePct: a.batRuns > 0 ? round1((a.ppR / a.batRuns) * 100) : null,
      midSharePct: a.batRuns > 0 ? round1((a.midR / a.batRuns) * 100) : null,
      deathSharePct: a.batRuns > 0 ? round1((a.dR / a.batRuns) * 100) : null,
      bowlInnings: a.bowlInn,
      bowlOvers: ballsToOvers(a.bowlBalls),
      bowlBalls: a.bowlBalls,
      bowlWickets: a.bowlWkts,
      bowlRuns: a.bowlRuns,
      bowlEcon: bowlEcon !== null ? round2(bowlEcon) : null,
      teamWicketSharePct: teamWktShare !== null ? round1(teamWktShare) : null,
      teamRelativeEcon: relEcon !== null ? round2(relEcon) : null,
      bowlDotPct: bowlDotPct !== null ? round1(bowlDotPct) : null,
      bowlImpactScore: bowlImpact,
      combinedScore,
      lowSample:
        (hasBatting && a.batInn < 8) || (hasBowling && a.bowlInn < 8),
    });
  }

  return out.sort(
    (a, b) =>
      (b.combinedScore ?? Math.max(b.batImpactScore ?? 0, b.bowlImpactScore ?? 0)) -
      (a.combinedScore ?? Math.max(a.batImpactScore ?? 0, a.bowlImpactScore ?? 0))
  );
}

export function buildTacticalInsights(params: {
  format: AdvFormat;
  period: string;
  battingConsistency: BattingConsistencyRow[];
  bowlingConsistency: BowlingConsistencyRow[];
  teams: TeamTacticalRow[];
  phases: ReturnType<typeof computePhasePerformers>;
}): TacticalInsight[] {
  const { format, period, battingConsistency, bowlingConsistency, teams, phases } = params;
  const insights: TacticalInsight[] = [];

  // Batting insights
  const topBatCons = battingConsistency[0];
  if (topBatCons) {
    insights.push({
      id: "bat-consistency",
      category: "batting",
      headline: `${topBatCons.player} leads ${format} batting consistency (${topBatCons.consistencyIndex}/100)`,
      evidence: `Mean ${topBatCons.meanRuns}, Median ${topBatCons.medianRuns}, CV ${topBatCons.cvRuns ?? "—"}, Duck rate ${topBatCons.duckPct}%, ${topBatCons.pctAboveThreshold}% above threshold`,
      sample: `${topBatCons.innings} inns (${topBatCons.totalBalls} balls)`,
      scope: `${format} · ${period}`,
      explanation: `Combines reliability above the run threshold, low run-to-run dispersion (CV), duck avoidance, and strike-rate stability.`,
      limitation: `${topBatCons.lowSample ? "Small sample warning — interpret cautiously. " : ""}Consistency measures repeatability, not overall batting quality or opposition strength.`,
      href: `/players?player=${encodeURIComponent(topBatCons.player)}&format=${format}`,
    });
  }

  if (format !== "TEST" && phases.middleBatters[0]) {
    const m = phases.middleBatters[0];
    insights.push({
      id: "bat-middle",
      category: "batting",
      headline: `${m.player} posts the highest middle-over strike rate in ${format} (${m.strikeRate})`,
      evidence: `${m.runs} runs off ${m.balls} middle-over balls`,
      sample: `${m.balls} balls`,
      scope: `${format} · ${period}`,
      explanation: `High scoring efficiency through the middle overs keeps innings momentum moving without solely relying on death-over acceleration.`,
      limitation: `Phase totals aggregate all indexed matches and do not isolate pitch conditions or matchups.`,
      href: `/players?player=${encodeURIComponent(m.player)}&format=${format}`,
    });
  }

  if (format !== "TEST" && phases.deathBatters[0]) {
    const d = phases.deathBatters[0];
    insights.push({
      id: "bat-death",
      category: "batting",
      headline: `${d.player} accelerates fastest in ${format} death overs (SR ${d.strikeRate})`,
      evidence: `${d.runs} runs off ${d.balls} death-over balls`,
      sample: `${d.balls} balls`,
      scope: `${format} · ${period}`,
      explanation: `Measures finishing tempo during closing overs compared against eligible peers above the minimum ball threshold.`,
      limitation: `Small closing-over cameos can inflate strike rate despite minimum ball thresholds.`,
      href: `/players?player=${encodeURIComponent(d.player)}&format=${format}`,
    });
  }

  const highDot = [...battingConsistency]
    .filter((b) => b.dotPct !== null && b.innings >= 6)
    .sort((a, b) => (b.dotPct ?? 0) - (a.dotPct ?? 0))[0];
  if (highDot) {
    insights.push({
      id: "bat-dot-pressure",
      category: "batting",
      headline: `${highDot.player} faces the highest dot-ball share (${highDot.dotPct}%)`,
      evidence: `SR ${highDot.strikeRate ?? "—"}, Avg ${highDot.average ?? "—"}, ${highDot.totalRuns}r/${highDot.totalBalls}b`,
      sample: `${highDot.innings} inns`,
      scope: `${format} · ${period}`,
      explanation: `Elevated dot-ball percentages can create scoreboard pressure unless offset by high boundary frequency.`,
      limitation: `Dot-ball rates depend heavily on batting position, match situation, and bowling quality.`,
      href: `/players?player=${encodeURIComponent(highDot.player)}&format=${format}`,
    });
  }

  // Bowling insights
  const topBowlCons = bowlingConsistency[0];
  if (topBowlCons) {
    insights.push({
      id: "bowl-consistency",
      category: "bowling",
      headline: `${topBowlCons.player} leads ${format} bowling consistency (${topBowlCons.consistencyIndex}/100)`,
      evidence: `Econ ${topBowlCons.economy ?? "—"} (CV ${topBowlCons.econCv ?? "—"}), ${topBowlCons.pctOnePlusWkt}% innings w/ 1+ wkt, Dot ${topBowlCons.dotPct ?? "—"}%`,
      sample: `${topBowlCons.innings} inns (${topBowlCons.totalOvers} ov)`,
      scope: `${format} · ${period}`,
      explanation: `Balances spell-to-spell economy stability, regular wicket-taking, dot-ball control, and runs-conceded steadiness.`,
      limitation: `${topBowlCons.lowSample ? "Small sample warning — interpret cautiously. " : ""}Per-player boundaries conceded are not stored in indexed spell totals; phase role (new ball vs death) affects economy.`,
      href: `/players?player=${encodeURIComponent(topBowlCons.player)}&format=${format}`,
    });
  }

  if (format !== "TEST" && phases.deathBowlers[0]) {
    const db = phases.deathBowlers[0];
    insights.push({
      id: "bowl-death",
      category: "bowling",
      headline: `${db.player} records the tightest ${format} death-over economy (${db.economy} RPO)`,
      evidence: `${db.wickets ?? 0} wickets, Dot ${db.dotPct ?? "—"}% across death overs`,
      sample: `${db.balls} balls`,
      scope: `${format} · ${period}`,
      explanation: `Calculated from complete, un-truncated over-by-over bowling aggregations for closing overs.`,
      limitation: `${db.balls < 60 ? "Moderate sample (<60 balls). " : ""}Opposition strength and match state (defending vs chasing) are not normalized here.`,
      href: `/matchups?format=${format}`,
    });
  }

  const topDotBowl = [...bowlingConsistency]
    .filter((b) => b.dotPct !== null)
    .sort((a, b) => (b.dotPct ?? 0) - (a.dotPct ?? 0))[0];
  if (topDotBowl) {
    insights.push({
      id: "bowl-dot",
      category: "bowling",
      headline: `${topDotBowl.player} generates the highest dot-ball rate (${topDotBowl.dotPct}%)`,
      evidence: `Econ ${topDotBowl.economy ?? "—"}, ${topDotBowl.totalWickets} wickets, Avg ${topDotBowl.bowlingAvg ?? "—"}`,
      sample: `${topDotBowl.totalOvers} ov`,
      scope: `${format} · ${period}`,
      explanation: `Frequent dot balls restrict rotation and build pressure that often creates wicket opportunities.`,
      limitation: `Correlation with wickets is situational and varies across formats and surfaces.`,
      href: `/players?player=${encodeURIComponent(topDotBowl.player)}&format=${format}`,
    });
  }

  // Team insights
  const ppTeam = [...teams]
    .filter((t) => t.matches >= 5 && t.battingPhases.powerplay.rpo !== null)
    .sort((a, b) => (b.battingPhases.powerplay.rpo ?? 0) - (a.battingPhases.powerplay.rpo ?? 0))[0];
  if (ppTeam && format !== "TEST") {
    insights.push({
      id: "team-pp",
      category: "team",
      headline: `${ppTeam.team} sets the fastest ${format} powerplay scoring rate (${ppTeam.battingPhases.powerplay.rpo} RPO)`,
      evidence: `Dot ${ppTeam.battingPhases.powerplay.dotPct}%, Boundary ${ppTeam.battingPhases.powerplay.boundaryPct}%, ${ppTeam.battingPhases.powerplay.wktsPerInn} w/inn`,
      sample: `${ppTeam.battingPhases.powerplay.innings} inns`,
      scope: `${format} · ${period}`,
      explanation: `Derived from verified phase pacing summaries across indexed team innings.`,
      limitation: `Opposition mix and home-venue balance influence raw scoring rates.`,
      href: `/matches`,
    });
  }

  const midCtrlTeam = [...teams]
    .filter((t) => t.matches >= 5 && t.bowlingPhases.middle.boundaryPct !== null)
    .sort((a, b) => (a.bowlingPhases.middle.boundaryPct ?? 99) - (b.bowlingPhases.middle.boundaryPct ?? 99))[0];
  if (midCtrlTeam && format !== "TEST") {
    insights.push({
      id: "team-mid-ctrl",
      category: "team",
      headline: `${midCtrlTeam.team} concedes the fewest middle-over boundaries (${midCtrlTeam.bowlingPhases.middle.boundaryPct}%)`,
      evidence: `Econ ${midCtrlTeam.bowlingPhases.middle.rpo} RPO, Dot ${midCtrlTeam.bowlingPhases.middle.dotPct}%, ${midCtrlTeam.bowlingPhases.middle.wktsPerInn} w/inn`,
      sample: `${midCtrlTeam.bowlingPhases.middle.innings} bowling inns`,
      scope: `${format} · ${period}`,
      explanation: `Computed strictly from the opponent's recorded middle-over batting phase in each indexed match.`,
      limitation: `Boundary prevention reflects both bowling execution and venue dimensions not stored here.`,
      href: `/matches`,
    });
  }

  const chaser = [...teams]
    .filter((t) => t.chasing.matches >= 5 && t.batFirst.matches >= 5 && t.chasing.winPct !== null && t.batFirst.winPct !== null)
    .sort((a, b) => ((b.chasing.winPct ?? 0) - (b.batFirst.winPct ?? 0)) - ((a.chasing.winPct ?? 0) - (a.batFirst.winPct ?? 0)))[0];
  if (chaser) {
    const gap = round1((chaser.chasing.winPct ?? 0) - (chaser.batFirst.winPct ?? 0));
    insights.push({
      id: "team-chase-gap",
      category: "team",
      headline: `${chaser.team} shows the largest chasing edge (${gap >= 0 ? "+" : ""}${gap} pp)`,
      evidence: `Chasing ${chaser.chasing.winPct}% (${chaser.chasing.wins}/${chaser.chasing.matches}) vs Bat 1st ${chaser.batFirst.winPct}% (${chaser.batFirst.wins}/${chaser.batFirst.matches})`,
      sample: `${chaser.decidedMatches} decided matches`,
      scope: `${format} · ${period}`,
      explanation: `Compares decided win rates when setting a target versus chasing in indexed matches.`,
      limitation: `Historical association only — toss decisions, dew, and opponent quality are confounding factors.`,
      href: `/matches`,
    });
  }

  return insights;
}
