import { getEnv } from '../../../config/env.js';
import { maskPhone } from '../../../utils/crypto.js';
import { ServiceUnavailableError } from '../../../utils/errors.js';
import type { SmsOtpSender } from '../auth.types.js';

export class HttpSmsProvider implements SmsOtpSender {
  async sendOtp(phone: string, otp: string, expiresInMinutes: number): Promise<void> {
    const env = getEnv();

    if (!env.SMS_PROVIDER_API_KEY || !env.SMS_PROVIDER_URL) {
      if (env.NODE_ENV === 'production') {
        throw new ServiceUnavailableError(
          'SMS OTP delivery is not configured',
          'SMS_PROVIDER_UNCONFIGURED',
        );
      }

      // Detached getLogger() (src/utils/logger.ts) for Vercel compatibility.
      console.warn(
        `[SmsProvider] SMS provider not configured; skipping real SMS dispatch for ${maskPhone(phone)}`,
      );
      if (env.NODE_ENV === 'development') {
        console.warn(`[SmsProvider] Development SMS OTP for ${maskPhone(phone)}: ${otp}`);
      }
      return;
    }

    const message = `Your CareerSync verification code is ${otp}. Valid for ${expiresInMinutes} minutes.`;

    try {
      const response = await fetch(env.SMS_PROVIDER_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.SMS_PROVIDER_API_KEY}`,
        },
        body: JSON.stringify({
          to: phone,
          senderId: env.SMS_PROVIDER_SENDER_ID,
          message,
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        console.error(
          `[SmsProvider] SMS provider returned status ${response.status} for ${maskPhone(phone)}`,
        );
        throw new ServiceUnavailableError(
          'Failed to send verification SMS. Please try again shortly.',
          'SMS_DELIVERY_FAILED',
        );
      }
    } catch (error) {
      if (error instanceof ServiceUnavailableError) {
        throw error;
      }
      console.error(`[SmsProvider] Failed to send OTP SMS to ${maskPhone(phone)}:`, error);
      throw new ServiceUnavailableError(
        'Failed to send verification SMS. Please try again shortly.',
        'SMS_DELIVERY_FAILED',
      );
    }
  }
}
