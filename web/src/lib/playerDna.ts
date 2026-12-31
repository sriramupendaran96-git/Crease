export type PlayerRole = "batter" | "bowler" | "all-rounder";
export type SampleTier = "established" | "moderate" | "emerging";

export interface DnaAxis {
  label: string;
  score: number; // 0-100
  detail: string;
}

export interface BattingSummary {
  matches: number;
  innings: number;
  notOuts: number;
  runs: number;
  balls: number;
  dismissals: number;
  fours: number;
  sixes: number;
  dots: number;
  highScore: number;
  thirties: number;
  fifties: number;
  hundreds: number;
  average: number | null;
  strikeRate: number | null;
  bpd: number | null;
  bpb: number | null;
  dotPct: number | null;
  boundaryPct: number | null;
  boundaryRunPct: number | null;
  rotationIndex: number | null;
  ppBalls: number;
  ppRuns: number;
  ppSr: number | null;
  midBalls: number;
  midRuns: number;
  midSr: number | null;
  deathBalls: number;
  deathRuns: number;
  deathSr: number | null;
  phaseShiftMidVsPp: number | null;
  phaseShiftDeathVsMid: number | null;
  phaseShiftDeathVsPp: number | null;
  adjStrikeRate?: number | null;
  adjBpd?: number | null;
  adjBpb?: number | null;
  adjRotationIndex?: number | null;
}

export interface BowlingPhaseStat {
  label: string;
  balls: number;
  runs: number;
  wickets: number;
  spells: number;
  economy: number | null;
  strikeRate: number | null;
}

export interface BowlingSummary {
  style: string | null;
  balls: number;
  overs: string;
  runs: number;
  wickets: number;
  dots: number;
  maidens: number;
  wides: number;
  noballs: number;
  economy: number | null;
  average: number | null;
  strikeRate: number | null;
  dotPct: number | null;
  wicketPct: number | null;
  bestFigures: string | null;
  phases: BowlingPhaseStat[];
}

export interface PlayerDnaResult {
  mode: "batting" | "bowling";
  archetype: string;
  overallRating: number; // 0-100
  sampleTier: SampleTier;
  axes: DnaAxis[];
}

function clamp(val: number, min = 0, max = 100): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function scale(val: number | null | undefined, low: number, high: number): number {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return 40;
  if (high === low) return 50;
  return clamp(((Number(val) - low) / (high - low)) * 100);
}

export function detectPlayerRole(batBalls: number, bowlBalls: number): PlayerRole {
  if (bowlBalls > 0 && batBalls === 0) return "bowler";
  if (bowlBalls >= 60 && batBalls >= 60) {
    if (bowlBalls >= batBalls * 2.2) return "bowler";
    if (batBalls >= bowlBalls * 2.5) return "batter";
    return "all-rounder";
  }
  if (bowlBalls >= 30 && bowlBalls > batBalls) return "bowler";
  if (bowlBalls >= 30 && batBalls >= 30) return "all-rounder";
  return "batter";
}

export function classifySampleTier(primaryBalls: number, format: string): SampleTier {
  const isTest = format === "TEST";
  if (primaryBalls >= (isTest ? 400 : 180)) return "established";
  if (primaryBalls >= (isTest ? 120 : 60)) return "moderate";
  return "emerging";
}

