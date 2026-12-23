export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export function classLevelToStageCode(classLevel: number): string {
  return `CLASS_${classLevel}`;
}

export function isVisibleForStage(
  visibleStageCodes: string[],
  stageCode?: string | null,
): boolean {
  if (visibleStageCodes.length === 0 || !stageCode) {
    return true;
  }
  return visibleStageCodes.includes(stageCode);
}

export function buildPaginationMeta(page: number, limit: number, total: number): PaginationMeta {
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1 && totalPages > 0,
  };
}

export const MEMBERSHIP_TIER_RANK: Record<'FREE' | 'SILVER' | 'GOLD' | 'DIAMOND', number> = {
  FREE: 0,
  SILVER: 1,
  GOLD: 2,
  DIAMOND: 3,
};

export function hasRequiredTier(
  currentTier: 'FREE' | 'SILVER' | 'GOLD' | 'DIAMOND',
  requiredTier?: 'FREE' | 'SILVER' | 'GOLD' | 'DIAMOND' | null,
): boolean {
  if (!requiredTier) return true;
  return MEMBERSHIP_TIER_RANK[currentTier] >= MEMBERSHIP_TIER_RANK[requiredTier];
}
