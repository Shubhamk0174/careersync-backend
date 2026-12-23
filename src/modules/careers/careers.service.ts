import type { CompetitiveExam } from '../../generated/prisma/client.js';
import { NotFoundError } from '../../utils/errors.js';
import { classLevelToStageCode, isVisibleForStage } from '../../utils/stage.js';
import {
  type CareerNodeWithCounts,
  type CareersRepository,
  careersRepository,
} from './careers.repository.js';
import type {
  CareerBreadcrumbDto,
  CareerNodeDetailDto,
  CareerNodeRolesPayloadDto,
  CareerNodeSummaryDto,
  CareerRoleDetailDto,
  CareerRoleSummaryDto,
  CompetitiveExamDto,
} from './careers.types.js';

function extractBranchGuides(
  metadata: unknown,
): Array<{ type: string; branch: string; items: string }> {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return [];
  const raw = (metadata as Record<string, unknown>).branchGuides;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (entry): entry is { type: string; branch: string; items: string } =>
      Boolean(entry) &&
      typeof entry === 'object' &&
      typeof (entry as Record<string, unknown>).branch === 'string' &&
      typeof (entry as Record<string, unknown>).items === 'string',
  );
}

function toNodeSummary(node: CareerNodeWithCounts): CareerNodeSummaryDto {
  const branchGuides = extractBranchGuides(node.metadata);
  return {
    id: node.id,
    parentId: node.parentId,
    slug: node.slug,
    name: node.name,
    depth: node.depth,
    nodeType: node.nodeType,
    description: node.guidance?.summaryOverride ?? node.description,
    sortOrder: node.guidance?.sortOrder ?? node.sortOrder,
    hasChildren: node.childCount > 0,
    childCount: node.childCount,
    roleCount: node.roleCount,
    hasDetails: node.roleCount > 0 || branchGuides.length > 0,
    stageGuidance: node.guidance
      ? {
          stageCode: node.guidance.stageCode,
          summaryOverride: node.guidance.summaryOverride,
          nextStepHint: node.guidance.nextStepHint,
          recommendedProgramIds: node.guidance.recommendedProgramIds,
          isHighlighted: node.guidance.isHighlighted,
        }
      : null,
  };
}

function toExamDto(exam: CompetitiveExam): CompetitiveExamDto {
  return {
    id: exam.id,
    slug: exam.slug,
    name: exam.name,
    shortName: exam.shortName,
    conductingBody: exam.conductingBody,
    minEntryStageCode: exam.minEntryStageCode,
    postsSummary: exam.postsSummary,
    indicativeBasicPayInr: exam.indicativeBasicPayInr,
    payDisplayText: exam.payDisplayText,
    eligibleBranches: exam.eligibleBranches,
    eligibilitySummary: exam.eligibilitySummary,
  };
}

export class CareersService {
  constructor(private readonly repository: CareersRepository = careersRepository) {}

  async resolveStage(userId?: string, requestedStage?: string): Promise<string | null> {
    if (requestedStage) return requestedStage.toUpperCase();
    if (!userId) return null;
    const classLevel = await this.repository.findStudentClassLevel(userId);
    return classLevel ? classLevelToStageCode(classLevel) : null;
  }

  async listRootNodes(userId?: string, requestedStage?: string): Promise<CareerNodeSummaryDto[]> {
    const stageCode = await this.resolveStage(userId, requestedStage);
    const allNodes = await this.repository.findAllPublishedNodesWithCounts(stageCode);
    return allNodes
      .filter((n) => n.parentId === null && isVisibleForStage(n.visibleStageCodes, stageCode))
      .map(toNodeSummary)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }

