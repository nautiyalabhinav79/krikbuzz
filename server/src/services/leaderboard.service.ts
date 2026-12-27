import type mongoose from 'mongoose';
import { Prediction } from '../models/Prediction.js';
import { User } from '../models/User.js';
import { resolveMatchOrThrow } from './matchLookup.service.js';

export interface LeaderboardEntryDTO {
  rank: number;
  userId: string;
  name: string;
  avatar: string;
  badge: string;
  points: number;
  accuracy: number;
  correctPredictions: number;
  totalPredictions: number;
}

const DEFAULT_AVATAR =
  'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100';

export async function getMatchLeaderboard(idOrSlug: string, limit = 50) {
  const match = await resolveMatchOrThrow(idOrSlug);
  const capped = Math.max(1, Math.min(200, limit));

  const aggregated = await Prediction.aggregate<{
    _id: mongoose.Types.ObjectId;
    userName: string;
    points: number;
    totalPredictions: number;
    correctPredictions: number;
    adjacentMatches: number;
  }>([
    { $match: { matchId: match._id, status: 'settled' } },
    {
      $group: {
        _id: '$userId',
        userName: { $last: '$userName' },
        points: { $sum: '$pointsEarned' },
        totalPredictions: { $sum: 1 },
        correctPredictions: {
          $sum: { $cond: [{ $eq: ['$resultType', 'exact'] }, 1, 0] },
        },
        adjacentMatches: {
          $sum: { $cond: [{ $eq: ['$resultType', 'adjacent'] }, 1, 0] },
        },
      },
    },
    {
      $sort: {
        points: -1,
        correctPredictions: -1,
        adjacentMatches: -1,
        userName: 1,
      },
    },
    { $limit: capped },
  ]);

  const userIds = aggregated.map((a) => a._id);
  const users = await User.find({ _id: { $in: userIds } })
    .select('name avatarUrl badge')
    .lean();
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  const leaderboard: LeaderboardEntryDTO[] = aggregated.map((row, idx) => {
    const id = String(row._id);
    const user = userMap.get(id);
    const accuracy =
      row.totalPredictions > 0
        ? Number(((row.correctPredictions / row.totalPredictions) * 100).toFixed(1))
        : 0;
    return {
      rank: idx + 1,
      userId: id,
      name: user?.name ?? row.userName,
      avatar: user?.avatarUrl || DEFAULT_AVATAR,
      badge: user?.badge ?? 'Novice',
      points: row.points,
      accuracy,
      correctPredictions: row.correctPredictions,
      totalPredictions: row.totalPredictions,
    };
  });

  return {
    matchId: match._id.toString(),
    matchSlug: match.slug,
    leaderboard,
  };
}

export async function getGlobalLeaderboard(
  timeframe: 'weekly' | 'monthly' | 'alltime' = 'alltime',
  limit = 50,
) {
  const capped = Math.max(1, Math.min(200, limit));

  if (timeframe === 'alltime') {
    const users = await User.find({ isBanned: false })
      .sort({ points: -1, 'stats.exactMatches': -1, name: 1 })
      .limit(capped)
      .select('name avatarUrl badge points stats')
      .lean();

    return {
      timeframe,
      leaderboard: users.map((u, idx) => ({
        rank: idx + 1,
        userId: u._id.toString(),
        name: u.name,
        avatar: u.avatarUrl || DEFAULT_AVATAR,
        badge: u.badge,
        points: u.points,
        accuracy: u.stats?.accuracyPct ?? 0,
        correctPredictions: u.stats?.exactMatches ?? 0,
        totalPredictions: u.stats?.totalPredictions ?? 0,
      })),
    };
  }

  const days = timeframe === 'weekly' ? 7 : 30;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const aggregated = await Prediction.aggregate<{
    _id: mongoose.Types.ObjectId;
    userName: string;
    points: number;
    totalPredictions: number;
    correctPredictions: number;
  }>([
    { $match: { status: 'settled', settledAt: { $gte: since } } },
    {
      $group: {
        _id: '$userId',
        userName: { $last: '$userName' },
        points: { $sum: '$pointsEarned' },
        totalPredictions: { $sum: 1 },
        correctPredictions: {
          $sum: { $cond: [{ $eq: ['$resultType', 'exact'] }, 1, 0] },
        },
      },
    },
    { $sort: { points: -1, correctPredictions: -1, userName: 1 } },
    { $limit: capped },
  ]);

  const userIds = aggregated.map((a) => a._id);
  const users = await User.find({ _id: { $in: userIds } })
    .select('name avatarUrl badge')
    .lean();
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  return {
    timeframe,
    leaderboard: aggregated.map((row, idx) => {
      const id = String(row._id);
      const u = userMap.get(id);
      return {
        rank: idx + 1,
        userId: id,
        name: u?.name ?? row.userName,
        avatar: u?.avatarUrl || DEFAULT_AVATAR,
        badge: u?.badge ?? 'Novice',
        points: row.points,
        accuracy:
          row.totalPredictions > 0
            ? Number(((row.correctPredictions / row.totalPredictions) * 100).toFixed(1))
            : 0,
        correctPredictions: row.correctPredictions,
        totalPredictions: row.totalPredictions,
      };
    }),
  };
}
