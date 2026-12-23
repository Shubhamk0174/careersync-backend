import type {
  BillingInterval,
  MembershipTier,
  SubscriptionStatus,
} from '../../generated/prisma/client.js';

export interface PlanFeatureDto {
  featureKey: string;
  label: string;
  isIncluded: boolean;
  limitValue: number | null;
}

export interface MembershipPlanDto {
  id: string;
  tier: MembershipTier;
  name: string;
  tagline: string;
  priceInrPaise: number;
  priceInr: number;
  currency: string;
  billingInterval: BillingInterval;
  unlocksPersonalRoadmap: boolean;
  isRecommended: boolean;
  pricingFinalized: boolean;
  isCurrentPlan: boolean;
  features: PlanFeatureDto[];
}

export interface ActiveMembershipDto {
  tier: MembershipTier;
  planName: string;
  status: SubscriptionStatus | 'DEFAULT_FREE';
  unlocksPersonalRoadmap: boolean;
  startsAt: Date | null;
  expiresAt: Date | null;
}

export interface RoadmapWorkspaceDto {
  unlocked: true;
  tier: MembershipTier;
  stageCode: string | null;
  status: 'COMING_SOON';
  message: string;
}
