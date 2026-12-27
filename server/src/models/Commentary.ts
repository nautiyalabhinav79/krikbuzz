import mongoose, { type Document, type Model, Schema } from 'mongoose';

export type CommentaryStatus = 'pending' | 'queued' | 'processing' | 'completed' | 'fallback' | 'skipped' | 'failed';

export interface ICommentary extends Document {
  _id: mongoose.Types.ObjectId;
  matchId: mongoose.Types.ObjectId;
  matchSlug: string;
  ballId: mongoose.Types.ObjectId;
  seq: number;
  text: string;
  source: 'groq' | 'gemini' | 'template';
  modelName?: string;
  status: CommentaryStatus;
  attempts: number;
  errorMessage?: string;
  generatedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const commentarySchema = new Schema<ICommentary>(
  {
    matchId: { type: Schema.Types.ObjectId, ref: 'Match', required: true },
    matchSlug: { type: String, required: true, trim: true },
    ballId: { type: Schema.Types.ObjectId, ref: 'Ball', required: true, unique: true },
    seq: { type: Number, required: true, min: 1 },
    text: { type: String, required: true, trim: true },
    source: { type: String, enum: ['groq', 'gemini', 'template'], default: 'template', required: true },
    modelName: { type: String },
    status: {
      type: String,
      enum: ['pending', 'queued', 'processing', 'completed', 'fallback', 'skipped', 'failed'],
      default: 'pending',
      required: true,
    },
    attempts: { type: Number, default: 0, min: 0 },
    errorMessage: { type: String },
    generatedAt: { type: Date },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

commentarySchema.index({ matchId: 1, seq: -1 });
commentarySchema.index({ status: 1, attempts: 1, createdAt: 1 });

export const Commentary: Model<ICommentary> =
  (mongoose.models.Commentary as Model<ICommentary>) ||
  mongoose.model<ICommentary>('Commentary', commentarySchema);
