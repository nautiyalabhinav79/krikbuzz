import { Router } from 'express';
import { login, signup } from '../controllers/auth.controller.js';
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

  return router;
}
