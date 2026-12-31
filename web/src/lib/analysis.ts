export interface PhaseBucket {
  runs: number;
  wickets: number;
  balls: number;
  dots: number;
  fours: number;
  sixes: number;
  run_rate: number;
}

export interface MatchPhasePacing {
  inning: number;
  team: string;
  phases: {
    powerplay: PhaseBucket;
    middle: PhaseBucket;
    death: PhaseBucket;
  };
}

export interface InningsSummaryItem {
  inning: number;
  team: string;
  runs: number;
  wickets: number;
  overs: number;
  extras: number;
  run_rate: number;
}

export interface OverPoint {
  over: number;
  runs: number;
  wickets: number;
}

export interface CricsheetMatch {
  match_id: string;
  league: string;
  match_type: string | null;
  gender: string | null;
  season: string | null;
  event_name: string | null;
  match_date: string | null;
  venue: string | null;
  city: string | null;
  team_1: string;
  team_2: string;
  toss_winner: string | null;
  toss_decision: string | null;
  winner: string | null;
  result_text: string | null;
  overs_limit: number | null;
  innings_summary: InningsSummaryItem[] | null;
  phase_pacing: MatchPhasePacing[] | null;
  over_progression: { inning: number; team: string; overs: OverPoint[] }[] | null;
}

