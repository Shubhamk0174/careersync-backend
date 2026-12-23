import type { MembershipTier } from '../../generated/prisma/client.js';
import { classLevelToStageCode, isVisibleForStage } from '../../utils/stage.js';
import {
  type MembershipsRepository,
  membershipsRepository,
} from './memberships.repository.js';
import type {
  ActiveMembershipDto,
  MembershipPlanDto,
  RoadmapWorkspaceDto,
} from './memberships.types.js';

function isPricingFinalized(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return true;
  const val = (metadata as Record<string, unknown>).pricingFinalized;
  return val === undefined ? true : Boolean(val);
}

export class MembershipsService {
  constructor(private readonly repository: MembershipsRepository = membershipsRepository) {}

  async getActiveMembership(userId: string): Promise<ActiveMembershipDto> {
    const sub = await this.repository.findActiveSubscriptionByUserId(userId);
    if (!sub) {
      return {
        tier: 'FREE',
        planName: 'Free',
        status: 'DEFAULT_FREE',
        unlocksPersonalRoadmap: false,
        startsAt: null,
        expiresAt: null,
      };
    }

    return {
      tier: sub.plan.tier,
      planName: sub.plan.name,
      status: sub.status,
      unlocksPersonalRoadmap: sub.plan.unlocksPersonalRoadmap,
      startsAt: sub.startsAt,
      expiresAt: sub.expiresAt,
    };
  }

  async listPlans(userId?: string, requestedStage?: string): Promise<MembershipPlanDto[]> {
    const [plans, activeSub] = await Promise.all([
      this.repository.findActivePlans(),
      userId ? this.repository.findActiveSubscriptionByUserId(userId) : Promise.resolve(null),
    ]);

    let stageCode = requestedStage ? requestedStage.toUpperCase() : null;
    if (!stageCode && userId) {
      const cls = await this.repository.findStudentClassLevel(userId);
      stageCode = cls ? classLevelToStageCode(cls) : null;
    }

    const currentTier: MembershipTier = activeSub?.plan.tier ?? 'FREE';

    return plans
      .filter((plan) => isVisibleForStage(plan.applicableStageCodes, stageCode))
      .map((plan) => ({
        id: plan.id,
        tier: plan.tier,
        name: plan.name,
        tagline: plan.tagline,
        priceInrPaise: plan.priceInrPaise,
        priceInr: plan.priceInrPaise / 100,
        currency: plan.currency,
        billingInterval: plan.billingInterval,
        unlocksPersonalRoadmap: plan.unlocksPersonalRoadmap,
        isRecommended: plan.isRecommended,
        pricingFinalized: isPricingFinalized(plan.metadata),
        isCurrentPlan: userId ? plan.tier === currentTier : false,
        features: plan.features.map((f) => ({
          featureKey: f.featureKey,
          label: f.label,
          isIncluded: f.isIncluded,
          limitValue: f.limitValue,
        })),
      }));
  }

  async getMyRoadmapAccess(
    userId: string,
  ): Promise<
    | { allowed: true; workspace: RoadmapWorkspaceDto }
    | {
        allowed: false;
        currentTier: MembershipTier;
        requiredTier: MembershipTier;
        plansUrl: string;
        plans: MembershipPlanDto[];
      }
  > {
    const membership = await this.getActiveMembership(userId);
    if (!membership.unlocksPersonalRoadmap) {
      const plans = await this.listPlans(userId);
      return {
        allowed: false,
        currentTier: membership.tier,
        requiredTier: 'SILVER',
        plansUrl: '/api/v1/memberships/plans',
        plans,
      };
    }

    const cls = await this.repository.findStudentClassLevel(userId);
    return {
      allowed: true,
      workspace: {
        unlocked: true,
        tier: membership.tier,
        stageCode: cls ? classLevelToStageCode(cls) : null,
        status: 'COMING_SOON',
        message: 'Your membership unlocks Personal Road Map. Workspace generation is rolling out next.',
      },
    };
  }
}

export const membershipsService = new MembershipsService();
