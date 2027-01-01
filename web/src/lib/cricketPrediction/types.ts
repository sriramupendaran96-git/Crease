export type PredFormat = "T20" | "ODI" | "TEST";
export type ConfidenceLevel = "High" | "Moderate" | "Low" | "Insufficient Data";

export interface RawPredPhaseBucket {
  runs?: number;
  balls?: number;
  wickets?: number;
  dots?: number;
  fours?: number;
  sixes?: number;
  run_rate?: number;
}

export interface RawPredPhaseEntry {
  inning?: number;
  team?: string;
  phases?: {
    powerplay?: RawPredPhaseBucket;
    middle?: RawPredPhaseBucket;
    death?: RawPredPhaseBucket;
  };
}

export interface RawPredSummaryEntry {
  inning?: number;
  team?: string;
  runs?: number;
  wickets?: number;
  overs?: number;
  extras?: number;
  run_rate?: number;
}

export interface RawPredMatch {
  match_id: string;
  match_type: string;
  match_date: string | null;
  venue: string | null;
  team_1: string | null;
  team_2: string | null;
  toss_winner: string | null;
  toss_decision: string | null;
  winner: string | null;
  result_text: string | null;
  overs_limit: number | null;
  innings_summary: RawPredSummaryEntry[] | null;
  phase_pacing?: RawPredPhaseEntry[] | null;
}

export interface RawPredPlayerInning {
  id: string;
  match_id: string;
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
  bowl_balls: number;
  bowl_runs: number;
  bowl_wickets: number;
  bowl_dots: number;
  bowl_wides: number;
  bowl_noballs: number;
}

