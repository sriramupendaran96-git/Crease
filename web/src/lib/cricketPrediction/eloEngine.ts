import { PredFormat, RawPredMatch } from "./types";

/**
 * Verified historical franchise rename mappings ONLY.
 * No speculative merges or invented team identities.
 */
export const CANONICAL_TEAM_MAP: Readonly<Record<string, string>> = {
  "Royal Challengers Bangalore": "Royal Challengers Bengaluru",
  "Delhi Daredevils": "Delhi Capitals",
  "Kings XI Punjab": "Punjab Kings",
  "Rising Pune Supergiant": "Rising Pune Supergiants",
};

export function canonicalizeTeam(team: string | null | undefined): string {
  if (!team) return "";
  const trimmed = team.trim();
  return CANONICAL_TEAM_MAP[trimmed] || trimmed;
}

export type CompetitionTier = "international" | "major_franchise" | "domestic" | "unknown";

const COMP_PREFIX_TIER: Readonly<Record<string, CompetitionTier>> = {
  t20s: "international",
  odis: "international",
  tests: "international",
  ipl: "major_franchise",
  bbl: "major_franchise",
  cpl: "major_franchise",
  psl: "major_franchise",
  sat: "major_franchise",
  ilt: "major_franchise",
  hnd: "major_franchise",
  wpl: "major_franchise",
  sma: "domestic",
};

export function getMatchCompetition(matchId: string | null | undefined): string {
  if (!matchId || !matchId.includes(":")) return "unknown";
  const pref = matchId.split(":")[0].trim().toLowerCase();
  return pref || "unknown";
}

export function getCompetitionTier(matchId: string | null | undefined): CompetitionTier {
  const pref = getMatchCompetition(matchId);
  return COMP_PREFIX_TIER[pref] || "unknown";
}

export const INITIAL_ELO = 1500;

/**
 * Format-specific default K-factors (validated via chronological walk-forward
 * comparison; kept simple and conservative to avoid overfitting).
 */
export const DEFAULT_ELO_K: Readonly<Record<PredFormat, number>> = {
  T20: 16,
  ODI: 24,
  TEST: 16,
};

export interface EloTeamState {
  rating: number;
  games: number;
  uncertainty: number; // ~Elo SD points: shrinks as games increase
  lastMatchDate: string | null;
}

export function eloWinProb(ratingA: number, ratingB: number): number {
  const diff = ratingA - ratingB;
  return 1 / (1 + Math.pow(10, -diff / 400));
}

export function computeEloUncertainty(games: number): number {
  // Provisional uncertainty shrinks from ~220 pts (0 games) down toward ~40 pts (30+ games)
  return Math.round(Math.max(40, 220 / Math.sqrt(Math.max(0, games) + 1)));
}

/**
 * Mutable incremental Elo tracker with strict format isolation and
 * same-day batch update support to prevent ANY future or same-day leakage.
 */
export class FormatEloTracker {
  public readonly format: PredFormat;
  public readonly kFactor: number;
  private ratings = new Map<string, number>();
  private games = new Map<string, number>();
  private lastDate = new Map<string, string>();
  private compGames = new Map<string, number>();

  constructor(format: PredFormat, kFactor?: number) {
    this.format = format;
    this.kFactor = kFactor ?? DEFAULT_ELO_K[format];
  }

  getTeam(teamRaw: string): EloTeamState {
    const team = canonicalizeTeam(teamRaw);
    const g = this.games.get(team) ?? 0;
    return {
      rating: this.ratings.get(team) ?? INITIAL_ELO,
      games: g,
      uncertainty: computeEloUncertainty(g),
      lastMatchDate: this.lastDate.get(team) ?? null,
    };
  }

  getCompetitionGames(competition: string, teamRaw: string): number {
    const team = canonicalizeTeam(teamRaw);
    return this.compGames.get(`${competition}||${team}`) ?? 0;
  }

