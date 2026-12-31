import type { RawInningSummary, RawPhasePacing, VenueStyleLabel } from "./venueEngine";

export interface OverPoint {
  over: number;
  runs: number;
  wickets: number;
}

export interface OverProgressionInning {
  inning?: number;
  team?: string;
  overs?: OverPoint[];
}

export interface ScorecardBatRow {
  name?: string;
  dismissal?: string;
  runs?: number;
  balls?: number;
  fours?: number;
  sixes?: number;
  sr?: number;
}

export interface ScorecardBowlRow {
  name?: string;
  overs?: number;
  maidens?: number;
  runs?: number;
  wickets?: number;
  wides?: number;
  noballs?: number;
  economy?: number;
}

export interface ScorecardInning {
  inning?: number;
  title?: string;
  score?: number;
  wickets?: number;
  overs?: number;
  batting?: ScorecardBatRow[];
  bowling?: ScorecardBowlRow[];
}

export interface RawMatchDetail {
  match_id: string;
  league: string;
  match_type: string | null;
  season: string | null;
  event_name: string | null;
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
  over_progression: OverProgressionInning[] | null;
  scorecard: ScorecardInning[] | null;
}

export interface RawMatchPlayerInning {
  match_id: string;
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

export interface OverDeltaPoint {
  over: number;
  cumRuns: number;
  cumWickets: number;
  overRuns: number;
  overWickets: number;
}

export interface TurningPointEvent {
  type: "scoring_burst" | "wicket_cluster" | "pressure_spell" | "acceleration";
  inning: number;
  team: string;
  overRange: string;
  title: string;
  detail: string;
  severity: "high" | "medium";
}

export interface TeamMatchComparison {
  team: string;
  isWinner: boolean;
  totalRuns: number;
  wicketsLost: number;
  extras: number;
  oversDisplay: number | null;
  runRate: number | null;
  batRuns: number;
  batBalls: number;
  batStrikeRate: number | null;
  batDotPct: number | null;
  fours: number;
  sixes: number;
  teamBoundaryPct: number | null;
  bowlBalls: number;
  bowlRunsConceded: number;
  bowlWicketsTaken: number;
  bowlEconomy: number | null;
  bowlDotPct: number | null;
  bowlStyles: Array<{
    style: VenueStyleLabel;
    balls: number;
    runs: number;
    wickets: number;
    economy: number | null;
    ballSharePct: number;
  }>;
  phases: Array<{
    key: "powerplay" | "middle" | "death";
    label: string;
    runs: number;
    balls: number;
    wickets: number;
    dots: number;
    fours: number;
    sixes: number;
    runRate: number | null;
    dotPct: number | null;
    boundaryPct: number | null;
  }>;
  historical: {
    formatMatches: number;
    batFirstWins: number;
    batFirstDecided: number;
    batFirstWinPct: number | null;
    chaseWins: number;
    chaseDecided: number;
    chaseWinPct: number | null;
  };
  strengths: string[];
  weaknesses: string[];
}

export interface ReconciliationCheck {
  inning: number;
  team: string;
  inningsTotal: number;
  batterRuns: number;
  extras: number;
  diff: number;
  reconciled: boolean;
  legalBalls: number;
  oversDisplay: number | null;
}

function r1(v: number): number {
  return Number(v.toFixed(1));
}
function r2(v: number): number {
  return Number(v.toFixed(2));
}

export function formatPhaseLabels(fmt: string): Record<"powerplay" | "middle" | "death", string> {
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

export function detectDlsFlag(match: RawMatchDetail): boolean {
  const fmt = (match.match_type || "").toUpperCase();
  if (fmt !== "T20" && fmt !== "ODI") return false;
  const rt = (match.result_text || "").toLowerCase();
  if (rt.includes("d/l") || rt.includes("dls") || rt.includes("duckworth")) return true;
  const inns = (Array.isArray(match.innings_summary) ? match.innings_summary : []).filter(
    (x, i) => Number(x.inning ?? i + 1) <= 2
  );
  if (inns.length < 2 || !match.winner) return false;
  const r1Val = Number(inns[0].runs ?? 0);
  const r2Val = Number(inns[1].runs ?? 0);
  const inn2Won = match.winner === inns[1].team;
  if (inn2Won && r2Val <= r1Val) return true;
  if (!inn2Won) {
    const mm = rt.match(/won by (\d+) run/);
    if (mm && Number(mm[1]) !== r1Val - r2Val) return true;
  }
  return false;
}

export function buildOverDeltas(
  match: RawMatchDetail
): Array<{ inning: number; team: string; points: OverDeltaPoint[] }> {
  const fmt = (match.match_type || "").toUpperCase();
  const raw = Array.isArray(match.over_progression) ? match.over_progression : [];
  const scoped =
    fmt === "T20" || fmt === "ODI"
      ? raw.filter((x, i) => Number(x.inning ?? i + 1) <= 2)
      : raw;

  return scoped.map((inn, idx) => {
    const pts = Array.isArray(inn.overs) ? inn.overs : [];
    let prevR = 0;
    let prevW = 0;
    const points: OverDeltaPoint[] = pts.map((p) => {
      const cumR = Number(p.runs ?? 0);
      const cumW = Number(p.wickets ?? 0);
      const overRuns = Math.max(0, cumR - prevR);
      const overWickets = Math.max(0, cumW - prevW);
      prevR = cumR;
      prevW = cumW;
      return {
        over: Number(p.over ?? 0),
        cumRuns: cumR,
        cumWickets: cumW,
        overRuns,
        overWickets,
      };
    });
    return {
      inning: Number(inn.inning ?? idx + 1),
      team: inn.team || `Innings ${idx + 1}`,
      points,
    };
  });
}

export function detectTurningPoints(
  fmt: string,
  overDeltas: Array<{ inning: number; team: string; points: OverDeltaPoint[] }>,
  teams: TeamMatchComparison[],
  partialFinalOvers?: Map<number, boolean>
): TurningPointEvent[] {
  const events: TurningPointEvent[] = [];
  const burstThreshold = fmt === "TEST" ? 12 : fmt === "ODI" ? 14 : 16;
  const quietMax = fmt === "TEST" ? 1 : 3;
  const showInnTag = fmt === "TEST" || overDeltas.length > 2;

  for (const inn of overDeltas) {
    const pts = inn.points;
    if (pts.length === 0) continue;
    const isFinalPartial = Boolean(partialFinalOvers?.get(inn.inning));
    const innPrefix = showInnTag ? `Inn ${inn.inning} · ` : "";

    // 1) Major scoring burst overs (top 2 bursts per innings above threshold)
    const bursts = [...pts]
      .filter((p) => p.overRuns >= burstThreshold)
      .sort((a, b) => b.overRuns - a.overRuns)
      .slice(0, 2);
    for (const b of bursts) {
      events.push({
        type: "scoring_burst",
        inning: inn.inning,
        team: inn.team,
        overRange: `${innPrefix}Over ${b.over}`,
        title: `Scoring burst (${b.overRuns} runs)`,
        detail: `${inn.team} added ${b.overRuns} runs in over ${b.over}${b.overWickets > 0 ? ` (${b.overWickets} wkt)` : ""}.`,
        severity: b.overRuns >= burstThreshold + 4 ? "high" : "medium",
      });
    }

    // 2) Wicket clusters (>= 2 wickets in one over)
    for (const p of pts) {
      if (p.overWickets >= 2) {
        events.push({
          type: "wicket_cluster",
          inning: inn.inning,
          team: inn.team,
          overRange: `${innPrefix}Over ${p.over}`,
          title: `Wicket cluster (${p.overWickets} wkts)`,
          detail: `${inn.team} lost ${p.overWickets} wickets in over ${p.over} for ${p.overRuns} runs.`,
          severity: p.overWickets >= 3 ? "high" : "medium",
        });
      }
    }

    // 3) Sustained pressure spells (3+ consecutive COMPLETED quiet overs with <= quietMax runs)
    const completeLen = isFinalPartial ? Math.max(0, pts.length - 1) : pts.length;
    let runStart = -1;
    let runSum = 0;
    let runWkts = 0;
    let emittedPressure = false;
    for (let i = 0; i <= completeLen; i++) {
      const quiet = i < completeLen && pts[i].overRuns <= quietMax;
      if (quiet) {
        if (runStart === -1) {
          runStart = i;
          runSum = 0;
          runWkts = 0;
        }
        runSum += pts[i].overRuns;
        runWkts += pts[i].overWickets;
      } else {
        const len = runStart >= 0 ? i - runStart : 0;
        if (len >= 3 && !emittedPressure) {
          events.push({
            type: "pressure_spell",
            inning: inn.inning,
            team: inn.team,
            overRange: `${innPrefix}Overs ${pts[runStart].over}–${pts[i - 1].over}`,
            title: `Dot-pressure squeeze (${len} overs)`,
            detail: `${inn.team} scored only ${runSum} runs across ${len} consecutive overs (${runWkts} wkt${runWkts === 1 ? "" : "s"}).`,
            severity: len >= 4 || runWkts >= 1 ? "high" : "medium",
          });
          emittedPressure = true;
        }
        runStart = -1;
      }
    }
  }

  // 4) Phase acceleration shifts (T20/ODI)
  if (fmt === "T20" || fmt === "ODI") {
    for (const tm of teams) {
      const pp = tm.phases.find((p) => p.key === "powerplay");
      const mid = tm.phases.find((p) => p.key === "middle");
      const death = tm.phases.find((p) => p.key === "death");
      if (mid?.runRate && death?.runRate && death.balls >= 12) {
        const jump = r2(death.runRate - mid.runRate);
        if (jump >= 2.5) {
          events.push({
            type: "acceleration",
            inning: 0,
            team: tm.team,
            overRange: death.label,
            title: `Death-overs surge (+${jump} RPO)`,
            detail: `${tm.team} accelerated from ${mid.runRate} RPO in the middle to ${death.runRate} RPO at the death.`,
            severity: jump >= 4 ? "high" : "medium",
          });
        }
      } else if (pp?.runRate && mid?.runRate && mid.balls >= 24 && mid.runRate - pp.runRate >= 2.2) {
        const jump = r2(mid.runRate - pp.runRate);
        events.push({
          type: "acceleration",
          inning: 0,
          team: tm.team,
          overRange: mid.label,
          title: `Middle-overs lift (+${jump} RPO)`,
          detail: `${tm.team} raised tempo from ${pp.runRate} RPO in the powerplay to ${mid.runRate} RPO in the middle.`,
          severity: "medium",
        });
      }
    }
  }

  return events.slice(0, 10);
}

export function buildReconciliation(
  match: RawMatchDetail,
  playerInnings: RawMatchPlayerInning[]
): ReconciliationCheck[] {
  const inns = Array.isArray(match.innings_summary) ? match.innings_summary : [];
  return inns.map((inn, idx) => {
    const innNo = Number(inn.inning ?? idx + 1);
    const team = inn.team || `Innings ${innNo}`;
    const total = Number(inn.runs ?? 0);
    const extras = Number(inn.extras ?? 0);
    const batRows = playerInnings.filter(
      (p) => Number(p.inning_number) === innNo && (p.team === team || !p.team)
    );
    const batterRuns = batRows.reduce((s, p) => s + Number(p.bat_runs || 0), 0);
    const diff = total - (batterRuns + extras);
    const ov = inn.overs !== undefined && inn.overs !== null ? Number(inn.overs) : null;
    const legalBalls =
      ov !== null && Number.isFinite(ov)
        ? Math.floor(ov) * 6 + Math.round((ov - Math.floor(ov)) * 10)
        : 0;
    return {
      inning: innNo,
      team,
      inningsTotal: total,
      batterRuns,
      extras,
      diff,
      reconciled: diff === 0,
      legalBalls,
      oversDisplay: ov,
    };
  });
}

export function buildTeamComparisons(params: {
  match: RawMatchDetail;
  playerInnings: RawMatchPlayerInning[];
  styleMap: Map<string, VenueStyleLabel>;
  teamHistoryMap: Map<
    string,
    {
      formatMatches: number;
      batFirstWins: number;
      batFirstDecided: number;
      chaseWins: number;
      chaseDecided: number;
    }
  >;
}): TeamMatchComparison[] {
  const { match, playerInnings, styleMap, teamHistoryMap } = params;
  const fmt = (match.match_type || "T20").toUpperCase();
  const labels = formatPhaseLabels(fmt);
  const innsAll = Array.isArray(match.innings_summary) ? match.innings_summary : [];
  const inns =
    fmt === "T20" || fmt === "ODI"
      ? innsAll.filter((x, i) => Number(x.inning ?? i + 1) <= 2)
      : innsAll;
  const ppAll = Array.isArray(match.phase_pacing) ? match.phase_pacing : [];
  const ppList =
    fmt === "T20" || fmt === "ODI"
      ? ppAll.filter((x, i) => Number(x.inning ?? i + 1) <= 2)
      : ppAll;

  const teamNames = Array.from(
    new Set([match.team_1, match.team_2].filter((t): t is string => Boolean(t)))
  );

  return teamNames.map((team) => {
    const teamInns = inns.filter((x) => x.team === team);
    const totalRuns = teamInns.reduce((s, x) => s + Number(x.runs ?? 0), 0);
    const wicketsLost = teamInns.reduce((s, x) => s + Number(x.wickets ?? 0), 0);
    const extras = teamInns.reduce((s, x) => s + Number(x.extras ?? 0), 0);
    const legalBallsFromOv = teamInns.reduce((s, x) => {
      const ov = Number(x.overs ?? 0);
      return s + Math.floor(ov) * 6 + Math.round((ov - Math.floor(ov)) * 10);
    }, 0);
    const runRate = legalBallsFromOv > 0 ? r2((totalRuns * 6) / legalBallsFromOv) : null;
    const oversDisplay =
      teamInns.length === 1 && teamInns[0].overs !== undefined
        ? Number(teamInns[0].overs)
        : legalBallsFromOv > 0
        ? Number(`${Math.floor(legalBallsFromOv / 6)}.${legalBallsFromOv % 6}`)
        : null;

    // Exclude super over player innings (>2) in limited overs
    const validPI = playerInnings.filter((p) =>
      fmt === "T20" || fmt === "ODI" ? Number(p.inning_number) <= 2 : true
    );
    const batPI = validPI.filter((p) => p.team === team);
    const bowlPI = validPI.filter((p) => p.team === team && Number(p.bowl_balls || 0) > 0);

    const batRuns = batPI.reduce((s, p) => s + Number(p.bat_runs || 0), 0);
    const batBalls = batPI.reduce((s, p) => s + Number(p.bat_balls || 0), 0);
    const batDots = batPI.reduce((s, p) => s + Number(p.bat_dots || 0), 0);
    const fours = batPI.reduce((s, p) => s + Number(p.fours || 0), 0);
    const sixes = batPI.reduce((s, p) => s + Number(p.sixes || 0), 0);

    const bowlBalls = bowlPI.reduce((s, p) => s + Number(p.bowl_balls || 0), 0);
    const bowlRunsConceded = bowlPI.reduce((s, p) => s + Number(p.bowl_runs || 0), 0);
    const bowlWicketsTaken = bowlPI.reduce((s, p) => s + Number(p.bowl_wickets || 0), 0);
    const bowlDots = bowlPI.reduce((s, p) => s + Number(p.bowl_dots || 0), 0);

    // Bowling style breakdown (Pace / Spin / Unknown)
    const stAcc: Record<VenueStyleLabel, { balls: number; runs: number; wickets: number }> = {
      pace: { balls: 0, runs: 0, wickets: 0 },
      spin: { balls: 0, runs: 0, wickets: 0 },
      unclassified: { balls: 0, runs: 0, wickets: 0 },
    };
    for (const bp of bowlPI) {
      const st = styleMap.get(bp.player) || "unclassified";
      stAcc[st].balls += Number(bp.bowl_balls || 0);
      stAcc[st].runs += Number(bp.bowl_runs || 0);
      stAcc[st].wickets += Number(bp.bowl_wickets || 0);
    }
    const bowlStyles = (["pace", "spin", "unclassified"] as VenueStyleLabel[]).map((st) => {
      const a = stAcc[st];
      return {
        style: st,
        balls: a.balls,
        runs: a.runs,
        wickets: a.wickets,
        economy: a.balls > 0 ? r2((a.runs * 6) / a.balls) : null,
        ballSharePct: bowlBalls > 0 ? r1((a.balls / bowlBalls) * 100) : 0,
      };
    });

    // Phase-wise batting breakdown
    const teamPP = ppList.filter((p) => p.team === team);
    const phaseKeys: Array<"powerplay" | "middle" | "death"> = ["powerplay", "middle", "death"];
    const phases = phaseKeys.map((pk) => {
      let runs = 0,
        balls = 0,
        wickets = 0,
        dots = 0,
        pf = 0,
        ps = 0;
      for (const pp of teamPP) {
        const b = pp.phases?.[pk];
        if (!b) continue;
        runs += Number(b.runs || 0);
        balls += Number(b.balls || 0);
        wickets += Number(b.wickets || 0);
        dots += Number(b.dots || 0);
        pf += Number(b.fours || 0);
        ps += Number(b.sixes || 0);
      }
      return {
        key: pk,
        label: labels[pk],
        runs,
        balls,
        wickets,
        dots,
        fours: pf,
        sixes: ps,
        runRate: balls > 0 ? r2((runs * 6) / balls) : null,
        dotPct: balls > 0 ? r1((dots / balls) * 100) : null,
        boundaryPct: balls > 0 ? r1(((pf + ps) / balls) * 100) : null,
      };
    });

    const hist = teamHistoryMap.get(team) || {
      formatMatches: 0,
      batFirstWins: 0,
      batFirstDecided: 0,
      chaseWins: 0,
      chaseDecided: 0,
    };

    const teamBoundaryPct =
      legalBallsFromOv > 0 ? r1(((fours + sixes) / legalBallsFromOv) * 100) : null;
    const batStrikeRate = batBalls > 0 ? r1((batRuns / batBalls) * 100) : null;
    const batDotPct = batBalls > 0 ? r1((batDots / batBalls) * 100) : null;
    const bowlEconomy = bowlBalls > 0 ? r2((bowlRunsConceded * 6) / bowlBalls) : null;
    const bowlDotPct = bowlBalls > 0 ? r1((bowlDots / bowlBalls) * 100) : null;

    // Factual strengths & weaknesses
    const strengths: string[] = [];
    const weaknesses: string[] = [];
    if (batDotPct !== null && batDotPct <= (fmt === "T20" ? 32 : fmt === "ODI" ? 46 : 68)) {
      strengths.push(`Low batting dot % (${batDotPct}%) kept scoreboard moving.`);
    } else if (batDotPct !== null && batDotPct >= (fmt === "T20" ? 45 : fmt === "ODI" ? 58 : 78)) {
      weaknesses.push(`High batting dot % (${batDotPct}%) limited scoring tempo.`);
    }
    if (bowlDotPct !== null && bowlDotPct >= (fmt === "T20" ? 42 : fmt === "ODI" ? 56 : 76)) {
      strengths.push(`Strong bowling dot-ball control (${bowlDotPct}%).`);
    }
    const death = phases.find((p) => p.key === "death");
    if (death && death.balls >= 12 && death.runRate !== null) {
      if (fmt === "T20" && death.runRate >= 10.5) {
        strengths.push(`Explosive death batting (${death.runRate} RPO).`);
      } else if (fmt === "T20" && death.runRate <= 7.0) {
        weaknesses.push(`Subdued death-overs output (${death.runRate} RPO).`);
      }
    }
    if (bowlWicketsTaken >= 8 && fmt !== "TEST") {
      strengths.push(`Disciplined wicket-taking bowling (${bowlWicketsTaken} wickets).`);
    }
    if (extras >= (fmt === "T20" ? 14 : 25)) {
      weaknesses.push(`Conceded/received ${extras} extras in this match.`);
    }

    return {
      team,
      isWinner: Boolean(match.winner && match.winner === team),
      totalRuns,
      wicketsLost,
      extras,
      oversDisplay,
      runRate,
      batRuns,
      batBalls,
      batStrikeRate,
      batDotPct,
      fours,
      sixes,
      teamBoundaryPct,
      bowlBalls,
      bowlRunsConceded,
      bowlWicketsTaken,
      bowlEconomy,
      bowlDotPct,
      bowlStyles,
      phases,
      historical: {
        ...hist,
        batFirstWinPct:
          hist.batFirstDecided > 0 ? r1((hist.batFirstWins / hist.batFirstDecided) * 100) : null,
        chaseWinPct:
          hist.chaseDecided > 0 ? r1((hist.chaseWins / hist.chaseDecided) * 100) : null,
      },
      strengths,
      weaknesses,
    };
  });
}

export function buildMatchAssessment(params: {
  match: RawMatchDetail;
  teams: TeamMatchComparison[];
  topBatters: Array<{ player: string; team: string; runs: number; balls: number; sr: number | null }>;
  topBowlers: Array<{ player: string; team: string; wickets: number; runs: number; overs: string; economy: number | null }>;
  turningPoints: TurningPointEvent[];
  venueBiasIndex: number | null;
  venueMatches: number;
  isDls: boolean;
}): { observedFacts: string[]; interpretations: string[] } {
  const { match, teams, topBatters, topBowlers, turningPoints, venueBiasIndex, venueMatches, isDls } = params;
  const observedFacts: string[] = [];
  const interpretations: string[] = [];

  if (match.winner) {
    observedFacts.push(
      `${match.result_text || `${match.winner} won`}${isDls ? " (rain/adjusted-target result detected)" : ""}.`
    );
  } else {
    observedFacts.push(`Result: ${match.result_text || "No winner recorded"}.`);
  }

  if (topBatters[0]) {
    const b = topBatters[0];
    observedFacts.push(
      `Leading scorer: ${b.player} (${b.team}) — ${b.runs} off ${b.balls} balls (SR ${b.sr ?? "—"}).`
    );
  }
  if (topBowlers[0]) {
    const bw = topBowlers[0];
    observedFacts.push(
      `Leading wicket-taker: ${bw.player} (${bw.team}) — ${bw.wickets}/${bw.runs} in ${bw.overs} ov (Econ ${bw.economy ?? "—"}).`
    );
  }

  if (teams.length === 2) {
    const [a, b] = teams;
    if (a.batDotPct !== null && b.batDotPct !== null && Math.abs(a.batDotPct - b.batDotPct) >= 5) {
      const tighter = a.batDotPct < b.batDotPct ? a : b;
      const looser = tighter === a ? b : a;
      interpretations.push(
        `${tighter.team} controlled rotation more effectively (${tighter.batDotPct}% dot balls vs ${looser.batDotPct}% for ${looser.team}).`
      );
    }
    const fmt = (match.match_type || "T20").toUpperCase();
    const keyPhase = fmt === "TEST" ? "middle" : "death";
    const pa = a.phases.find((p) => p.key === keyPhase);
    const pb = b.phases.find((p) => p.key === keyPhase);
    if (pa?.runRate !== null && pa?.runRate !== undefined && pb?.runRate !== null && pb?.runRate !== undefined && pa.balls >= 12 && pb.balls >= 12) {
      const diff = r2(pa.runRate - pb.runRate);
      if (Math.abs(diff) >= 1.5) {
        const edge = diff > 0 ? a : b;
        interpretations.push(
          `${edge.team} held a +${Math.abs(diff)} RPO edge in ${pa.label} (${diff > 0 ? pa.runRate : pb.runRate} vs ${diff > 0 ? pb.runRate : pa.runRate} RPO).`
        );
      }
    }
  }

  if (turningPoints[0]) {
    interpretations.push(
      `Key recorded swing: ${turningPoints[0].title} (${turningPoints[0].team}, ${turningPoints[0].overRange}).`
    );
  }

  if (venueBiasIndex !== null && venueMatches >= 4) {
    interpretations.push(
      `Historical context (${venueMatches} indexed ${match.match_type} matches at ${match.venue}): venue bias ${venueBiasIndex.toFixed(3)} vs format par.`
    );
  } else if (venueMatches > 0) {
    interpretations.push(
      `Venue history at ${match.venue} has only ${venueMatches} indexed ${match.match_type} match(es); avoid strong ground-bias generalizations.`
    );
  }

  return { observedFacts, interpretations };
}
