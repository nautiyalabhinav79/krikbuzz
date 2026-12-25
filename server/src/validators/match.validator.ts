import { z } from 'zod';

export const listMatchesQuerySchema = z
  .object({
    status: z.enum(['upcoming', 'live', 'innings_break', 'completed', 'abandoned']).optional(),
    format: z.enum(['T20', 'ODI', 'TEST']).optional(),
  })
  .strict();

export type ListMatchesQuery = z.infer<typeof listMatchesQuerySchema>;
