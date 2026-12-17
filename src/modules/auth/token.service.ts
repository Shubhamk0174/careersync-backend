import crypto from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { getEnv } from '../../config/env.js';
import { parseDurationToMs } from '../../utils/date.js';
import { UnauthorizedError } from '../../utils/errors.js';

const JWT_ISSUER = 'careersync-api';
const JWT_AUDIENCE = 'careersync-client';

export interface VerifiedAccessToken {
  userId: string;
  role: 'STUDENT';
  tokenId: string;
}

export interface VerifiedRefreshToken {
  userId: string;
  role: 'STUDENT';
  tokenId: string;
  familyId: string;
}

interface RawTokenClaims extends jwt.JwtPayload {
  tokenType?: unknown;
  role?: unknown;
  familyId?: unknown;
}

export class TokenService {
  issueAccessToken(userId: string): string {
    const env = getEnv();
    const expiresIn = env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'];

    return jwt.sign(
      {
        role: 'STUDENT',
        tokenType: 'access',
      },
      env.JWT_SECRET,
      {
        subject: userId,
        jwtid: crypto.randomUUID(),
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
        expiresIn,
      },
    );
  }

  issueRefreshToken(
    userId: string,
    familyId: string = crypto.randomUUID(),
    tokenId: string = crypto.randomUUID(),
  ): { token: string; tokenId: string; familyId: string; expiresAt: Date } {
    const env = getEnv();
    const expiresIn = env.JWT_REFRESH_EXPIRES_IN as SignOptions['expiresIn'];
    const expiresAt = new Date(Date.now() + parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN));

    const token = jwt.sign(
      {
        role: 'STUDENT',
        tokenType: 'refresh',
        familyId,
      },
      env.JWT_SECRET,
      {
        subject: userId,
        jwtid: tokenId,
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
        expiresIn,
      },
    );

    return { token, tokenId, familyId, expiresAt };
  }

  verifyAccessToken(token: string): VerifiedAccessToken {
    const env = getEnv();

    try {
      const decoded = jwt.verify(token, env.JWT_SECRET, {
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      }) as RawTokenClaims;

      if (
        decoded.tokenType !== 'access' ||
        decoded.role !== 'STUDENT' ||
        typeof decoded.sub !== 'string' ||
        typeof decoded.jti !== 'string'
      ) {
        throw new UnauthorizedError('Invalid access token', 'INVALID_TOKEN');
      }

      return {
        userId: decoded.sub,
        role: 'STUDENT',
        tokenId: decoded.jti,
      };
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        throw error;
      }
      if (error instanceof jwt.TokenExpiredError) {
        throw new UnauthorizedError('Access token expired', 'TOKEN_EXPIRED');
      }
      throw new UnauthorizedError('Invalid access token', 'INVALID_TOKEN');
    }
  }

  verifyRefreshToken(
    token: string,
    options: { ignoreExpiration?: boolean } = {},
  ): VerifiedRefreshToken {
    const env = getEnv();

    try {
      const decoded = jwt.verify(token, env.JWT_SECRET, {
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
        ignoreExpiration: options.ignoreExpiration ?? false,
      }) as RawTokenClaims;

      if (
        decoded.tokenType !== 'refresh' ||
        decoded.role !== 'STUDENT' ||
        typeof decoded.sub !== 'string' ||
        typeof decoded.jti !== 'string' ||
        typeof decoded.familyId !== 'string'
      ) {
        throw new UnauthorizedError('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
      }

      return {
        userId: decoded.sub,
        role: 'STUDENT',
        tokenId: decoded.jti,
        familyId: decoded.familyId,
      };
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        throw error;
      }
      if (error instanceof jwt.TokenExpiredError) {
        throw new UnauthorizedError('Refresh token expired', 'TOKEN_EXPIRED');
      }
      throw new UnauthorizedError('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
    }
  }
}

export const tokenService = new TokenService();