export interface RawPredMatchup {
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

export interface PhaseRateProfile {
  rpo: number;
  dotPct: number; // 0..100
  boundaryPct: number; // 0..100
  fourShare: number; // 0..1
  wktPerBall: number; // 0..1
  nonBndMean: number; // expected bat runs on non-dot non-bnd non-wkt legal ball
  wktsPerInn: number;
}

export interface TeamStrengthFeature {
  team: string;
  matches: number;
  decided: number;
  wins: number;
  draws: number;
  ties: number;
  noResults: number;
  winRate: number; // Laplace-smoothed
  recentMatches: number;
  recentWinRate: number;
  avgBatScore: number;
  stdBatScore: number;
  avgBatRpo: number;
  avgBowlRpo: number;
  avgWktsTakenPerInn: number;
  batFirstWinRate: number;
  chaseWinRate: number;
  phaseRpo: { powerplay: number; middle: number; death: number };
  phaseBowlRpo: { powerplay: number; middle: number; death: number };
  phaseWktsPerInn: { powerplay: number; middle: number; death: number };
  boundaryRate: number;
  dotRate: number;
}

export interface FormatBaseline {
  format: PredFormat;
  matches: number;
  decided: number;
  drawRate: number;
  tieRate: number;
  noResultRate: number;
  avgFirstInningsScore: number;
  stdFirstInningsScore: number;
  avgSecondInningsScore: number;
  stdSecondInningsScore: number;
  avgFirstInningsWickets: number;
  batFirstWinRate: number;
  tossWinMatchWinRate: number;
  phaseRpo: { powerplay: number; middle: number; death: number };
  phaseWktsPerInn: { powerplay: number; middle: number; death: number };
  phaseRates: {
    powerplay: PhaseRateProfile;
    middle: PhaseRateProfile;
    death: PhaseRateProfile;
  };
  boundaryPct: number;
  dotPct: number;
  fourShareAmongBoundaries: number;
  extraBallRate: number; // re-bowled extras (wides/noballs) per legal ball
  extrasPerLegalBall: number; // total extras runs per legal ball
  runsPerLegalBall: number;
  wicketsPerLegalBall: number;
}

export interface FeatureBreakdownItem {
  feature: string;
  weight: number;
  teamAScore: number;
  teamBScore: number;
  contribution: number; // positive favors Team A
  detail: string;
}

export interface MatchPredictionResult {
  format: PredFormat;
  teamA: string;
  teamB: string;
  venue: string | null;
  tossWinner: string | null;
  tossDecision: "bat" | "field" | null;
  teamAWinProb: number;
  teamBWinProb: number;
  drawProb: number;
  tieOrNoResultProb: number;
  rawLogit: number;
  calibratedLogit: number;
  teamAElo?: number;
  teamBElo?: number;
  eloDiff?: number;
  competition?: string;
  modelChoice?: string;
  favourite: string;
  confidence: ConfidenceLevel;
  confidenceScore: number;
  uncertaintyNote: string;
  keyFactors: string[];
  features: FeatureBreakdownItem[];
  dataCoverage: {
    teamAMatches: number;
    teamBMatches: number;
    h2hMatches: number;
    venueMatches: number;
    formatTotalMatches: number;
  };
  limitations: string[];
  modelVersion: string;
}

export interface ScorePredictionResult {
  format: PredFormat;
  battingTeam: string;
  bowlingTeam: string;
  venue: string | null;
  predictedScore: number;
  lowerScenario: number;
  upperScenario: number;
  projectedRunRate: number;
  projectedWickets: number;
  confidence: ConfidenceLevel;
  confidenceScore: number;
  phaseBreakdown: Array<{
    phase: string;
    oversRange: string;
    projectedRuns: number;
    projectedRpo: number;
    projectedWickets: number;
  }>;
  methodNote: string;
  dataCoverage: {
    battingTeamInnings: number;
    bowlingTeamInnings: number;
    venueInnings: number;
  };
  limitations: string[];
}

export interface ChaseCurvePoint {
  over: number;
  score: number;
  wickets: number;
  chaseProb: number;
}

export interface ChasePredictionResult {
  format: PredFormat;
  battingTeam: string;
  bowlingTeam: string;
  target: number;
  currentScore: number;
  oversCompleted: number;
  wicketsLost: number;
  runsRequired: number;
  ballsRemaining: number;
  wicketsRemaining: number;
  currentRunRate: number;
  requiredRunRate: number;
  projectedFinalScore: number;
  chaseProb: number;
  defenceProb: number;
  status: "in_progress" | "won" | "lost" | "tied";
  confidence: ConfidenceLevel;
  confidenceScore: number;
  keyFactors: string[];
  progressionCurve: ChaseCurvePoint[];
  limitations: string[];
}

export interface PlayerProjectionResult {
  player: string;
  format: PredFormat;
  role: "batter" | "bowler" | "all-rounder" | "insufficient";
  opposition: string | null;
  confidence: ConfidenceLevel;
  confidenceScore: number;
  battingConfidence?: ConfidenceLevel;
  bowlingConfidence?: ConfidenceLevel;
  sampleInningsBat: number;
  sampleInningsBowl: number;
  batting: {
    expectedRuns: number;
    lowerRuns: number;
    medianRuns: number;
    upperRuns: number;
    expectedBalls: number;
    expectedStrikeRate: number;
    expectedBoundaries: number;
    dismissalProbability: number;
    prob30Plus: number;
    prob50Plus: number;
    prob100Plus: number;
  } | null;
  bowling: {
    expectedOvers: number;
    expectedWickets: number;
    expectedRunsConceded: number;
    expectedEconomy: number;
    expectedImpactScore: number;
    probOnePlusWkt: number;
    probTwoPlusWkt: number;
  } | null;
  keyFactors: string[];
  limitations: string[];
}

export interface SimulatedInningsSample {
  battingTeam: string;
  runs: number;
  wickets: number;
  overs: number;
  extras: number;
  fours: number;
  sixes: number;
  dots: number;
  phaseRuns: { powerplay: number; middle: number; death: number };
}

export interface DistributionPercentiles {
  mean: number;
  median: number;
  std: number;
  p10: number;
  p25: number;
  p75: number;
  p90: number;
  allOutPct: number;
  avgWickets: number;
  avgExtras: number;
  avgFours: number;
  avgSixes: number;
}

export interface SimulationSummaryResult {
  format: PredFormat;
  teamA: string;
  teamB: string;
  venue: string | null;
  seed: number;
  totalSimulations: number;
  simulationModel: "hierarchical-ball-by-ball" | "session-innings";
  teamAWins: number;
  teamBWins: number;
  ties: number;
  draws: number;
  noResults: number;
  teamAWinProb: number;
  teamBWinProb: number;
  drawOrTieProb: number;
  avgTeamAScore: number;
  stdTeamAScore: number;
  avgTeamBScore: number;
  stdTeamBScore: number;
  percentilesA?: DistributionPercentiles;
  percentilesB?: DistributionPercentiles;
  avgWinningMarginRuns: number | null;
  avgWinningMarginWickets: number | null;
  mostCommonOutcome: string;
  scoreDistributionA: Array<{ bucket: string; count: number; pct: number }>;
  scoreDistributionB: Array<{ bucket: string; count: number; pct: number }>;
  outcomeHistogram: Array<{ label: string; count: number; pct: number }>;
  sampleMatch: {
    winner: string | null;
    marginText: string;
    innings: SimulatedInningsSample[];
  };
  limitations: string[];
}

export interface CalibrationBin {
  binLabel: string;
  avgPredicted: number;
  actualWinRate: number;
  count: number;
}

export interface WalkForwardFold {
  year: number;
  testedMatches: number;
  accuracy: number;
  baselineAccuracy: number;
  logLoss: number;
  brierScore: number;
}

export interface ModelComparisonRow {
  model: string;
  testedMatches: number;
  accuracy: number;
  baselineAccuracy: number;
  logLoss: number;
  brierScore: number;
  ece: number;
  selected: boolean;
}

export interface CompetitionMetricRow {
  competition: string;
  testedMatches: number;
  accuracy: number;
  logLoss: number;
  brierScore: number;
}

export interface ValidationReport {
  format: PredFormat;
  modelVersion?: string;
  selectedModel?: string;
  sufficientData: boolean;
  message: string | null;
  totalMatches: number;
  trainingMatches: number;
  testingMatches: number;
  trainingPeriod: string;
  testingPeriod: string;
  computeMs?: number;
  cacheStatus?: "hit" | "miss";
  matchModel: {
    accuracy: number | null;
    baselineAccuracy: number | null;
    accuracyCI95?: [number, number] | null;
    logLoss: number | null;
    brierScore: number | null;
    multiClassBrier?: number | null;
    ece: number | null;
    plattSlope: number;
    plattIntercept: number;
    calibrationBins: CalibrationBin[];
    predictionCoverage: number;
    establishedAcc?: number | null;
    establishedCount?: number;
    newTeamAcc?: number | null;
    newTeamCount?: number;
  };
  walkForwardFolds?: WalkForwardFold[];
  modelComparison?: ModelComparisonRow[];
  competitionBreakdown?: CompetitionMetricRow[];
  scoreModel: {
    testedInnings: number;
    mae: number | null;
    rmse: number | null;
    intervalCoveragePct: number | null;
  };
  chaseModel: {
    testedStates: number;
    accuracy: number | null;
    logLoss: number | null;
    brierScore: number | null;
  };
  simulationCheck: {
    runs: number;
    historicalAvgScore: number | null;
    simulatedAvgScore: number | null;
    historicalStdScore: number | null;
    simulatedStdScore: number | null;
    scoreMeanDiff: number | null;
    wassersteinDistance?: number | null;
    ksStatistic?: number | null;
    historical?: DistributionPercentiles | null;
    simulated?: DistributionPercentiles | null;
  };
}
