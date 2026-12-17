import nodemailer from 'nodemailer';
import { getEnv } from '../../../config/env.js';
import { maskEmail } from '../../../utils/crypto.js';
import { ServiceUnavailableError } from '../../../utils/errors.js';
import type { EmailOtpSender } from '../auth.types.js';

export class NodemailerEmailProvider implements EmailOtpSender {
  async sendOtp(email: string, otp: string, expiresInMinutes: number): Promise<void> {
    const env = getEnv();

    if (!env.EMAIL_HOST || !env.EMAIL_FROM) {
      if (env.NODE_ENV === 'production') {
        throw new ServiceUnavailableError(
          'Email OTP delivery is not configured',
          'EMAIL_PROVIDER_UNCONFIGURED',
        );
      }

      // Detached getLogger() (src/utils/logger.ts) for Vercel compatibility.
      console.warn(
        `[EmailProvider] EMAIL_HOST not configured; skipping real SMTP email dispatch for ${maskEmail(email)}`,
      );
      if (env.NODE_ENV === 'development') {
        console.warn(`[EmailProvider] Development Email OTP for ${maskEmail(email)}: ${otp}`);
      }
      return;
    }

    const port = env.EMAIL_PORT ?? 587;
    const transporter = nodemailer.createTransport({
      host: env.EMAIL_HOST,
      port,
      secure: port === 465,
      ...(env.EMAIL_USER && env.EMAIL_PASSWORD
        ? {
            auth: {
              user: env.EMAIL_USER,
              pass: env.EMAIL_PASSWORD,
            },
          }
        : {}),
    });

    try {
      await transporter.sendMail({
        from: env.EMAIL_FROM,
        to: email,
        subject: 'Your CareerSync Verification Code',
        text: `Your CareerSync verification code is ${otp}. It expires in ${expiresInMinutes} minutes. If you did not request this code, please ignore this email.`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
            <h2 style="margin: 0 0 16px;">CareerSync Verification Code</h2>
            <p>Use the following one-time verification code to sign in to your CareerSync student account:</p>
            <p style="font-size: 28px; font-weight: bold; letter-spacing: 6px; margin: 24px 0;">${otp}</p>
            <p>This code expires in ${expiresInMinutes} minutes. Do not share it with anyone.</p>
            <p style="color: #666; font-size: 12px; margin-top: 24px;">If you did not request this code, you can safely ignore this email.</p>
          </div>
        `,
      });
    } catch (error) {
      console.error(`[EmailProvider] Failed to send OTP email to ${maskEmail(email)}:`, error);
      throw new ServiceUnavailableError(
        'Failed to send verification email. Please try again shortly.',
        'EMAIL_DELIVERY_FAILED',
      );
    }
  }
}