export function computePlayerDna(
  role: PlayerRole,
  format: string,
  batting: BattingSummary,
  bowling: BowlingSummary | null
): PlayerDnaResult {
  const isTest = format === "TEST";
  const isODI = format === "ODI";

  const useBowling = role === "bowler" && bowling && bowling.balls > 0;
  const primaryBalls = useBowling ? bowling!.balls : batting.balls;
  const sampleTier = classifySampleTier(primaryBalls, format);

  if (useBowling && bowling) {
    const econLow = isTest ? 2.2 : isODI ? 4.3 : 6.2;
    const econHigh = isTest ? 4.5 : isODI ? 7.2 : 10.8;
    const srLow = isTest ? 38 : isODI ? 26 : 12;
    const srHigh = isTest ? 85 : isODI ? 55 : 30;

    const containment = 100 - scale(bowling.economy, econLow, econHigh);
    const penetration = 100 - scale(bowling.strikeRate, srLow, srHigh);
    const pressure = scale(bowling.dotPct, isTest ? 60 : isODI ? 42 : 24, isTest ? 86 : isODI ? 66 : 52);

    const pp = bowling.phases[0];
    const death = bowling.phases[2];
    const ppScore =
      pp && pp.balls >= 12
        ? clamp(0.6 * (100 - scale(pp.economy, econLow, econHigh)) + 0.4 * Math.min(100, pp.wickets * 12))
        : 50;
    const deathScore =
      death && death.balls >= 12
        ? clamp(0.65 * (100 - scale(death.economy, econLow + 0.5, econHigh + 2.2)) + 0.35 * Math.min(100, death.wickets * 12))
        : 50;

    const overs = bowling.balls / 6;
    const extrasPerOver = overs > 0 ? (bowling.wides + bowling.noballs) / overs : 0;
    const discipline = 100 - scale(extrasPerOver, 0.05, isTest ? 0.45 : 1.1);

    const overallRating = clamp(
      containment * 0.24 +
        penetration * 0.26 +
        pressure * 0.18 +
        ppScore * 0.11 +
        deathScore * 0.11 +
        discipline * 0.1
    );

    let archetype = "Balanced Bowler";
    if (penetration >= 72 && deathScore >= 65 && !isTest) archetype = "Death Specialist";
    else if (penetration >= 70 && ppScore >= 65) archetype = "Powerplay Strike Bowler";
    else if (containment >= 74 && pressure >= 68) archetype = "Economical Enforcer";
    else if (penetration >= 72) archetype = "Wicket-Taking Threat";
    else if (bowling.style === "spin" && containment >= 62) archetype = "Middle-Overs Controller";

    return {
      mode: "bowling",
      archetype,
      overallRating,
      sampleTier,
      axes: [
        { label: "Contain", score: containment, detail: `Econ ${bowling.economy ?? "—"}` },
        { label: "Wickets", score: penetration, detail: `SR ${bowling.strikeRate ?? "—"}` },
        { label: "Pressure", score: pressure, detail: `${bowling.dotPct ?? "—"}% dots` },
        { label: "Powerplay", score: ppScore, detail: `Econ ${pp?.economy ?? "—"}` },
        { label: "Death", score: deathScore, detail: `Econ ${death?.economy ?? "—"}` },
        { label: "Control", score: discipline, detail: `${extrasPerOver.toFixed(2)} ext/ov` },
      ],
    };
  }

  // Batting DNA (also primary lens for Batters & All-Rounders)
  const srLow = isTest ? 38 : isODI ? 72 : 108;
  const srHigh = isTest ? 82 : isODI ? 122 : 178;
  const bpbBest = isTest ? 8 : isODI ? 6 : 4.2;
  const bpbWorst = isTest ? 22 : isODI ? 15 : 10.5;
  const bpdLow = isTest ? 22 : isODI ? 20 : 12;
  const bpdHigh = isTest ? 80 : isODI ? 62 : 34;

  const tempo = scale(batting.strikeRate, srLow, srHigh);
  const power = 100 - scale(batting.bpb, bpbBest, bpbWorst);
  const consistency = scale(batting.bpd, bpdLow, bpdHigh);
  const rotation = scale(batting.rotationIndex, 0.25, 0.68);
  const finishing =
    batting.deathBalls >= 12 && batting.deathSr !== null
      ? scale(batting.deathSr, srLow + 10, srHigh + (isTest ? 10 : 40))
      : clamp(tempo * 0.75 + power * 0.25);
  const impact = clamp(
    tempo * 0.24 + power * 0.22 + consistency * 0.22 + rotation * 0.16 + finishing * 0.16
  );

  let archetype = "Balanced Batter";
  if (role === "all-rounder" && bowling && bowling.balls >= 60) {
    archetype = "Two-Way All-Rounder";
  } else if (isTest) {
    if (consistency >= 74) archetype = "Red-Ball Wall";
    else if (tempo >= 72) archetype = "Counter-Attacker";
    else archetype = "Test Accumulator";
  } else if (!isODI) {
    if (power >= 72 && finishing >= 72 && tempo >= 68) archetype = "Explosive Finisher";
    else if (batting.ppBalls >= batting.midBalls && tempo >= 65) archetype = "Powerplay Enforcer";
    else if (rotation >= 68 && consistency >= 62) archetype = "360° Strike Rotator";
    else if (consistency >= 74 && tempo < 52) archetype = "Innings Anchor";
    else if (power >= 70) archetype = "Boundary Hitter";
  } else {
    if (consistency >= 72 && tempo >= 50) archetype = "All-Phase Anchor";
    else if (tempo >= 72 && power >= 68) archetype = "High-Tempo Aggressor";
    else if (rotation >= 66) archetype = "Middle-Overs Rotator";
  }

  return {
    mode: "batting",
    archetype,
    overallRating: impact,
    sampleTier,
    axes: [
      { label: "Tempo", score: tempo, detail: `SR ${batting.strikeRate ?? "—"}` },
      { label: "Power", score: power, detail: `BPB ${batting.bpb ?? "—"}` },
      { label: "Stability", score: consistency, detail: `BPD ${batting.bpd ?? "—"}` },
      { label: "Rotation", score: rotation, detail: `Idx ${batting.rotationIndex ?? "—"}` },
      { label: "Finishing", score: finishing, detail: `Death SR ${batting.deathSr ?? "—"}` },
      { label: "Impact", score: impact, detail: `Rating ${impact}/100` },
    ],
  };
}

