import crypto from 'node:crypto';
import type { DbClient } from '../../src/config/database.js';
import {
  type OtpChannel,
  UserRole,
  type OtpVerification,
  type RefreshToken,
  type StudentProfile,
  type User,
} from '../../src/generated/prisma/client.js';
import {
  AuthRepository,
  type CreateOtpInput,
  type CreateRefreshTokenInput,
  type CreateUserInput,
  type RefreshTokenWithUser,
  type UpdateUserInput,
  type UserAuthStatus,
} from '../../src/modules/auth/auth.repository.js';
import type {
  EmailOtpSender,
  GoogleTokenVerifier,
  GoogleVerifiedProfile,
  SmsOtpSender,
} from '../../src/modules/auth/auth.types.js';
import { StudentsRepository } from '../../src/modules/students/students.repository.js';
import type {
  CreateStudentProfileInput,
  UpdateStudentProfileInput,
} from '../../src/modules/students/students.types.js';

export class InMemoryAuthRepository extends AuthRepository {
  public users = new Map<string, User>();
  public otps = new Map<string, OtpVerification>();
  public refreshTokens = new Map<string, RefreshToken>();

  override async runInTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
    const usersSnapshot = structuredClone(this.users);
    const otpsSnapshot = structuredClone(this.otps);
    const tokensSnapshot = structuredClone(this.refreshTokens);

