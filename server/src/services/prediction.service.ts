import mongoose from 'mongoose';
import { supportsMongoTransactions, withMatchLock } from '../config/db.js';
import { Ball } from '../models/Ball.js';
import { type IMatch, Match } from '../models/Match.js';
import { type IPrediction, Prediction, type RunBucket, toPredictionDTO } from '../models/Prediction.js';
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

type SettlementHook = (stage: 'before_user_update', predictionId: string) => void | Promise<void>;
let settlementHookForTests: SettlementHook | null = null;

export function setSettlementHookForTests(hook: SettlementHook | null): void {
  settlementHookForTests = hook;
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: number }).code === 11000
  );
}

/**
 * Validates match/over open eligibility inside either a transaction session
 * or a locked standalone check. Over N starts the moment ANY ball (legal OR
 * illegal wide/no-ball) exists for Over N, or legalBalls > (N - 1) * 6.
 */
async function assertOverOpenForPrediction(
  match: IMatch,
  demoCycle: number,
  input: SubmitPredictionInput,
  session?: mongoose.ClientSession,
): Promise<void> {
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

  if (input.innings === match.currentInnings && match.status === 'live') {
    const activeInn = input.innings === 1 ? match.innings1 : match.innings2;
    const overStartLegalBalls = (input.over - 1) * 6;
    if (activeInn.legalBalls > overStartLegalBalls) {
      throw new AppError(
        409,
        'OVER_LOCKED',
        `Predictions for over #${input.over} are locked because the over has already started`,
      );
    }

    const existsQuery = Ball.exists({
      matchId: match._id,
      demoCycle,
      innings: input.innings,
      overNumber: input.over,
    });
    if (session) existsQuery.session(session);
    const overAlreadyBowledBall = await existsQuery;
    if (overAlreadyBowledBall) {
      throw new AppError(
        409,
        'OVER_LOCKED',
        `Predictions for over #${input.over} are locked because the over has already started`,
      );
    }
  }
}

/**
 * Concurrency-safe prediction submission synchronized with recordDelivery():
 * - In-process: shares `withMatchLock(matchId)` with `recordDelivery()`.
 * - Multi-instance (Atlas / replica set): runs inside a MongoDB transaction that
 *   touches the Match document (`$currentDate: { updatedAt: true }`), forcing
 *   WiredTiger to serialize against `recordDelivery()`'s Match update and eliminate write skew.
 * - Standalone MongoDB fallback: re-verifies Match & Ball state immediately after insert
 *   and deletes the prediction if a concurrent delivery raced in between.
 */
