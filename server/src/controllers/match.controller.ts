import type { Request, Response } from 'express';
import { listMatches } from '../services/match.service.js';
import type { ListMatchesQuery } from '../validators/match.validator.js';

export async function getMatches(
  req: Request<Record<string, string>, unknown, unknown, ListMatchesQuery>,
  res: Response,
): Promise<void> {
  const matches = await listMatches(req.query);
  res.status(200).json({ matches });
}
