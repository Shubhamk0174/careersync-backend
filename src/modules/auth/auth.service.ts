import crypto from 'node:crypto';
import type { DbClient } from '../../config/database.js';
import { getEnv } from '../../config/env.js';
import { OtpChannel, type User } from '../../generated/prisma/client.js';
import {
  generateNumericOtp,
  generateSalt,
  hashOtp,
  hashToken,
  maskEmail,
  maskPhone,
  verifyOtpHash,
} from '../../utils/crypto.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
} from '../../utils/errors.js';
import { type AuthRepository, authRepository } from './auth.repository.js';
import type {
  AuthResult,
  EmailOtpSender,
  GoogleTokenVerifier,
  OtpSendResult,
  RequestMetadata,
  SanitizedUser,
  SmsOtpSender,
  TokenPair,
} from './auth.types.js';
import { NodemailerEmailProvider } from './providers/email.provider.js';
import { GoogleOAuthProvider } from './providers/google.provider.js';
import { HttpSmsProvider } from './providers/sms.provider.js';
import { type TokenService, tokenService as defaultTokenService } from './token.service.js';

const OTP_MAX_ATTEMPTS = 5;

export interface AuthServiceDependencies {
  repository?: AuthRepository;
  tokens?: TokenService;
  emailProvider?: EmailOtpSender;
  smsProvider?: SmsOtpSender;
  googleProvider?: GoogleTokenVerifier;
}

