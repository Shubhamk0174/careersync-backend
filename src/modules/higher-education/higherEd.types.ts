import type {
  GenderType,
  InstitutionEducationLevel,
  InstitutionType,
  ProgramNodeType,
  StreamDataStatus,
} from '../../generated/prisma/client.js';
import type { PaginationMeta } from '../../utils/stage.js';

export interface EducationProgramDto {
  id: string;
  parentId: string | null;
  slug: string;
  name: string;
  nodeType: ProgramNodeType;
  entryStageCodes: string[];
  durationLabel: string | null;
  durationMinMonths: number | null;
  durationMaxMonths: number | null;
  description: string | null;
  sortOrder: number;
  hasChildren: boolean;
  childCount: number;
  hasInstitutions: boolean;
  institutionCount: number;
  streamDataVerified: boolean;
}

export interface BoardFilterOptionDto {
  id: string;
  code: string;
  name: string;
  shortName: string;
  institutionCount: number;
  seniorSecondaryCount: number;
}

export interface HigherEdFiltersDto {
  streams: Array<{ code: string; label: string }>;
  genders: Array<{ code: GenderType; label: string }>;
  boards: BoardFilterOptionDto[];
  educationLevels: Array<{ code: InstitutionEducationLevel | 'ALL'; label: string }>;
}

export interface InstitutionSummaryDto {
  id: string;
  institutionType: InstitutionType;
  boardCode: string;
  boardName: string;
  externalId: string;
  schoolCode: string | null;
  name: string;
  educationLevel: InstitutionEducationLevel;
  genderType: GenderType;
  streamDataStatus: StreamDataStatus;
  regionId: string;
  regionName: string;
  districtId: string | null;
  districtName: string | null;
  rawDistrictName: string | null;
  websiteUrl: string | null;
}

export interface InstitutionDetailDto extends InstitutionSummaryDto {
  address: string | null;
  principalName: string | null;
  sourceUrl: string | null;
  programs: Array<{ id: string; slug: string; name: string; isVerified: boolean }>;
  metadata: Record<string, unknown> | null;
}

export interface PaginatedInstitutionsDto {
  items: InstitutionSummaryDto[];
  pagination: PaginationMeta;
  appliedFilters: {
    level: InstitutionEducationLevel | 'ALL';
    boardCode: string | null;
    programId: string | null;
    gender: GenderType | null;
    regionId: string | null;
    districtId: string | null;
    q: string | null;
    includeUnknownStream: boolean;
    includeUnknownGender: boolean;
  };
}

export interface ListProgramsQuery {
  stage?: string;
}

export interface ListInstitutionsQuery {
  programId?: string;
  board?: string;
  gender?: GenderType;
  regionId?: string;
  districtId?: string;
  level?: InstitutionEducationLevel | 'ALL';
  q?: string;
  includeUnknownStream: boolean;
  includeUnknownGender: boolean;
  page: number;
  limit: number;
}
