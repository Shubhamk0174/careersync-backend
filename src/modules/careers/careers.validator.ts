import { z } from 'zod';

const stageQuery = z.object({
  stage: z.string().trim().min(2).max(40).optional(),
});

export const listCareerNodesSchema = z.object({
  query: stageQuery,
});

export const careerSlugParamsSchema = z.object({
  params: z.object({
    slug: z.string().trim().min(1).max(200),
  }),
  query: stageQuery,
});

export const listExamsSchema = z.object({
  query: z.object({
    q: z.string().trim().max(120).optional(),
    minEntryStage: z.string().trim().min(2).max(40).optional(),
  }),
});
