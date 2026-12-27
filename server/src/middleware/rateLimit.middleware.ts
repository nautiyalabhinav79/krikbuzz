import rateLimit from 'express-rate-limit';
import { getEnv } from '../config/env.js';

export function createGeneralRateLimiter() {
  const env = getEnv();
  return rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please try again later.',
      },
    },
  });
}

export function createAuthRateLimiter() {
  const env = getEnv();
  return rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.AUTH_RATE_LIMIT_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: {
        code: 'AUTH_RATE_LIMITED',
        message: 'Too many authentication attempts. Please try again later.',
      },
    },
  });
}

export function createAskRateLimiter() {
  const env = getEnv();
  return rateLimit({
    windowMs: 60_000,
    max: env.GROQ_ASK_RATE_LIMIT_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: {
        code: 'ASK_RATE_LIMITED',
        message: 'Too many Ask Match questions. Please wait a minute before trying again.',
      },
    },
  });
}
