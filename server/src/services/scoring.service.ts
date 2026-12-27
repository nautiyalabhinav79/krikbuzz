import mongoose from 'mongoose';
import { enqueueBallCommentary } from '../ai/commentary.service.js';
import { enqueueInningsSummary } from '../ai/inningsSummary.service.js';
import { supportsMongoTransactions, withMatchLock } from '../config/db.js';
import { Ball, type BallDTO, type ExtrasType, type IBall, toBallDTO } from '../models/Ball.js';
import { Commentary } from '../models/Commentary.js';
import { type IMatch, Match, type MatchStatus, toMatchDTO } from '../models/Match.js';
import { AppError } from '../utils/appError.js';
import { logger } from '../utils/logger.js';
import { broadcastBall } from '../ws/wsServer.js';
import {
  applyDeliveryToInnings,
  calculateWinProbability,
  legalBallsToOvers,
  legalBallsToOversDisplay,
} from './cricketMath.service.js';
import { resolveMatchOrThrow } from './matchLookup.service.js';
import { settlePredictionsForOver } from './prediction.service.js';

export interface RecordDeliveryInput {
  batter: string;
  nonStriker?: string;
  bowler: string;
  runs?: number;
  extrasType?: ExtrasType;
  extrasRuns?: number;
  isWicket?: boolean;
  wicketType?: string;
  dismissedBatter?: string;
  fielder?: string;
  nextBatter?: string;
  idempotencyKey?: string;
  recordedBy?: string;
}

export interface RecordDeliveryResult {
  delivery: BallDTO;
  match: ReturnType<typeof toMatchDTO>;
  deduplicated: boolean;
  overCompleted: boolean;
  inningsTransitioned: boolean;
  matchCompleted: boolean;
}