export function deriveStrengthsAndWeaknesses(
  role: PlayerRole,
  format: string,
  batting: BattingSummary,
  bowling: BowlingSummary | null,
  commonDismissal: string | null
): { strengths: string[]; weaknesses: string[]; tacticalNotes: string[] } {
  const isT20 = format === "T20";
  const isODI = format === "ODI";
  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const tacticalNotes: string[] = [];

  if (batting.balls >= 20) {
    if (batting.bpb !== null && ((isT20 && batting.bpb <= 5.4) || (isODI && batting.bpb <= 8.5) || (!isT20 && !isODI && batting.bpb <= 12))) {
      strengths.push(`High boundary frequency — clears the fence or finds 4 every ${batting.bpb} balls (${batting.boundaryPct}% boundary rate).`);
    } else if (batting.bpb !== null && ((isT20 && batting.bpb >= 8.5) || (isODI && batting.bpb >= 14))) {
      weaknesses.push(`Boundary drought risk (${batting.bpb} balls per boundary), making rapid acceleration harder.`);
    }

    if (batting.bpd !== null && ((isT20 && batting.bpd >= 26) || (isODI && batting.bpd >= 42) || (!isT20 && !isODI && batting.bpd >= 52))) {
      strengths.push(`Hard to dislodge — averages ${batting.bpd} balls per dismissal (${batting.average ?? "—"} avg).`);
    } else if (batting.bpd !== null && ((isT20 && batting.bpd <= 14.5) || (isODI && batting.bpd <= 22))) {
      weaknesses.push(`Vulnerable to early breakthroughs (${batting.bpd} balls per dismissal).`);
    }

    if (batting.rotationIndex !== null && batting.rotationIndex >= 0.54) {
      strengths.push(`Elite strike rotation (${batting.rotationIndex} Rotation Index — converts non-boundary balls consistently).`);
    } else if (batting.dotPct !== null && batting.dotPct >= (isT20 ? 42 : isODI ? 56 : 78)) {
      weaknesses.push(`Elevated dot-ball buildup (${batting.dotPct}% dot rate) creates scoreboard pressure.`);
    }

    if (batting.phaseShiftMidVsPp !== null && batting.ppBalls >= 18 && batting.midBalls >= 18) {
      if (batting.phaseShiftMidVsPp >= 14) {
        strengths.push(`Strong post-Powerplay gear shift (+${batting.phaseShiftMidVsPp} SR jump: ${batting.ppSr} → ${batting.midSr}).`);
      } else if (batting.phaseShiftMidVsPp <= -14) {
        weaknesses.push(`Noticeable tempo dip after the Powerplay (${batting.phaseShiftMidVsPp} SR drop: ${batting.ppSr} → ${batting.midSr}).`);
        tacticalNotes.push(`Deploy defensive spin or hard lengths right after the Powerplay to choke scoring down.`);
      }
    }

    if (batting.deathBalls >= 12 && batting.deathSr !== null && batting.deathSr >= (isT20 ? 168 : isODI ? 130 : 70)) {
      strengths.push(`Dangerous closing kick (${batting.deathSr} SR in death overs).`);
      tacticalNotes.push(`Prioritize dismissing before the death phase where strike rate surges to ${batting.deathSr}.`);
    }
  }

  if (bowling && bowling.balls >= 18) {
    if (bowling.economy !== null && ((isT20 && bowling.economy <= 7.2) || (isODI && bowling.economy <= 5.0) || (!isT20 && !isODI && bowling.economy <= 3.0))) {
      strengths.push(`Elite run containment (${bowling.economy} economy across ${bowling.overs} overs).`);
    } else if (bowling.economy !== null && ((isT20 && bowling.economy >= 9.3) || (isODI && bowling.economy >= 6.4))) {
      weaknesses.push(`Higher economy profile (${bowling.economy} runs/over); vulnerable to counter-attacking phases.`);
    }

    if (bowling.dotPct !== null && bowling.dotPct >= (isT20 ? 40 : isODI ? 54 : 74)) {
      strengths.push(`Builds sustained dot-ball pressure (${bowling.dotPct}% dot deliveries).`);
    }

    if (bowling.strikeRate !== null && ((isT20 && bowling.strikeRate <= 16) || (isODI && bowling.strikeRate <= 30) || (!isT20 && !isODI && bowling.strikeRate <= 48))) {
      strengths.push(`Genuine wicket-taker (${bowling.wickets} wkts, 1 every ${bowling.strikeRate} balls).`);
    }

    const overs = bowling.balls / 6;
    const extras = bowling.wides + bowling.noballs;
    if (overs >= 3 && extras / overs >= 0.7) {
      weaknesses.push(`Extras watchout: ${bowling.wides} wides and ${bowling.noballs} no-balls (${(extras / overs).toFixed(2)}/ov).`);
    }

    const bestPhase = [...bowling.phases]
      .filter((p) => p.balls >= 12)
      .sort((a, b) => (a.economy ?? 99) - (b.economy ?? 99))[0];
    if (bestPhase) {
      tacticalNotes.push(`Strongest bowling window is ${bestPhase.label} (${bestPhase.wickets} wkts, ${bestPhase.economy} econ).`);
    }
  }

  if (commonDismissal && role !== "bowler") {
    weaknesses.push(`Most common dismissal pattern: ${commonDismissal}.`);
  }

  if (strengths.length === 0) {
    strengths.push("Steady multi-match sample — expand match history for sharper phase thresholds.");
  }
  if (weaknesses.length === 0) {
    weaknesses.push("No glaring statistical vulnerability in the current sample.");
  }
  if (tacticalNotes.length === 0) {
    tacticalNotes.push("Attack early before comfort marks are crossed and pair bowling plans with venue bias.");
  }

  return { strengths, weaknesses, tacticalNotes };
}
