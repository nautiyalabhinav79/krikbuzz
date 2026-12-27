import type mongoose from 'mongoose';
import { Ball } from '../models/Ball.js';
import { Prediction, type RunBucket, toPredictionDTO } from '../models/Prediction.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/appError.js';
import { logger } from '../utils/logger.js';
import { broadcastRoomEvent } from '../ws/wsServer.js';
import { evaluatePrediction, getBucketForRuns } from './cricketMath.service.js';
import { resolveMatchOrThrow } from './matchLookup.service.js';

export interface SubmitPredictionInput {
  userId: string;
  userName: string;
  innings: 1 | 2;
  over: number;
  bucket: RunBucket;
}

export async function submitPrediction(
  idOrSlug: string,
  input: SubmitPredictionInput,
) {
  const match = await resolveMatchOrThrow(idOrSlug);

  if (match.status === 'completed' || match.status === 'abandoned') {
    throw new AppError(409, 'MATCH_FINISHED', 'Predictions are closed for this match');
  }

  if (input.innings < match.currentInnings) {
    throw new AppError(409, 'OVER_LOCKED', `Innings ${input.innings} has already ended`);
  }

  if (match.maxOversPerInnings !== null && input.over > match.maxOversPerInnings) {
    throw new AppError(
      400,
      'INVALID_OVER',
      `Over must be between 1 and ${match.maxOversPerInnings}`,
    );
  }

  // Over N (1-indexed) starts once legalBalls >= (N - 1) * 6 + 1,
  // and locks as soon as the over starts (legalBalls >= (N - 1) * 6 when the match is live and in that innings).
  if (input.innings === match.currentInnings && match.status === 'live') {
    const activeInn = input.innings === 1 ? match.innings1 : match.innings2;
    const overStartLegalBalls = (input.over - 1) * 6;
    if (activeInn.legalBalls >= overStartLegalBalls && activeInn.legalBalls > 0) {
      throw new AppError(
        409,
        'OVER_LOCKED',
        `Predictions for over #${input.over} are locked because the over has already started`,
      );
    }
    // Also lock over #1 once even 1 legal/illegal delivery exists in that innings
    if (input.over === 1 && (activeInn.legalBalls > 0 || activeInn.score > 0 || activeInn.extras.total > 0)) {
      throw new AppError(
        409,
        'OVER_LOCKED',
        'Predictions for over #1 are locked because the over has already started',
      );
    }
  }

  const existing = await Prediction.findOne({
    userId: input.userId,
    matchId: match._id,
    innings: input.innings,
    over: input.over,
  })
    .select('_id')
    .lean();

  if (existing) {
    throw new AppError(
      409,
      'DUPLICATE_PREDICTION',
      `You already submitted a prediction for innings ${input.innings}, over #${input.over}`,
    );
  }

  const doc = await Prediction.create({
    userId: input.userId,
    userName: input.userName,
    matchId: match._id,
    matchSlug: match.slug,
    innings: input.innings,
    over: input.over,
    bucket: input.bucket,
    status: 'submitted',
    pointsEarned: 0,
  });

  return toPredictionDTO(doc);
}

export async function getUserMatchPredictions(idOrSlug: string, userId: string) {
  const match = await resolveMatchOrThrow(idOrSlug);
  const docs = await Prediction.find({ matchId: match._id, userId })
    .sort({ innings: -1, over: -1 })
    .exec();

  const activeInn = match.currentInnings === 1 ? match.innings1 : match.innings2;
  const currentOverStarted = Math.floor(activeInn.legalBalls / 6) + 1;
  const nextOpenOver =
    activeInn.legalBalls === 0 && activeInn.score === 0 && activeInn.extras.total === 0
      ? 1
      : currentOverStarted + 1;

  return {
    matchId: match._id.toString(),
    matchSlug: match.slug,
    currentInnings: match.currentInnings,
    nextOpenOver:
      match.maxOversPerInnings !== null && nextOpenOver > match.maxOversPerInnings
        ? null
        : nextOpenOver,
    predictions: docs.map(toPredictionDTO),
  };
}

/**
 * Settles all unsettled predictions for a completed over EXACTLY ONCE.
 * Uses conditional atomic update `{ status: 'submitted' }` so duplicate calls
 * can never double-credit user points.
 */
export async function settlePredictionsForOver(
  matchId: mongoose.Types.ObjectId,
  matchSlug: string,
  innings: 1 | 2,
  overNumber: number,
): Promise<{ actualRuns: number; actualBucket: RunBucket; settledCount: number }> {
  const balls = await Ball.find({
    matchId,
    innings,
    overNumber,
  })
    .select('totalRuns')
    .lean();

  const actualRuns = balls.reduce((sum, b) => sum + b.totalRuns, 0);
  const actualBucket = getBucketForRuns(actualRuns);

  const pending = await Prediction.find({
    matchId,
    innings,
    over: overNumber,
    status: 'submitted',
  })
    .select('_id userId bucket')
    .lean();

  let settledCount = 0;
  for (const pred of pending) {
    const scored = evaluatePrediction(pred.bucket, actualRuns);

    // Atomic conditional transition guarantees exact-once scoring per prediction.
    const claimed = await Prediction.findOneAndUpdate(
      { _id: pred._id, status: 'submitted' },
      {
        $set: {
          status: 'settled',
          actualRuns,
          actualBucket: scored.actualBucket,
          resultType: scored.resultType,
          pointsEarned: scored.pointsEarned,
          settledAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    ).exec();

    if (!claimed) continue;
    settledCount += 1;

    // Update user's aggregate prediction counters atomically
    const user = await User.findByIdAndUpdate(
      pred.userId,
      {
        $inc: {
          points: scored.pointsEarned,
          'stats.totalPredictions': 1,
          'stats.exactMatches': scored.resultType === 'exact' ? 1 : 0,
          'stats.adjacentMatches': scored.resultType === 'adjacent' ? 1 : 0,
        },
      },
      { returnDocument: 'after' },
    ).exec();

    if (user && user.stats.totalPredictions > 0) {
      const accuracyPct = Number(
        ((user.stats.exactMatches / user.stats.totalPredictions) * 100).toFixed(1),
      );
      await User.findByIdAndUpdate(user._id, {
        $set: { 'stats.accuracyPct': accuracyPct },
      }).exec();
    }
  }

  if (settledCount > 0) {
    logger.info('Predictions settled for over', {
      matchSlug,
      innings,
      over: overNumber,
      actualRuns,
      actualBucket,
      settledCount,
    });
    broadcastRoomEvent(matchId.toString(), {
      type: 'prediction_settled',
      matchId: matchId.toString(),
      matchSlug,
      innings,
      over: overNumber,
      actualRuns,
      actualBucket,
      settledCount,
    });
  }

  return { actualRuns, actualBucket, settledCount };
}
