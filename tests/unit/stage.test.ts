import { describe, expect, it } from 'vitest';
import {
  buildPaginationMeta,
  classLevelToStageCode,
  hasRequiredTier,
  isVisibleForStage,
} from '../../src/utils/stage.js';

describe('stage and pagination utilities', () => {
  it('maps numeric class levels to stage codes', () => {
    expect(classLevelToStageCode(10)).toBe('CLASS_10');
    expect(classLevelToStageCode(12)).toBe('CLASS_12');
  });

  it('treats empty visibleStageCodes as globally shared across all classes and levels', () => {
    expect(isVisibleForStage([], 'CLASS_10')).toBe(true);
    expect(isVisibleForStage([], 'CLASS_12')).toBe(true);
    expect(isVisibleForStage([], 'UNDERGRADUATE')).toBe(true);
    expect(isVisibleForStage(['CLASS_10'], 'CLASS_10')).toBe(true);
    expect(isVisibleForStage(['CLASS_10'], 'CLASS_12')).toBe(false);
    expect(isVisibleForStage(['CLASS_12'], null)).toBe(true);
  });

  it('computes pagination metadata accurately including empty results', () => {
    expect(buildPaginationMeta(1, 20, 0)).toEqual({
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    });
    expect(buildPaginationMeta(2, 20, 45)).toEqual({
      page: 2,
      limit: 20,
      total: 45,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true,
    });
  });

  it('evaluates membership tier ranks accurately', () => {
    expect(hasRequiredTier('FREE', null)).toBe(true);
    expect(hasRequiredTier('FREE', 'SILVER')).toBe(false);
    expect(hasRequiredTier('SILVER', 'SILVER')).toBe(true);
    expect(hasRequiredTier('GOLD', 'SILVER')).toBe(true);
    expect(hasRequiredTier('DIAMOND', 'GOLD')).toBe(true);
  });
});
