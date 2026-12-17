import { z } from 'zod';

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function normalizePhone(value: string): string {
  return value.replace(/[\s\-()]/g, '').trim();
}

const emailField = z
  .string({ error: 'Email is required' })
  .trim()
  .min(1, 'Email is required')
  .max(254, 'Email must not exceed 254 characters')
  .transform(normalizeEmail)
  .pipe(z.email('Please provide a valid email address'));

const phoneField = z
  .string({ error: 'Phone number is required' })
  .trim()
  .min(1, 'Phone number is required')
  .transform(normalizePhone)
  .refine(
    (val) => /^\+[1-9]\d{7,14}$/.test(val),
    'Phone number must be in valid E.164 format (e.g., +919876543210)',
  );

const otpField = z
  .string({ error: 'OTP is required' })
  .trim()
  .regex(/^\d{6}$/, 'OTP must be a 6-digit numeric code');

export const sendEmailOtpSchema = z.object({
  body: z.object({
    email: emailField,
  }),
});

export const verifyEmailOtpSchema = z.object({
  body: z.object({
    email: emailField,
    otp: otpField,
  }),
});

export const sendPhoneOtpSchema = z.object({
  body: z.object({
    phone: phoneField,
  }),
});

export const verifyPhoneOtpSchema = z.object({
  body: z.object({
    phone: phoneField,
    otp: otpField,
  }),
});

export const googleAuthSchema = z.object({
  body: z.object({
    idToken: z
      .string({ error: 'Google ID token is required' })
      .trim()
      .min(1, 'Google ID token is required'),
  }),
});

export const refreshTokenSchema = z.object({
  body: z.object({
    refreshToken: z
      .string({ error: 'Refresh token is required' })
      .trim()
      .min(1, 'Refresh token is required'),
  }),
});

export const logoutSchema = z.object({
  body: z.object({
    refreshToken: z
      .string({ error: 'Refresh token is required' })
      .trim()
      .min(1, 'Refresh token is required'),
    allSessions: z.boolean().optional().default(false),
  }),
});
