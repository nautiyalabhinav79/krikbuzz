import { Router } from 'express';
import { getMatches } from '../controllers/match.controller.js';
import { validate } from '../middleware/validate.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { listMatchesQuerySchema } from '../validators/match.validator.js';

export const matchRouter = Router();

matchRouter.get(
  '/',
  validate({ query: listMatchesQuerySchema }),
  asyncHandler(getMatches),
);
