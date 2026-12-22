export interface User {
  id: string;
  email: string;
  name: string;
  role: 'fan' | 'admin';
  createdAt?: string;
}

export interface RecentBallChip {
  seq: number;
  overLabel: string;
  label: string;
  runs: number;
  isWicket: boolean;
  isLegal: boolean;
  extraType: string | null;
}

export interface BatterStat {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  dismissal: string;
}

export interface BowlerStat {
  name: string;
  legalBalls: number;
  overs: string;
  runsConceded: number;
  wickets: number;
  wides: number;
  noBalls: number;
  economy: number;
}

export interface OverBreakdown {
  overNumber: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  bowler: string;
  bucket: PredictionBucket;
  completed: boolean;
  balls: string[];
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  over: string;
  batter: string;
}

export interface InningsStats {
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  maxOvers: number;
  completedOvers: number;
  activeOverNumber: number;
  currentOverHasBalls: boolean;
  runRate: number;
  fours: number;
  sixes: number;
  extras: {
    total: number;
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
  };
  batters: BatterStat[];
  bowlers: BowlerStat[];
  oversBreakdown: OverBreakdown[];
  fallOfWickets: FallOfWicket[];
  totalDeliveries: number;
  recentBalls: RecentBallChip[];
}

export interface Scorecard {
  matchId: string;
  cycle: number;
  status: 'upcoming' | 'live' | 'innings_break' | 'completed';
  resultText: string | null;
  currentInnings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  maxOvers: number;
  runRate: number;
  target: number | null;
  runsNeeded: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number;
  striker: string;
  nonStriker: string;
  bowler: string;
  activeOverNumber: number;
  currentOverHasBalls: boolean;
  nextPredictableOver: number | null;
  predictionInnings: 1 | 2;
  recentBalls: RecentBallChip[];
  lastSeq: number;
  innings1: InningsStats;
  innings2: InningsStats;
}

export interface MatchSummary {
  id: string;
  title: string;
  shortTitle: string;
  venue: string;
  format: string;
  maxOvers: number;
  teamA: string;
  teamAShort: string;
  teamAColor: string;
  teamB: string;
  teamBShort: string;
  teamBColor: string;
  tossText: string;
  status?: string;
  autoSimulate?: boolean;
  scorecard?: Partial<Scorecard>;
}

export interface BallEvent {
  id?: number;
  matchId: string;
  cycle: number;
  seq: number;
  innings: 1 | 2;
  overNumber: number;
  ballInOver: number;
  overLabel: string;
  isLegal: boolean;
  battingTeam: string;
  bowlingTeam: string;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsOffBat: number;
  extras: number;
  extraType: 'WD' | 'NB' | 'B' | 'LB' | null;
  totalRuns: number;
  isWicket: boolean;
  dismissalType: string | null;
  dismissedBatter: string | null;
  fielder: string | null;
  displayLabel: string;
  commentary: string | null;
  commentarySource: string | null;
  createdAt: string;
}

export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface Prediction {
  id: string;
  matchId: string;
  cycle?: number;
  innings: 1 | 2;
  over: number;
  bucket: PredictionBucket;
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  points: number | null;
  status: 'pending' | 'scored';
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  totalPredictions: number;
  scoredPredictions: number;
  exactHits: number;
  adjacentHits: number;
  accuracy: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: 'fan' | 'admin';
  text: string;
  createdAt: string;
}

export interface InningsSummary {
  id: string;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  battingTeam: string;
  summary: string;
  highlights: string[];
  source: string;
  createdAt: string;
}

export interface AskResponse {
  matchId: string;
  question: string;
  answer: string;
  grounded: boolean;
  refused: boolean;
  source: string;
}
