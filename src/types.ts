export interface Player {
  id: string;
  name: string;
  role: 'batter' | 'bowler' | 'all-rounder' | 'wicket-keeper';
  runs?: number;
  balls?: number;
  fours?: number;
  sixes?: number;
  strikeRate?: number;
  overs?: number;
  maidens?: number;
  runsConceded?: number;
  wickets?: number;
  economy?: number;
  isOut?: boolean;
  outDescription?: string;
}

export interface BallEvent {
  id?: string;
  demoCycle?: number;
  seq?: number;
  innings?: 1 | 2;
  overNumber: number;
  ballNumber: number;
  bowler: string;
  batter: string;
  runs: number;
  isWicket: boolean;
  wicketType?: string;
  isBoundary: boolean;
  isSix: boolean;
  commentary: string;
  commentarySource?: 'template' | 'groq' | 'gemini';
  isLegalDelivery?: boolean;
  extras?: { type: 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye'; runs: number };
}

export interface OverData {
  over: number;
  runs: number;
  wickets: number;
  teamTotal: number;
}

export interface Extras {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  total: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  over: number;
  batterName: string;
}

export interface Partnership {
  wicket: number;
  batter1: string;
  batter2: string;
  runs: number;
  balls: number;
}

export interface Innings {
  teamName: string;
  score: number;
  wickets: number;
  overs: number;
  legalBalls?: number;
  target?: number;
  runRate: number;
  requiredRunRate?: number;
  batters: Player[];
  bowlers: Player[];
  extras: Extras;
  fallOfWickets: FallOfWicket[];
  partnerships: Partnership[];
  recentBalls: BallEvent[];
  overHistory: OverData[];
}

export interface Match {
  id: string;
  slug?: string;
  title: string;
  format: 'T20' | 'ODI' | 'TEST';
  maxOversPerInnings?: number | null;
  status: 'live' | 'upcoming' | 'completed' | 'innings_break' | 'abandoned';
  series: string;
  venue: string;
  team1: {
    name: string;
    shortName: string;
    flag: string;
    color: string;
  };
  team2: {
    name: string;
    shortName: string;
    flag: string;
    color: string;
  };
  toss: string;
  currentInnings: 1 | 2;
  lastSeq?: number;
  simulatorRunning?: boolean;
  demoCycle?: number;
  innings1: Innings;
  innings2: Innings;
  winProbability: {
    team1: number; // percentage
    team2: number;
  };
  summary: string;
  aiInsight: string;
  inningsSummaries?: {
    innings1?: string[];
    innings2?: string[];
  };
  manOfTheMatch?: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'fan' | 'admin';
  avatarUrl: string | null;
  badge: string;
  points: number;
  stats: {
    totalPredictions: number;
    exactMatches: number;
    adjacentMatches: number;
    accuracyPct: number;
  };
  createdAt: string;
}

export interface ApiPrediction {
  id: string;
  userId: string;
  userName: string;
  matchId: string;
  matchSlug: string;
  demoCycle?: number;
  innings: 1 | 2;
  over: number;
  bucket: RunBucket;
  status: 'submitted' | 'settled' | 'void';
  actualRuns?: number;
  actualBucket?: RunBucket;
  resultType?: 'exact' | 'adjacent' | 'incorrect';
  pointsEarned: number;
  settledAt?: string;
  createdAt: string;
}

export type Prediction = any;
export type RunBucket = '0-5' | '6-10' | '11+';

export interface OverPrediction {
  matchId: string;
  overNumber: number;
  battingTeam: string;
  innings: number;
  status: 'open' | 'locked' | 'completed';
  deadlineSeconds: number;
  selectedBucket?: RunBucket;
  isSubmitted: boolean;
  actualRuns?: number;
  actualBucket?: RunBucket;
  pointsEarned?: number;
}

export interface PredictionHistoryItem {
  id: string;
  matchTitle: string;
  overNumber: number;
  predictedBucket: RunBucket;
  actualRuns: number;
  actualBucket: RunBucket;
  pointsEarned: number;
  resultType: 'exact' | 'adjacent' | 'incorrect';
}

export interface ChatMessage {
  id: string;
  userId?: string | null;
  user: string;
  avatar: string;
  badge?: string;
  text: string;
  timestamp: string;
  likes: number;
  isAi?: boolean;
  type?: 'user' | 'broadcast' | 'ai';
}

export interface LeaderboardUser {
  rank: number;
  userId?: string;
  name: string;
  avatar: string;
  points: number;
  accuracy: number;
  correctPredictions: number;
  totalPredictions?: number;
  badge: string;
  timeframe?: 'weekly' | 'monthly' | 'alltime';
  matchId?: string;
  isCurrentUser?: boolean;
}

export interface AIQuestion {
  id: string;
  question: string;
  category: 'Tactical' | 'Prediction' | 'Player Stats' | 'Pitch Report';
}
