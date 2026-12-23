import { getDb, type DbClient } from '../../config/database.js';
import type {
  CareerNode,
  CareerNodeStageGuidance,
  CareerRole,
  CompetitiveExam,
  Prisma,
} from '../../generated/prisma/client.js';

export interface CareerNodeWithCounts extends CareerNode {
  childCount: number;
  roleCount: number;
  guidance: CareerNodeStageGuidance | null;
}

export interface CareerRoleWithExams extends CareerRole {
  groupLabel: string | null;
  sortOrder: number;
  exams: CompetitiveExam[];
}

export interface CareerRoleFull extends CareerRole {
  exams: CompetitiveExam[];
  relatedNodes: Array<{
    id: string;
    slug: string;
    name: string;
    groupLabel: string | null;
  }>;
}

export class CareersRepository {
  async findStudentClassLevel(userId: string, db: DbClient = getDb()): Promise<number | null> {
    const profile = await db.studentProfile.findUnique({
      where: { userId },
      select: { classLevel: true },
    });
    return profile?.classLevel ?? null;
  }

  async findAllPublishedNodesWithCounts(
    stageCode: string | null,
    db: DbClient = getDb(),
  ): Promise<CareerNodeWithCounts[]> {
    const rows = await db.careerNode.findMany({
      where: { isActive: true, contentStatus: 'PUBLISHED' },
      include: {
        _count: {
          select: {
            children: { where: { isActive: true, contentStatus: 'PUBLISHED' } },
            roleLinks: true,
          },
        },
        ...(stageCode
          ? {
              stageGuidance: {
                where: { stageCode },
              },
            }
          : {}),
      },
      orderBy: [{ depth: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
    });

    return rows.map((row) => {
      const guidanceRows =
        'stageGuidance' in row && Array.isArray(row.stageGuidance)
          ? (row.stageGuidance as CareerNodeStageGuidance[])
          : [];
      return {
        ...row,
        childCount: row._count.children,
        roleCount: row._count.roleLinks,
        guidance: guidanceRows[0] ?? null,
      };
    });
  }

  async findNodeBySlug(
    slug: string,
    stageCode: string | null,
    db: DbClient = getDb(),
  ): Promise<CareerNodeWithCounts | null> {
    const row = await db.careerNode.findFirst({
      where: { slug, isActive: true, contentStatus: 'PUBLISHED' },
      include: {
        _count: {
          select: {
            children: { where: { isActive: true, contentStatus: 'PUBLISHED' } },
            roleLinks: true,
          },
        },
        ...(stageCode
          ? {
              stageGuidance: {
                where: { stageCode },
              },
            }
          : {}),
      },
    });
    if (!row) return null;
    const guidanceRows =
      'stageGuidance' in row && Array.isArray(row.stageGuidance)
        ? (row.stageGuidance as CareerNodeStageGuidance[])
        : [];
    return {
      ...row,
      childCount: row._count.children,
      roleCount: row._count.roleLinks,
      guidance: guidanceRows[0] ?? null,
    };
  }

  async findRolesForNode(
    careerNodeId: string,
    db: DbClient = getDb(),
  ): Promise<CareerRoleWithExams[]> {
    const links = await db.careerNodeRole.findMany({
      where: {
        careerNodeId,
        careerRole: { isActive: true, contentStatus: 'PUBLISHED' },
      },
      include: {
        careerRole: {
          include: {
            examLinks: {
              where: { exam: { isActive: true, contentStatus: 'PUBLISHED' } },
              include: { exam: true },
            },
          },
        },
      },
      orderBy: [{ sortOrder: 'asc' }],
    });

    return links.map((link) => ({
      ...link.careerRole,
      groupLabel: link.groupLabel,
      sortOrder: link.sortOrder,
      exams: link.careerRole.examLinks.map((el) => el.exam),
    }));
  }

  async findRoleBySlug(slug: string, db: DbClient = getDb()): Promise<CareerRoleFull | null> {
    const role = await db.careerRole.findFirst({
      where: { slug, isActive: true, contentStatus: 'PUBLISHED' },
      include: {
        examLinks: {
          where: { exam: { isActive: true, contentStatus: 'PUBLISHED' } },
          include: { exam: true },
        },
        nodeLinks: {
          where: { careerNode: { isActive: true, contentStatus: 'PUBLISHED' } },
          include: {
            careerNode: { select: { id: true, slug: true, name: true } },
          },
        },
      },
    });
    if (!role) return null;

    return {
      ...role,
      exams: role.examLinks.map((el) => el.exam),
      relatedNodes: role.nodeLinks.map((nl) => ({
        id: nl.careerNode.id,
        slug: nl.careerNode.slug,
        name: nl.careerNode.name,
        groupLabel: nl.groupLabel,
      })),
    };
  }

  async findExams(
    filter: { q?: string; minEntryStage?: string },
    db: DbClient = getDb(),
  ): Promise<CompetitiveExam[]> {
    const where: Prisma.CompetitiveExamWhereInput = {
      isActive: true,
      contentStatus: 'PUBLISHED',
    };
    if (filter.minEntryStage) {
      where.minEntryStageCode = filter.minEntryStage.toUpperCase();
    }
    if (filter.q) {
      where.OR = [
        { name: { contains: filter.q, mode: 'insensitive' } },
        { shortName: { contains: filter.q, mode: 'insensitive' } },
        { conductingBody: { contains: filter.q, mode: 'insensitive' } },
        { postsSummary: { contains: filter.q, mode: 'insensitive' } },
      ];
    }
    return db.competitiveExam.findMany({
      where,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }
}

export const careersRepository = new CareersRepository();
