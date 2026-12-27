import mongoose, { type Document, type Model, Schema } from 'mongoose';

export type ChatMessageType = 'user' | 'broadcast' | 'ai';
export type ChatModerationStatus = 'visible' | 'blocked' | 'deleted';

export interface IChatMessage extends Document {
  _id: mongoose.Types.ObjectId;
  matchId: mongoose.Types.ObjectId;
  matchSlug: string;
  userId?: mongoose.Types.ObjectId | null;
  user: string;
  avatar: string;
  badge: string;
  text: string;
  type: ChatMessageType;
  likes: number;
  isAi: boolean;
  moderationStatus: ChatModerationStatus;
  moderationReason?: string;
  moderatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const chatMessageSchema = new Schema<IChatMessage>(
  {
    matchId: { type: Schema.Types.ObjectId, ref: 'Match', required: true },
    matchSlug: { type: String, required: true, trim: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    user: { type: String, required: true, trim: true, maxlength: 80 },
    avatar: { type: String, default: '' },
    badge: { type: String, default: 'Fan', trim: true },
    text: { type: String, required: true, trim: true, maxlength: 500 },
    type: { type: String, enum: ['user', 'broadcast', 'ai'], default: 'user', required: true },
    likes: { type: Number, default: 0, min: 0 },
    isAi: { type: Boolean, default: false },
    moderationStatus: {
      type: String,
      enum: ['visible', 'blocked', 'deleted'],
      default: 'visible',
      required: true,
    },
    moderationReason: { type: String },
    moderatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

chatMessageSchema.index({ matchId: 1, moderationStatus: 1, createdAt: -1 });
chatMessageSchema.index({ userId: 1, createdAt: -1 });

export const ChatMessage: Model<IChatMessage> =
  (mongoose.models.ChatMessage as Model<IChatMessage>) ||
  mongoose.model<IChatMessage>('ChatMessage', chatMessageSchema);

export function toChatMessageDTO(doc: IChatMessage) {
  return {
    id: doc._id.toString(),
    matchId: doc.matchId.toString(),
    matchSlug: doc.matchSlug,
    userId: doc.userId ? doc.userId.toString() : null,
    user: doc.user,
    avatar: doc.avatar,
    badge: doc.badge,
    text: doc.text,
    type: doc.type,
    likes: doc.likes,
    isAi: doc.isAi,
    timestamp: doc.createdAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    createdAt: doc.createdAt.toISOString(),
  };
}