export async function submitPrediction(
  idOrSlug: string,
  input: SubmitPredictionInput,
) {
  const initialMatch = await resolveMatchOrThrow(idOrSlug);
  const lockKey = initialMatch._id.toString();

  return withMatchLock(lockKey, async () => {
    const useTx = await supportsMongoTransactions();

    if (useTx) {
      const session = await mongoose.startSession();
      let createdDoc: IPrediction | null = null;
      try {
        await session.withTransaction(async () => {
          // Acquire a write lock on the shared Match document to prevent write skew
          // with concurrent recordDelivery() transactions across instances.
          const match = await Match.findOneAndUpdate(
            { _id: initialMatch._id },
            { $currentDate: { updatedAt: true } },
            { returnDocument: 'after', session },
          ).exec();

          if (!match) {
            throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found');
          }

          const demoCycle = match.demoCycle ?? 1;
          await assertOverOpenForPrediction(match, demoCycle, input, session);

          const existing = await Prediction.findOne({
            userId: input.userId,
            matchId: match._id,
            demoCycle,
            innings: input.innings,
            over: input.over,
          })
            .select('_id')
            .session(session)
            .lean();

          if (existing) {
            throw new AppError(
              409,
              'DUPLICATE_PREDICTION',
              `You already submitted a prediction for innings ${input.innings}, over #${input.over}`,
            );
          }

          const created = await Prediction.create(
            [
              {
                userId: input.userId,
                userName: input.userName,
                matchId: match._id,
                matchSlug: match.slug,
                demoCycle,
                innings: input.innings,
                over: input.over,
                bucket: input.bucket,
                status: 'submitted',
                pointsEarned: 0,
              },
            ],
            { session },
          );
          createdDoc = created[0];
        });
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw new AppError(
            409,
            'DUPLICATE_PREDICTION',
            `You already submitted a prediction for innings ${input.innings}, over #${input.over}`,
          );
        }
        throw err;
      } finally {
        await session.endSession();
      }

      const persistedPrediction = createdDoc as IPrediction | null;
      if (!persistedPrediction) {
        throw new AppError(500, 'PREDICTION_FAILED', 'Prediction could not be created');
      }
      return toPredictionDTO(persistedPrediction);
    }

    // Standalone MongoDB path (serialized in-process via withMatchLock + post-insert guard)
    const match = await Match.findById(initialMatch._id).exec();
    if (!match) {
      throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found');
    }

    const demoCycle = match.demoCycle ?? 1;
    await assertOverOpenForPrediction(match, demoCycle, input);

    const existing = await Prediction.findOne({
      userId: input.userId,
      matchId: match._id,
      demoCycle,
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

    let doc;
    try {
      doc = await Prediction.create({
        userId: input.userId,
        userName: input.userName,
        matchId: match._id,
        matchSlug: match.slug,
        demoCycle,
        innings: input.innings,
        over: input.over,
        bucket: input.bucket,
        status: 'submitted',
        pointsEarned: 0,
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        throw new AppError(
          409,
          'DUPLICATE_PREDICTION',
          `You already submitted a prediction for innings ${input.innings}, over #${input.over}`,
        );
      }
      throw err;
    }

    // Defensive post-insert re-check: if a concurrent external process started the over
    // between the pre-check and insert, roll back the prediction immediately.
    try {
      const freshMatch = await Match.findById(match._id).exec();
      if (!freshMatch || (freshMatch.demoCycle ?? 1) !== demoCycle) {
        throw new AppError(409, 'OVER_LOCKED', 'Match state changed while submitting prediction');
      }
      await assertOverOpenForPrediction(freshMatch, demoCycle, input);
    } catch (err) {
      await Prediction.deleteOne({ _id: doc._id }).catch(() => {});
      throw err;
    }

    return toPredictionDTO(doc);
  });
}

export async function getUserMatchPredictions(idOrSlug: string, userId: string) {
  const match = await resolveMatchOrThrow(idOrSlug);
  const demoCycle = match.demoCycle ?? 1;
  const docs = await Prediction.find({ matchId: match._id, userId })
    .sort({ demoCycle: -1, innings: -1, over: -1 })
    .exec();

  const activeInn = match.currentInnings === 1 ? match.innings1 : match.innings2;
  const completedOvers = Math.floor(activeInn.legalBalls / 6);
  const ballsInCurrentOver = activeInn.legalBalls % 6;

  // Candidate over:
  // - If between overs (ballsInCurrentOver === 0), over `completedOvers + 1` is open
  //   UNLESS an illegal delivery (wide/no-ball) already opened it.
  // - If mid-over (ballsInCurrentOver > 0), over `completedOvers + 1` is locked, so next open is `completedOvers + 2`.
  let nextOpenOver = completedOvers + (ballsInCurrentOver === 0 ? 1 : 2);
  if (ballsInCurrentOver === 0) {
    const candidateStarted = await Ball.exists({
      matchId: match._id,
      demoCycle,
      innings: match.currentInnings,
      overNumber: nextOpenOver,
    });
    if (candidateStarted) {
      nextOpenOver += 1;
    }
  }

  return {
    matchId: match._id.toString(),
    matchSlug: match.slug,
    demoCycle,
    currentInnings: match.currentInnings,
    nextOpenOver:
      match.maxOversPerInnings !== null && nextOpenOver > match.maxOversPerInnings
        ? null
        : nextOpenOver,
    predictions: docs.map(toPredictionDTO),
  };
}

/**
 * Single-document atomic idempotent update on User:
 * - Guarded by `{ _id: userId, appliedPredictionIds: { $ne: predictionId } }` so a
 *   crash after crediting User (before marking Prediction.pointsApplied = true) or
 *   concurrent recovery workers can NEVER double-credit points or stats.
 * - Computes `stats.accuracyPct` atomically in the same write (zero stale reads).
 *
 * Returns `true` if credit was newly applied, or `false` if this prediction was
 * already recorded in `User.appliedPredictionIds`.
 */
async function applyUserPredictionOutcomeAtomic(
  userId: mongoose.Types.ObjectId,
  predictionId: mongoose.Types.ObjectId,
  pointsEarned: number,
  resultType: 'exact' | 'adjacent' | 'incorrect',
  session?: mongoose.ClientSession,
): Promise<boolean> {
  const exactInc = resultType === 'exact' ? 1 : 0;
  const adjacentInc = resultType === 'adjacent' ? 1 : 0;

  const pipeline = [
    {
      $set: {
        points: { $add: [{ $ifNull: ['$points', 0] }, pointsEarned] },
        'stats.totalPredictions': {
          $add: [{ $ifNull: ['$stats.totalPredictions', 0] }, 1],
        },
        'stats.exactMatches': {
          $add: [{ $ifNull: ['$stats.exactMatches', 0] }, exactInc],
        },
        'stats.adjacentMatches': {
          $add: [{ $ifNull: ['$stats.adjacentMatches', 0] }, adjacentInc],
        },
        appliedPredictionIds: {
          $concatArrays: [
            { $ifNull: ['$appliedPredictionIds', []] },
            [predictionId],
          ],
        },
      },
    },
    {
      $set: {
        'stats.accuracyPct': {
          $cond: [
            { $gt: ['$stats.totalPredictions', 0] },
            {
              $round: [
                {
                  $multiply: [
                    { $divide: ['$stats.exactMatches', '$stats.totalPredictions'] },
                    100,
                  ],
                },
                1,
              ],
            },
            0,
          ],
        },
      },
    },
  ];

  const updated = await User.findOneAndUpdate(
    { _id: userId, appliedPredictionIds: { $ne: predictionId } },
    pipeline,
    {
      returnDocument: 'after',
      updatePipeline: true,
      ...(session ? { session } : {}),
    },
  ).exec();

  if (updated) {
    return true;
  }

  // Distinguish already-credited prediction (idempotent no-op) from missing user.
  const existsQuery = User.exists({ _id: userId });
  if (session) existsQuery.session(session);
  const userExists = await existsQuery;
  if (!userExists) {
    throw new Error(`User ${userId.toString()} not found while applying prediction settlement`);
  }
  return false;
}

/**
 * Crash-safe, idempotent recovery for standalone-settled predictions left at
 * `pointsApplied: false`:
 * 1. Applies the User credit FIRST using the atomic single-document guard
 *    (`appliedPredictionIds: { $ne: pred._id }`).
 *    - Crash BEFORE User credit: User lacks pred._id, prediction stays `pointsApplied: false`,
 *      next recovery pass credits it cleanly (zero lost credits).
 *    - Crash AFTER User credit: User ALREADY contains pred._id, next recovery pass is a
 *      strict no-op on User and marks `pointsApplied: true` (zero duplicate credits).
 * 2. Marks `Prediction.pointsApplied = true` ONLY AFTER User credit succeeds (or is confirmed present).
 * Safe under concurrent recovery workers.
 */
export async function recoverUnappliedSettlements(): Promise<number> {
  const unapplied = await Prediction.find({
    status: 'settled',
    pointsApplied: false,
  })
    .select('_id userId pointsEarned resultType')
    .lean();

  let recovered = 0;
  for (const pred of unapplied) {
    if (!pred.resultType) continue;

    try {
      const newlyApplied = await applyUserPredictionOutcomeAtomic(
        pred.userId,
        pred._id,
        pred.pointsEarned,
        pred.resultType,
      );

      await Prediction.findOneAndUpdate(
        { _id: pred._id, status: 'settled', pointsApplied: false },
        { $set: { pointsApplied: true } },
      ).exec();

      if (newlyApplied) {
        recovered += 1;
      }
    } catch (err) {
      // Prediction remains pointsApplied: false so a subsequent pass retries safely.
      logger.error('Failed to recover unapplied prediction credit', {
        predictionId: pred._id.toString(),
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return recovered;
}

/**
 * Settles all unsettled predictions for a completed over EXACTLY ONCE:
 * - On MongoDB Atlas / replica sets: Prediction update and atomic User pipeline update
 *   commit or abort together in a single ACID transaction.
 * - On standalone MongoDB: marks `pointsApplied: false`, applies the atomic User pipeline
 *   update, flips `pointsApplied: true`, and rolls back Prediction to `submitted` if the
 *   User update fails (leaving hard crashes recoverable via `recoverUnappliedSettlements()`).
 */
export async function settlePredictionsForOver(
  matchId: mongoose.Types.ObjectId,
  matchSlug: string,
  innings: 1 | 2,
  overNumber: number,
  demoCycle = 1,
): Promise<{ actualRuns: number; actualBucket: RunBucket; settledCount: number }> {
  const balls = await Ball.find({
    matchId,
    demoCycle,
    innings,
    overNumber,
  })
    .select('totalRuns')
    .lean();

  const actualRuns = balls.reduce((sum, b) => sum + b.totalRuns, 0);
  const actualBucket = getBucketForRuns(actualRuns);

  const pending = await Prediction.find({
    matchId,
    demoCycle,
    innings,
    over: overNumber,
    status: 'submitted',
  })
    .select('_id userId bucket')
    .lean();

  const useTx = await supportsMongoTransactions();
  let settledCount = 0;

  for (const pred of pending) {
    const scored = evaluatePrediction(pred.bucket, actualRuns);

    if (useTx) {
      const session = await mongoose.startSession();
      let didSettle = false;
      try {
        await session.withTransaction(async () => {
          const claimed = await Prediction.findOneAndUpdate(
            { _id: pred._id, status: 'submitted' },
            {
              $set: {
                status: 'settled',
                pointsApplied: true,
                actualRuns,
                actualBucket: scored.actualBucket,
                resultType: scored.resultType,
                pointsEarned: scored.pointsEarned,
                settledAt: new Date(),
              },
            },
            { returnDocument: 'after', session },
          ).exec();

          if (!claimed) return;

          if (settlementHookForTests) {
            await settlementHookForTests('before_user_update', pred._id.toString());
          }

          await applyUserPredictionOutcomeAtomic(
            pred.userId,
            pred._id,
            scored.pointsEarned,
            scored.resultType,
            session,
          );
          didSettle = true;
        });
      } catch (err) {
        logger.error('Transactional prediction settlement failed and rolled back', {
          predictionId: pred._id.toString(),
          matchSlug,
          innings,
          over: overNumber,
          error: err instanceof Error ? err.message : String(err),
        });
        throw err;
      } finally {
        await session.endSession();
      }
      if (didSettle) settledCount += 1;
      continue;
    }

    // Standalone MongoDB recoverable two-phase fallback
    const claimed = await Prediction.findOneAndUpdate(
      { _id: pred._id, status: 'submitted' },
      {
        $set: {
          status: 'settled',
          pointsApplied: false,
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

    try {
      if (settlementHookForTests) {
        await settlementHookForTests('before_user_update', pred._id.toString());
      }

      await applyUserPredictionOutcomeAtomic(
        pred.userId,
        pred._id,
        scored.pointsEarned,
        scored.resultType,
      );

      await Prediction.findByIdAndUpdate(pred._id, {
        $set: { pointsApplied: true },
      }).exec();

      settledCount += 1;
    } catch (err) {
      // Only revert to submitted if we positively confirm User credit was NOT applied.
      // If User already recorded pred._id OR the check itself failed, keep settled + pointsApplied: false for recovery.
      let creditState: 'absent' | 'present' | 'unknown' = 'unknown';
      try {
        const alreadyCredited = await User.exists({
          _id: pred.userId,
          appliedPredictionIds: pred._id,
        });
        creditState = alreadyCredited ? 'present' : 'absent';
      } catch {
        creditState = 'unknown';
      }

      if (creditState === 'absent') {
        await Prediction.findOneAndUpdate(
          { _id: pred._id, status: 'settled', pointsApplied: false },
          {
            $set: { status: 'submitted', pointsEarned: 0 },
            $unset: {
              pointsApplied: '',
              actualRuns: '',
              actualBucket: '',
              resultType: '',
              settledAt: '',
            },
          },
        ).catch(() => {});
      }

      logger.error('Prediction settlement failed; reverted prediction to submitted', {
        predictionId: pred._id.toString(),
        matchSlug,
        innings,
        over: overNumber,
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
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
