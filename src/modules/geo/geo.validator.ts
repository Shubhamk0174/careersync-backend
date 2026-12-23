import { z } from 'zod';
import { RegionType } from '../../generated/prisma/client.js';

export const listRegionsSchema = z.object({
  query: z.object({
    type: z.enum([RegionType.STATE, RegionType.UNION_TERRITORY]).optional(),
  }),
});

export const listDistrictsSchema = z.object({
  params: z.object({
    regionId: z.string().uuid('Region ID must be a valid UUID'),
  }),
});