    try {
      return await fn(undefined as unknown as DbClient);
    } catch (error) {
      this.users = usersSnapshot;
      this.otps = otpsSnapshot;
      this.refreshTokens = tokensSnapshot;
      throw error;
    }
  }

  override async findUserById(id: string): Promise<User | null> {
    return this.users.get(id) ?? null;
  }

  override async findUserAuthStatusById(id: string): Promise<UserAuthStatus | null> {
    const user = this.users.get(id);
    if (!user) return null;
    return { id: user.id, role: user.role, isActive: user.isActive };
  }

  override async findUserByEmail(email: string): Promise<User | null> {
    for (const user of this.users.values()) {
      if (user.email === email) return user;
    }
    return null;
  }

  override async findUserByPhone(phone: string): Promise<User | null> {
    for (const user of this.users.values()) {
      if (user.phone === phone) return user;
    }
    return null;
  }

  override async findUserByGoogleId(googleId: string): Promise<User | null> {
    for (const user of this.users.values()) {
      if (user.googleId === googleId) return user;
    }
    return null;
  }

  override async createUser(data: CreateUserInput): Promise<User> {
    if (!data.email && !data.phone && !data.googleId) {
      throw new Error('User must have at least one valid authentication method');
    }

    const now = new Date();
    const user: User = {
      id: crypto.randomUUID(),
      email: data.email ?? null,
      phone: data.phone ?? null,
      googleId: data.googleId ?? null,
      role: UserRole.STUDENT,
      isActive: true,
      emailVerified: data.emailVerified ?? false,
      phoneVerified: data.phoneVerified ?? false,
      createdAt: now,
      updatedAt: now,
    };

    this.users.set(user.id, user);
    return user;
  }

  override async updateUser(id: string, data: UpdateUserInput): Promise<User> {
    const existing = this.users.get(id);
    if (!existing) throw new Error('User not found');

    const updated: User = {
      ...existing,
      ...(data.email !== undefined ? { email: data.email } : {}),
      ...(data.phone !== undefined ? { phone: data.phone } : {}),
      ...(data.googleId !== undefined ? { googleId: data.googleId } : {}),
      ...(data.emailVerified !== undefined ? { emailVerified: data.emailVerified } : {}),
      ...(data.phoneVerified !== undefined ? { phoneVerified: data.phoneVerified } : {}),
      updatedAt: new Date(),
    };

    this.users.set(id, updated);
    return updated;
  }

  override async findLatestOtpByTarget(
    channel: OtpChannel,
    target: string,
  ): Promise<OtpVerification | null> {
    const matching = [...this.otps.values()]
      .filter((o) => o.channel === channel && o.target === target)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return matching[0] ?? null;
  }

  override async countRecentOtps(
    channel: OtpChannel,
    target: string,
    since: Date,
  ): Promise<number> {
    return [...this.otps.values()].filter(
      (o) => o.channel === channel && o.target === target && o.createdAt >= since,
    ).length;
  }

  override async invalidateActiveOtps(
    channel: OtpChannel,
    target: string,
    now: Date,
  ): Promise<number> {
    let count = 0;
    for (const [id, otp] of this.otps.entries()) {
      if (
        otp.channel === channel &&
        otp.target === target &&
        otp.usedAt === null &&
        otp.invalidatedAt === null
      ) {
        this.otps.set(id, { ...otp, invalidatedAt: now });
        count += 1;
      }
    }
    return count;
  }

  override async invalidateOtpById(id: string, now: Date): Promise<void> {
    const existing = this.otps.get(id);
    if (existing && existing.usedAt === null && existing.invalidatedAt === null) {
      this.otps.set(id, { ...existing, invalidatedAt: now });
    }
  }

  override async createOtp(data: CreateOtpInput): Promise<OtpVerification> {
    const otp: OtpVerification = {
      id: crypto.randomUUID(),
      userId: data.userId ?? null,
      channel: data.channel,
      target: data.target,
      codeHash: data.codeHash,
      salt: data.salt,
      attempts: 0,
      maxAttempts: data.maxAttempts,
      expiresAt: data.expiresAt,
      usedAt: null,
      invalidatedAt: null,
      createdAt: new Date(),
    };
    this.otps.set(otp.id, otp);
    return otp;
  }

  override async findLatestActiveOtp(
    channel: OtpChannel,
    target: string,
    now: Date,
  ): Promise<OtpVerification | null> {
    const matching = [...this.otps.values()]
      .filter(
        (o) =>
          o.channel === channel &&
          o.target === target &&
          o.usedAt === null &&
          o.invalidatedAt === null &&
          o.expiresAt > now,
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return matching[0] ?? null;
  }

  override async incrementOtpAttempts(
    id: string,
    shouldInvalidate: boolean,
    now: Date,
  ): Promise<void> {
    const existing = this.otps.get(id);
    if (!existing) return;
    this.otps.set(id, {
      ...existing,
      attempts: existing.attempts + 1,
      ...(shouldInvalidate ? { invalidatedAt: now } : {}),
    });
  }

  override async consumeOtpAtomically(id: string, now: Date): Promise<boolean> {
    const existing = this.otps.get(id);
    if (
      !existing ||
      existing.usedAt !== null ||
      existing.invalidatedAt !== null ||
      existing.expiresAt <= now
    ) {
      return false;
    }
    this.otps.set(id, { ...existing, usedAt: now });
    return true;
  }

  override async createRefreshToken(data: CreateRefreshTokenInput): Promise<RefreshToken> {
    const record: RefreshToken = {
      id: data.id,
      userId: data.userId,
      tokenHash: data.tokenHash,
      familyId: data.familyId,
      replacedById: null,
      expiresAt: data.expiresAt,
      revokedAt: null,
      userAgent: data.userAgent ?? null,
      ipAddress: data.ipAddress ?? null,
      createdAt: new Date(),
    };
    this.refreshTokens.set(record.id, record);
    return record;
  }

  override async findRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenWithUser | null> {
    for (const token of this.refreshTokens.values()) {
      if (token.tokenHash === tokenHash) {
        const user = this.users.get(token.userId);
        if (!user) return null;
        return { ...token, user };
      }
    }
    return null;
  }

  override async revokeRefreshTokenAtomically(
    id: string,
    replacedById: string,
    now: Date,
  ): Promise<boolean> {
    const existing = this.refreshTokens.get(id);
    if (!existing || existing.revokedAt !== null) {
      return false;
    }
    this.refreshTokens.set(id, { ...existing, revokedAt: now, replacedById });
    return true;
  }

  override async revokeRefreshTokenFamily(familyId: string, now: Date): Promise<number> {
    let count = 0;
    for (const [id, token] of this.refreshTokens.entries()) {
      if (token.familyId === familyId && token.revokedAt === null) {
        this.refreshTokens.set(id, { ...token, revokedAt: now });
        count += 1;
      }
    }
    return count;
  }

  override async revokeAllUserRefreshTokens(userId: string, now: Date): Promise<number> {
    let count = 0;
    for (const [id, token] of this.refreshTokens.entries()) {
      if (token.userId === userId && token.revokedAt === null) {
        this.refreshTokens.set(id, { ...token, revokedAt: now });
        count += 1;
      }
    }
    return count;
  }
}

