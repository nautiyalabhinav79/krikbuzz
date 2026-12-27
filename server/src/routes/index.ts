import { Router } from 'express';
import {
  getLeaderboardOverall,
  moderateUser,
  removeChatMessage,
} from '../controllers/match.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  leaderboardQuerySchema,
  moderationBodySchema,
} from '../validators/match.validator.js';
import { createAuthRouter } from './auth.routes.js';
import { healthRouter } from './health.routes.js';
import { createMatchRouter } from './match.routes.js';

export function createApiRouter() {
  const router = Router();

  router.use('/health', healthRouter);
  router.use('/auth', createAuthRouter());
  router.use('/matches', createMatchRouter());

  router.get(
    '/leaderboard',
    validate({ query: leaderboardQuerySchema }),
    asyncHandler(getLeaderboardOverall),
  );

  router.delete(
    '/chat/:messageId',
    requireAuth,
    requireRole('admin'),
    asyncHandler(removeChatMessage),
  );

  router.patch(
    '/admin/users/:id/moderation',
    requireAuth,
    requireRole('admin'),
    validate({ body: moderationBodySchema }),
    asyncHandler(moderateUser),
  );

  return router;
}
