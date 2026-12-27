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

export const matchRouter = Router();

matchRouter.get(
  '/',
  validate({ query: listMatchesQuerySchema }),
  asyncHandler(getMatches),
);

matchRouter.get(
  '/:id',
  validate({ params: matchIdParamSchema }),
  asyncHandler(getMatchById),
);

matchRouter.get(
  '/:id/balls',
  validate({ params: matchIdParamSchema, query: ballsQuerySchema }),
  asyncHandler(getMatchBalls),
);

matchRouter.post(
  '/:id/simulate',
  requireAuth,
  requireRole('admin'),
  validate({ params: matchIdParamSchema, body: simulateBodySchema }),
  asyncHandler(simulateMatch),
);

matchRouter.post(
  '/:id/predictions',
  requireAuth,
  validate({ params: matchIdParamSchema, body: predictionBodySchema }),
  asyncHandler(createPrediction),
);

matchRouter.get(
  '/:id/predictions/me',
  requireAuth,
  validate({ params: matchIdParamSchema }),
  asyncHandler(getMyPredictions),
);

matchRouter.get(
  '/:id/leaderboard',
  validate({ params: matchIdParamSchema, query: leaderboardQuerySchema }),
  asyncHandler(getLeaderboardForMatch),
);

matchRouter.get(
  '/:id/chat',
  validate({ params: matchIdParamSchema, query: chatListQuerySchema }),
  asyncHandler(getChat),
);

matchRouter.post(
  '/:id/chat',
  requireAuth,
  validate({ params: matchIdParamSchema, body: chatPostBodySchema }),
  asyncHandler(createChat),
);

matchRouter.post(
  '/:id/broadcast',
  requireAuth,
  requireRole('admin'),
  validate({ params: matchIdParamSchema, body: chatPostBodySchema }),
  asyncHandler(createBroadcast),
);

matchRouter.post(
  '/:id/ask',
  validate({ params: matchIdParamSchema, body: askBodySchema }),
  asyncHandler(askMatch),
);
