import mongoose, { type Document, type Model, Schema } from 'mongoose';

export type RunBucket = '0-5' | '6-10' | '11+';
export type PredictionStatus = 'submitted' | 'settled' | 'void';
export type PredictionResultType = 'exact' | 'adjacent' | 'incorrect';

export interface IPrediction extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  userName: string;
  matchId: mongoose.Types.ObjectId;
  matchSlug: string;
  demoCycle: number;
  innings: 1 | 2;
  /** 1-indexed over number being predicted (e.g. 17 means balls 16.1–16.6). */
  over: number;
  bucket: RunBucket;
  status: PredictionStatus;
  actualRuns?: number;
  actualBucket?: RunBucket;
  resultType?: PredictionResultType;
  pointsEarned: number;
  /** Tracks whether User aggregate stats/points were applied (for standalone crash recovery). */
  pointsApplied?: boolean;
  settledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const predictionSchema = new Schema<IPrediction>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    userName: { type: String, required: true, trim: true },
    matchId: { type: Schema.Types.ObjectId, ref: 'Match', required: true },
    matchSlug: { type: String, required: true, trim: true },
    demoCycle: { type: Number, default: 1, min: 1, required: true },
    innings: { type: Number, enum: [1, 2], required: true },
    over: { type: Number, required: true, min: 1 },
    bucket: { type: String, enum: ['0-5', '6-10', '11+'], required: true },
    status: { type: String, enum: ['submitted', 'settled', 'void'], default: 'submitted', required: true },
    actualRuns: { type: Number, min: 0 },
    actualBucket: { type: String, enum: ['0-5', '6-10', '11+'] },
    resultType: { type: String, enum: ['exact', 'adjacent', 'incorrect'] },
    pointsEarned: { type: Number, default: 0, min: 0 },
    pointsApplied: { type: Boolean },
    settledAt: { type: Date },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

predictionSchema.index({ userId: 1, matchId: 1, demoCycle: 1, innings: 1, over: 1 }, { unique: true });
predictionSchema.index({ matchId: 1, demoCycle: 1, innings: 1, over: 1, status: 1 });
predictionSchema.index({ matchId: 1, status: 1, pointsEarned: -1 });
predictionSchema.index({ status: 1, pointsApplied: 1 });
predictionSchema.index({ createdAt: -1, status: 1 });

export const Prediction: Model<IPrediction> =
  (mongoose.models.Prediction as Model<IPrediction>) ||
  mongoose.model<IPrediction>('Prediction', predictionSchema);

export function toPredictionDTO(doc: IPrediction) {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    userName: doc.userName,
    matchId: doc.matchId.toString(),
    matchSlug: doc.matchSlug,
    demoCycle: doc.demoCycle ?? 1,
    innings: doc.innings,
    over: doc.over,
    bucket: doc.bucket,
    status: doc.status,
    ...(doc.actualRuns !== undefined ? { actualRuns: doc.actualRuns } : {}),
    ...(doc.actualBucket ? { actualBucket: doc.actualBucket } : {}),
    ...(doc.resultType ? { resultType: doc.resultType } : {}),
    pointsEarned: doc.pointsEarned,
    ...(doc.settledAt ? { settledAt: doc.settledAt.toISOString() } : {}),
    createdAt: doc.createdAt.toISOString(),
  };
}