export async function recordDelivery(
  idOrSlug: string,
  input: RecordDeliveryInput,
): Promise<RecordDeliveryResult> {
  const initialMatch = await resolveMatchOrThrow(idOrSlug);
  const lockKey = initialMatch._id.toString();

  return withMatchLock(lockKey, async () => {
    // 1. Idempotency check BEFORE incrementing seq or mutating score
    if (input.idempotencyKey) {
      const existingBall = await Ball.findOne({
        matchId: initialMatch._id,
        idempotencyKey: input.idempotencyKey,
      }).exec();
      if (existingBall) {
        const freshMatch = await Match.findById(initialMatch._id).exec();
        return {
          delivery: toBallDTO(existingBall),
          match: toMatchDTO(freshMatch ?? initialMatch),
          deduplicated: true,
          overCompleted: false,
          inningsTransitioned: false,
          matchCompleted: (freshMatch ?? initialMatch).status === 'completed',
        };
      }
    }

    // 2. Reload authoritative match state inside lock
    const match = await Match.findById(initialMatch._id).exec();
    if (!match) {
      throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found');
    }

    if (match.status === 'completed' || match.status === 'abandoned') {
      throw new AppError(409, 'MATCH_FINISHED', `Cannot score delivery on a ${match.status} match`);
    }

    const activeInningsNum: 1 | 2 = match.currentInnings;
    const activeInn = activeInningsNum === 1 ? match.innings1 : match.innings2;
    const extrasType: ExtrasType = input.extrasType ?? 'none';
    const runsBat = input.runs ?? 0;

    let extrasRuns = input.extrasRuns ?? 0;
    if ((extrasType === 'wide' || extrasType === 'no_ball') && extrasRuns === 0) {
      extrasRuns = 1;
    }
    if ((extrasType === 'bye' || extrasType === 'leg_bye') && extrasRuns === 0) {
      extrasRuns = Math.max(1, runsBat);
    }
    const normalizedRunsBat =
      extrasType === 'wide' || extrasType === 'bye' || extrasType === 'leg_bye' ? 0 : runsBat;

    const applied = applyDeliveryToInnings(
      activeInn,
      {
        batter: input.batter,
        nonStriker: input.nonStriker ?? 'Non-Striker',
        bowler: input.bowler,
        runsBat: normalizedRunsBat,
        extrasType,
        extrasRuns,
        isWicket: Boolean(input.isWicket),
        wicketType: input.wicketType,
        dismissedBatter: input.dismissedBatter,
        fielder: input.fielder,
        nextBatter: input.nextBatter,
      },
      match.maxOversPerInnings,
    );

    // 3. Determine transitions (innings break / match complete)
    let newCurrentInnings: 1 | 2 = activeInningsNum;
    let newStatus: MatchStatus = match.status === 'upcoming' ? 'live' : match.status;
    let inningsTransitioned = false;
    let matchCompleted = false;

    const updatedInnings1 = activeInningsNum === 1 ? applied.updatedInnings : match.innings1;
    let updatedInnings2 = activeInningsNum === 2 ? applied.updatedInnings : match.innings2;

    if (applied.inningsCompleted) {
      if (activeInningsNum === 1) {
        newCurrentInnings = 2;
        inningsTransitioned = true;
        newStatus = 'live';
        updatedInnings2 = {
          teamName: match.innings2.teamName,
          score: 0,
          wickets: 0,
          legalBalls: 0,
          target: applied.updatedInnings.score + 1,
          runRate: 0,
          requiredRunRate:
            match.maxOversPerInnings !== null
              ? Number(((applied.updatedInnings.score + 1) / match.maxOversPerInnings).toFixed(2))
              : undefined,
          batters: [],
          bowlers: [],
          extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 },
          fallOfWickets: [],
          partnerships: [],
          recentBalls: [],
          overHistory: [],
        };
      } else {
        newStatus = 'completed';
        matchCompleted = true;
      }
    }

    const winProbability = calculateWinProbability(
      activeInningsNum,
      applied.updatedInnings,
      match.maxOversPerInnings,
    );

    const innForSummary = applied.updatedInnings;
    const summaryText = matchCompleted
      ? innForSummary.target !== undefined && innForSummary.score >= innForSummary.target
        ? `${match.team2.name} won by ${10 - innForSummary.wickets} wicket(s)!`
        : innForSummary.target !== undefined && innForSummary.score === innForSummary.target - 1
        ? `Match tied! Both teams finished on ${innForSummary.score}.`
        : `${match.team1.name} won by ${Math.max(0, (innForSummary.target ?? 1) - 1 - innForSummary.score)} run(s)!`
      : inningsTransitioned
      ? `Innings Break: ${match.team1.name} finished ${updatedInnings1.score}/${updatedInnings1.wickets}. ${match.team2.name} need ${updatedInnings1.score + 1} to win.`
      : `${innForSummary.teamName} ${innForSummary.score}/${innForSummary.wickets} (${legalBallsToOversDisplay(innForSummary.legalBalls)} ov, CRR: ${innForSummary.runRate}${innForSummary.requiredRunRate !== undefined ? `, RRR: ${innForSummary.requiredRunRate}` : ''})`;

    // 4. Persist match state + monotonic seq + immutable Ball delivery atomically
    //    (uses a MongoDB transaction on replica sets / Atlas; safe compensating rollback on standalone).
    const demoCycle = match.demoCycle ?? 1;
    const rawMatch = match.toObject();
    const prevMatchSnapshot = {
      status: rawMatch.status,
      currentInnings: rawMatch.currentInnings,
      lastSeq: rawMatch.lastSeq,
      innings1: rawMatch.innings1,
      innings2: rawMatch.innings2,
      winProbability: rawMatch.winProbability,
      summary: rawMatch.summary,
    };

    const matchUpdate = {
      $inc: { lastSeq: 1 },
      $set: {
        status: newStatus,
        currentInnings: newCurrentInnings,
        innings1: updatedInnings1,
        innings2: updatedInnings2,
        winProbability,
        summary: summaryText,
        ...(match.startedAt ? {} : { startedAt: new Date() }),
      },
    };

    const buildBallPayload = (seq: number) => ({
      matchId: match._id,
      matchSlug: match.slug,
      demoCycle,
      seq,
      innings: activeInningsNum,
      over: applied.over,
      overNumber: applied.overNumber,
      ball: applied.ball,
      legalBallCountAfter: applied.updatedInnings.legalBalls,
      batter: input.batter,
      nonStriker: input.nonStriker ?? 'Non-Striker',
      bowler: input.bowler,
      runs: normalizedRunsBat,
      extras: { type: extrasType, runs: extrasRuns },
      totalRuns: applied.totalRuns,
      isLegalDelivery: applied.isLegalDelivery,
      isBoundary: applied.isBoundary,
      isSix: applied.isSix,
      wicket: {
        isWicket: Boolean(input.isWicket),
        ...(input.wicketType ? { type: input.wicketType } : {}),
        ...(input.isWicket ? { dismissedBatter: input.dismissedBatter ?? input.batter } : {}),
        ...(input.fielder ? { fielder: input.fielder } : {}),
      },
      commentary: applied.commentary,
      commentarySource: 'template' as const,
      snapshotAfter: {
        score: applied.updatedInnings.score,
        wickets: applied.updatedInnings.wickets,
        legalBalls: applied.updatedInnings.legalBalls,
        overs: legalBallsToOvers(applied.updatedInnings.legalBalls),
        oversDisplay: legalBallsToOversDisplay(applied.updatedInnings.legalBalls),
        runRate: applied.updatedInnings.runRate,
        ...(applied.updatedInnings.requiredRunRate !== undefined
          ? { requiredRunRate: applied.updatedInnings.requiredRunRate }
          : {}),
        winProbability,
      },
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      ...(input.recordedBy && mongoose.isValidObjectId(input.recordedBy)
        ? { recordedBy: new mongoose.Types.ObjectId(input.recordedBy) }
        : {}),
      timestamp: new Date(),
    });

    let updatedMatch: IMatch | null = null;
    let ballDoc: IBall | null = null;

    const useTx = await supportsMongoTransactions();
    if (useTx) {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const mDoc = await Match.findOneAndUpdate(
            { _id: match._id },
            matchUpdate,
            { returnDocument: 'after', runValidators: true, session },
          ).exec();
          if (!mDoc) {
            throw new AppError(404, 'MATCH_NOT_FOUND', 'Match disappeared during scoring');
          }
          const created = await Ball.create([buildBallPayload(mDoc.lastSeq)], { session });
          updatedMatch = mDoc;
          ballDoc = created[0];
        });
      } finally {
        await session.endSession();
      }
    } else {
      const mDoc = await Match.findOneAndUpdate(
        { _id: match._id },
        matchUpdate,
        { returnDocument: 'after', runValidators: true },
      ).exec();
      if (!mDoc) {
        throw new AppError(404, 'MATCH_NOT_FOUND', 'Match disappeared during scoring');
      }
      try {
        ballDoc = await Ball.create(buildBallPayload(mDoc.lastSeq));
        updatedMatch = mDoc;
      } catch (err) {
        // Concurrency-safe CAS rollback for standalone MongoDB:
        // Only restore prevMatchSnapshot if no newer delivery has advanced lastSeq.
        // Never overwrite a newer committed match state or reuse an already-claimed sequence number.
        const rolledBack = await Match.findOneAndUpdate(
          { _id: match._id, lastSeq: mDoc.lastSeq },
          { $set: prevMatchSnapshot },
          { returnDocument: 'after' },
        ).catch((rollbackErr) => {
          logger.error('Standalone delivery rollback query failed', {
            matchSlug: match.slug,
            allocatedSeq: mDoc.lastSeq,
            error: rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr),
          });
          return null;
        });

        if (!rolledBack) {
          logger.error(
            'Skipped standalone delivery rollback because a concurrent delivery already advanced lastSeq (use MongoDB Atlas replica-set transactions for multi-instance scoring)',
            {
              matchSlug: match.slug,
              allocatedSeq: mDoc.lastSeq,
            },
          );
        }
        throw err;
      }
    }

    const persistedMatch = updatedMatch as IMatch | null;
    const persistedBall = ballDoc as IBall | null;
    if (!persistedMatch || !persistedBall) {
      throw new AppError(404, 'MATCH_NOT_FOUND', 'Match disappeared during scoring');
    }
    const seq = persistedMatch.lastSeq;
    const finalMatch: IMatch = persistedMatch;
    const finalBall: IBall = persistedBall;

    // Seed pending commentary record (non-blocking)
    await Commentary.findOneAndUpdate(
      { ballId: finalBall._id },
      {
        $setOnInsert: {
          matchId: finalMatch._id,
          matchSlug: finalMatch.slug,
          ballId: finalBall._id,
          seq,
          text: applied.commentary,
          source: 'template',
          status: 'pending',
          attempts: 0,
        },
      },
      { upsert: true },
    ).catch((err) => {
      logger.warn('Failed to create pending Commentary record', {
        seq,
        error: err instanceof Error ? err.message : String(err),
      });
    });

    const ballDTO = toBallDTO(finalBall);
    const matchDTO = toMatchDTO(finalMatch);

    // 6. Broadcast persisted delivery immediately over WebSocket
    broadcastBall(
      finalMatch._id.toString(),
      finalMatch.slug,
      ballDTO,
      matchDTO as unknown as Record<string, unknown>,
    );

    // 7. Settle predictions if this delivery completed an over or ended the innings
    if (applied.overCompleted || applied.inningsCompleted) {
      void settlePredictionsForOver(
        finalMatch._id,
        finalMatch.slug,
        activeInningsNum,
        applied.overNumber,
        demoCycle,
      ).catch((err) => {
        logger.error('Prediction settlement failed', {
          matchSlug: finalMatch.slug,
          innings: activeInningsNum,
          over: applied.overNumber,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }

    const prevBatterStat = activeInn.batters.find((b) => b.name === input.batter);
    const newBatterStat = applied.updatedInnings.batters.find((b) => b.name === input.batter);

    // 8. Enqueue asynchronous Groq commentary (micro-batched + high-priority events; NEVER blocks scoring/WS)
    enqueueBallCommentary(finalBall, {
      matchTitle: finalMatch.title,
      battingTeam: applied.updatedInnings.teamName,
      bowlingTeam: activeInningsNum === 1 ? finalMatch.team2.name : finalMatch.team1.name,
      score: applied.updatedInnings.score,
      wickets: applied.updatedInnings.wickets,
      oversDisplay: legalBallsToOversDisplay(applied.updatedInnings.legalBalls),
      target: applied.updatedInnings.target,
      requiredRunRate: applied.updatedInnings.requiredRunRate,
      previousScore: activeInn.score,
      previousBatterRuns: prevBatterStat?.runs ?? 0,
      newBatterRuns: newBatterStat?.runs ?? 0,
      inningsCompleted: applied.inningsCompleted,
      matchCompleted,
      overCompleted: applied.overCompleted,
    });

    // 9. G2: Generate 3-highlight AI innings summary asynchronously when innings ends
    if (applied.inningsCompleted) {
      enqueueInningsSummary({
        matchId: finalMatch._id.toString(),
        matchSlug: finalMatch.slug,
        matchTitle: finalMatch.title,
        inningsNum: activeInningsNum,
        innings: applied.updatedInnings,
      });
    }

    return {
      delivery: ballDTO,
      match: matchDTO,
      deduplicated: false,
      overCompleted: applied.overCompleted,
      inningsTransitioned,
      matchCompleted,
    };
  });
}

export async function getBallsSince(
  idOrSlug: string,
  since: number,
  limit = 200,
) {
  const match = await resolveMatchOrThrow(idOrSlug);
  const cappedLimit = Math.max(1, Math.min(500, limit));
  const docs = await Ball.find({
    matchId: match._id,
    seq: { $gt: since },
  })
    .sort({ seq: 1 })
    .limit(cappedLimit + 1)
    .exec();

  const hasMore = docs.length > cappedLimit;
  const page = hasMore ? docs.slice(0, cappedLimit) : docs;

  return {
    matchId: match._id.toString(),
    matchSlug: match.slug,
    since,
    latestSeq: match.lastSeq,
    hasMore,
    balls: page.map(toBallDTO),
  };
}
