import { getDb, type DbClient } from '../../config/database.js';
import type {
  BookmarkEntityType,
  ExplorationPillar,
  Prisma,
  StudentBookmark,
  StudentExplorationProgress,
} from '../../generated/prisma/client.js';
import type { CreateBookmarkInput, UpsertExplorationProgressInput } from './explore.types.js';

export class ExploreRepository {
  async findActivePillars(db: DbClient = getDb()): Promise<ExplorationPillar[]> {
    return db.explorationPillar.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async findStudentClassLevel(userId: string, db: DbClient = getDb()): Promise<number | null> {
    const profile = await db.studentProfile.findUnique({
      where: { userId },
      select: { classLevel: true },
    });
    return profile?.classLevel ?? null;
  }

  async findBookmarks(
    userId: string,
    entityType?: BookmarkEntityType,
    db: DbClient = getDb(),
  ): Promise<StudentBookmark[]> {
    return db.studentBookmark.findMany({
      where: {
        userId,
        ...(entityType ? { entityType } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async upsertBookmark(
    userId: string,
    input: CreateBookmarkInput,
    db: DbClient = getDb(),
  ): Promise<StudentBookmark> {
    return db.studentBookmark.upsert({
      where: {
        userId_entityType_entityId: {
          userId,
          entityType: input.entityType,
          entityId: input.entityId,
        },
      },
      update: {
        note: input.note ?? null,
      },
      create: {
        userId,
        entityType: input.entityType,
        entityId: input.entityId,
        note: input.note ?? null,
      },
    });
  }

  async deleteBookmarkById(
    userId: string,
    bookmarkId: string,
    db: DbClient = getDb(),
  ): Promise<boolean> {
    const deleted = await db.studentBookmark.deleteMany({
      where: { id: bookmarkId, userId },
    });
    return deleted.count > 0;
  }

  async findExplorationProgress(
    userId: string,
    filter: { stageCode?: string; pillarCode?: string },
    db: DbClient = getDb(),
  ): Promise<StudentExplorationProgress[]> {
    return db.studentExplorationProgress.findMany({
      where: {
        userId,
        ...(filter.stageCode ? { stageCode: filter.stageCode } : {}),
        ...(filter.pillarCode ? { pillarCode: filter.pillarCode } : {}),
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async upsertExplorationProgress(
    userId: string,
    stageCode: string,
    input: UpsertExplorationProgressInput,
    db: DbClient = getDb(),
  ): Promise<StudentExplorationProgress> {
    return db.studentExplorationProgress.upsert({
      where: {
        userId_stageCode_pillarCode: {
          userId,
          stageCode,
          pillarCode: input.pillarCode,
        },
      },
      update: {
        selectedPath: input.selectedPath as Prisma.InputJsonValue,
        lastStep: input.lastStep ?? null,
      },
      create: {
        userId,
        stageCode,
        pillarCode: input.pillarCode,
        selectedPath: input.selectedPath as Prisma.InputJsonValue,
        lastStep: input.lastStep ?? null,
      },
    });
  }
}

export const exploreRepository = new ExploreRepository();
