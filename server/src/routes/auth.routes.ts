import { Router } from 'express';
import { login, me, signup } from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { createAuthRateLimiter } from '../middleware/rateLimit.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { loginSchema, signupSchema } from '../validators/auth.validator.js';

export function createAuthRouter() {
  const router = Router();
  const authLimiter = createAuthRateLimiter();

  router.post(
    '/signup',
    authLimiter,
    validate({ body: signupSchema }),
    asyncHandler(signup),
  );

  router.post(
    '/login',
    authLimiter,
    validate({ body: loginSchema }),
    asyncHandler(login),
  );

  router.get('/me', requireAuth, asyncHandler(me));

  return router;
}