export interface PlayerInningRow {
  id: string;
  match_id: string;
  league: string;
  match_type: string | null;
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

export const LEAGUE_LABELS: Record<string, string> = {
  all: "All Leagues",
  ipl: "IPL",
  t20s: "T20I",
  odis: "ODI",
  tests: "Tests",
  bbl: "Big Bash",
  wpl: "WPL",
  psl: "PSL",
  cpl: "CPL",
  sat: "SA20",
  ilt: "ILT20",
  hnd: "The Hundred",
  sma: "Syed Mushtaq Ali",
};

export interface AggregatedPhase {
  runs: number;
  balls: number;
  wickets: number;
  dots: number;
  fours: number;
  sixes: number;
  runRate: number;
  dotPct: number;
  boundaryPct: number;
}

function finalizePhase(
  acc: { runs: number; balls: number; wickets: number; dots: number; fours: number; sixes: number }
): AggregatedPhase {
  const overs = acc.balls / 6;
  return {
    ...acc,
    runRate: overs > 0 ? Number((acc.runs / overs).toFixed(2)) : 0,
    dotPct: acc.balls > 0 ? Number(((acc.dots / acc.balls) * 100).toFixed(1)) : 0,
    boundaryPct:
      acc.balls > 0 ? Number((((acc.fours + acc.sixes) / acc.balls) * 100).toFixed(1)) : 0,
  };
}

export function computePhaseBreakdown(
  matches: CricsheetMatch[],
  teamFilter?: string
): { powerplay: AggregatedPhase; middle: AggregatedPhase; death: AggregatedPhase } {
  const totals = {
    powerplay: { runs: 0, balls: 0, wickets: 0, dots: 0, fours: 0, sixes: 0 },
    middle: { runs: 0, balls: 0, wickets: 0, dots: 0, fours: 0, sixes: 0 },
    death: { runs: 0, balls: 0, wickets: 0, dots: 0, fours: 0, sixes: 0 },
  };

  for (const m of matches) {
    for (const p of m.phase_pacing || []) {
      if (teamFilter && p.team !== teamFilter) continue;
      for (const phaseKey of ["powerplay", "middle", "death"] as const) {
        const b = p.phases?.[phaseKey];
        if (!b) continue;
        totals[phaseKey].runs += b.runs || 0;
        totals[phaseKey].balls += b.balls || 0;
        totals[phaseKey].wickets += b.wickets || 0;
        totals[phaseKey].dots += b.dots || 0;
        totals[phaseKey].fours += b.fours || 0;
        totals[phaseKey].sixes += b.sixes || 0;
      }
    }
  }

  return {
    powerplay: finalizePhase(totals.powerplay),
    middle: finalizePhase(totals.middle),
    death: finalizePhase(totals.death),
  };
}

export function computeOverCurve(
  matches: CricsheetMatch[],
  teamFilter?: string
): { over: number; avgRuns: number; samples: number }[] {
  const byOver = new Map<number, { sum: number; count: number }>();
  const isOdiScoped =
    matches.length > 0 && matches.every((m) => (m.match_type || "").toUpperCase() === "ODI");
  const maxOverCap = isOdiScoped ? 50 : 20;

  for (const m of matches) {
    for (const prog of m.over_progression || []) {
      if (teamFilter && prog.team !== teamFilter) continue;
      for (const pt of prog.overs || []) {
        if (pt.over > maxOverCap) continue;
        const entry = byOver.get(pt.over) || { sum: 0, count: 0 };
        entry.sum += pt.runs;
        entry.count += 1;
        byOver.set(pt.over, entry);
      }
    }
  }

  return Array.from(byOver.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([over, val]) => ({
      over,
      avgRuns: Number((val.sum / val.count).toFixed(1)),
      samples: val.count,
    }));
}

export interface TeamInsight {
  team: string;
  matches: number;
  wins: number;
  winPct: number;
  batFirstWins: number;
  batFirstPlayed: number;
  chaseWins: number;
  chasePlayed: number;
  tossWinPct: number;
  phases: { powerplay: AggregatedPhase; middle: AggregatedPhase; death: AggregatedPhase };
  strengths: string[];
  weaknesses: string[];
}

export function computeTeamInsights(
  matches: CricsheetMatch[],
  team: string,
  baselinePhases: { powerplay: AggregatedPhase; middle: AggregatedPhase; death: AggregatedPhase }
): TeamInsight {
  const teamMatches = matches.filter((m) => m.team_1 === team || m.team_2 === team);
  let wins = 0;
  let batFirstPlayed = 0;
  let batFirstWins = 0;
  let chasePlayed = 0;
  let chaseWins = 0;
  let tossMatches = 0;
  let tossWins = 0;

  for (const m of teamMatches) {
    if (m.winner === team) wins += 1;
    if (m.toss_winner) {
      tossMatches += 1;
      if (m.toss_winner === team) tossWins += 1;
    }
    const firstInn = (m.innings_summary || []).find((i) => i.inning === 1);
    if (firstInn && m.winner) {
      if (firstInn.team === team) {
        batFirstPlayed += 1;
        if (m.winner === team) batFirstWins += 1;
      } else {
        chasePlayed += 1;
        if (m.winner === team) chaseWins += 1;
      }
    }
  }

  const phases = computePhaseBreakdown(teamMatches, team);
  const strengths: string[] = [];
  const weaknesses: string[] = [];

  const checkPhase = (label: string, key: "powerplay" | "middle" | "death") => {
    const t = phases[key];
    const b = baselinePhases[key];
    if (t.balls < 18 || b.balls < 18) return;
    const diff = Number((t.runRate - b.runRate).toFixed(2));
    if (diff >= 0.45) {
      strengths.push(`${label}: ${t.runRate} RR (+${diff} vs avg), ${t.boundaryPct}% boundary balls`);
    } else if (diff <= -0.45) {
      weaknesses.push(`${label}: ${t.runRate} RR (${diff} vs avg), ${t.dotPct}% dot balls`);
    }
  };

  checkPhase("Powerplay", "powerplay");
  checkPhase("Middle overs", "middle");
  checkPhase("Death overs", "death");

  if (chasePlayed >= 2) {
    const pct = Math.round((chaseWins / chasePlayed) * 100);
    if (pct >= 60) strengths.push(`Strong chaser: won ${chaseWins}/${chasePlayed} (${pct}%) batting second`);
    else if (pct <= 40) weaknesses.push(`Chase pressure: won only ${chaseWins}/${chasePlayed} (${pct}%) chasing`);
  }
  if (batFirstPlayed >= 2) {
    const pct = Math.round((batFirstWins / batFirstPlayed) * 100);
    if (pct >= 60) strengths.push(`Defends totals well: won ${batFirstWins}/${batFirstPlayed} (${pct}%) batting first`);
    else if (pct <= 40) weaknesses.push(`Defending dip: won only ${batFirstWins}/${batFirstPlayed} (${pct}%) batting first`);
  }

  if (strengths.length === 0) {
    strengths.push(`Balanced scoring across phases (${phases.powerplay.runRate} / ${phases.middle.runRate} / ${phases.death.runRate} RR)`);
  }
  if (weaknesses.length === 0) {
    weaknesses.push("No major phase drop-off detected against the selected sample average");
  }

  return {
    team,
    matches: teamMatches.length,
    wins,
    winPct: teamMatches.length > 0 ? Math.round((wins / teamMatches.length) * 100) : 0,
    batFirstWins,
    batFirstPlayed,
    chaseWins,
    chasePlayed,
    tossWinPct: tossMatches > 0 ? Math.round((tossWins / tossMatches) * 100) : 0,
    phases,
    strengths,
    weaknesses,
  };
}

export interface VenueStat {
  venue: string;
  city: string | null;
  matches: number;
  avgFirstInnings: number;
  avgSecondInnings: number;
  highestTotal: number;
  batFirstWins: number;
  chaseWins: number;
}

export function computeVenueStats(matches: CricsheetMatch[]): VenueStat[] {
  const map = new Map<
    string,
    {
      venue: string;
      city: string | null;
      matches: number;
      firstSum: number;
      firstCnt: number;
      secondSum: number;
      secondCnt: number;
      highestTotal: number;
      batFirstWins: number;
      chaseWins: number;
    }
  >();

  for (const m of matches) {
    const venue = m.venue || "Unknown Venue";
    const entry = map.get(venue) || {
      venue,
      city: m.city,
      matches: 0,
      firstSum: 0,
      firstCnt: 0,
      secondSum: 0,
      secondCnt: 0,
      highestTotal: 0,
      batFirstWins: 0,
      chaseWins: 0,
    };
    entry.matches += 1;

    const inn1 = (m.innings_summary || []).find((i) => i.inning === 1);
    const inn2 = (m.innings_summary || []).find((i) => i.inning === 2);

    if (inn1) {
      entry.firstSum += inn1.runs;
      entry.firstCnt += 1;
      entry.highestTotal = Math.max(entry.highestTotal, inn1.runs);
      if (m.winner) {
        if (m.winner === inn1.team) entry.batFirstWins += 1;
        else entry.chaseWins += 1;
      }
    }
    if (inn2) {
      entry.secondSum += inn2.runs;
      entry.secondCnt += 1;
      entry.highestTotal = Math.max(entry.highestTotal, inn2.runs);
    }

    map.set(venue, entry);
  }

  return Array.from(map.values())
    .map((v) => ({
      venue: v.venue,
      city: v.city,
      matches: v.matches,
      avgFirstInnings: v.firstCnt > 0 ? Math.round(v.firstSum / v.firstCnt) : 0,
      avgSecondInnings: v.secondCnt > 0 ? Math.round(v.secondSum / v.secondCnt) : 0,
      highestTotal: v.highestTotal,
      batFirstWins: v.batFirstWins,
      chaseWins: v.chaseWins,
    }))
    .sort((a, b) => b.matches - a.matches || b.avgFirstInnings - a.avgFirstInnings);
}
