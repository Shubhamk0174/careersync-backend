import { z } from 'zod';

export const listPlansSchema = z.object({
  query: z.object({
    stage: z.string().trim().min(2).max(40).optional(),
  }),
});
