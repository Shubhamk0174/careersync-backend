import type {
  BookmarkEntityType,
  StudentBookmark,
  StudentExplorationProgress,
} from '../../generated/prisma/client.js';
import { BadRequestError, NotFoundError } from '../../utils/errors.js';
import { classLevelToStageCode, hasRequiredTier, isVisibleForStage } from '../../utils/stage.js';
import {
  membershipsService as defaultMembershipsService,
  type MembershipsService,
} from '../memberships/memberships.service.js';
import { type ExploreRepository, exploreRepository } from './explore.repository.js';
import type {
  CreateBookmarkInput,
  ExplorationProgressDto,
  ExploreHomeDto,
  StudentBookmarkDto,
  UpsertExplorationProgressInput,
} from './explore.types.js';

function toBookmarkDto(b: StudentBookmark): StudentBookmarkDto {
  return {
    id: b.id,
    entityType: b.entityType,
    entityId: b.entityId,
    note: b.note,
    createdAt: b.createdAt,
  };
}

function toProgressDto(p: StudentExplorationProgress): ExplorationProgressDto {
  return {
    id: p.id,
    stageCode: p.stageCode,
    pillarCode: p.pillarCode,
    selectedPath:
      p.selectedPath && typeof p.selectedPath === 'object' && !Array.isArray(p.selectedPath)
        ? (p.selectedPath as Record<string, unknown>)
        : {},
    lastStep: p.lastStep,
    updatedAt: p.updatedAt,
  };
}

export class ExploreService {
  constructor(
    private readonly repository: ExploreRepository = exploreRepository,
    private readonly memberships: MembershipsService = defaultMembershipsService,
  ) {}

  async getHome(userId: string): Promise<ExploreHomeDto> {
    const [classLevel, activeMembership, pillars] = await Promise.all([
      this.repository.findStudentClassLevel(userId),
      this.memberships.getActiveMembership(userId),
      this.repository.findActivePillars(),
    ]);

    const stageCode = classLevel ? classLevelToStageCode(classLevel) : null;
    const visiblePillars = pillars.filter((p) =>
      isVisibleForStage(p.visibleStageCodes, stageCode),
    );

    return {
      stageCode,
      classLevel,
      activeTier: activeMembership.tier,
      pillars: visiblePillars.map((p) => ({
        code: p.code,
        title: p.title,
        subtitle: p.subtitle,
        isPaid: p.isPaid,
        minPlanTier: p.minPlanTier,
        isLocked: p.isPaid && !hasRequiredTier(activeMembership.tier, p.minPlanTier),
        sortOrder: p.sortOrder,
        metadata:
          p.metadata && typeof p.metadata === 'object' && !Array.isArray(p.metadata)
            ? (p.metadata as Record<string, unknown>)
            : null,
      })),
    };
  }

  async listBookmarks(
    userId: string,
    entityType?: BookmarkEntityType,
  ): Promise<StudentBookmarkDto[]> {
    const rows = await this.repository.findBookmarks(userId, entityType);
    return rows.map(toBookmarkDto);
  }

  async saveBookmark(userId: string, input: CreateBookmarkInput): Promise<StudentBookmarkDto> {
    const row = await this.repository.upsertBookmark(userId, input);
    return toBookmarkDto(row);
  }

  async removeBookmark(userId: string, bookmarkId: string): Promise<void> {
    const removed = await this.repository.deleteBookmarkById(userId, bookmarkId);
    if (!removed) {
      throw new NotFoundError('Bookmark not found', 'BOOKMARK_NOT_FOUND');
    }
  }

  async getExplorationState(
    userId: string,
    filter: { stage?: string; pillarCode?: string },
  ): Promise<ExplorationProgressDto[]> {
    let stageCode = filter.stage ? filter.stage.toUpperCase() : undefined;
    if (!stageCode) {
      const cls = await this.repository.findStudentClassLevel(userId);
      stageCode = cls ? classLevelToStageCode(cls) : undefined;
    }

    const rows = await this.repository.findExplorationProgress(userId, {
      stageCode,
      pillarCode: filter.pillarCode,
    });
    return rows.map(toProgressDto);
  }

  async saveExplorationState(
    userId: string,
    input: UpsertExplorationProgressInput,
  ): Promise<ExplorationProgressDto> {
    let stageCode = input.stageCode ? input.stageCode.toUpperCase() : undefined;
    if (!stageCode) {
      const cls = await this.repository.findStudentClassLevel(userId);
      if (!cls) {
        throw new BadRequestError(
          'stageCode is required before onboarding is complete',
          'STAGE_REQUIRED',
        );
      }
      stageCode = classLevelToStageCode(cls);
    }

    const saved = await this.repository.upsertExplorationProgress(userId, stageCode, input);
    return toProgressDto(saved);
  }
}

export const exploreService = new ExploreService();
