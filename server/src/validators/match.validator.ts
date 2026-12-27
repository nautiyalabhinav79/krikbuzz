import { z } from 'zod';

export const listMatchesQuerySchema = z
  .object({
    status: z.enum(['upcoming', 'live', 'innings_break', 'completed', 'abandoned']).optional(),
    format: z.enum(['T20', 'ODI', 'TEST']).optional(),
  })
  .strict();

export const matchIdParamSchema = z.object({
  id: z.string().trim().min(1, 'Match ID is required').max(64),
});

export const ballsQuerySchema = z
  .object({
    since: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(500).default(200),
  })
  .strict();

export const simulateBodySchema = z
  .object({
    action: z.enum(['start', 'stop', 'step', 'reset', 'status']).optional().default('step'),
    intervalMs: z.coerce.number().int().min(500).max(3000).optional(),
    batter: z.string().trim().min(1).max(80).optional(),
    nonStriker: z.string().trim().min(1).max(80).optional(),
    bowler: z.string().trim().min(1).max(80).optional(),
    nextBatter: z.string().trim().min(1).max(80).optional(),
    runs: z.coerce.number().int().min(0).max(6).optional(),
    extrasType: z.enum(['none', 'wide', 'no_ball', 'bye', 'leg_bye']).optional(),
    extrasRuns: z.coerce.number().int().min(0).max(10).optional(),
    isWicket: z.boolean().optional(),
    wicketType: z.string().trim().max(40).optional(),
    dismissedBatter: z.string().trim().max(80).optional(),
    idempotencyKey: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export const predictionBodySchema = z
  .object({
    innings: z.union([z.literal(1), z.literal(2)]).default(1),
    over: z.coerce.number().int().min(1).max(90),
    bucket: z.enum(['0-5', '6-10', '11+']),
  })
  .strict();

export const leaderboardQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    timeframe: z.enum(['weekly', 'monthly', 'alltime']).optional(),
  })
  .strict();

export const chatListQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict();

export const chatPostBodySchema = z
  .object({
    text: z.string({ error: 'Message text is required' }).trim().min(1, 'Message cannot be empty').max(500, 'Message cannot exceed 500 characters'),
  })
  .strict();

export const askBodySchema = z
  .object({
    question: z.string({ error: 'Question is required' }).trim().min(2, 'Question is too short').max(500, 'Question cannot exceed 500 characters'),
  })
  .strict();

export const moderationBodySchema = z
  .object({
    isBanned: z.boolean().optional(),
    mutedMinutes: z.coerce.number().int().min(0).max(10080).optional(),
  })
  .strict();

export type ListMatchesQuery = z.infer<typeof listMatchesQuerySchema>;