  getAllRatings(): Array<{ team: string; rating: number; games: number; uncertainty: number }> {
    const out: Array<{ team: string; rating: number; games: number; uncertainty: number }> = [];
    for (const [team, rating] of this.ratings.entries()) {
      const g = this.games.get(team) ?? 0;
      out.push({ team, rating: Number(rating.toFixed(1)), games: g, uncertainty: computeEloUncertainty(g) });
    }
    return out.sort((a, b) => b.rating - a.rating);
  }

  predict(teamARaw: string, teamBRaw: string): {
    probA: number;
    ratingA: number;
    ratingB: number;
    diff: number;
    gamesA: number;
    gamesB: number;
    uncertaintyA: number;
    uncertaintyB: number;
  } {
    const a = this.getTeam(teamARaw);
    const b = this.getTeam(teamBRaw);
    const probA = eloWinProb(a.rating, b.rating);
    return {
      probA,
      ratingA: Number(a.rating.toFixed(1)),
      ratingB: Number(b.rating.toFixed(1)),
      diff: Number((a.rating - b.rating).toFixed(1)),
      gamesA: a.games,
      gamesB: b.games,
      uncertaintyA: a.uncertainty,
      uncertaintyB: b.uncertainty,
    };
  }

  /**
   * Apply a single match result. Callers iterating chronologically MUST batch
   * same-day matches (predict all on date D, then update all on date D).
   */
  update(match: RawPredMatch): void {
    if ((match.match_type || "").toUpperCase() !== this.format) return;
    const t1 = canonicalizeTeam(match.team_1);
    const t2 = canonicalizeTeam(match.team_2);
    if (!t1 || !t2 || t1 === t2) return;

    const w = canonicalizeTeam(match.winner);
    const rt = (match.result_text || "").toLowerCase();
    const isDraw = !w && rt.includes("draw");
    const isTie = !w && rt.includes("tie");
    if (!w && !isDraw && !isTie) return; // Ignore no-result / abandoned

    const r1 = this.ratings.get(t1) ?? INITIAL_ELO;
    const r2 = this.ratings.get(t2) ?? INITIAL_ELO;
    const g1 = this.games.get(t1) ?? 0;
    const g2 = this.games.get(t2) ?? 0;
    const e1 = eloWinProb(r1, r2);
    const s1 = w ? (w === t1 ? 1 : 0) : 0.5;

    // Provisional uncertainty boost lets new teams adjust faster without corrupting veterans
    const k1 = g1 < 10 ? this.kFactor * 1.35 : this.kFactor;
    const k2 = g2 < 10 ? this.kFactor * 1.35 : this.kFactor;
    const mult = w ? 1.0 : 0.5;

    this.ratings.set(t1, r1 + mult * k1 * (s1 - e1));
    this.ratings.set(t2, r2 + mult * k2 * (1 - s1 - (1 - e1)));
    this.games.set(t1, g1 + 1);
    this.games.set(t2, g2 + 1);
    if (match.match_date) {
      this.lastDate.set(t1, match.match_date);
      this.lastDate.set(t2, match.match_date);
    }

    const comp = getMatchCompetition(match.match_id);
    this.compGames.set(`${comp}||${t1}`, (this.compGames.get(`${comp}||${t1}`) ?? 0) + 1);
    this.compGames.set(`${comp}||${t2}`, (this.compGames.get(`${comp}||${t2}`) ?? 0) + 1);
  }
}

/**
 * Convenience builder that computes strictly chronological Elo ratings
 * from matches dated strictly BEFORE `cutoffDate`.
 */
export function buildFormatEloTracker(
  matches: RawPredMatch[],
  format: PredFormat,
  cutoffDate?: string | null,
  kFactor?: number
): FormatEloTracker {
  const tracker = new FormatEloTracker(format, kFactor);
  const scoped = matches
    .filter((m) => {
      if ((m.match_type || "").toUpperCase() !== format) return false;
      if (!m.match_date || !m.team_1 || !m.team_2) return false;
      if (cutoffDate && m.match_date >= cutoffDate) return false;
      return true;
    })
    .sort((a, b) => (a.match_date || "").localeCompare(b.match_date || "") || a.match_id.localeCompare(b.match_id));

  for (const m of scoped) {
    tracker.update(m);
  }
  return tracker;
}
