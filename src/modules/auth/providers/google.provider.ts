import { OAuth2Client } from 'google-auth-library';
import { getEnv } from '../../../config/env.js';
import { ServiceUnavailableError, UnauthorizedError } from '../../../utils/errors.js';
import type { GoogleTokenVerifier, GoogleVerifiedProfile } from '../auth.types.js';

const VALID_GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

export class GoogleOAuthProvider implements GoogleTokenVerifier {
  private readonly client = new OAuth2Client();

  async verifyIdToken(idToken: string): Promise<GoogleVerifiedProfile> {
    const env = getEnv();

    if (!env.GOOGLE_CLIENT_ID) {
      throw new ServiceUnavailableError(
        'Google authentication is not configured',
        'GOOGLE_AUTH_UNCONFIGURED',
      );
    }

    try {
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience: env.GOOGLE_CLIENT_ID,
      });

      const payload = ticket.getPayload();
      if (!payload || !payload.sub) {
        throw new UnauthorizedError('Invalid Google ID token payload', 'INVALID_GOOGLE_TOKEN');
      }

      if (!payload.iss || !VALID_GOOGLE_ISSUERS.has(payload.iss)) {
        throw new UnauthorizedError('Invalid Google token issuer', 'INVALID_GOOGLE_TOKEN');
      }

      const audMatches = Array.isArray(payload.aud)
        ? payload.aud.includes(env.GOOGLE_CLIENT_ID)
        : payload.aud === env.GOOGLE_CLIENT_ID;

      if (!audMatches) {
        throw new UnauthorizedError('Invalid Google token audience', 'INVALID_GOOGLE_TOKEN');
      }

      return {
        googleId: payload.sub,
        email: payload.email ? payload.email.trim().toLowerCase() : undefined,
        emailVerified: Boolean(payload.email_verified),
      };
    } catch (error) {
      if (error instanceof UnauthorizedError || error instanceof ServiceUnavailableError) {
        throw error;
      }
      throw new UnauthorizedError('Invalid or expired Google ID token', 'INVALID_GOOGLE_TOKEN');
    }
  }
}
