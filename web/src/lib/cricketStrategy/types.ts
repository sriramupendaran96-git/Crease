export type StratFormat = "T20" | "ODI" | "TEST";
export type GenderScope = "male" | "female" | "all";
export type MatchGenderValue = "male" | "female" | "unknown";
export type StratConfidenceLevel = "High" | "Moderate" | "Low" | "Insufficient Evidence";

export interface DataScopeMeta {
  genderScope: GenderScope;
  availableGenders: Array<"male" | "female">;
  isMixedGenderTeam: boolean;
  matchesLoaded: number;
  totalMatchingMatches: number;
  rowsLoaded: number;
  isTruncated: boolean;
  matchCap: number;
  dateFrom: string | null;
  dateTo: string | null;
  unknownGenderExcludedCount: number;
  note: string;
}
export type PhaseKey = "powerplay" | "middle" | "death";
export type BattingSlotRole = "opener" | "top-order" | "middle-order" | "finisher";
export type InferredPlayerRole =
  | "opener"
  | "top-order"
  | "middle-order"
  | "finisher"
  | "batting-all-rounder"
  | "bowling-all-rounder"
  | "pace-bowler"
  | "spin-bowler"
  | "bowler"
  | "insufficient";

export interface StratPlayerInningRow {
  id: string;
  match_id: string;
  league: string | null;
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

export interface StratEntryPointRow {
  match_id: string;
  inning_number: number;
  batter: string;
  format: string;
  entry_over: number;
  entry_bucket: string;
  wickets_at_entry: number;
  after_collapse: boolean;
  bat_runs: number;
  bat_balls: number;
  fours: number;
  sixes: number;
  bat_dots: number;
  dismissal_kind: string | null;
}

export interface StratBowlerOverRow {
  bowler: string;
  format: string;
  over_number: number;
  balls: number;
  runs: number;
  wickets: number;
  dots: number;
  spells: number;
}

export interface StratMatchupRow {
  batter: string;
  bowler: string;
  format: string;
  runs: number;
  balls: number;
  dots: number;
  fours: number;
  sixes: number;
  dismissals: number;
}

export interface EvidenceRecommendation {
  id: string;
  category: "composition" | "batting" | "bowling" | "matchup" | "scenario" | "general";
  recommendation: string;
  evidence: string;
  sampleSize: string;
  format: StratFormat;
  assumptions: string[];
  confidence: StratConfidenceLevel;
  confidenceScore: number;
  limitations: string[];
  kind: "historical_evidence" | "tactical_recommendation" | "scenario_simulation";
}

export interface PlayerRoleProfile {
  player: string;
  format: StratFormat;
  primaryRole: InferredPlayerRole;
  bowlingStyle: "pace" | "spin" | "unknown";
  handedness: "unknown"; // Not stored in database
  isWicketkeeper: "unknown"; // Not stored in database
  matches: number;
  batInnings: number;
  bowlSpells: number;
  runs: number;
  batBalls: number;
  batAvg: number | null;
  batSr: number | null;
  boundaryPct: number | null;
  dotPct: number | null;
  dismissalRate: number | null;
  ppSr: number | null;
  ppBalls: number;
  midSr: number | null;
  midBalls: number;
  deathSr: number | null;
  deathBalls: number;
  bowlBalls: number;
  bowlRuns: number;
  bowlWickets: number;
  bowlMaidens: number;
  bowlEcon: number | null;
  bowlAvg: number | null;
  bowlSr: number | null;
  bowlDotPct: number | null;
  wktsPerSpell: number | null;
  typicalEntryRole: BattingSlotRole | "unknown";
  avgWicketsAtEntry: number | null;
  confidence: StratConfidenceLevel;
  confidenceScore: number;
}

export interface TeamCompositionResult {
  team: string;
  format: StratFormat;
  genderScope: GenderScope;
  opposition: string | null;
  venue: string | null;
  periodLabel: string;
  squadCount: number;
  suggestedXI: PlayerRoleProfile[];
  alternativeXI: PlayerRoleProfile[];
  customXIComparison: PlayerRoleProfile[] | null;
  scores: {
    balanceScore: number;
    battingDepthScore: number;
    topOrderScore: number;
    middleOrderScore: number;
    finishingScore: number;
    bowlingCoverageScore: number;
    paceCount: number;
    spinCount: number;
    unknownStyleCount: number;
    allRounderCount: number;
    handednessStatus: "unavailable";
    wicketkeeperStatus: "unknown";
    isHeuristic: true;
  };
  scoreMethodology: string;
  dataScope?: DataScopeMeta;
  roleGapWarnings: string[];
  dataLimitations: string[];
  recommendations: EvidenceRecommendation[];
}

export interface SlotPerformance {
  slot: BattingSlotRole;
  innings: number;
  runs: number;
  balls: number;
  runsPerInnings: number | null;
  average: number | null;
  strikeRate: number | null;
  boundaryPct: number | null;
  dotPct: number | null;
  dismissalRate: number | null;
  isFallback: boolean;
}

export interface BattingOrderEntry {
  position: number;
  player: string;
  slotGroup: BattingSlotRole;
  metrics: SlotPerformance;
  ppSr: number | null;
  midSr: number | null;
  deathSr: number | null;
  vsPaceSr: number | null;
  vsSpinSr: number | null;
  handedness: "unknown";
  confidence: StratConfidenceLevel;
  note: string;
}

export interface BattingOrderResult {
  team: string;
  format: StratFormat;
  genderScope: GenderScope;
  positionMethod: "entry_point_proxy";
  optimizationObjective: string;
  dataScope?: DataScopeMeta;
  currentOrder: BattingOrderEntry[];
  suggestedOrder: BattingOrderEntry[];
  alternativeOrder: BattingOrderEntry[];
  expectedAdvantages: string[];
  sampleWarnings: string[];
  dataLimitations: string[];
  recommendations: EvidenceRecommendation[];
}

export interface BowlerPhaseMetric {
  balls: number;
  runs: number;
  wickets: number;
  dots: number;
  spells: number;
  economy: number | null;
  strikeRate: number | null;
  average: number | null;
  dotPct: number | null;
  wktsPerOver: number | null;
  boundaryConcededPct: number | null; // null where not stored in bowler_overs
}

export interface BowlerAllocationSlot {
  overNumber: number;
  phase: PhaseKey;
  bowler: string;
  style: "pace" | "spin" | "unknown";
  phaseEcon: number | null;
  phaseDotPct: number | null;
  phaseWktsPerOver: number | null;
  phaseBalls: number;
  reason: string;
  confidence: StratConfidenceLevel;
}

export interface BowlingSummaryRow {
  bowler: string;
  style: "pace" | "spin" | "unknown";
  allocatedOvers: number;
  maxQuota: number;
  overall: BowlerPhaseMetric;
  powerplay: BowlerPhaseMetric;
  middle: BowlerPhaseMetric;
  death: BowlerPhaseMetric;
  confidence: StratConfidenceLevel;
}

export interface BowlingAllocationResult {
  format: StratFormat;
  oversLimit: number;
  maxOversPerBowler: number | null; // null for TEST
  baseOversPerBowler: number | null; // ICC floor(overs/5) for shortened LOI
  highQuotaBowlerLimit: number | null; // ICC overs % 5 bowlers allowed base + 1
  isLimitedOversQuota: boolean;
  infeasible: boolean;
  ruleValid: boolean;
  ruleViolations: string[];
  allocation: BowlerAllocationSlot[];
  bowlerSummaries: BowlingSummaryRow[];
  vulnerableOvers: Array<{ overNumber: number; phase: PhaseKey; bowler: string; reason: string }>;
  paceOvers: number;
  spinOvers: number;
  unknownStyleOvers: number;
  dataLimitations: string[];
  recommendations: EvidenceRecommendation[];
}

export interface StrategyMatchupResult {
  batter: string;
  bowler: string;
  format: StratFormat;
  bowlerStyle: "pace" | "spin" | "unknown";
  batterHandedness: "unknown";
  directH2H: {
    hasData: boolean;
    balls: number;
    runs: number;
    dismissals: number;
    dots: number;
    fours: number;
    sixes: number;
    average: number | null;
    strikeRate: number | null;
    dotPct: number | null;
    boundaryPct: number | null;
    srCI95: [number, number] | null;
    srUncertaintyNote: string | null;
    dominanceScore: number | null;
    edge: "batter" | "bowler" | "balanced" | "insufficient";
    categoryLabel: string;
    sampleTier: "high" | "moderate" | "small" | "insufficient";
  };
  batterPhaseRef: {
    ppSr: number | null;
    midSr: number | null;
    deathSr: number | null;
    ppBalls: number;
    midBalls: number;
    deathBalls: number;
  };
  bowlerPhaseRef: {
    ppEcon: number | null;
    midEcon: number | null;
    deathEcon: number | null;
    ppBalls: number;
    midBalls: number;
    deathBalls: number;
  };
  batterVsStyleProxy: {
    style: "pace" | "spin" | "unknown";
    balls: number;
    runs: number;
    strikeRate: number | null;
    average: number | null;
    dismissals: number;
    note: string;
  } | null;
  confidence: StratConfidenceLevel;
  confidenceScore: number;
  limitations: string[];
  recommendations: EvidenceRecommendation[];
}

export type ScenarioType = "death_bowling" | "batting_accel" | "spin_opposition" | "defend_target";

export interface ScenarioStrategyOption {
  label: string;
  description: string;
  currentScore: number;
  remainingOvers: number;
  historicalRemainingRuns: number | null;
  simulatedRemainingRuns: number | null;
  historicalProjectedFinalTotal: number | null;
  simulatedProjectedFinalTotal: number | null;
  historicalRefRuns: number | null; // Matches historicalProjectedFinalTotal (same basis!)
  simulatedExpectedRuns: number | null; // Matches simulatedProjectedFinalTotal (same basis!)
  rangeP25P75: [number, number] | null;
  rangeP10P90: [number, number] | null;
  winOrHoldProb: number | null;
  confidence: StratConfidenceLevel;
  sampleBasis: string;
}

export interface ScenarioResult {
  scenarioType: ScenarioType;
  format: StratFormat;
  genderScope: GenderScope;
  title: string;
  currentScore: number;
  wicketsLost: number;
  oversCompleted: number;
  remainingOvers: number;
  seedBase: number;
  assumptions: string[];
  historicalEvidence: string[];
  options: ScenarioStrategyOption[];
  preferredOption: string | null;
  rationale: string;
  limitations: string[];
}

export interface TacticalReportResult {
  team: string;
  opposition: string | null;
  format: StratFormat;
  genderScope: GenderScope;
  venue: string | null;
  generatedAt: string;
  overallConfidence: StratConfidenceLevel;
  dataCoverageSummary: string;
  dataScope?: DataScopeMeta;
  strengths: EvidenceRecommendation[];
  weaknesses: EvidenceRecommendation[];
  battingStrategy: EvidenceRecommendation[];
  bowlingStrategy: EvidenceRecommendation[];
  matchupInsights: EvidenceRecommendation[];
  playingXISummary: string[];
  vulnerabilities: string[];
  alternatives: string[];
  limitations: string[];
}
