import { Router } from 'express';
import { createAuthRouter } from './auth.routes.js';
import { healthRouter } from './health.routes.js';
import { matchRouter } from './match.routes.js';

export function createApiRouter() {
  const router = Router();

  router.use('/health', healthRouter);
  router.use('/auth', createAuthRouter());
  router.use('/matches', matchRouter);

  return router;
}
