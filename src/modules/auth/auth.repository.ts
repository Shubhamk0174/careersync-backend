import { getDb, type DbClient } from '../../config/database.js';
import {
  type OtpChannel,
  type Prisma,
  UserRole,
  type OtpVerification,
  type RefreshToken,
  type User,
} from '../../generated/prisma/client.js';

export type RefreshTokenWithUser = RefreshToken & { user: User };

export interface UserAuthStatus {
  id: string;
  role: UserRole;
  isActive: boolean;
}

export interface CreateUserInput {
  email?: string | null;
  phone?: string | null;
  googleId?: string | null;
  emailVerified?: boolean;
  phoneVerified?: boolean;
}

export interface UpdateUserInput {
  email?: string | null;
  phone?: string | null;
  googleId?: string | null;
  emailVerified?: boolean;
  phoneVerified?: boolean;
}

export interface CreateOtpInput {
  userId?: string | null;
  channel: OtpChannel;
  target: string;
  codeHash: string;
  salt: string;
  maxAttempts: number;
  expiresAt: Date;
}

export interface CreateRefreshTokenInput {
  id: string;
  userId: string;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
  userAgent?: string | null;
  ipAddress?: string | null;
}

export class AuthRepository {
  async runInTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
    return getDb().$transaction(async (tx) => fn(tx));
  }

  async findUserById(id: string, db: DbClient = getDb()): Promise<User | null> {
    return db.user.findUnique({ where: { id } });
  }

  async findUserAuthStatusById(id: string, db: DbClient = getDb()): Promise<UserAuthStatus | null> {
    return db.user.findUnique({
      where: { id },
      select: { id: true, role: true, isActive: true },
    });
  }

  async findUserByEmail(email: string, db: DbClient = getDb()): Promise<User | null> {
    return db.user.findUnique({ where: { email } });
  }

  async findUserByPhone(phone: string, db: DbClient = getDb()): Promise<User | null> {
    return db.user.findUnique({ where: { phone } });
  }

  async findUserByGoogleId(googleId: string, db: DbClient = getDb()): Promise<User | null> {
    return db.user.findUnique({ where: { googleId } });
  }

  async createUser(data: CreateUserInput, db: DbClient = getDb()): Promise<User> {
    if (!data.email && !data.phone && !data.googleId) {
      throw new Error('User must have at least one valid authentication method');
    }

    return db.user.create({
      data: {
        email: data.email ?? null,
        phone: data.phone ?? null,
        googleId: data.googleId ?? null,
        role: UserRole.STUDENT,
        isActive: true,
        emailVerified: data.emailVerified ?? false,
        phoneVerified: data.phoneVerified ?? false,
      },
    });
  }

  async updateUser(id: string, data: UpdateUserInput, db: DbClient = getDb()): Promise<User> {
    return db.user.update({
      where: { id },
      data,
    });
  }

  async findLatestOtpByTarget(
    channel: OtpChannel,
    target: string,
    db: DbClient = getDb(),
  ): Promise<OtpVerification | null> {
    return db.otpVerification.findFirst({
      where: { channel, target },
      orderBy: { createdAt: 'desc' },
    });
  }

  async countRecentOtps(
    channel: OtpChannel,
    target: string,
    since: Date,
    db: DbClient = getDb(),
  ): Promise<number> {
    return db.otpVerification.count({
      where: {
        channel,
        target,
        createdAt: { gte: since },
      },
    });
  }

  async invalidateActiveOtps(
    channel: OtpChannel,
    target: string,
    now: Date,
    db: DbClient = getDb(),
  ): Promise<number> {
    const result = await db.otpVerification.updateMany({
      where: {
        channel,
        target,
        usedAt: null,
        invalidatedAt: null,
      },
      data: { invalidatedAt: now },
    });
    return result.count;
  }

  async invalidateOtpById(id: string, now: Date, db: DbClient = getDb()): Promise<void> {
    await db.otpVerification.updateMany({
      where: { id, usedAt: null, invalidatedAt: null },
      data: { invalidatedAt: now },
    });
  }

  async createOtp(data: CreateOtpInput, db: DbClient = getDb()): Promise<OtpVerification> {
    return db.otpVerification.create({
      data: {
        userId: data.userId ?? null,
        channel: data.channel,
        target: data.target,
        codeHash: data.codeHash,
        salt: data.salt,
        maxAttempts: data.maxAttempts,
        expiresAt: data.expiresAt,
      },
    });
  }

  async findLatestActiveOtp(
    channel: OtpChannel,
    target: string,
    now: Date,
    db: DbClient = getDb(),
  ): Promise<OtpVerification | null> {
    return db.otpVerification.findFirst({
      where: {
        channel,
        target,
        usedAt: null,
        invalidatedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async incrementOtpAttempts(
    id: string,
    shouldInvalidate: boolean,
    now: Date,
    db: DbClient = getDb(),
  ): Promise<void> {
    await db.otpVerification.update({
      where: { id },
      data: {
        attempts: { increment: 1 },
        ...(shouldInvalidate ? { invalidatedAt: now } : {}),
      },
    });
  }

  async consumeOtpAtomically(id: string, now: Date, db: DbClient = getDb()): Promise<boolean> {
    const result = await db.otpVerification.updateMany({
      where: {
        id,
        usedAt: null,
        invalidatedAt: null,
        expiresAt: { gt: now },
      },
      data: { usedAt: now },
    });
    return result.count === 1;
  }

  async createRefreshToken(
    data: CreateRefreshTokenInput,
    db: DbClient = getDb(),
  ): Promise<RefreshToken> {
    return db.refreshToken.create({
      data: {
        id: data.id,
        userId: data.userId,
        tokenHash: data.tokenHash,
        familyId: data.familyId,
        expiresAt: data.expiresAt,
        userAgent: data.userAgent ?? null,
        ipAddress: data.ipAddress ?? null,
      },
    });
  }

  async findRefreshTokenByHash(
    tokenHash: string,
    db: DbClient = getDb(),
  ): Promise<RefreshTokenWithUser | null> {
    return db.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
  }

  async revokeRefreshTokenAtomically(
    id: string,
    replacedById: string,
    now: Date,
    db: DbClient = getDb(),
  ): Promise<boolean> {
    const result = await db.refreshToken.updateMany({
      where: { id, revokedAt: null },
      data: {
        revokedAt: now,
        replacedById,
      },
    });
    return result.count === 1;
  }

  async revokeRefreshTokenFamily(
    familyId: string,
    now: Date,
    db: DbClient = getDb(),
  ): Promise<number> {
    const result = await db.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: now },
    });
    return result.count;
  }

  async revokeAllUserRefreshTokens(
    userId: string,
    now: Date,
    db: DbClient = getDb(),
  ): Promise<number> {
    const result = await db.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now },
    });
    return result.count;
  }
}

export const authRepository = new AuthRepository();
export type { Prisma };
