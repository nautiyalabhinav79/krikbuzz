import { Router } from 'express';
import {
  askMatch,
  createBroadcast,
  createChat,
  createPrediction,
  getChat,
  getLeaderboardForMatch,
  getMatchBalls,
  getMatchById,
  getMatches,
  getMyPredictions,
  simulateMatch,
} from '../controllers/match.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { createAskRateLimiter } from '../middleware/rateLimit.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  askBodySchema,
  ballsQuerySchema,
  chatListQuerySchema,
  chatPostBodySchema,
  leaderboardQuerySchema,
  listMatchesQuerySchema,
  matchIdParamSchema,
  predictionBodySchema,
  simulateBodySchema,
} from '../validators/match.validator.js';

export function createMatchRouter() {
  const router = Router();
  const askLimiter = createAskRateLimiter();

  router.get(
    '/',
    validate({ query: listMatchesQuerySchema }),
    asyncHandler(getMatches),
  );

  router.get(
    '/:id',
    validate({ params: matchIdParamSchema }),
    asyncHandler(getMatchById),
  );

  router.get(
    '/:id/balls',
    validate({ params: matchIdParamSchema, query: ballsQuerySchema }),
    asyncHandler(getMatchBalls),
  );

  router.post(
    '/:id/simulate',
    requireAuth,
    requireRole('admin'),
    validate({ params: matchIdParamSchema, body: simulateBodySchema }),
    asyncHandler(simulateMatch),
  );

  router.post(
    '/:id/predictions',
    requireAuth,
    validate({ params: matchIdParamSchema, body: predictionBodySchema }),
    asyncHandler(createPrediction),
  );

  router.get(
    '/:id/predictions/me',
    requireAuth,
    validate({ params: matchIdParamSchema }),
    asyncHandler(getMyPredictions),
  );

  router.get(
    '/:id/leaderboard',
    validate({ params: matchIdParamSchema, query: leaderboardQuerySchema }),
    asyncHandler(getLeaderboardForMatch),
  );

  router.get(
    '/:id/chat',
    validate({ params: matchIdParamSchema, query: chatListQuerySchema }),
    asyncHandler(getChat),
  );

  router.post(
    '/:id/chat',
    requireAuth,
    validate({ params: matchIdParamSchema, body: chatPostBodySchema }),
    asyncHandler(createChat),
  );

  router.post(
    '/:id/broadcast',
    requireAuth,
    requireRole('admin'),
    validate({ params: matchIdParamSchema, body: chatPostBodySchema }),
    asyncHandler(createBroadcast),
  );

  router.post(
    '/:id/ask',
    askLimiter,
    validate({ params: matchIdParamSchema, body: askBodySchema }),
    asyncHandler(askMatch),
  );

  return router;
}

export const matchRouter = Router();
