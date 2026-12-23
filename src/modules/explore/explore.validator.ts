import { z } from 'zod';
import { BookmarkEntityType } from '../../generated/prisma/client.js';

const bookmarkEntityTypeEnum = z.enum([
  BookmarkEntityType.PROGRAM,
  BookmarkEntityType.INSTITUTION,
  BookmarkEntityType.CAREER_NODE,
  BookmarkEntityType.CAREER_ROLE,
  BookmarkEntityType.EXAM,
]);

export const listBookmarksSchema = z.object({
  query: z.object({
    entityType: bookmarkEntityTypeEnum.optional(),
  }),
});

export const createBookmarkSchema = z.object({
  body: z.object({
    entityType: bookmarkEntityTypeEnum,
    entityId: z.string().uuid('Entity ID must be a valid UUID'),
    note: z.string().trim().max(300).nullable().optional(),
  }),
});

export const deleteBookmarkSchema = z.object({
  params: z.object({
    bookmarkId: z.string().uuid('Bookmark ID must be a valid UUID'),
  }),
});

export const getExplorationStateSchema = z.object({
  query: z.object({
    stage: z.string().trim().min(2).max(40).optional(),
    pillarCode: z.string().trim().min(2).max(60).optional(),
  }),
});

export const upsertExplorationStateSchema = z.object({
  body: z.object({
    stageCode: z.string().trim().min(2).max(40).optional(),
    pillarCode: z.string().trim().min(2).max(60),
    selectedPath: z.record(z.string(), z.unknown()),
    lastStep: z.string().trim().max(100).nullable().optional(),
  }),
});
