import mongoose, { type Document, type Model, Schema } from 'mongoose';

export type ExtrasType = 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';

export interface IBallExtras {
  type: ExtrasType;
  runs: number;
}

export interface IBallWicket {
  isWicket: boolean;
  type?: string;
  dismissedBatter?: string;
  fielder?: string;
}

export interface IBallSnapshot {
  score: number;
  wickets: number;
  legalBalls: number;
  overs: number;
  oversDisplay: string;
  runRate: number;
  requiredRunRate?: number;
  winProbability: {
    team1: number;
    team2: number;
  };
}

export interface IBall extends Document {
  _id: mongoose.Types.ObjectId;
  matchId: mongoose.Types.ObjectId;
  matchSlug: string;
  demoCycle: number;
  seq: number;
  innings: 1 | 2;
  /** 0-indexed completed overs before this delivery (e.g. 15.2 -> over: 15, ball: 2). */
  over: number;
  /** 1-indexed over number used by predictions (e.g. 15.2 -> overNumber: 16). */
  overNumber: number;
  /** Ball number inside over (1..6 for legal balls; repeats current count on wides/no-balls). */
  ball: number;
  legalBallCountAfter: number;
  batter: string;
  nonStriker: string;
  bowler: string;
  /** Runs scored off the bat. */
  runs: number;
  extras: IBallExtras;
  /** Total runs added to the team score on this delivery (runs + extras.runs). */
  totalRuns: number;
  isLegalDelivery: boolean;
  isBoundary: boolean;
  isSix: boolean;
  wicket: IBallWicket;
  commentary: string;
  commentarySource: 'template' | 'groq' | 'gemini';
  snapshotAfter: IBallSnapshot;
  idempotencyKey?: string;
  recordedBy?: mongoose.Types.ObjectId;
  timestamp: Date;
}

const ballSchema = new Schema<IBall>(
  {
    matchId: { type: Schema.Types.ObjectId, ref: 'Match', required: true },
    matchSlug: { type: String, required: true, trim: true },
    demoCycle: { type: Number, default: 1, min: 1, required: true },
    seq: { type: Number, required: true, min: 1 },
    innings: { type: Number, enum: [1, 2], required: true },
    over: { type: Number, required: true, min: 0 },
    overNumber: { type: Number, required: true, min: 1 },
    ball: { type: Number, required: true, min: 1, max: 6 },
    legalBallCountAfter: { type: Number, required: true, min: 0 },
    batter: { type: String, required: true, trim: true },
    nonStriker: { type: String, default: 'Non-Striker', trim: true },
    bowler: { type: String, required: true, trim: true },
    runs: { type: Number, required: true, min: 0, max: 6 },
    extras: {
      type: {
        type: String,
        enum: ['none', 'wide', 'no_ball', 'bye', 'leg_bye'],
        default: 'none',
        required: true,
      },
      runs: { type: Number, default: 0, min: 0, max: 10, required: true },
    },
    totalRuns: { type: Number, required: true, min: 0 },
    isLegalDelivery: { type: Boolean, required: true },
    isBoundary: { type: Boolean, required: true, default: false },
    isSix: { type: Boolean, required: true, default: false },
    wicket: {
      isWicket: { type: Boolean, default: false, required: true },
      type: { type: String },
      dismissedBatter: { type: String },
      fielder: { type: String },
    },
    commentary: { type: String, required: true, trim: true },
    commentarySource: { type: String, enum: ['template', 'groq', 'gemini'], default: 'template' },
    snapshotAfter: {
      score: { type: Number, required: true, min: 0 },
      wickets: { type: Number, required: true, min: 0, max: 10 },
      legalBalls: { type: Number, required: true, min: 0 },
      overs: { type: Number, required: true, min: 0 },
      oversDisplay: { type: String, required: true },
      runRate: { type: Number, required: true, min: 0 },
      requiredRunRate: { type: Number, min: 0 },
      winProbability: {
        team1: { type: Number, required: true, min: 0, max: 100 },
        team2: { type: Number, required: true, min: 0, max: 100 },
      },
    },
    idempotencyKey: { type: String, trim: true },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    timestamp: { type: Date, default: () => new Date(), required: true },
  },
  {
    versionKey: false,
  },
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchSlug: 1, seq: 1 });
ballSchema.index({ matchId: 1, demoCycle: 1, innings: 1, overNumber: 1, seq: 1 });
ballSchema.index(
  { matchId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

export const Ball: Model<IBall> =
  (mongoose.models.Ball as Model<IBall>) || mongoose.model<IBall>('Ball', ballSchema);

export interface BallDTO {
  id: string;
  matchId: string;
  matchSlug: string;
  demoCycle: number;
  seq: number;
  innings: 1 | 2;
  over: number;
  overNumber: number;
  ball: number;
  legalBallCountAfter: number;
  batter: string;
  nonStriker: string;
  bowler: string;
  runs: number;
  extras: IBallExtras;
  totalRuns: number;
  isLegalDelivery: boolean;
  isBoundary: boolean;
  isSix: boolean;
  isWicket: boolean;
  wicket: IBallWicket;
  commentary: string;
  commentarySource: 'template' | 'groq' | 'gemini';
  snapshotAfter: IBallSnapshot;
  timestamp: string;
}

export function toBallDTO(doc: IBall): BallDTO {
  return {
    id: doc._id.toString(),
    matchId: doc.matchId.toString(),
    matchSlug: doc.matchSlug,
    demoCycle: doc.demoCycle ?? 1,
    seq: doc.seq,
    innings: doc.innings,
    over: doc.over,
    overNumber: doc.overNumber,
    ball: doc.ball,
    legalBallCountAfter: doc.legalBallCountAfter,
    batter: doc.batter,
    nonStriker: doc.nonStriker,
    bowler: doc.bowler,
    runs: doc.runs,
    extras: { type: doc.extras.type, runs: doc.extras.runs },
    totalRuns: doc.totalRuns,
    isLegalDelivery: doc.isLegalDelivery,
    isBoundary: doc.isBoundary,
    isSix: doc.isSix,
    isWicket: doc.wicket.isWicket,
    wicket: {
      isWicket: doc.wicket.isWicket,
      ...(doc.wicket.type ? { type: doc.wicket.type } : {}),
      ...(doc.wicket.dismissedBatter ? { dismissedBatter: doc.wicket.dismissedBatter } : {}),
      ...(doc.wicket.fielder ? { fielder: doc.wicket.fielder } : {}),
    },
    commentary: doc.commentary,
    commentarySource: doc.commentarySource,
    snapshotAfter: doc.snapshotAfter,
    timestamp: doc.timestamp.toISOString(),
  };
}
