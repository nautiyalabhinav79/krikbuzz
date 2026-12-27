import type { Request, Response } from 'express';
import { askTheMatch } from '../ai/askMatch.service.js';
import { toMatchDTO } from '../models/Match.js';
import { User } from '../models/User.js';
import {
  deleteChatMessage,
  listChatMessages,
  postAdminBroadcast,
  postChatMessage,
} from '../services/chat.service.js';
import { getGlobalLeaderboard, getMatchLeaderboard } from '../services/leaderboard.service.js';
import { listMatches } from '../services/match.service.js';
import { resolveMatchOrThrow } from '../services/matchLookup.service.js';
import { getUserMatchPredictions, submitPrediction } from '../services/prediction.service.js';
import { getBallsSince } from '../services/scoring.service.js';
import {
  isSimulatorRunning,
  resetMatchScorecardPreservingSeq,
  startSimulator,
  stepSimulator,
  stopSimulator,
} from '../services/simulator.service.js';
import { AppError } from '../utils/appError.js';
import type { ListMatchesQuery } from '../validators/match.validator.js';

export async function getMatches(
  req: Request<Record<string, string>, unknown, unknown, ListMatchesQuery>,
  res: Response,
): Promise<void> {
  const matches = await listMatches(req.query);
  res.status(200).json({ matches });
}

export async function getMatchById(req: Request, res: Response): Promise<void> {
  const match = await resolveMatchOrThrow(req.params.id);
  res.status(200).json({
    match: toMatchDTO(match),
    simulatorRunning: isSimulatorRunning(match.slug),
  });
}

export async function getMatchBalls(req: Request, res: Response): Promise<void> {
  const since = Number(req.query.since ?? 0);
  const limit = Number(req.query.limit ?? 200);
  const result = await getBallsSince(req.params.id, since, limit);
  res.status(200).json(result);
}

export async function simulateMatch(req: Request, res: Response): Promise<void> {
  const matchId = req.params.id;
  const body = req.body as {
    action?: 'start' | 'stop' | 'step' | 'reset' | 'status';
    intervalMs?: number;
    batter?: string;
    nonStriker?: string;
    bowler?: string;
    nextBatter?: string;
    runs?: number;
    extrasType?: 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';
    extrasRuns?: number;
    isWicket?: boolean;
    wicketType?: string;
    dismissedBatter?: string;
    idempotencyKey?: string;
  };

  const action = body.action ?? 'step';
  const match = await resolveMatchOrThrow(matchId);

  if (action === 'status') {
    res.status(200).json({
      matchId: match._id.toString(),
      matchSlug: match.slug,
      running: isSimulatorRunning(match.slug),
      lastSeq: match.lastSeq,
    });
    return;
  }

  if (action === 'start') {
    const state = await startSimulator(match.slug, body.intervalMs);
    res.status(200).json(state);
    return;
  }

  if (action === 'stop') {
    const state = stopSimulator(match.slug);
    res.status(200).json(state);
    return;
  }

  if (action === 'reset') {
    const resetMatch = await resetMatchScorecardPreservingSeq(match.slug);
    res.status(200).json({ reset: true, match: resetMatch });
    return;
  }

  // Default: execute a single persisted delivery step
  const headerKey = req.headers['idempotency-key'];
  const idempotencyKey =
    body.idempotencyKey ?? (typeof headerKey === 'string' && headerKey.trim() ? headerKey.trim() : undefined);

  const result = await stepSimulator(
    match.slug,
    {
      batter: body.batter,
      nonStriker: body.nonStriker,
      bowler: body.bowler,
      nextBatter: body.nextBatter,
      runs: body.runs,
      extrasType: body.extrasType,
      extrasRuns: body.extrasRuns,
      isWicket: body.isWicket,
      wicketType: body.wicketType,
      dismissedBatter: body.dismissedBatter,
      idempotencyKey,
    },
    req.user?.id,
  );

  res.status(result.deduplicated ? 200 : 201).json(result);
}

export async function createPrediction(req: Request, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  const { innings, over, bucket } = req.body as {
    innings: 1 | 2;
    over: number;
    bucket: '0-5' | '6-10' | '11+';
  };
  const prediction = await submitPrediction(req.params.id, {
    userId: req.user.id,
    userName: req.user.name,
    innings,
    over,
    bucket,
  });
  res.status(201).json({ prediction });
}

export async function getMyPredictions(req: Request, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  const result = await getUserMatchPredictions(req.params.id, req.user.id);
  res.status(200).json(result);
}

export async function getLeaderboardForMatch(req: Request, res: Response): Promise<void> {
  const limit = Number(req.query.limit ?? 50);
  const result = await getMatchLeaderboard(req.params.id, limit);
  res.status(200).json(result);
}

export async function getLeaderboardOverall(req: Request, res: Response): Promise<void> {
  const timeframe = (req.query.timeframe as 'weekly' | 'monthly' | 'alltime') || 'alltime';
  const limit = Number(req.query.limit ?? 50);
  const result = await getGlobalLeaderboard(timeframe, limit);
  res.status(200).json(result);
}

export async function getChat(req: Request, res: Response): Promise<void> {
  const limit = Number(req.query.limit ?? 50);
  const result = await listChatMessages(req.params.id, limit);
  res.status(200).json(result);
}

export async function createChat(req: Request, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  const { text } = req.body as { text: string };
  const message = await postChatMessage(req.params.id, req.user.id, text);
  res.status(201).json({ message });
}

export async function createBroadcast(req: Request, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  const { text } = req.body as { text: string };
  const message = await postAdminBroadcast(req.params.id, req.user.id, req.user.name, text);
  res.status(201).json({ message });
}

export async function removeChatMessage(req: Request, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  const result = await deleteChatMessage(req.params.messageId, req.user.id);
  res.status(200).json(result);
}

export async function moderateUser(req: Request, res: Response): Promise<void> {
  const { isBanned, mutedMinutes } = req.body as { isBanned?: boolean; mutedMinutes?: number };
  const updates: Record<string, unknown> = {};
  if (typeof isBanned === 'boolean') updates.isBanned = isBanned;
  if (typeof mutedMinutes === 'number') {
    updates.mutedUntil =
      mutedMinutes > 0 ? new Date(Date.now() + mutedMinutes * 60_000) : null;
  }

  const user = await User.findByIdAndUpdate(
    req.params.id,
    { $set: updates },
    { returnDocument: 'after' },
  )
    .select('name email role isBanned mutedUntil')
    .lean();

  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  res.status(200).json({
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      isBanned: user.isBanned,
      mutedUntil: user.mutedUntil ? user.mutedUntil.toISOString() : null,
    },
  });
}

export async function askMatch(req: Request, res: Response): Promise<void> {
  const match = await resolveMatchOrThrow(req.params.id);
  const { question } = req.body as { question: string };
  const result = await askTheMatch(match, question);
  res.status(200).json(result);
}
