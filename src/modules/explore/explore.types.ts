import type { BookmarkEntityType, MembershipTier } from '../../generated/prisma/client.js';

export interface ExplorationPillarDto {
  code: string;
  title: string;
  subtitle: string;
  isPaid: boolean;
  minPlanTier: MembershipTier | null;
  isLocked: boolean;
  sortOrder: number;
  metadata: Record<string, unknown> | null;
}

export interface ExploreHomeDto {
  stageCode: string | null;
  classLevel: number | null;
  activeTier: MembershipTier;
  pillars: ExplorationPillarDto[];
}

export interface StudentBookmarkDto {
  id: string;
  entityType: BookmarkEntityType;
  entityId: string;
  note: string | null;
  createdAt: Date;
}

export interface CreateBookmarkInput {
  entityType: BookmarkEntityType;
  entityId: string;
  note?: string | null;
}

export interface ExplorationProgressDto {
  id: string;
  stageCode: string;
  pillarCode: string;
  selectedPath: Record<string, unknown>;
  lastStep: string | null;
  updatedAt: Date;
}

export interface UpsertExplorationProgressInput {
  stageCode?: string;
  pillarCode: string;
  selectedPath: Record<string, unknown>;
  lastStep?: string | null;
}