export function sanitizeUser(user: User): SanitizedUser {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    role: 'STUDENT',
    isActive: user.isActive,
    emailVerified: user.emailVerified,
    phoneVerified: user.phoneVerified,
    googleLinked: Boolean(user.googleId),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export class AuthService {
  private readonly repository: AuthRepository;
  private readonly tokens: TokenService;
  private readonly emailProvider: EmailOtpSender;
  private readonly smsProvider: SmsOtpSender;
  private readonly googleProvider: GoogleTokenVerifier;

  constructor(deps: AuthServiceDependencies = {}) {
    this.repository = deps.repository ?? authRepository;
    this.tokens = deps.tokens ?? defaultTokenService;
    this.emailProvider = deps.emailProvider ?? new NodemailerEmailProvider();
    this.smsProvider = deps.smsProvider ?? new HttpSmsProvider();
    this.googleProvider = deps.googleProvider ?? new GoogleOAuthProvider();
  }

  async sendEmailOtp(email: string, authenticatedUserId?: string): Promise<OtpSendResult> {
    return this.sendOtp(OtpChannel.EMAIL, email, authenticatedUserId);
  }

  async sendPhoneOtp(phone: string, authenticatedUserId?: string): Promise<OtpSendResult> {
    return this.sendOtp(OtpChannel.PHONE, phone, authenticatedUserId);
  }

  async verifyEmailOtp(
    email: string,
    otp: string,
    metadata: RequestMetadata,
    authenticatedUserId?: string,
  ): Promise<AuthResult> {
    return this.verifyOtp(OtpChannel.EMAIL, email, otp, metadata, authenticatedUserId);
  }

  async verifyPhoneOtp(
    phone: string,
    otp: string,
    metadata: RequestMetadata,
    authenticatedUserId?: string,
  ): Promise<AuthResult> {
    return this.verifyOtp(OtpChannel.PHONE, phone, otp, metadata, authenticatedUserId);
  }

  async authenticateWithGoogle(
    idToken: string,
    metadata: RequestMetadata,
    authenticatedUserId?: string,
  ): Promise<AuthResult> {
    const profile = await this.googleProvider.verifyIdToken(idToken);
    const normalizedEmail = profile.email?.trim().toLowerCase();

    return this.repository.runInTransaction(async (tx) => {
      let user: User;
      let isNewUser = false;

      if (authenticatedUserId) {
        const authUser = await this.repository.findUserById(authenticatedUserId, tx);
        if (!authUser) {
          throw new NotFoundError('Authenticated user not found', 'USER_NOT_FOUND');
        }
        if (!authUser.isActive) {
          throw new ForbiddenError('Account is deactivated', 'ACCOUNT_INACTIVE');
        }

        const existingByGoogle = await this.repository.findUserByGoogleId(profile.googleId, tx);
        if (existingByGoogle && existingByGoogle.id !== authUser.id) {
          throw new ConflictError(
            'This Google account is already linked to another user',
            'GOOGLE_ALREADY_LINKED',
          );
        }

        if (authUser.googleId && authUser.googleId !== profile.googleId) {
          throw new ConflictError(
            'A different Google account is already linked to your account',
            'GOOGLE_ALREADY_LINKED',
          );
        }

        if (normalizedEmail) {
          const existingByEmail = await this.repository.findUserByEmail(normalizedEmail, tx);
          if (existingByEmail && existingByEmail.id !== authUser.id) {
            throw new ConflictError(
              'The email associated with this Google account belongs to another user',
              'EMAIL_ALREADY_LINKED',
            );
          }
        }

        const shouldAttachEmail =
          !authUser.email && Boolean(normalizedEmail) && profile.emailVerified;

        user = await this.repository.updateUser(
          authUser.id,
          {
            googleId: profile.googleId,
            ...(shouldAttachEmail ? { email: normalizedEmail, emailVerified: true } : {}),
          },
          tx,
        );
      } else {
        const existingByGoogle = await this.repository.findUserByGoogleId(profile.googleId, tx);

        if (existingByGoogle) {
          if (!existingByGoogle.isActive) {
            throw new ForbiddenError('Account is deactivated', 'ACCOUNT_INACTIVE');
          }
          user = existingByGoogle;
        } else if (normalizedEmail && profile.emailVerified) {
          const existingByEmail = await this.repository.findUserByEmail(normalizedEmail, tx);

          if (existingByEmail) {
            if (!existingByEmail.isActive) {
              throw new ForbiddenError('Account is deactivated', 'ACCOUNT_INACTIVE');
            }
            if (!existingByEmail.emailVerified) {
              throw new ConflictError(
                'Existing email is not verified. Verify email via OTP before linking Google.',
                'EMAIL_VERIFICATION_REQUIRED',
              );
            }
            if (existingByEmail.googleId && existingByEmail.googleId !== profile.googleId) {
              throw new ConflictError(
                'Account is already linked to a different Google account',
                'GOOGLE_ALREADY_LINKED',
              );
            }

            user = await this.repository.updateUser(
              existingByEmail.id,
              { googleId: profile.googleId },
              tx,
            );
          } else {
            user = await this.repository.createUser(
              {
                googleId: profile.googleId,
                email: normalizedEmail,
                emailVerified: true,
              },
              tx,
            );
            isNewUser = true;
          }
        } else {
          user = await this.repository.createUser(
            {
              googleId: profile.googleId,
              email: null,
              emailVerified: false,
            },
            tx,
          );
          isNewUser = true;
        }
      }

      const tokens = await this.issueAndPersistTokenPair(user.id, metadata, undefined, tx);
      return {
        user: sanitizeUser(user),
        tokens,
        isNewUser,
      };
    });
  }

  async refreshTokens(refreshToken: string, metadata: RequestMetadata): Promise<AuthResult> {
    const verified = this.tokens.verifyRefreshToken(refreshToken);
    const incomingHash = hashToken(refreshToken);
    const now = new Date();

    const storedToken = await this.repository.findRefreshTokenByHash(incomingHash);
    if (!storedToken) {
      throw new UnauthorizedError('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
    }

    if (storedToken.revokedAt !== null) {
      await this.repository.revokeRefreshTokenFamily(storedToken.familyId, now);
      throw new UnauthorizedError('Refresh token has been revoked', 'TOKEN_REVOKED');
    }

    if (storedToken.expiresAt <= now) {
      throw new UnauthorizedError('Refresh token expired', 'TOKEN_EXPIRED');
    }

    if (storedToken.userId !== verified.userId || storedToken.familyId !== verified.familyId) {
      throw new UnauthorizedError('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
    }

    if (!storedToken.user.isActive) {
      throw new ForbiddenError('Account is deactivated', 'ACCOUNT_INACTIVE');
    }

    const tokens = await this.repository.runInTransaction(async (tx) => {
      const nextTokenId = crypto.randomUUID();
      const revoked = await this.repository.revokeRefreshTokenAtomically(
        storedToken.id,
        nextTokenId,
        now,
        tx,
      );

      if (!revoked) {
        await this.repository.revokeRefreshTokenFamily(storedToken.familyId, now, tx);
        throw new UnauthorizedError('Refresh token has been revoked', 'TOKEN_REVOKED');
      }

      return this.issueAndPersistTokenPair(
        storedToken.userId,
        metadata,
        { familyId: storedToken.familyId, tokenId: nextTokenId },
        tx,
      );
    });

    return {
      user: sanitizeUser(storedToken.user),
      tokens,
      isNewUser: false,
    };
  }

  async logout(refreshToken: string, allSessions = false): Promise<{ loggedOut: true }> {
    this.tokens.verifyRefreshToken(refreshToken, { ignoreExpiration: true });
    const incomingHash = hashToken(refreshToken);
    const now = new Date();

    const storedToken = await this.repository.findRefreshTokenByHash(incomingHash);
    if (!storedToken) {
      return { loggedOut: true };
    }

    if (allSessions) {
      await this.repository.revokeAllUserRefreshTokens(storedToken.userId, now);
    } else {
      await this.repository.revokeRefreshTokenFamily(storedToken.familyId, now);
    }

    return { loggedOut: true };
  }

  private async sendOtp(
    channel: OtpChannel,
    target: string,
    authenticatedUserId?: string,
  ): Promise<OtpSendResult> {
    const env = getEnv();
    const now = new Date();

    if (authenticatedUserId) {
      const authUser = await this.repository.findUserById(authenticatedUserId);
      if (!authUser) {
        throw new NotFoundError('Authenticated user not found', 'USER_NOT_FOUND');
      }
      if (!authUser.isActive) {
        throw new ForbiddenError('Account is deactivated', 'ACCOUNT_INACTIVE');
      }

      const existingOwner =
        channel === OtpChannel.EMAIL
          ? await this.repository.findUserByEmail(target)
          : await this.repository.findUserByPhone(target);

      if (existingOwner && existingOwner.id !== authUser.id) {
        throw new ConflictError(
          channel === OtpChannel.EMAIL
            ? 'Email is already linked to another account'
            : 'Phone number is already linked to another account',
          channel === OtpChannel.EMAIL ? 'EMAIL_ALREADY_LINKED' : 'PHONE_ALREADY_LINKED',
        );
      }
    }

    const latestOtp = await this.repository.findLatestOtpByTarget(channel, target);
    if (latestOtp) {
      const elapsedSeconds = (now.getTime() - latestOtp.createdAt.getTime()) / 1000;
      if (elapsedSeconds < env.OTP_RESEND_COOLDOWN_SECONDS) {
        const retryAfter = Math.max(1, Math.ceil(env.OTP_RESEND_COOLDOWN_SECONDS - elapsedSeconds));
        throw new TooManyRequestsError(
          `Please wait ${retryAfter} seconds before requesting a new OTP`,
          retryAfter,
        );
      }
    }

    const windowStart = new Date(now.getTime() - env.OTP_RATE_LIMIT_WINDOW_SECONDS * 1000);
    const recentCount = await this.repository.countRecentOtps(channel, target, windowStart);
    if (recentCount >= env.OTP_MAX_REQUESTS_PER_WINDOW) {
      throw new TooManyRequestsError(
        'Maximum OTP request limit reached. Please try again later.',
        env.OTP_RATE_LIMIT_WINDOW_SECONDS,
      );
    }

    const otp = generateNumericOtp(6);
    const salt = generateSalt();
    const codeHash = hashOtp(otp, salt, channel, target, env.JWT_SECRET);
    const expiresAt = new Date(now.getTime() + env.OTP_EXPIRES_IN_SECONDS * 1000);

    const createdOtp = await this.repository.runInTransaction(async (tx) => {
      await this.repository.invalidateActiveOtps(channel, target, now, tx);
      return this.repository.createOtp(
        {
          userId: authenticatedUserId ?? null,
          channel,
          target,
          codeHash,
          salt,
          maxAttempts: OTP_MAX_ATTEMPTS,
          expiresAt,
        },
        tx,
      );
    });

    const expiresInMinutes = Math.max(1, Math.ceil(env.OTP_EXPIRES_IN_SECONDS / 60));

    try {
      if (channel === OtpChannel.EMAIL) {
        await this.emailProvider.sendOtp(target, otp, expiresInMinutes);
      } else {
        await this.smsProvider.sendOtp(target, otp, expiresInMinutes);
      }
    } catch (error) {
      await this.repository.invalidateOtpById(createdOtp.id, new Date()).catch(() => undefined);
      throw error;
    }

    return {
      channel,
      target: channel === OtpChannel.EMAIL ? maskEmail(target) : maskPhone(target),
      expiresInSeconds: env.OTP_EXPIRES_IN_SECONDS,
      resendAfterSeconds: env.OTP_RESEND_COOLDOWN_SECONDS,
    };
  }

  private async verifyOtp(
    channel: OtpChannel,
    target: string,
    otp: string,
    metadata: RequestMetadata,
    authenticatedUserId?: string,
  ): Promise<AuthResult> {
    const env = getEnv();
    const now = new Date();

    const activeOtp = await this.repository.findLatestActiveOtp(channel, target, now);
    if (!activeOtp) {
      throw new UnauthorizedError('Invalid or expired OTP', 'INVALID_OTP');
    }

    const isMatch = verifyOtpHash(
      otp,
      activeOtp.salt,
      channel,
      target,
      env.JWT_SECRET,
      activeOtp.codeHash,
    );
    if (!isMatch) {
      const shouldInvalidate = activeOtp.attempts + 1 >= activeOtp.maxAttempts;
      await this.repository.incrementOtpAttempts(activeOtp.id, shouldInvalidate, now);
      throw new UnauthorizedError('Invalid or expired OTP', 'INVALID_OTP');
    }

    return this.repository.runInTransaction(async (tx) => {
      const consumed = await this.repository.consumeOtpAtomically(activeOtp.id, now, tx);
      if (!consumed) {
        throw new UnauthorizedError('Invalid or expired OTP', 'INVALID_OTP');
      }

      let user: User;
      let isNewUser = false;

      if (authenticatedUserId) {
        const authUser = await this.repository.findUserById(authenticatedUserId, tx);
        if (!authUser) {
          throw new NotFoundError('Authenticated user not found', 'USER_NOT_FOUND');
        }
        if (!authUser.isActive) {
          throw new ForbiddenError('Account is deactivated', 'ACCOUNT_INACTIVE');
        }

        const existingOwner =
          channel === OtpChannel.EMAIL
            ? await this.repository.findUserByEmail(target, tx)
            : await this.repository.findUserByPhone(target, tx);

        if (existingOwner && existingOwner.id !== authUser.id) {
          throw new ConflictError(
            channel === OtpChannel.EMAIL
              ? 'Email is already linked to another account'
              : 'Phone number is already linked to another account',
            channel === OtpChannel.EMAIL ? 'EMAIL_ALREADY_LINKED' : 'PHONE_ALREADY_LINKED',
          );
        }

        user = await this.repository.updateUser(
          authUser.id,
          channel === OtpChannel.EMAIL
            ? { email: target, emailVerified: true }
            : { phone: target, phoneVerified: true },
          tx,
        );
      } else {
        const existingUser =
          channel === OtpChannel.EMAIL
            ? await this.repository.findUserByEmail(target, tx)
            : await this.repository.findUserByPhone(target, tx);

        if (existingUser) {
          if (!existingUser.isActive) {
            throw new ForbiddenError('Account is deactivated', 'ACCOUNT_INACTIVE');
          }

          if (channel === OtpChannel.EMAIL && !existingUser.emailVerified) {
            user = await this.repository.updateUser(existingUser.id, { emailVerified: true }, tx);
          } else if (channel === OtpChannel.PHONE && !existingUser.phoneVerified) {
            user = await this.repository.updateUser(existingUser.id, { phoneVerified: true }, tx);
          } else {
            user = existingUser;
          }
        } else {
          user = await this.repository.createUser(
            channel === OtpChannel.EMAIL
              ? { email: target, emailVerified: true }
              : { phone: target, phoneVerified: true },
            tx,
          );
          isNewUser = true;
        }
      }

      const tokens = await this.issueAndPersistTokenPair(user.id, metadata, undefined, tx);
      return {
        user: sanitizeUser(user),
        tokens,
        isNewUser,
      };
    });
  }

  private async issueAndPersistTokenPair(
    userId: string,
    metadata: RequestMetadata,
    ids: { familyId?: string; tokenId?: string } = {},
    db?: DbClient,
  ): Promise<TokenPair> {
    const env = getEnv();
    const accessToken = this.tokens.issueAccessToken(userId);
    const refresh = this.tokens.issueRefreshToken(userId, ids.familyId, ids.tokenId);

    await this.repository.createRefreshToken(
      {
        id: refresh.tokenId,
        userId,
        tokenHash: hashToken(refresh.token),
        familyId: refresh.familyId,
        expiresAt: refresh.expiresAt,
        userAgent: metadata.userAgent ?? null,
        ipAddress: metadata.ipAddress ?? null,
      },
      db,
    );

    return {
      accessToken,
      refreshToken: refresh.token,
      tokenType: 'Bearer',
      expiresIn: env.JWT_ACCESS_EXPIRES_IN,
    };
  }
}

export const authService = new AuthService();
