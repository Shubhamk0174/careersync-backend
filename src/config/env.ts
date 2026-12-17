import dotenv from 'dotenv';
import { z } from 'zod';
import { parseDurationToMs } from '../utils/date.js';

dotenv.config({ quiet: true });

const optionalTrimmedString = z
  .string()
  .optional()
  .transform((val) => {
    const trimmed = val?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  });

const optionalPort = z.preprocess((val) => {
  if (val === undefined || val === null || val === '') {
    return undefined;
  }
  return Number(val);
}, z.number().int().min(1).max(65535).optional());

const durationSchema = (defaultValue: string) =>
  z
    .string()
    .trim()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : defaultValue))
    .refine(
      (val) => {
        try {
          return parseDurationToMs(val) > 0;
        } catch {
          return false;
        }
      },
      { message: 'Must be a valid duration such as 15m, 7d, 1h, or 30s' },
    );

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    DATABASE_URL: z
      .string({ error: 'DATABASE_URL is required' })
      .trim()
      .min(1, 'DATABASE_URL is required')
      .refine(
        (val) => val.startsWith('postgresql://') || val.startsWith('postgres://'),
        'DATABASE_URL must be a valid PostgreSQL connection string',
      ),
    DIRECT_URL: optionalTrimmedString.refine(
      (val) => !val || val.startsWith('postgresql://') || val.startsWith('postgres://'),
      'DIRECT_URL must be a valid PostgreSQL connection string',
    ),
    JWT_SECRET: z
      .string({ error: 'JWT_SECRET is required' })
      .min(32, 'JWT_SECRET must be at least 32 characters long'),
    JWT_ACCESS_EXPIRES_IN: durationSchema('15m'),
    JWT_REFRESH_EXPIRES_IN: durationSchema('7d'),
    GOOGLE_CLIENT_ID: optionalTrimmedString,
    EMAIL_HOST: optionalTrimmedString,
    EMAIL_PORT: optionalPort,
    EMAIL_USER: optionalTrimmedString,
    EMAIL_PASSWORD: z
      .string()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
    EMAIL_FROM: optionalTrimmedString,
    SMS_PROVIDER_API_KEY: optionalTrimmedString,
    SMS_PROVIDER_SENDER_ID: optionalTrimmedString,
    SMS_PROVIDER_URL: optionalTrimmedString.refine(
      (val) => !val || z.url().safeParse(val).success,
      'SMS_PROVIDER_URL must be a valid URL',
    ),
    CLIENT_URL: z
      .string()
      .optional()
      .transform((val) => {
        const trimmed = val?.trim();
        return trimmed && trimmed.length > 0 ? trimmed : 'http://localhost:3000';
      }),
    OTP_EXPIRES_IN_SECONDS: z.coerce.number().int().min(60).max(1800).default(300),
    OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(10).max(600).default(60),
    OTP_MAX_REQUESTS_PER_WINDOW: z.coerce.number().int().min(1).max(20).default(5),
    OTP_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
  })
  .superRefine((data, ctx) => {
    const origins = data.CLIENT_URL.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);

    if (origins.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['CLIENT_URL'],
        message: 'CLIENT_URL must contain at least one origin',
      });
    }

    if (data.NODE_ENV === 'production' && origins.includes('*')) {
      ctx.addIssue({
        code: 'custom',
        path: ['CLIENT_URL'],
        message: 'CLIENT_URL cannot contain wildcard "*" in production',
      });
    }

    for (const origin of origins) {
      if (origin !== '*' && !z.url().safeParse(origin).success) {
        ctx.addIssue({
          code: 'custom',
          path: ['CLIENT_URL'],
          message: `Invalid origin URL in CLIENT_URL: "${origin}"`,
        });
      }
    }

    if (data.EMAIL_HOST && !data.EMAIL_FROM) {
      ctx.addIssue({
        code: 'custom',
        path: ['EMAIL_FROM'],
        message: 'EMAIL_FROM is required when EMAIL_HOST is configured',
      });
    }
  });

export type EnvConfig = z.infer<typeof envSchema> & {
  ALLOWED_ORIGINS: string[];
};

export function parseEnv(rawEnv: Record<string, string | undefined> = process.env): EnvConfig {
  const parsed = envSchema.safeParse(rawEnv);

  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }

  const allowedOrigins = parsed.data.CLIENT_URL.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    ...parsed.data,
    ALLOWED_ORIGINS: allowedOrigins,
  };
}

let cachedEnv: EnvConfig | null = null;

export function getEnv(): EnvConfig {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
