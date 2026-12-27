import { moderateChatMessage } from '../ai/moderation.service.js';
import { ChatMessage, toChatMessageDTO } from '../models/ChatMessage.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/appError.js';
import { broadcastRoomEvent } from '../ws/wsServer.js';
import { resolveMatchOrThrow } from './matchLookup.service.js';

// Sliding-window rate limit: max 5 messages per user per 10 seconds.
const CHAT_LIMIT_MAX = 5;
const CHAT_LIMIT_WINDOW_MS = 10_000;
const userChatTimestamps = new Map<string, number[]>();

export function resetChatRateLimitsForTests(): void {
  userChatTimestamps.clear();
}

function checkChatRateLimit(userId: string): void {
  const now = Date.now();
  const cutoff = now - CHAT_LIMIT_WINDOW_MS;
  const recent = (userChatTimestamps.get(userId) ?? []).filter((ts) => ts > cutoff);

  if (recent.length >= CHAT_LIMIT_MAX) {
    const retryAfterMs = Math.max(250, CHAT_LIMIT_WINDOW_MS - (now - recent[0]));
    throw new AppError(
      429,
      'CHAT_RATE_LIMITED',
      `Rate limit exceeded: maximum ${CHAT_LIMIT_MAX} messages per 10 seconds`,
      { retryAfterMs },
    );
  }

  recent.push(now);
  userChatTimestamps.set(userId, recent);
}

const DEFAULT_AVATAR =
  'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100';

export async function listChatMessages(idOrSlug: string, limit = 50) {
  const match = await resolveMatchOrThrow(idOrSlug);
  const capped = Math.max(1, Math.min(200, limit));
  const docs = await ChatMessage.find({
    matchId: match._id,
    moderationStatus: 'visible',
  })
    .sort({ createdAt: -1 })
    .limit(capped)
    .exec();

  return {
    matchId: match._id.toString(),
    matchSlug: match.slug,
    messages: docs.reverse().map(toChatMessageDTO),
  };
}

export async function postChatMessage(
  idOrSlug: string,
  userId: string,
  rawText: string,
) {
  const match = await resolveMatchOrThrow(idOrSlug);
  const user = await User.findById(userId)
    .select('name avatarUrl badge role isBanned mutedUntil')
    .exec();

  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Account not found');
  }
  if (user.isBanned) {
    throw new AppError(403, 'ACCOUNT_SUSPENDED', 'Your account is suspended from chat');
  }
  if (user.mutedUntil && user.mutedUntil.getTime() > Date.now()) {
    throw new AppError(
      403,
      'USER_MUTED',
      `You are muted until ${user.mutedUntil.toISOString()}`,
    );
  }

  // Enforce 5 messages / 10 seconds per user on the server
  checkChatRateLimit(userId);

  const sanitized = rawText.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (!sanitized) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Message cannot be empty');
  }

  // Moderate BEFORE broadcasting
  const moderation = await moderateChatMessage(sanitized);
  if (!moderation.allowed) {
    // Audit-log blocked content internally, never broadcast to room
    await ChatMessage.create({
      matchId: match._id,
      matchSlug: match.slug,
      userId: user._id,
      user: user.name,
      avatar: user.avatarUrl || DEFAULT_AVATAR,
      badge: user.role === 'admin' ? 'Admin' : user.badge,
      text: sanitized,
      type: 'user',
      moderationStatus: 'blocked',
      moderationReason: `${moderation.category}: ${moderation.reason}`,
    }).catch(() => {});

    throw new AppError(
      422,
      'CONTENT_BLOCKED',
      moderation.reason || 'Message blocked by moderation',
      { category: moderation.category, source: moderation.source },
    );
  }

  const doc = await ChatMessage.create({
    matchId: match._id,
    matchSlug: match.slug,
    userId: user._id,
    user: user.name,
    avatar: user.avatarUrl || DEFAULT_AVATAR,
    badge: user.role === 'admin' ? 'Admin' : user.badge,
    text: sanitized,
    type: 'user',
    likes: 0,
    isAi: false,
    moderationStatus: 'visible',
  });

  const dto = toChatMessageDTO(doc);
  broadcastRoomEvent(match._id.toString(), {
    type: 'chat',
    matchId: match._id.toString(),
    matchSlug: match.slug,
    message: dto as unknown as Record<string, unknown>,
  });

  return dto;
}

export async function postAdminBroadcast(
  idOrSlug: string,
  adminId: string,
  adminName: string,
  rawText: string,
) {
  const match = await resolveMatchOrThrow(idOrSlug);
  const text = rawText.trim();
  const doc = await ChatMessage.create({
    matchId: match._id,
    matchSlug: match.slug,
    userId: adminId,
    user: adminName || 'System Admin',
    avatar: DEFAULT_AVATAR,
    badge: 'Admin',
    text: `[ADMIN BROADCAST]: ${text}`,
    type: 'broadcast',
    likes: 0,
    isAi: false,
    moderationStatus: 'visible',
  });

  const dto = toChatMessageDTO(doc);
  broadcastRoomEvent(match._id.toString(), {
    type: 'chat',
    matchId: match._id.toString(),
    matchSlug: match.slug,
    message: dto as unknown as Record<string, unknown>,
  });
  return dto;
}

export async function deleteChatMessage(messageId: string, adminId: string) {
  const doc = await ChatMessage.findByIdAndUpdate(
    messageId,
    {
      $set: {
        moderationStatus: 'deleted',
        moderatedBy: adminId,
        moderationReason: 'Removed by admin moderator',
      },
    },
    { returnDocument: 'after' },
  ).exec();

  if (!doc) {
    throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Chat message not found');
  }

  broadcastRoomEvent(doc.matchId.toString(), {
    type: 'chat_deleted',
    matchId: doc.matchId.toString(),
    matchSlug: doc.matchSlug,
    messageId: doc._id.toString(),
  });

  return { deleted: true, messageId: doc._id.toString() };
}
