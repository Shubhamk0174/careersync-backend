import type { CareerNodeType, CareerSectorType } from '../../generated/prisma/client.js';

export interface StageGuidanceDto {
  stageCode: string;
  summaryOverride: string | null;
  nextStepHint: string | null;
  recommendedProgramIds: string[];
  isHighlighted: boolean;
}

export interface CareerNodeSummaryDto {
  id: string;
  parentId: string | null;
  slug: string;
  name: string;
  depth: number;
  nodeType: CareerNodeType;
  description: string | null;
  sortOrder: number;
  hasChildren: boolean;
  childCount: number;
  roleCount: number;
  hasDetails: boolean;
  stageGuidance: StageGuidanceDto | null;
}

export interface CareerBreadcrumbDto {
  id: string;
  slug: string;
  name: string;
  depth: number;
}

export interface CareerNodeDetailDto extends CareerNodeSummaryDto {
  breadcrumbs: CareerBreadcrumbDto[];
  children: CareerNodeSummaryDto[];
  branchGuides: Array<{ type: string; branch: string; items: string }>;
}

export interface CompetitiveExamDto {
  id: string;
  slug: string;
  name: string;
  shortName: string | null;
  conductingBody: string;
  minEntryStageCode: string | null;
  postsSummary: string | null;
  indicativeBasicPayInr: number | null;
  payDisplayText: string | null;
  eligibleBranches: string[];
  eligibilitySummary: string | null;
}

export interface CareerRoleSummaryDto {
  id: string;
  slug: string;
  title: string;
  shortCode: string | null;
  sectorType: CareerSectorType;
  serviceGroup: string | null;
  minQualificationStageCode: string | null;
  summary: string | null;
  typicalQualification: string | null;
  researchDomain: string | null;
  engineeringBranches: string[];
  recruitingOrg: string | null;
  groupLabel: string | null;
  exams: Array<{ id: string; slug: string; name: string; shortName: string | null }>;
}

export interface CareerRoleDetailDto extends Omit<CareerRoleSummaryDto, 'groupLabel'> {
  relatedNodes: Array<{ id: string; slug: string; name: string; groupLabel: string | null }>;
  exams: CompetitiveExamDto[];
}

export interface CareerNodeRolesPayloadDto {
  node: { id: string; slug: string; name: string };
  groups: Array<{ label: string; roles: CareerRoleSummaryDto[] }>;
  exams: CompetitiveExamDto[];
  totalRoles: number;
}
