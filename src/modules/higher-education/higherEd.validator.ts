import { z } from 'zod';
import { GenderType, InstitutionEducationLevel } from '../../generated/prisma/client.js';

const queryBoolDefaultTrue = z
  .enum(['true', 'false'])
  .optional()
  .transform((v) => (v === undefined ? true : v === 'true'));

export const listProgramsSchema = z.object({
  query: z.object({
    stage: z.string().trim().min(2).max(40).optional(),
  }),
});

export const programChildrenParamsSchema = z.object({
  params: z.object({
    programId: z.string().uuid('Program ID must be a valid UUID'),
  }),
  query: z.object({
    stage: z.string().trim().min(2).max(40).optional(),
  }),
});

export const listInstitutionsSchema = z.object({
  query: z.object({
    programId: z.string().uuid('Program ID must be a valid UUID').optional(),
    board: z.string().trim().min(2).max(40).optional(),
    gender: z
      .enum([GenderType.BOYS, GenderType.GIRLS, GenderType.CO_ED, GenderType.UNKNOWN])
      .optional(),
    regionId: z.string().uuid('Region ID must be a valid UUID').optional(),
    districtId: z.string().uuid('District ID must be a valid UUID').optional(),
    level: z
      .enum([
        'ALL',
        InstitutionEducationLevel.MIDDLE,
        InstitutionEducationLevel.SECONDARY,
        InstitutionEducationLevel.SENIOR_SECONDARY,
        InstitutionEducationLevel.DIPLOMA,
        InstitutionEducationLevel.UNDERGRADUATE,
        InstitutionEducationLevel.VOCATIONAL,
        InstitutionEducationLevel.UNKNOWN,
      ])
      .optional(),
    q: z.string().trim().max(120).optional(),
    includeUnknownStream: queryBoolDefaultTrue,
    includeUnknownGender: queryBoolDefaultTrue,
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  }),
});

export const institutionDetailParamsSchema = z.object({
  params: z.object({
    id: z.string().uuid('Institution ID must be a valid UUID'),
  }),
});
