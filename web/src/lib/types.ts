export interface RunEntry {
  id?: number;
  fixture_id?: number;
  team_id?: number;
  inning?: number;
  score?: number;
  wickets?: number;
  overs?: number;
  pp1?: string | null;
  pp2?: string | null;
  pp3?: string | null;
}

export interface BattingRow {
  name: string;
  dismissal: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  sr: number;
}

export interface BowlingRow {
  name: string;
  overs: number;
  maidens: number;
  runs: number;
  wickets: number;
  wides: number;
  noballs: number;
  economy: number;
}

export interface ScorecardInning {
  inning: number;
  title: string;
  team_id?: number | null;
  score?: number | null;
  wickets?: number | null;
  overs?: number | null;
  batting: BattingRow[];
  bowling: BowlingRow[];
}

export interface TeamPayload {
  id?: number;
  name?: string;
  code?: string;
  image_path?: string | null;
}

export interface MatchRecord {
  match_id: number;
  league_id: number | null;
  league_name: string | null;
  season_id: number | null;
  round: string | null;
  match_type: string | null;
  status: string | null;
  note: string | null;
  starting_at: string | null;
  localteam_id: number | null;
  localteam_name: string | null;
  localteam_code: string | null;
  visitorteam_id: number | null;
  visitorteam_name: string | null;
  visitorteam_code: string | null;
  venue_name: string | null;
  venue_city: string | null;
  runs: RunEntry[] | null;
  raw_payload: {
    source?: string;
    external_id?: string;
    localteam?: TeamPayload;
    visitorteam?: TeamPayload;
    league?: { image_path?: string | null; code?: string | null };
    venue?: { capacity?: number | null; floodlight?: boolean };
    scorecard?: ScorecardInning[];
  } | null;
  updated_at: string | null;
}
