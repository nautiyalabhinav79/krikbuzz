import mongoose, { type Document, type Model, Schema } from 'mongoose';

export type UserRole = 'fan' | 'admin';
export type UserBadge = 'Novice' | 'Analyst' | 'Pro' | 'Expert' | 'Grandmaster' | 'Admin';

export interface IUserStats {
  totalPredictions: number;
  exactMatches: number;
  adjacentMatches: number;
  accuracyPct: number;
}

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  avatarUrl: string | null;
  badge: UserBadge;
  points: number;
  stats: IUserStats;
  /** Durable per-prediction credit ledger for single-document atomic idempotency (never exposed). */
  appliedPredictionIds?: mongoose.Types.ObjectId[];
  isBanned: boolean;
  mutedUntil: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const userStatsSchema = new Schema<IUserStats>(
  {
    totalPredictions: { type: Number, default: 0, min: 0 },
    exactMatches: { type: Number, default: 0, min: 0 },
    adjacentMatches: { type: Number, default: 0, min: 0 },
    accuracyPct: { type: Number, default: 0, min: 0, max: 100 },
  },
  { _id: false },
);

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['fan', 'admin'],
      default: 'fan',
      required: true,
    },
    avatarUrl: {
      type: String,
      default: null,
      maxlength: 512,
    },
    badge: {
      type: String,
      enum: ['Novice', 'Analyst', 'Pro', 'Expert', 'Grandmaster', 'Admin'],
      default: 'Novice',
      required: true,
    },
    points: {
      type: Number,
      default: 0,
      min: 0,
    },
    stats: {
      type: userStatsSchema,
      default: () => ({}),
    },
    appliedPredictionIds: {
      type: [Schema.Types.ObjectId],
      default: [],
      select: false,
    },
    isBanned: {
      type: Boolean,
      default: false,
    },
    mutedUntil: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

userSchema.index({ points: -1, 'stats.accuracyPct': -1 });

export const User: Model<IUser> =
  (mongoose.models.User as Model<IUser>) || mongoose.model<IUser>('User', userSchema);

export interface PublicUserDTO {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarUrl: string | null;
  badge: UserBadge;
  points: number;
  stats: IUserStats;
  createdAt: string;
}

export function toPublicUser(user: IUser): PublicUserDTO {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    avatarUrl: user.avatarUrl ?? null,
    badge: user.badge,
    points: user.points,
    stats: {
      totalPredictions: user.stats?.totalPredictions ?? 0,
      exactMatches: user.stats?.exactMatches ?? 0,
      adjacentMatches: user.stats?.adjacentMatches ?? 0,
      accuracyPct: user.stats?.accuracyPct ?? 0,
    },
    createdAt: user.createdAt.toISOString(),
  };
}
