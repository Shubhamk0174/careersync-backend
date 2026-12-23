import { getDb, type DbClient } from '../../config/database.js';
import type {
  MembershipPlan,
  PlanFeature,
  UserSubscription,
} from '../../generated/prisma/client.js';

export interface MembershipPlanWithFeatures extends MembershipPlan {
  features: PlanFeature[];
}

export interface UserSubscriptionWithPlan extends UserSubscription {
  plan: MembershipPlan;
}

export class MembershipsRepository {
  async findActivePlans(db: DbClient = getDb()): Promise<MembershipPlanWithFeatures[]> {
    return db.membershipPlan.findMany({
      where: { isActive: true },
      include: {
        features: {
          orderBy: { sortOrder: 'asc' },
        },
      },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async findActiveSubscriptionByUserId(
    userId: string,
    now: Date = new Date(),
    db: DbClient = getDb(),
  ): Promise<UserSubscriptionWithPlan | null> {
    return db.userSubscription.findFirst({
      where: {
        userId,
        status: 'ACTIVE',
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      include: { plan: true },
      orderBy: { startsAt: 'desc' },
    });
  }

  async findStudentClassLevel(userId: string, db: DbClient = getDb()): Promise<number | null> {
    const profile = await db.studentProfile.findUnique({
      where: { userId },
      select: { classLevel: true },
    });
    return profile?.classLevel ?? null;
  }
}

export const membershipsRepository = new MembershipsRepository();
