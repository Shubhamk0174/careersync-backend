import { z } from 'zod';
import { parseUtcDateOnly } from '../../utils/date.js';

const MIN_DOB_YEAR = 1920;

const dateOfBirthField = z
  .string({ error: 'Date of birth is required' })
  .trim()
  .min(1, 'Date of birth is required')
  .transform((value, ctx): Date => {
    const parsed = parseUtcDateOnly(value);
    if (!parsed) {
      ctx.addIssue({
        code: 'custom',
        message: 'Date of birth must be a valid calendar date (YYYY-MM-DD)',
      });
      return z.NEVER;
    }

    const now = new Date();
    const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

    if (parsed >= todayUtc) {
      ctx.addIssue({
        code: 'custom',
        message: 'Date of birth must be in the past',
      });
      return z.NEVER;
    }

    if (parsed.getUTCFullYear() < MIN_DOB_YEAR) {
      ctx.addIssue({
        code: 'custom',
        message: `Date of birth year must be ${MIN_DOB_YEAR} or later`,
      });
      return z.NEVER;
    }

    return parsed;
  });

const fullNameField = z
  .string({ error: 'Full name is required' })
  .trim()
  .min(2, 'Full name must be at least 2 characters')
  .max(150, 'Full name must not exceed 150 characters');

const classLevelField = z
  .number({ error: 'Class level is required and must be a number' })
  .int('Class level must be an integer')
  .min(1, 'Class level must be between 1 and 12')
  .max(12, 'Class level must be between 1 and 12');

const schoolNameField = z
  .string({ error: 'School name is required' })
  .trim()
  .min(2, 'School name must be at least 2 characters')
  .max(200, 'School name must not exceed 200 characters');

function optionalNullableString(maxLength: number, fieldLabel: string) {
  return z
    .string()
    .trim()
    .max(maxLength, `${fieldLabel} must not exceed ${maxLength} characters`)
    .nullable()
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (val === null || val === '') return null;
      return val;
    });
}

const optionalProfileImageUrl = z
  .string()
  .trim()
  .max(500, 'Profile image URL must not exceed 500 characters')
  .nullable()
  .optional()
  .transform((val, ctx) => {
    if (val === undefined) return undefined;
    if (val === null || val === '') return null;

    const urlCheck = z.url().safeParse(val);
    if (!urlCheck.success) {
      ctx.addIssue({
        code: 'custom',
        message: 'Profile image URL must be a valid URL',
      });
      return z.NEVER;
    }

    const parsed = new URL(val);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      ctx.addIssue({
        code: 'custom',
        message: 'Profile image URL must use http or https protocol',
      });
      return z.NEVER;
    }

    return val;
  });

function interestsArrayField(fieldLabel: string) {
  return z
    .array(
      z
        .string()
        .trim()
        .min(1, `${fieldLabel} entries must not be empty`)
        .max(80, `${fieldLabel} entries must not exceed 80 characters`),
    )
    .max(30, `${fieldLabel} must not contain more than 30 items`)
    .transform((items) => {
      const seen = new Set<string>();
      const unique: string[] = [];
      for (const item of items) {
        const key = item.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          unique.push(item);
        }
      }
      return unique;
    });
}

export const createStudentProfileSchema = z.object({
  body: z.object({
    fullName: fullNameField,
    dateOfBirth: dateOfBirthField,
    classLevel: classLevelField,
    schoolName: schoolNameField,
    board: optionalNullableString(100, 'Board'),
    schoolCity: optionalNullableString(100, 'School city'),
    schoolState: optionalNullableString(100, 'School state'),
    preferredLanguage: optionalNullableString(50, 'Preferred language'),
    profileImageUrl: optionalProfileImageUrl,
    academicInterests: interestsArrayField('Academic interests').optional(),
    careerInterests: interestsArrayField('Career interests').optional(),
  }),
});

export const updateStudentProfileSchema = z.object({
  body: z
    .object({
      fullName: fullNameField.optional(),
      dateOfBirth: dateOfBirthField.optional(),
      classLevel: classLevelField.optional(),
      schoolName: schoolNameField.optional(),
      board: optionalNullableString(100, 'Board'),
      schoolCity: optionalNullableString(100, 'School city'),
      schoolState: optionalNullableString(100, 'School state'),
      preferredLanguage: optionalNullableString(50, 'Preferred language'),
      profileImageUrl: optionalProfileImageUrl,
      academicInterests: interestsArrayField('Academic interests').optional(),
      careerInterests: interestsArrayField('Career interests').optional(),
    })
    .refine((data) => Object.values(data).some((val) => val !== undefined), {
      message: 'At least one field must be provided for update',
    }),
});