export class InMemoryStudentsRepository extends StudentsRepository {
  public profiles = new Map<string, StudentProfile>();

  override async findByUserId(userId: string): Promise<StudentProfile | null> {
    for (const profile of this.profiles.values()) {
      if (profile.userId === userId) return profile;
    }
    return null;
  }

  override async create(userId: string, input: CreateStudentProfileInput): Promise<StudentProfile> {
    const now = new Date();
    const profile: StudentProfile = {
      id: crypto.randomUUID(),
      userId,
      fullName: input.fullName,
      dateOfBirth: input.dateOfBirth,
      classLevel: input.classLevel,
      schoolName: input.schoolName,
      board: input.board ?? null,
      schoolCity: input.schoolCity ?? null,
      schoolState: input.schoolState ?? null,
      preferredLanguage: input.preferredLanguage ?? null,
      profileImageUrl: input.profileImageUrl ?? null,
      academicInterests: input.academicInterests ?? [],
      careerInterests: input.careerInterests ?? [],
      onboardingCompleted: true,
      createdAt: now,
      updatedAt: now,
    };
    this.profiles.set(profile.id, profile);
    return profile;
  }

  override async updateByUserId(
    userId: string,
    input: UpdateStudentProfileInput,
  ): Promise<StudentProfile> {
    const existing = await this.findByUserId(userId);
    if (!existing) {
      throw new Error('Student profile not found');
    }

    const updated: StudentProfile = {
      ...existing,
      ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
      ...(input.dateOfBirth !== undefined ? { dateOfBirth: input.dateOfBirth } : {}),
      ...(input.classLevel !== undefined ? { classLevel: input.classLevel } : {}),
      ...(input.schoolName !== undefined ? { schoolName: input.schoolName } : {}),
      ...(input.board !== undefined ? { board: input.board } : {}),
      ...(input.schoolCity !== undefined ? { schoolCity: input.schoolCity } : {}),
      ...(input.schoolState !== undefined ? { schoolState: input.schoolState } : {}),
      ...(input.preferredLanguage !== undefined
        ? { preferredLanguage: input.preferredLanguage }
        : {}),
      ...(input.profileImageUrl !== undefined ? { profileImageUrl: input.profileImageUrl } : {}),
      ...(input.academicInterests !== undefined
        ? { academicInterests: input.academicInterests }
        : {}),
      ...(input.careerInterests !== undefined ? { careerInterests: input.careerInterests } : {}),
      updatedAt: new Date(),
    };
    this.profiles.set(existing.id, updated);
    return updated;
  }
}

export class FakeEmailOtpSender implements EmailOtpSender {
  public sentOtps: Array<{ email: string; otp: string }> = [];

  async sendOtp(email: string, otp: string): Promise<void> {
    this.sentOtps.push({ email, otp });
  }
}

export class FakeSmsOtpSender implements SmsOtpSender {
  public sentOtps: Array<{ phone: string; otp: string }> = [];

  async sendOtp(phone: string, otp: string): Promise<void> {
    this.sentOtps.push({ phone, otp });
  }
}

export class FakeGoogleTokenVerifier implements GoogleTokenVerifier {
  public tokens = new Map<string, GoogleVerifiedProfile>();

  async verifyIdToken(idToken: string): Promise<GoogleVerifiedProfile> {
    const match = this.tokens.get(idToken);
    if (!match) {
      const { UnauthorizedError } = await import('../../src/utils/errors.js');
      throw new UnauthorizedError('Invalid or expired Google ID token', 'INVALID_GOOGLE_TOKEN');
    }
    return match;
  }
}
