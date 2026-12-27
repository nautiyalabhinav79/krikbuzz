import mongoose from 'mongoose';
import { type IMatch, Match } from '../models/Match.js';
import { AppError } from '../utils/appError.js';

export async function resolveMatchOrThrow(idOrSlug: string): Promise<IMatch> {
  const trimmed = idOrSlug.trim();
  if (!trimmed) {
    throw new AppError(400, 'INVALID_MATCH_ID', 'Match identifier is required');
  }

  let match: IMatch | null = null;
  if (mongoose.isValidObjectId(trimmed)) {
    match = await Match.findById(trimmed).exec();
  }
  if (!match) {
    match = await Match.findOne({ slug: trimmed }).exec();
  }
  if (!match) {
    throw new AppError(404, 'MATCH_NOT_FOUND', `Match not found: ${trimmed}`);
  }
  return match;
}