  async getNodeBySlug(
    slug: string,
    userId?: string,
    requestedStage?: string,
  ): Promise<CareerNodeDetailDto> {
    const stageCode = await this.resolveStage(userId, requestedStage);
    const allNodes = await this.repository.findAllPublishedNodesWithCounts(stageCode);
    const byId = new Map(allNodes.map((n) => [n.id, n]));
    const target = allNodes.find(
      (n) => n.slug === slug && isVisibleForStage(n.visibleStageCodes, stageCode),
    );
    if (!target) {
      throw new NotFoundError('Career option not found', 'CAREER_NODE_NOT_FOUND');
    }

    const breadcrumbs: CareerBreadcrumbDto[] = [];
    let current: CareerNodeWithCounts | undefined = target;
    while (current) {
      breadcrumbs.unshift({
        id: current.id,
        slug: current.slug,
        name: current.name,
        depth: current.depth,
      });
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }

    const children = allNodes
      .filter((n) => n.parentId === target.id && isVisibleForStage(n.visibleStageCodes, stageCode))
      .map(toNodeSummary)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

    return {
      ...toNodeSummary(target),
      breadcrumbs,
      children,
      branchGuides: extractBranchGuides(target.metadata),
    };
  }

  async getNodeDetails(
    slug: string,
    userId?: string,
    requestedStage?: string,
  ): Promise<CareerNodeRolesPayloadDto> {
    const stageCode = await this.resolveStage(userId, requestedStage);
    const node = await this.repository.findNodeBySlug(slug, stageCode);
    if (!node || !isVisibleForStage(node.visibleStageCodes, stageCode)) {
      throw new NotFoundError('Career option not found', 'CAREER_NODE_NOT_FOUND');
    }

    const roles = await this.repository.findRolesForNode(node.id);
    const groupMap = new Map<string, CareerRoleSummaryDto[]>();
    const examMap = new Map<string, CompetitiveExamDto>();

    for (const role of roles) {
      const label = role.groupLabel ?? 'Roles';
      const roleDto: CareerRoleSummaryDto = {
        id: role.id,
        slug: role.slug,
        title: role.title,
        shortCode: role.shortCode,
        sectorType: role.sectorType,
        serviceGroup: role.serviceGroup,
        minQualificationStageCode: role.minQualificationStageCode,
        summary: role.summary,
        typicalQualification: role.typicalQualification,
        researchDomain: role.researchDomain,
        engineeringBranches: role.engineeringBranches,
        recruitingOrg: role.recruitingOrg,
        groupLabel: role.groupLabel,
        exams: role.exams.map((ex) => {
          if (!examMap.has(ex.id)) {
            examMap.set(ex.id, toExamDto(ex));
          }
          return { id: ex.id, slug: ex.slug, name: ex.name, shortName: ex.shortName };
        }),
      };
      const existing = groupMap.get(label);
      if (existing) {
        existing.push(roleDto);
      } else {
        groupMap.set(label, [roleDto]);
      }
    }

    return {
      node: { id: node.id, slug: node.slug, name: node.name },
      groups: [...groupMap.entries()].map(([label, list]) => ({ label, roles: list })),
      exams: [...examMap.values()],
      totalRoles: roles.length,
    };
  }

  async getRoleBySlug(slug: string): Promise<CareerRoleDetailDto> {
    const role = await this.repository.findRoleBySlug(slug);
    if (!role) {
      throw new NotFoundError('Career role not found', 'CAREER_ROLE_NOT_FOUND');
    }
    return {
      id: role.id,
      slug: role.slug,
      title: role.title,
      shortCode: role.shortCode,
      sectorType: role.sectorType,
      serviceGroup: role.serviceGroup,
      minQualificationStageCode: role.minQualificationStageCode,
      summary: role.summary,
      typicalQualification: role.typicalQualification,
      researchDomain: role.researchDomain,
      engineeringBranches: role.engineeringBranches,
      recruitingOrg: role.recruitingOrg,
      exams: role.exams.map(toExamDto),
      relatedNodes: role.relatedNodes,
    };
  }

  async listExams(filter: { q?: string; minEntryStage?: string }): Promise<CompetitiveExamDto[]> {
    const exams = await this.repository.findExams(filter);
    return exams.map(toExamDto);
  }
}

export const careersService = new CareersService();
