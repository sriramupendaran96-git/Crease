export type VenueSampleTier = "high" | "moderate" | "small";
export type VenueStyleLabel = "pace" | "spin" | "unclassified";

export interface RawInningSummary {
  inning?: number;
  team?: string;
  runs?: number;
  wickets?: number;
  overs?: number;
  extras?: number;
  run_rate?: number;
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

export interface RawPhasePacing {
  inning?: number;
  team?: string;
  phases?: {
    powerplay?: RawPhaseBucket;
    middle?: RawPhaseBucket;
    death?: RawPhaseBucket;
  };
}

export interface RawVenueMatch {
  match_id: string;
  match_type: string | null;
  season: string | null;
  match_date: string | null;
  venue: string | null;
  city: string | null;
  team_1: string | null;
  team_2: string | null;
  toss_winner: string | null;
  toss_decision: string | null;
  winner: string | null;
  result_text: string | null;
  overs_limit: number | null;
  innings_summary: RawInningSummary[] | null;
  phase_pacing: RawPhasePacing[] | null;
}

export interface RawVenuePlayerInning {
  match_id: string;
  match_type: string | null;
  player: string;
  bat_runs: number;
  bat_balls: number;
  bat_dots: number;
  bowl_balls: number;
  bowl_runs: number;
  bowl_wickets: number;
  bowl_dots: number;
}

export type RawVenueBowlerInning = RawVenuePlayerInning;

export interface VenueStyleStats {
  style: VenueStyleLabel;
  bowlers: number;
  balls: number;
  runs: number;
  wickets: number;
  dots: number;
  ballSharePct: number;
  economy: number | null;
  average: number | null;
  strikeRate: number | null;
  dotPct: number | null;
  wicketPct: number | null;
  wicketsPerInning: number | null;
}

export interface VenuePhaseStats {
  key: "powerplay" | "middle" | "death";
  label: string;
  innings: number;
  runs: number;
  balls: number;
  wickets: number;
  dots: number;
  fours: number;
  sixes: number;
  runRate: number | null;
  strikeRate: number | null;
  dotPct: number | null;
  boundaryPct: number | null;
  wicketsPerInning: number | null;
}

export interface VenueSeasonTrend {
  year: string;
  matches: number;
  innings: number;
  avgInningsRuns: number | null;
  avgFirstInnings: number | null;
  runRate: number | null;
}

export interface ChaseRangeRow {
  range: string;
  attempts: number;
  won: number;
  lost: number;
  successPct: number | null;
}

export interface ScoreDistRow {
  label: string;
  firstInnings: number;
  secondInnings: number;
}

export interface VenueIntelligenceResult {
  venue: string;
  city: string | null;
  selectedFormat: string;
  effectiveFormat: string;
  availableFormats: string[];
  availableYears: string[];
  selectedYear: string;
  sampleTier: VenueSampleTier;
  sampleLabel: string;
  matchDateRange: { from: string | null; to: string | null };
  overview: {
    indexedMatches: number;
    decidedMatches: number;
    formatCounts: Record<string, number>;
    avgInningsRuns: number | null;
    globalParMatchRuns: number | null;
    avgMatchRuns: number | null;
    venueBiasIndex: number | null;
    groundProfile: string;
    groundProfileNote: string;
    highestInnings: { score: number; wickets: number; team: string; date: string | null; overs: number | null; format: string } | null;
    lowestInnings: { score: number; wickets: number; team: string; date: string | null; overs: number | null; format: string } | null;
    avgFirstInnings: number | null;
    avgSecondInnings: number | null;
    outcomes: {
      batFirstWins: number;
      chaseWins: number;
      ties: number;
      draws: number;
      noResults: number;
      otherDecided: number;
    };
  };
  batting: {
    inningsCount: number;
    avgRunsPerInnings: number | null;
    avgWicketsLost: number | null;
    strikeRate: number | null;
    boundaryPct: number | null;
    dotPct: number | null;
    fours: number;
    sixes: number;
    firstInningsAvg: number | null;
    secondInningsAvg: number | null;
    highScoringPct: number | null;
    lowScoringPct: number | null;
    thresholds: { high: number; low: number } | null;
    tempoProfile: string;
    seasonTrends: VenueSeasonTrend[];
  };
  bowling: {
    styleCoveragePct: number;
    styles: VenueStyleStats[];
    phases: VenuePhaseStats[];
    boundaryConcessionNote: string;
    teamBoundaryConcessionPct: number | null;
  };
  toss: {
    totalMatches: number;
    decidedMatches: number;
    tossWinnerWon: number;
    tossWinnerWinPct: number | null;
    choseBat: number;
    choseField: number;
    choseBatDecided: number;
    choseBatWins: number;
    choseBatWinPct: number | null;
    choseFieldDecided: number;
    choseFieldWins: number;
    choseFieldWinPct: number | null;
    batFirstWins: number;
    batFirstWinPct: number | null;
    chaseWins: number;
    chaseWinPct: number | null;
    byFormat: Array<{
      format: string;
      matches: number;
      decided: number;
      tossWinnerWon: number;
      tossWinnerWinPct: number | null;
      choseBat: number;
      choseField: number;
      choseBatWinPct: number | null;
      choseFieldWinPct: number | null;
      batFirstWinPct: number | null;
      chaseWinPct: number | null;
    }>;
  };
  chase: {
    supported: boolean;
    unsupportedReason: string | null;
    reconciledMatches: number;
    dlsOrAdjustedExcluded: number;
    successfulChases: number;
    unsuccessfulChases: number;
    chaseSuccessPct: number | null;
    avgSuccessfulChase: number | null;
    avgUnsuccessfulChase: number | null;
    avgWicketsRemainingWon: number | null;
    scoreDistribution: ScoreDistRow[];
    targetRanges: ChaseRangeRow[];
    phaseRunRates: Array<{
      label: string;
      wonRunRate: number | null;
      lostRunRate: number | null;
      wonBalls: number;
      lostBalls: number;
    }>;
  };
  summary: {
    headline: string;
    findings: string[];
    tacticalPlan: string[];
  };
}

function round1(v: number): number {
  return Number(v.toFixed(1));
}
function round2(v: number): number {
  return Number(v.toFixed(2));
}
function round3(v: number): number {
  return Number(v.toFixed(3));
}

export function classifyVenueSample(matches: number): {
  tier: VenueSampleTier;
  label: string;
} {
  if (matches >= 8) return { tier: "high", label: "High sample" };
  if (matches >= 4) return { tier: "moderate", label: "Moderate sample" };
  return { tier: "small", label: "Small sample" };
}

function phaseLabelsForFormat(fmt: string): Record<"powerplay" | "middle" | "death", string> {
  if (fmt === "ODI") {
    return {
      powerplay: "Powerplay (1–10)",
      middle: "Middle (11–40)",
      death: "Death (41–50)",
    };
  }
  if (fmt === "TEST") {
    return {
      powerplay: "Early (1–25)",
      middle: "Middle (26–65)",
      death: "Late (66+)",
    };
  }
  return {
    powerplay: "Powerplay (1–6)",
    middle: "Middle (7–15)",
    death: "Death (16–20)",
  };
}

function thresholdsForFormat(fmt: string): { high: number; low: number } | null {
  if (fmt === "T20") return { high: 180, low: 140 };
  if (fmt === "ODI") return { high: 300, low: 220 };
  if (fmt === "TEST") return { high: 380, low: 220 };
  return null;
}

function buildScoreBuckets(
  fmt: string,
  firsts: number[],
  seconds: number[]
): ScoreDistRow[] {
  const defs: Array<{ label: string; lo: number; hi: number }> =
    fmt === "ODI"
      ? [
          { label: "< 200", lo: 0, hi: 199 },
          { label: "200–249", lo: 200, hi: 249 },
          { label: "250–299", lo: 250, hi: 299 },
          { label: "300–349", lo: 300, hi: 349 },
          { label: "350+", lo: 350, hi: 9999 },
        ]
      : [
          { label: "< 130", lo: 0, hi: 129 },
          { label: "130–159", lo: 130, hi: 159 },
          { label: "160–179", lo: 160, hi: 179 },
          { label: "180–199", lo: 180, hi: 199 },
          { label: "200+", lo: 200, hi: 9999 },
        ];
  return defs.map((d) => ({
    label: d.label,
    firstInnings: firsts.filter((s) => s >= d.lo && s <= d.hi).length,
    secondInnings: seconds.filter((s) => s >= d.lo && s <= d.hi).length,
  }));
}

function buildTargetRanges(
  fmt: string,
  chases: Array<{ target: number; won: boolean }>
): ChaseRangeRow[] {
  const defs: Array<{ label: string; lo: number; hi: number }> =
    fmt === "ODI"
      ? [
          { label: "< 220", lo: 0, hi: 219 },
          { label: "220–269", lo: 220, hi: 269 },
          { label: "270–319", lo: 270, hi: 319 },
          { label: "320+", lo: 320, hi: 9999 },
        ]
      : [
          { label: "< 140", lo: 0, hi: 139 },
          { label: "140–169", lo: 140, hi: 169 },
          { label: "170–199", lo: 170, hi: 199 },
          { label: "200+", lo: 200, hi: 9999 },
        ];
  return defs.map((d) => {
    const sl = chases.filter((c) => c.target >= d.lo && c.target <= d.hi);
    const won = sl.filter((c) => c.won).length;
    const lost = sl.length - won;
    return {
      range: d.label,
      attempts: sl.length,
      won,
      lost,
      successPct: sl.length > 0 ? round1((won / sl.length) * 100) : null,
    };
  });
}

function validInningsList(m: RawVenueMatch): RawInningSummary[] {
  const inns = Array.isArray(m.innings_summary) ? m.innings_summary : [];
  const fmt = (m.match_type || "").toUpperCase();
  // Exclude super overs (inning > 2) in limited-overs matches
  if (fmt === "T20" || fmt === "ODI") {
    return inns.filter((inn, idx) => Number(inn.inning ?? idx + 1) <= 2);
  }
  return inns;
}

function determineBatFirstTeam(m: RawVenueMatch): string | null {
  const inns = validInningsList(m);
  if (inns[0]?.team) return inns[0].team;
  if (m.toss_winner && m.toss_decision) {
    const dec = m.toss_decision.trim().toLowerCase();
    if (dec === "bat") return m.toss_winner;
    if (dec === "field" && m.team_1 && m.team_2) {
      return m.toss_winner === m.team_1 ? m.team_2 : m.team_1;
    }
  }
  return null;
}

function isDlsOrAdjusted(
  m: RawVenueMatch,
  inn1Runs: number,
  inn2Runs: number,
  inn2Won: boolean
): boolean {
  const rt = (m.result_text || "").toLowerCase();
  if (rt.includes("d/l") || rt.includes("dls") || rt.includes("duckworth")) return true;
  if (inn2Won && inn2Runs <= inn1Runs) return true;
  // Detect Team 1 DLS / rain-adjusted wins where official run margin != inn1 - inn2
  if (!inn2Won) {
    const marginMatch = rt.match(/won by (\d+) run/);
    if (marginMatch) {
      const statedMargin = Number(marginMatch[1]);
      if (Number.isFinite(statedMargin) && statedMargin !== inn1Runs - inn2Runs) {
        return true;
      }
    }
  }
  return false;
}

function isShortenedInnings(fmt: string, overs: number | null, wickets: number): boolean {
  if (overs === null || !Number.isFinite(overs) || wickets >= 10) return false;
  if (fmt === "T20" && overs > 0 && overs < 15) return true;
  if (fmt === "ODI" && overs > 0 && overs < 40) return true;
  return false;
}

export function computeVenueIntelligence(params: {
  venue: string;
  allVenueMatches: RawVenueMatch[];
  bowlerInnings: RawVenueBowlerInning[];
  styleMap: Map<string, VenueStyleLabel>;
  selectedFormat: string;
  selectedYear: string;
  globalFormatAvgRunsMap: Map<string, number>;
}): VenueIntelligenceResult {
  const {
    venue,
    allVenueMatches,
    bowlerInnings,
    styleMap,
    selectedFormat,
    selectedYear,
    globalFormatAvgRunsMap,
  } = params;

  const formatCountsAll: Record<string, number> = {};
  const yearsSet = new Set<string>();
  let city: string | null = null;

  for (const m of allVenueMatches) {
    const fmt = (m.match_type || "").toUpperCase();
    if (fmt) formatCountsAll[fmt] = (formatCountsAll[fmt] || 0) + 1;
    if (m.match_date && m.match_date.length >= 4) yearsSet.add(m.match_date.slice(0, 4));
    if (!city && m.city) city = m.city;
  }

  const availableFormats = Object.keys(formatCountsAll).sort();
  const availableYears = Array.from(yearsSet).sort((a, b) => b.localeCompare(a));

  const effectiveFormat =
    selectedFormat === "ALL"
      ? "ALL"
      : availableFormats.includes(selectedFormat)
      ? selectedFormat
      : availableFormats.includes("T20")
      ? "T20"
      : availableFormats[0] || "ALL";

  const effectiveYear =
    selectedYear !== "ALL" && availableYears.includes(selectedYear) ? selectedYear : "ALL";

  const scopedMatches = allVenueMatches.filter((m) => {
    const fmt = (m.match_type || "").toUpperCase();
    if (effectiveFormat !== "ALL" && fmt !== effectiveFormat) return false;
    if (effectiveYear !== "ALL" && !(m.match_date || "").startsWith(effectiveYear)) return false;
    return true;
  });

  const scopedMatchIds = new Set(scopedMatches.map((m) => m.match_id));
  const dates = scopedMatches
    .map((m) => m.match_date)
    .filter((d): d is string => Boolean(d))
    .sort();

  const sample = classifyVenueSample(scopedMatches.length);

  // Format counts inside scoped matches
  const scopedFormatCounts: Record<string, number> = {};
  for (const m of scopedMatches) {
    const fmt = (m.match_type || "").toUpperCase();
    if (fmt) scopedFormatCounts[fmt] = (scopedFormatCounts[fmt] || 0) + 1;
  }

  // Gather innings & outcomes
  const firstInningsScores: number[] = [];
  const secondInningsScores: number[] = [];
  const allInningsRuns: number[] = [];
  const allInningsWkts: number[] = [];
  const matchTotals: number[] = [];

  let highestInnings: VenueIntelligenceResult["overview"]["highestInnings"] = null;
  let lowestInnings: VenueIntelligenceResult["overview"]["lowestInnings"] = null;

  let batFirstWins = 0;
  let chaseWins = 0;
  let ties = 0;
  let draws = 0;
  let noResults = 0;
  let otherDecided = 0;

  let tossWinnerWon = 0;
  let choseBat = 0;
  let choseField = 0;
  let choseBatDecided = 0;
  let choseBatWins = 0;
  let choseFieldDecided = 0;
  let choseFieldWins = 0;

  const seasonMap = new Map<
    string,
    { matches: number; innings: number; runs: number; balls: number; firstRuns: number; firstCount: number }
  >();

  // Phase aggregation
  const phaseKeys: Array<"powerplay" | "middle" | "death"> = ["powerplay", "middle", "death"];
  const phaseAgg: Record<
    "powerplay" | "middle" | "death",
    { innings: number; runs: number; balls: number; wickets: number; dots: number; fours: number; sixes: number }
  > = {
    powerplay: { innings: 0, runs: 0, balls: 0, wickets: 0, dots: 0, fours: 0, sixes: 0 },
    middle: { innings: 0, runs: 0, balls: 0, wickets: 0, dots: 0, fours: 0, sixes: 0 },
    death: { innings: 0, runs: 0, balls: 0, wickets: 0, dots: 0, fours: 0, sixes: 0 },
  };

  let totalFoursFromPhases = 0;
  let totalSixesFromPhases = 0;
  let totalBatBallsFromPhases = 0;

  // Chase tracking (for single limited-overs format)
  const chaseAttempts: Array<{
    target: number;
    won: boolean;
    chaseRuns: number;
    chaseWickets: number;
    inn2Phases?: RawPhasePacing["phases"];
  }> = [];
  let dlsOrAdjustedExcluded = 0;

  // Toss by format (across selected year, all formats at venue)
  const tossByFmtMap = new Map<
    string,
    {
      matches: number;
      decided: number;
      tossWinnerWon: number;
      choseBat: number;
      choseField: number;
      choseBatDecided: number;
      choseBatWins: number;
      choseFieldDecided: number;
      choseFieldWins: number;
      batFirstWins: number;
      chaseWins: number;
    }
  >();

  for (const m of allVenueMatches) {
    if (effectiveYear !== "ALL" && !(m.match_date || "").startsWith(effectiveYear)) continue;
    const fmt = (m.match_type || "").toUpperCase();
    if (!fmt) continue;
    const tf = tossByFmtMap.get(fmt) || {
      matches: 0,
      decided: 0,
      tossWinnerWon: 0,
      choseBat: 0,
      choseField: 0,
      choseBatDecided: 0,
      choseBatWins: 0,
      choseFieldDecided: 0,
      choseFieldWins: 0,
      batFirstWins: 0,
      chaseWins: 0,
    };
    tf.matches += 1;
    const dec = (m.toss_decision || "").trim().toLowerCase();
    if (dec === "bat") tf.choseBat += 1;
    else if (dec === "field") tf.choseField += 1;
    if (m.winner) {
      tf.decided += 1;
      if (m.winner === m.toss_winner) tf.tossWinnerWon += 1;
      if (dec === "bat") {
        tf.choseBatDecided += 1;
        if (m.winner === m.toss_winner) tf.choseBatWins += 1;
      } else if (dec === "field") {
        tf.choseFieldDecided += 1;
        if (m.winner === m.toss_winner) tf.choseFieldWins += 1;
      }
      const batFirst = determineBatFirstTeam(m);
      if (batFirst) {
        if (m.winner === batFirst) tf.batFirstWins += 1;
        else tf.chaseWins += 1;
      }
    }
    tossByFmtMap.set(fmt, tf);
  }

  for (const m of scopedMatches) {
    const fmt = (m.match_type || "").toUpperCase();
    const inns = validInningsList(m);
    const yr = m.match_date && m.match_date.length >= 4 ? m.match_date.slice(0, 4) : "Unknown";
    const sRow = seasonMap.get(yr) || {
      matches: 0,
      innings: 0,
      runs: 0,
      balls: 0,
      firstRuns: 0,
      firstCount: 0,
    };
    sRow.matches += 1;

    const rt = (m.result_text || "").toLowerCase();
    const isAbandonedNoResult =
      !m.winner && !rt.includes("draw") && !rt.includes("tie") && inns.length < 2;

    let matchRunTotal = 0;
    inns.forEach((inn, idx) => {
      const r = Number(inn.runs ?? 0);
      const w = Number(inn.wickets ?? 0);
      const innNo = Number(inn.inning ?? idx + 1);
      const ov = inn.overs !== undefined && inn.overs !== null ? Number(inn.overs) : null;
      matchRunTotal += r;
      sRow.innings += 1;
      sRow.runs += r;

      // Exclude incomplete 1-innings no-result matches from scoring/wicket averages & distributions
      if (!isAbandonedNoResult) {
        allInningsRuns.push(r);
        allInningsWkts.push(w);
        if (innNo === 1) {
          firstInningsScores.push(r);
          sRow.firstRuns += r;
          sRow.firstCount += 1;
        } else if (innNo === 2) {
          secondInningsScores.push(r);
        }
      }

      // Exclude abandoned/drawn incomplete innings & heavily shortened limited-overs innings from lowest completed
      const validLow =
        !isAbandonedNoResult &&
        !isShortenedInnings(fmt, ov, w) &&
        ((m.winner && !(fmt === "TEST" && w < 10)) || w >= 10 || rt.includes("tie"));
      if (!highestInnings || r > highestInnings.score) {
        highestInnings = {
          score: r,
          wickets: w,
          team: inn.team || "Unknown",
          date: m.match_date,
          overs: ov,
          format: fmt,
        };
      }
      if (validLow && r > 0 && (!lowestInnings || r < lowestInnings.score)) {
        lowestInnings = {
          score: r,
          wickets: w,
          team: inn.team || "Unknown",
          date: m.match_date,
          overs: ov,
          format: fmt,
        };
      }
    });

    if (inns.length >= 2) {
      matchTotals.push(matchRunTotal);
    }

    // Phase pacing aggregation (exclude super overs > 2 for T20/ODI)
    const phasesList = Array.isArray(m.phase_pacing) ? m.phase_pacing : [];
    const scopedPhases =
      fmt === "T20" || fmt === "ODI"
        ? phasesList.filter((p, idx) => Number(p.inning ?? idx + 1) <= 2)
        : phasesList;

    let inn2Phases: RawPhasePacing["phases"] | undefined;
    for (const pp of scopedPhases) {
      if (Number(pp.inning) === 2) inn2Phases = pp.phases;
      for (const pk of phaseKeys) {
        const b = pp.phases?.[pk];
        if (!b || !b.balls) continue;
        const pa = phaseAgg[pk];
        pa.innings += 1;
        pa.runs += Number(b.runs || 0);
        pa.balls += Number(b.balls || 0);
        pa.wickets += Number(b.wickets || 0);
        pa.dots += Number(b.dots || 0);
        pa.fours += Number(b.fours || 0);
        pa.sixes += Number(b.sixes || 0);

        sRow.balls += Number(b.balls || 0);
        totalBatBallsFromPhases += Number(b.balls || 0);
        totalFoursFromPhases += Number(b.fours || 0);
        totalSixesFromPhases += Number(b.sixes || 0);
      }
    }
    seasonMap.set(yr, sRow);

    // Outcomes & toss
    const dec = (m.toss_decision || "").trim().toLowerCase();
    if (dec === "bat") choseBat += 1;
    else if (dec === "field") choseField += 1;

    if (!m.winner) {
      if (rt.includes("draw")) draws += 1;
      else if (rt.includes("tie")) ties += 1;
      else noResults += 1;
    } else {
      if (m.winner === m.toss_winner) tossWinnerWon += 1;
      if (dec === "bat") {
        choseBatDecided += 1;
        if (m.winner === m.toss_winner) choseBatWins += 1;
      } else if (dec === "field") {
        choseFieldDecided += 1;
        if (m.winner === m.toss_winner) choseFieldWins += 1;
      }

      const batFirst = determineBatFirstTeam(m);
      if (batFirst) {
        if (m.winner === batFirst) batFirstWins += 1;
        else chaseWins += 1;
      } else {
        otherDecided += 1;
      }

      // Limited-overs chase reconciliation (only when single format T20/ODI selected)
      if ((effectiveFormat === "T20" || effectiveFormat === "ODI") && inns.length >= 2) {
        const inn1 = inns.find((x, i) => Number(x.inning ?? i + 1) === 1);
        const inn2 = inns.find((x, i) => Number(x.inning ?? i + 1) === 2);
        if (inn1 && inn2 && inn1.runs !== undefined && inn2.runs !== undefined && inn2.team) {
          const inn2Won = m.winner === inn2.team;
          if (isDlsOrAdjusted(m, Number(inn1.runs), Number(inn2.runs), inn2Won)) {
            dlsOrAdjustedExcluded += 1;
          } else {
            chaseAttempts.push({
              target: Number(inn1.runs) + 1,
              won: inn2Won,
              chaseRuns: Number(inn2.runs),
              chaseWickets: Number(inn2.wickets ?? 0),
              inn2Phases,
            });
          }
        }
      }
    }
  }

  const decidedMatches = batFirstWins + chaseWins + otherDecided;
  const avgInningsRuns =
    allInningsRuns.length > 0
      ? round1(allInningsRuns.reduce((a, b) => a + b, 0) / allInningsRuns.length)
      : null;
  const avgFirstInnings =
    firstInningsScores.length > 0
      ? round1(firstInningsScores.reduce((a, b) => a + b, 0) / firstInningsScores.length)
      : null;
  const avgSecondInnings =
    secondInningsScores.length > 0
      ? round1(secondInningsScores.reduce((a, b) => a + b, 0) / secondInningsScores.length)
      : null;
  const avgWicketsLost =
    allInningsWkts.length > 0
      ? round1(allInningsWkts.reduce((a, b) => a + b, 0) / allInningsWkts.length)
      : null;

  const avgMatchRuns =
    matchTotals.length > 0
      ? round1(matchTotals.reduce((a, b) => a + b, 0) / matchTotals.length)
      : null;
  const globalParMatchRuns =
    effectiveFormat !== "ALL" ? globalFormatAvgRunsMap.get(effectiveFormat) ?? null : null;
  const venueBiasIndex =
    effectiveFormat !== "ALL" && avgMatchRuns !== null && globalParMatchRuns && globalParMatchRuns > 0
      ? round3(avgMatchRuns / globalParMatchRuns)
      : null;

  // Ground profile strictly gated on >= 4 matches and single format
  let groundProfile = "Balanced / Mixed Formats";
  let groundProfileNote = "Select a single format (T20, ODI, or TEST) to compare scoring against format par.";
  if (effectiveFormat !== "ALL") {
    if (scopedMatches.length < 4) {
      groundProfile = "Insufficient Sample";
      groundProfileNote = `Only ${scopedMatches.length} indexed ${effectiveFormat} match(es) — at least 4 required before classifying ground character.`;
    } else if (venueBiasIndex !== null) {
      if (venueBiasIndex >= 1.07) {
        groundProfile = "High-Scoring / Batting-Friendly";
        groundProfileNote = `Average match total sits ${round1((venueBiasIndex - 1) * 100)}% above indexed ${effectiveFormat} par across ${scopedMatches.length} matches.`;
      } else if (venueBiasIndex <= 0.93) {
        groundProfile = "Controlled / Bowler-Supportive";
        groundProfileNote = `Average match total sits ${round1((1 - venueBiasIndex) * 100)}% below indexed ${effectiveFormat} par across ${scopedMatches.length} matches.`;
      } else {
        groundProfile = "Balanced Scoring Ground";
        groundProfileNote = `Scoring tracks closely with indexed ${effectiveFormat} par (bias ${venueBiasIndex.toFixed(3)}) across ${scopedMatches.length} matches.`;
      }
    }
  }

  // True Batter Strike Rate & Dot % from cricsheet_player_innings (excludes team extras)
  const scopedPlayerRows = bowlerInnings.filter((r) => scopedMatchIds.has(r.match_id));
  let trueBatRuns = 0;
  let trueBatBalls = 0;
  let trueBatDots = 0;
  for (const r of scopedPlayerRows) {
    trueBatRuns += Number(r.bat_runs || 0);
    trueBatBalls += Number(r.bat_balls || 0);
    trueBatDots += Number(r.bat_dots || 0);
  }

  // Batting Conditions
  const strikeRate =
    trueBatBalls > 0 ? round1((trueBatRuns / trueBatBalls) * 100) : null;
  const dotPct =
    trueBatBalls > 0 ? round1((trueBatDots / trueBatBalls) * 100) : null;
  const totalBoundaries = totalFoursFromPhases + totalSixesFromPhases;
  const boundaryPct =
    totalBatBallsFromPhases > 0
      ? round1((totalBoundaries / totalBatBallsFromPhases) * 100)
      : null;

  const thresholds = effectiveFormat !== "ALL" ? thresholdsForFormat(effectiveFormat) : null;
  const highScoringPct =
    thresholds && allInningsRuns.length > 0
      ? round1((allInningsRuns.filter((r) => r >= thresholds.high).length / allInningsRuns.length) * 100)
      : null;
  const lowScoringPct =
    thresholds && allInningsRuns.length > 0
      ? round1((allInningsRuns.filter((r) => r <= thresholds.low).length / allInningsRuns.length) * 100)
      : null;

  const tempoProfile =
    scopedMatches.length < 4
      ? "Insufficient Sample (<4 matches)"
      : effectiveFormat === "ALL"
      ? "Mixed Formats — Filter to Single Format"
      : venueBiasIndex !== null && venueBiasIndex >= 1.07
      ? "Supports Aggressive Scoring"
      : venueBiasIndex !== null && venueBiasIndex <= 0.93
      ? "Rewards Controlled Batting"
      : "Balanced Tempo Ground";

  const seasonTrends: VenueSeasonTrend[] = Array.from(seasonMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([year, s]) => ({
      year,
      matches: s.matches,
      innings: s.innings,
      avgInningsRuns: s.innings > 0 ? round1(s.runs / s.innings) : null,
      avgFirstInnings: s.firstCount > 0 ? round1(s.firstRuns / s.firstCount) : null,
      runRate: s.balls > 0 ? round2((s.runs * 6) / s.balls) : null,
    }));

  // Bowling Conditions: Pace vs Spin vs Unknown from cricsheet_player_innings
  const scopedBowlerRows = scopedPlayerRows.filter((r) => Number(r.bowl_balls || 0) > 0);
  const styleAcc: Record<
    VenueStyleLabel,
    { bowlers: Set<string>; matches: Set<string>; balls: number; runs: number; wickets: number; dots: number }
  > = {
    pace: { bowlers: new Set(), matches: new Set(), balls: 0, runs: 0, wickets: 0, dots: 0 },
    spin: { bowlers: new Set(), matches: new Set(), balls: 0, runs: 0, wickets: 0, dots: 0 },
    unclassified: { bowlers: new Set(), matches: new Set(), balls: 0, runs: 0, wickets: 0, dots: 0 },
  };

  for (const r of scopedBowlerRows) {
    const st = styleMap.get(r.player) || "unclassified";
    const acc = styleAcc[st];
    acc.bowlers.add(r.player);
    acc.matches.add(r.match_id);
    acc.balls += Number(r.bowl_balls || 0);
    acc.runs += Number(r.bowl_runs || 0);
    acc.wickets += Number(r.bowl_wickets || 0);
    acc.dots += Number(r.bowl_dots || 0);
  }

  const totalBowlBalls = styleAcc.pace.balls + styleAcc.spin.balls + styleAcc.unclassified.balls;
  const classifiedBowlBalls = styleAcc.pace.balls + styleAcc.spin.balls;
  const styleCoveragePct =
    totalBowlBalls > 0 ? round1((classifiedBowlBalls / totalBowlBalls) * 100) : 0;

  const styles: VenueStyleStats[] = (["pace", "spin", "unclassified"] as VenueStyleLabel[]).map(
    (st) => {
      const a = styleAcc[st];
      const innDenom = allInningsRuns.length;
      return {
        style: st,
        bowlers: a.bowlers.size,
        balls: a.balls,
        runs: a.runs,
        wickets: a.wickets,
        dots: a.dots,
        ballSharePct: totalBowlBalls > 0 ? round1((a.balls / totalBowlBalls) * 100) : 0,
        economy: a.balls > 0 ? round2((a.runs * 6) / a.balls) : null,
        average: a.wickets > 0 ? round1(a.runs / a.wickets) : null,
        strikeRate: a.wickets > 0 ? round1(a.balls / a.wickets) : null,
        dotPct: a.balls > 0 ? round1((a.dots / a.balls) * 100) : null,
        wicketPct: a.balls > 0 ? round2((a.wickets / a.balls) * 100) : null,
        wicketsPerInning: innDenom > 0 ? round2(a.wickets / innDenom) : null,
      };
    }
  );

  const pLabels = phaseLabelsForFormat(effectiveFormat === "ALL" ? "T20" : effectiveFormat);
  const phases: VenuePhaseStats[] = phaseKeys.map((pk) => {
    const a = phaseAgg[pk];
    const bnds = a.fours + a.sixes;
    return {
      key: pk,
      label: effectiveFormat === "ALL" ? (pk === "powerplay" ? "Opening Phase" : pk === "middle" ? "Middle Phase" : "Closing Phase") : pLabels[pk],
      innings: a.innings,
      runs: a.runs,
      balls: a.balls,
      wickets: a.wickets,
      dots: a.dots,
      fours: a.fours,
      sixes: a.sixes,
      runRate: a.balls > 0 ? round2((a.runs * 6) / a.balls) : null,
      strikeRate: a.balls > 0 ? round1((a.runs / a.balls) * 100) : null,
      dotPct: a.balls > 0 ? round1((a.dots / a.balls) * 100) : null,
      boundaryPct: a.balls > 0 ? round1((bnds / a.balls) * 100) : null,
      wicketsPerInning: a.innings > 0 ? round2(a.wickets / a.innings) : null,
    };
  });

  // Chase intelligence
  const chaseSupported = effectiveFormat === "T20" || effectiveFormat === "ODI";
  const wonChases = chaseAttempts.filter((c) => c.won);
  const lostChases = chaseAttempts.filter((c) => !c.won);

  const chasePhaseRunRates = phaseKeys.map((pk) => {
    let wonR = 0,
      wonB = 0,
      lostR = 0,
      lostB = 0;
    for (const c of wonChases) {
      const b = c.inn2Phases?.[pk];
      if (b && b.balls) {
        wonR += Number(b.runs || 0);
        wonB += Number(b.balls || 0);
      }
    }
    for (const c of lostChases) {
      const b = c.inn2Phases?.[pk];
      if (b && b.balls) {
        lostR += Number(b.runs || 0);
        lostB += Number(b.balls || 0);
      }
    }
    return {
      label: pLabels[pk],
      wonRunRate: wonB > 0 ? round2((wonR * 6) / wonB) : null,
      lostRunRate: lostB > 0 ? round2((lostR * 6) / lostB) : null,
      wonBalls: wonB,
      lostBalls: lostB,
    };
  });

  const tossByFormat = Array.from(tossByFmtMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([format, tf]) => ({
      format,
      matches: tf.matches,
      decided: tf.decided,
      tossWinnerWon: tf.tossWinnerWon,
      tossWinnerWinPct: tf.decided > 0 ? round1((tf.tossWinnerWon / tf.decided) * 100) : null,
      choseBat: tf.choseBat,
      choseField: tf.choseField,
      choseBatWinPct: tf.choseBatDecided > 0 ? round1((tf.choseBatWins / tf.choseBatDecided) * 100) : null,
      choseFieldWinPct: tf.choseFieldDecided > 0 ? round1((tf.choseFieldWins / tf.choseFieldDecided) * 100) : null,
      batFirstWinPct: tf.decided > 0 ? round1((tf.batFirstWins / tf.decided) * 100) : null,
      chaseWinPct: tf.decided > 0 ? round1((tf.chaseWins / tf.decided) * 100) : null,
    }));

  // Deterministic summary findings & tactical plan
  const findings: string[] = [];
  const tacticalPlan: string[] = [];

  if (scopedMatches.length < 4) {
    findings.push(
      `Small sample (${scopedMatches.length} indexed ${effectiveFormat === "ALL" ? "" : effectiveFormat + " "}match${scopedMatches.length === 1 ? "" : "es"}); treat trends and percentages cautiously.`
    );
  }
  if (effectiveFormat !== "ALL" && venueBiasIndex !== null && avgFirstInnings !== null) {
    findings.push(
      `${venue} averages ${avgFirstInnings} in the 1st innings (${venueBiasIndex.toFixed(3)} venue bias vs indexed ${effectiveFormat} par of ${globalParMatchRuns} match runs).`
    );
  } else if (avgInningsRuns !== null) {
    findings.push(
      `Across ${scopedMatches.length} indexed match(es), teams average ${avgInningsRuns} runs per innings.`
    );
  }

  const pace = styles.find((s) => s.style === "pace");
  const spin = styles.find((s) => s.style === "spin");
  if (pace && spin && pace.balls >= 60 && spin.balls >= 60) {
    if (pace.economy !== null && spin.economy !== null) {
      const econLeader = pace.economy < spin.economy ? "Pace" : "Spin";
      findings.push(
        `Among classified bowlers, ${econLeader} is tighter (${pace.economy} RPO pace vs ${spin.economy} RPO spin; SR ${pace.strikeRate ?? "—"} vs ${spin.strikeRate ?? "—"}).`
      );
      tacticalPlan.push(
        `Note observed association (${econLeader} lower economy) alongside current match-day surface conditions before committing bowling shares — historical bowler success alone does not guarantee pitch assistance.`
      );
    }
  } else {
    findings.push(
      `Classified pace/spin sample is limited (${styleCoveragePct}% of balls classified); interpret style splits carefully.`
    );
  }

  if (decidedMatches >= 4) {
    const chasePct = round1((chaseWins / decidedMatches) * 100);
    findings.push(
      `In ${decidedMatches} decided matches, batting first won ${batFirstWins} (${round1((batFirstWins / decidedMatches) * 100)}%) and chasing won ${chaseWins} (${chasePct}%). Toss winners won ${tossWinnerWon} (${round1((tossWinnerWon / decidedMatches) * 100)}%).`
    );
    if (chasePct >= 62) {
      tacticalPlan.push(
        `Teams chasing have won ${chasePct}% here historically — weigh dew/pitch wear rather than relying solely on correlation.`
      );
    } else if (chasePct <= 38) {
      tacticalPlan.push(
        `Defending teams have held the upper hand (${round1((batFirstWins / decidedMatches) * 100)}% batting-first wins) — strong 1st-innings totals have been rewarded.`
      );
    }
  }

  if (chaseSupported && chaseAttempts.length >= 4) {
    const succPct = round1((wonChases.length / chaseAttempts.length) * 100);
    const avgSucc =
      wonChases.length > 0
        ? round1(wonChases.reduce((s, c) => s + c.chaseRuns, 0) / wonChases.length)
        : null;
    findings.push(
      `Reconciled chases: ${wonChases.length}/${chaseAttempts.length} won (${succPct}%)${avgSucc !== null ? `, averaging ${avgSucc} in successful chases` : ""}${dlsOrAdjustedExcluded > 0 ? ` (${dlsOrAdjustedExcluded} adjusted/DLS excluded)` : ""}.`
    );
  }

  if (tacticalPlan.length === 0) {
    tacticalPlan.push(
      `Pair historical venue averages with team matchup strengths and live toss/weather conditions before finalizing match plans.`
    );
  }

  const headline =
    effectiveFormat !== "ALL"
      ? `${venue} (${effectiveFormat}) — ${groundProfile}`
      : `${venue} — Multi-Format Venue Profile`;

  return {
    venue,
    city,
    selectedFormat,
    effectiveFormat,
    availableFormats,
    availableYears,
    selectedYear: effectiveYear,
    sampleTier: sample.tier,
    sampleLabel: sample.label,
    matchDateRange: {
      from: dates[0] || null,
      to: dates[dates.length - 1] || null,
    },
    overview: {
      indexedMatches: scopedMatches.length,
      decidedMatches,
      formatCounts: scopedFormatCounts,
      avgInningsRuns,
      globalParMatchRuns,
      avgMatchRuns,
      venueBiasIndex,
      groundProfile,
      groundProfileNote,
      highestInnings,
      lowestInnings,
      avgFirstInnings,
      avgSecondInnings,
      outcomes: {
        batFirstWins,
        chaseWins,
        ties,
        draws,
        noResults,
        otherDecided,
      },
    },
    batting: {
      inningsCount: allInningsRuns.length,
      avgRunsPerInnings: avgInningsRuns,
      avgWicketsLost,
      strikeRate,
      boundaryPct,
      dotPct,
      fours: totalFoursFromPhases,
      sixes: totalSixesFromPhases,
      firstInningsAvg: avgFirstInnings,
      secondInningsAvg: avgSecondInnings,
      highScoringPct,
      lowScoringPct,
      thresholds,
      tempoProfile,
      seasonTrends,
    },
    bowling: {
      styleCoveragePct,
      styles,
      phases,
      boundaryConcessionNote:
        "Per-bowler boundary concession counts are not stored in individual bowling records; boundary-concession % below reflects team bowling totals across each phase.",
      teamBoundaryConcessionPct: boundaryPct,
    },
    toss: {
      totalMatches: scopedMatches.length,
      decidedMatches,
      tossWinnerWon,
      tossWinnerWinPct: decidedMatches > 0 ? round1((tossWinnerWon / decidedMatches) * 100) : null,
      choseBat,
      choseField,
      choseBatDecided,
      choseBatWins,
      choseBatWinPct: choseBatDecided > 0 ? round1((choseBatWins / choseBatDecided) * 100) : null,
      choseFieldDecided,
      choseFieldWins,
      choseFieldWinPct: choseFieldDecided > 0 ? round1((choseFieldWins / choseFieldDecided) * 100) : null,
      batFirstWins,
      batFirstWinPct: decidedMatches > 0 ? round1((batFirstWins / decidedMatches) * 100) : null,
      chaseWins,
      chaseWinPct: decidedMatches > 0 ? round1((chaseWins / decidedMatches) * 100) : null,
      byFormat: tossByFormat,
    },
    chase: {
      supported: chaseSupported,
      unsupportedReason: chaseSupported
        ? null
        : effectiveFormat === "TEST"
        ? "Limited-overs chase target distributions apply to T20 and ODI only (Tests include 4th-innings draws and declarations)."
        : "Select T20 or ODI to inspect target-range chase distributions and phase run-rate splits.",
      reconciledMatches: chaseAttempts.length,
      dlsOrAdjustedExcluded,
      successfulChases: wonChases.length,
      unsuccessfulChases: lostChases.length,
      chaseSuccessPct:
        chaseAttempts.length > 0 ? round1((wonChases.length / chaseAttempts.length) * 100) : null,
      avgSuccessfulChase:
        wonChases.length > 0
          ? round1(wonChases.reduce((s, c) => s + c.chaseRuns, 0) / wonChases.length)
          : null,
      avgUnsuccessfulChase:
        lostChases.length > 0
          ? round1(lostChases.reduce((s, c) => s + c.chaseRuns, 0) / lostChases.length)
          : null,
      avgWicketsRemainingWon:
        wonChases.length > 0
          ? round1(
              wonChases.reduce((s, c) => s + Math.max(0, Math.min(10, 10 - c.chaseWickets)), 0) /
                wonChases.length
            )
          : null,
      scoreDistribution: chaseSupported
        ? buildScoreBuckets(effectiveFormat, firstInningsScores, secondInningsScores)
        : [],
      targetRanges: chaseSupported
        ? buildTargetRanges(
            effectiveFormat,
            chaseAttempts.map((c) => ({ target: c.target, won: c.won }))
          )
        : [],
      phaseRunRates: chaseSupported ? chasePhaseRunRates : [],
    },
    summary: {
      headline,
      findings,
      tacticalPlan,
    },
  };
}
