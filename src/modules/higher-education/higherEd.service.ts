import { GenderType, InstitutionEducationLevel } from '../../generated/prisma/client.js';
import { NotFoundError } from '../../utils/errors.js';
import {
  buildPaginationMeta,
  classLevelToStageCode,
  isVisibleForStage,
} from '../../utils/stage.js';
import {
  type HigherEdRepository,
  higherEdRepository,
  type InstitutionWithRelations,
} from './higherEd.repository.js';
import type {
  EducationProgramDto,
  HigherEdFiltersDto,
  InstitutionDetailDto,
  InstitutionSummaryDto,
  ListInstitutionsQuery,
  PaginatedInstitutionsDto,
} from './higherEd.types.js';

const INTERMEDIATE_SLUGS = new Set(['intermediate-plus-2', 'science', 'commerce', 'arts']);

function toInstitutionSummary(item: InstitutionWithRelations): InstitutionSummaryDto {
  return {
    id: item.id,
    institutionType: item.institutionType,
    boardCode: item.board.code,
    boardName: item.board.shortName,
    externalId: item.externalId,
    schoolCode: item.schoolCode,
    name: item.name,
    educationLevel: item.educationLevel,
    genderType: item.genderType,
    streamDataStatus: item.streamDataStatus,
    regionId: item.region.id,
    regionName: item.region.name,
    districtId: item.district?.id ?? null,
    districtName: item.district?.name ?? null,
    rawDistrictName: item.rawDistrictName,
    websiteUrl: item.websiteUrl,
  };
}

export class HigherEdService {
  constructor(private readonly repository: HigherEdRepository = higherEdRepository) {}

  async resolveStage(userId?: string, requestedStage?: string): Promise<string | null> {
    if (requestedStage) return requestedStage.toUpperCase();
    if (!userId) return null;
    const classLevel = await this.repository.findStudentClassLevel(userId);
    return classLevel ? classLevelToStageCode(classLevel) : null;
  }

  async getFilters(): Promise<HigherEdFiltersDto> {
    const boardRows = await this.repository.findBoardsWithCounts();
    return {
      streams: [
        { code: 'science', label: 'Science' },
        { code: 'commerce', label: 'Commerce' },
        { code: 'arts', label: 'Arts' },
      ],
      genders: [
        { code: GenderType.BOYS, label: 'Boys' },
        { code: GenderType.GIRLS, label: 'Girls' },
        { code: GenderType.CO_ED, label: 'Co-Education' },
      ],
      boards: boardRows.map((row) => ({
        id: row.board.id,
        code: row.board.code,
        name: row.board.name,
        shortName: row.board.shortName,
        institutionCount: row.totalCount,
        seniorSecondaryCount: row.seniorSecondaryCount,
      })),
      educationLevels: [
        { code: InstitutionEducationLevel.SENIOR_SECONDARY, label: 'Senior Secondary (11–12 / +2)' },
        { code: InstitutionEducationLevel.SECONDARY, label: 'Secondary (Up to 10)' },
        { code: InstitutionEducationLevel.MIDDLE, label: 'Middle Class' },
        { code: 'ALL', label: 'All Levels' },
      ],
    };
  }

  private async mapPrograms(
    parentId: string | null,
    stageCode: string | null,
  ): Promise<EducationProgramDto[]> {
    const rows = await this.repository.findProgramsByParent(parentId);
    const filtered = rows.filter((p) => isVisibleForStage(p.entryStageCodes, stageCode));
    const seniorSchoolCount = filtered.some((p) => INTERMEDIATE_SLUGS.has(p.slug))
      ? await this.repository.countSeniorSecondarySchools()
      : 0;

    return filtered.map((p) => {
      const isIntermediatePath = INTERMEDIATE_SLUGS.has(p.slug);
      const hasVerifiedLinks = p.mappedInstitutionCount > 0;
      const effectiveCount = hasVerifiedLinks
        ? p.mappedInstitutionCount
        : isIntermediatePath
          ? seniorSchoolCount
          : 0;

      return {
        id: p.id,
        parentId: p.parentId,
        slug: p.slug,
        name: p.name,
        nodeType: p.nodeType,
        entryStageCodes: p.entryStageCodes,
        durationLabel: p.durationLabel,
        durationMinMonths: p.durationMinMonths,
        durationMaxMonths: p.durationMaxMonths,
        description: p.description,
        sortOrder: p.sortOrder,
        hasChildren: p.childCount > 0,
        childCount: p.childCount,
        hasInstitutions: effectiveCount > 0,
        institutionCount: effectiveCount,
        streamDataVerified: hasVerifiedLinks,
      };
    });
  }

  async listRootPrograms(userId?: string, requestedStage?: string): Promise<EducationProgramDto[]> {
    const stageCode = await this.resolveStage(userId, requestedStage);
    return this.mapPrograms(null, stageCode);
  }

  async listProgramChildren(
    programId: string,
    userId?: string,
    requestedStage?: string,
  ): Promise<{ parent: { id: string; slug: string; name: string }; children: EducationProgramDto[] }> {
    const parent = await this.repository.findProgramById(programId);
    if (!parent) {
      throw new NotFoundError('Education program not found', 'PROGRAM_NOT_FOUND');
    }
    const stageCode = await this.resolveStage(userId, requestedStage);
    const children = await this.mapPrograms(parent.id, stageCode);
    return {
      parent: { id: parent.id, slug: parent.slug, name: parent.name },
      children,
    };
  }

  async listInstitutions(
    query: ListInstitutionsQuery,
  ): Promise<PaginatedInstitutionsDto> {
    const level: InstitutionEducationLevel | 'ALL' =
      query.level ?? InstitutionEducationLevel.SENIOR_SECONDARY;
    const skip = (query.page - 1) * query.limit;

    const { items, total } = await this.repository.searchInstitutions({
      programId: query.programId,
      boardCode: query.board,
      gender: query.gender,
      regionId: query.regionId,
      districtId: query.districtId,
      level,
      q: query.q,
      includeUnknownStream: query.includeUnknownStream,
      includeUnknownGender: query.includeUnknownGender,
      skip,
      take: query.limit,
    });

    return {
      items: items.map(toInstitutionSummary),
      pagination: buildPaginationMeta(query.page, query.limit, total),
      appliedFilters: {
        level,
        boardCode: query.board ? query.board.toUpperCase() : null,
        programId: query.programId ?? null,
        gender: query.gender ?? null,
        regionId: query.regionId ?? null,
        districtId: query.districtId ?? null,
        q: query.q ?? null,
        includeUnknownStream: query.includeUnknownStream,
        includeUnknownGender: query.includeUnknownGender,
      },
    };
  }

  async getInstitutionById(id: string): Promise<InstitutionDetailDto> {
    const item = await this.repository.findInstitutionById(id);
    if (!item) {
      throw new NotFoundError('Institution not found', 'INSTITUTION_NOT_FOUND');
    }

    return {
      ...toInstitutionSummary(item),
      address: item.address,
      principalName: item.principalName,
      sourceUrl: item.sourceUrl,
      programs: (item.programs ?? []).map((link) => ({
        id: link.program.id,
        slug: link.program.slug,
        name: link.program.name,
        isVerified: link.isVerified,
      })),
      metadata:
        item.metadata && typeof item.metadata === 'object' && !Array.isArray(item.metadata)
          ? (item.metadata as Record<string, unknown>)
          : null,
    };
  }
}

export const higherEdService = new HigherEdService();
