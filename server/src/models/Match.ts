import mongoose, { type Document, type Model, Schema } from 'mongoose';

export type MatchFormat = 'T20' | 'ODI' | 'TEST';
export type MatchStatus = 'upcoming' | 'live' | 'innings_break' | 'completed' | 'abandoned';
export type PlayerRole = 'batter' | 'bowler' | 'all-rounder' | 'wicket-keeper';

export interface ITeamInfo {
  name: string;
  shortName: string;
  flag: string;
  color: string;
}

export interface IPlayerStat {
  id: string;
  name: string;
  role: PlayerRole;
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

export interface IBallEventSummary {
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
}

export interface IOverData {
  over: number;
  runs: number;
  wickets: number;
  teamTotal: number;
}

export interface IExtras {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  total: number;
}

export interface IFallOfWicket {
  wicketNumber: number;
  score: number;
  over: number;
  batterName: string;
}

export interface IPartnership {
  wicket: number;
  batter1: string;
  batter2: string;
  runs: number;
  balls: number;
}

export interface IInnings {
  teamName: string;
  score: number;
  wickets: number;
  legalBalls: number;
  target?: number;
  runRate: number;
  requiredRunRate?: number;
  batters: IPlayerStat[];
  bowlers: IPlayerStat[];
  extras: IExtras;
  fallOfWickets: IFallOfWicket[];
  partnerships: IPartnership[];
  recentBalls: IBallEventSummary[];
  overHistory: IOverData[];
}

export interface IWinProbability {
  team1: number;
  team2: number;
}

export interface IMatch extends Document {
  _id: mongoose.Types.ObjectId;
  slug: string;
  title: string;
  format: MatchFormat;
  maxOversPerInnings: number | null;
  status: MatchStatus;
  series: string;
  venue: string;
  team1: ITeamInfo;
  team2: ITeamInfo;
  toss: string;
  currentInnings: 1 | 2;
  lastSeq: number;
  simulatorRunning?: boolean;
  demoCycle?: number;
  innings1: IInnings;
  innings2: IInnings;
  winProbability: IWinProbability;
  summary: string;
  aiInsight: string;
  inningsSummaries?: {
    innings1?: string[];
    innings2?: string[];
  };
  manOfTheMatch?: string;
  createdBy?: mongoose.Types.ObjectId;
  startedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const teamSchema = new Schema<ITeamInfo>(
  {
    name: { type: String, required: true, trim: true },
    shortName: { type: String, required: true, trim: true, uppercase: true, maxlength: 10 },
    flag: { type: String, required: true, trim: true },
    color: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const playerStatSchema = new Schema<IPlayerStat>(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    role: { type: String, enum: ['batter', 'bowler', 'all-rounder', 'wicket-keeper'], required: true },
    runs: { type: Number, min: 0 },
    balls: { type: Number, min: 0 },
    fours: { type: Number, min: 0 },
    sixes: { type: Number, min: 0 },
    strikeRate: { type: Number, min: 0 },
    overs: { type: Number, min: 0 },
    maidens: { type: Number, min: 0 },
    runsConceded: { type: Number, min: 0 },
    wickets: { type: Number, min: 0 },
    economy: { type: Number, min: 0 },
    isOut: { type: Boolean },
    outDescription: { type: String },
  },
  { _id: false },
);

const ballSummarySchema = new Schema<IBallEventSummary>(
  {
    overNumber: { type: Number, required: true, min: 0 },
    ballNumber: { type: Number, required: true, min: 0, max: 6 },
    bowler: { type: String, required: true },
    batter: { type: String, required: true },
    runs: { type: Number, required: true, min: 0 },
    isWicket: { type: Boolean, required: true },
    wicketType: { type: String },
    isBoundary: { type: Boolean, required: true },
    isSix: { type: Boolean, required: true },
    commentary: { type: String, required: true },
  },
  { _id: false },
);

const overDataSchema = new Schema<IOverData>(
  {
    over: { type: Number, required: true, min: 1 },
    runs: { type: Number, required: true, min: 0 },
    wickets: { type: Number, required: true, min: 0 },
    teamTotal: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const extrasSchema = new Schema<IExtras>(
  {
    wides: { type: Number, default: 0, min: 0 },
    noBalls: { type: Number, default: 0, min: 0 },
    byes: { type: Number, default: 0, min: 0 },
    legByes: { type: Number, default: 0, min: 0 },
    total: { type: Number, default: 0, min: 0 },
  },
  { _id: false },
);

const fallOfWicketSchema = new Schema<IFallOfWicket>(
  {
    wicketNumber: { type: Number, required: true, min: 1, max: 10 },
    score: { type: Number, required: true, min: 0 },
    over: { type: Number, required: true, min: 0 },
    batterName: { type: String, required: true },
  },
  { _id: false },
);

const partnershipSchema = new Schema<IPartnership>(
  {
    wicket: { type: Number, required: true, min: 1, max: 10 },
    batter1: { type: String, required: true },
    batter2: { type: String, required: true },
    runs: { type: Number, required: true, min: 0 },
    balls: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const inningsSchema = new Schema<IInnings>(
  {
    teamName: { type: String, required: true, trim: true },
    score: { type: Number, default: 0, min: 0 },
    wickets: { type: Number, default: 0, min: 0, max: 10 },
    legalBalls: { type: Number, default: 0, min: 0 },
    target: { type: Number, min: 0 },
    runRate: { type: Number, default: 0, min: 0 },
    requiredRunRate: { type: Number, min: 0 },
    batters: { type: [playerStatSchema], default: [] },
    bowlers: { type: [playerStatSchema], default: [] },
    extras: { type: extrasSchema, default: () => ({ wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 }) },
    fallOfWickets: { type: [fallOfWicketSchema], default: [] },
    partnerships: { type: [partnershipSchema], default: [] },
    recentBalls: { type: [ballSummarySchema], default: [] },
    overHistory: { type: [overDataSchema], default: [] },
  },
  { _id: false },
);

const matchSchema = new Schema<IMatch>(
  {
    slug: { type: String, required: true, unique: true, trim: true },
    title: { type: String, required: true, trim: true },
    format: { type: String, enum: ['T20', 'ODI', 'TEST'], required: true },
    maxOversPerInnings: { type: Number, default: null },
    status: {
      type: String,
      enum: ['upcoming', 'live', 'innings_break', 'completed', 'abandoned'],
      default: 'upcoming',
      required: true,
    },
    series: { type: String, required: true, trim: true },
    venue: { type: String, required: true, trim: true },
    team1: { type: teamSchema, required: true },
    team2: { type: teamSchema, required: true },
    toss: { type: String, required: true, trim: true },
    currentInnings: { type: Number, enum: [1, 2], default: 1, required: true },
    // Strictly monotonic delivery sequence counter used by Phase 4 replay/WebSocket.
    lastSeq: { type: Number, default: 0, min: 0, required: true },
    simulatorRunning: { type: Boolean, default: false },
    demoCycle: { type: Number, default: 1, min: 1 },
    innings1: { type: inningsSchema, required: true },
    innings2: { type: inningsSchema, required: true },
    winProbability: {
      type: {
        team1: { type: Number, required: true, min: 0, max: 100 },
        team2: { type: Number, required: true, min: 0, max: 100 },
      },
      required: true,
      _id: false,
      validate: {
        validator: (val: IWinProbability) => Math.round(val.team1 + val.team2) === 100,
        message: 'winProbability.team1 + winProbability.team2 must equal 100',
      },
    },
    summary: { type: String, required: true, trim: true },
    aiInsight: { type: String, default: '', trim: true },
    inningsSummaries: {
      innings1: { type: [String], default: undefined },
      innings2: { type: [String], default: undefined },
    },
    manOfTheMatch: { type: String },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    startedAt: { type: Date },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

matchSchema.index({ status: 1, startedAt: -1 });

export const Match: Model<IMatch> =
  (mongoose.models.Match as Model<IMatch>) || mongoose.model<IMatch>('Match', matchSchema);

export function legalBallsToOversNumber(legalBalls: number): number {
  const completedOvers = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return Number(`${completedOvers}.${balls}`);
}

export function legalBallsToOversDisplay(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return balls === 0 ? `${completedOvers}` : `${completedOvers}.${balls}`;
}

export function toMatchDTO(match: IMatch) {
  const mapInnings = (inn: IInnings) => ({
    teamName: inn.teamName,
    score: inn.score,
    wickets: inn.wickets,
    overs: legalBallsToOversNumber(inn.legalBalls),
    oversDisplay: legalBallsToOversDisplay(inn.legalBalls),
    legalBalls: inn.legalBalls,
    ...(inn.target !== undefined ? { target: inn.target } : {}),
    runRate: inn.runRate,
    ...(inn.requiredRunRate !== undefined ? { requiredRunRate: inn.requiredRunRate } : {}),
    batters: inn.batters,
    bowlers: inn.bowlers,
    extras: inn.extras,
    fallOfWickets: inn.fallOfWickets,
    partnerships: inn.partnerships,
    recentBalls: inn.recentBalls,
    overHistory: inn.overHistory,
  });

  return {
    id: match._id.toString(),
    slug: match.slug,
    title: match.title,
    format: match.format,
    maxOversPerInnings: match.maxOversPerInnings,
    status: match.status,
    series: match.series,
    venue: match.venue,
    team1: match.team1,
    team2: match.team2,
    toss: match.toss,
    currentInnings: match.currentInnings,
    lastSeq: match.lastSeq,
    simulatorRunning: Boolean(match.simulatorRunning),
    demoCycle: match.demoCycle ?? 1,
    innings1: mapInnings(match.innings1),
    innings2: mapInnings(match.innings2),
    winProbability: match.winProbability,
    summary: match.summary,
    aiInsight: match.aiInsight,
    ...(match.inningsSummaries?.innings1?.length || match.inningsSummaries?.innings2?.length
      ? {
          inningsSummaries: {
            ...(match.inningsSummaries.innings1?.length
              ? { innings1: match.inningsSummaries.innings1 }
              : {}),
            ...(match.inningsSummaries.innings2?.length
              ? { innings2: match.inningsSummaries.innings2 }
              : {}),
          },
        }
      : {}),
    ...(match.manOfTheMatch ? { manOfTheMatch: match.manOfTheMatch } : {}),
    updatedAt: match.updatedAt.toISOString(),
  };
}
