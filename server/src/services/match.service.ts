import { Match, toMatchDTO, type MatchFormat, type MatchStatus } from '../models/Match.js';
import type { ListMatchesQuery } from '../validators/match.validator.js';

export async function listMatches(query: ListMatchesQuery) {
  const filter: { status?: MatchStatus; format?: MatchFormat } = {};
  if (query.status) {
    filter.status = query.status;
  }
  if (query.format) {
    filter.format = query.format;
  }

  const matches = await Match.find(filter)
    .sort({ status: 1, startedAt: -1, createdAt: -1 })
    .exec();

  return matches.map(toMatchDTO);
}
