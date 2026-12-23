import { getDb, type DbClient } from '../../config/database.js';
import type {
  Board,
  EducationProgram,
  GenderType,
  Institution,
  InstitutionEducationLevel,
  Prisma,
} from '../../generated/prisma/client.js';

export interface InstitutionWithRelations extends Institution {
  board: { code: string; name: string; shortName: string };
  region: { id: string; name: string };
  district: { id: string; name: string } | null;
  programs?: Array<{
    isVerified: boolean;
    program: { id: string; slug: string; name: string };
  }>;
}

export interface InstitutionSearchCriteria {
  programId?: string;
  boardCode?: string;
  gender?: GenderType;
  regionId?: string;
  districtId?: string;
  level: InstitutionEducationLevel | 'ALL';
  q?: string;
  includeUnknownStream: boolean;
  includeUnknownGender: boolean;
  skip: number;
  take: number;
}

export interface BoardCountRow {
  board: Board;
  totalCount: number;
  seniorSecondaryCount: number;
}

export class HigherEdRepository {
  async findBoardsWithCounts(db: DbClient = getDb()): Promise<BoardCountRow[]> {
    const [boards, totals, seniorTotals] = await Promise.all([
      db.board.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } }),
      db.institution.groupBy({
        by: ['boardId'],
        where: { isActive: true },
        _count: { _all: true },
      }),
      db.institution.groupBy({
        by: ['boardId'],
        where: { isActive: true, educationLevel: 'SENIOR_SECONDARY' },
        _count: { _all: true },
      }),
    ]);

    const totalMap = new Map(totals.map((r) => [r.boardId, r._count._all]));
    const srMap = new Map(seniorTotals.map((r) => [r.boardId, r._count._all]));

    return boards.map((board) => ({
      board,
      totalCount: totalMap.get(board.id) ?? 0,
      seniorSecondaryCount: srMap.get(board.id) ?? 0,
    }));
  }

  async findProgramsByParent(
    parentId: string | null,
    db: DbClient = getDb(),
  ): Promise<Array<EducationProgram & { childCount: number; mappedInstitutionCount: number }>> {
    const rows = await db.educationProgram.findMany({
      where: {
        parentId,
        isActive: true,
        contentStatus: 'PUBLISHED',
      },
      include: {
        _count: {
          select: {
            children: {
              where: { isActive: true, contentStatus: 'PUBLISHED' },
            },
            institutions: true,
          },
        },
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });

    return rows.map((row) => ({
      ...row,
      childCount: row._count.children,
      mappedInstitutionCount: row._count.institutions,
    }));
  }

  async findProgramById(id: string, db: DbClient = getDb()): Promise<EducationProgram | null> {
    return db.educationProgram.findFirst({
      where: { id, isActive: true, contentStatus: 'PUBLISHED' },
    });
  }

  async countSeniorSecondarySchools(db: DbClient = getDb()): Promise<number> {
    return db.institution.count({
      where: {
        isActive: true,
        institutionType: 'SCHOOL',
        educationLevel: 'SENIOR_SECONDARY',
      },
    });
  }

  async findStudentClassLevel(userId: string, db: DbClient = getDb()): Promise<number | null> {
    const profile = await db.studentProfile.findUnique({
      where: { userId },
      select: { classLevel: true },
    });
    return profile?.classLevel ?? null;
  }

  async searchInstitutions(
    criteria: InstitutionSearchCriteria,
    db: DbClient = getDb(),
  ): Promise<{ items: InstitutionWithRelations[]; total: number }> {
    const where: Prisma.InstitutionWhereInput = {
      isActive: true,
    };

    if (criteria.level !== 'ALL') {
      where.educationLevel = criteria.level;
    }

    if (criteria.boardCode) {
      where.board = { code: criteria.boardCode.toUpperCase() };
    }

    if (criteria.regionId) {
      where.regionId = criteria.regionId;
    }

    if (criteria.districtId) {
      where.districtId = criteria.districtId;
    }

    if (criteria.gender) {
      where.genderType = criteria.includeUnknownGender
        ? { in: [criteria.gender, 'UNKNOWN'] }
        : criteria.gender;
    }

    if (criteria.programId) {
      if (criteria.includeUnknownStream) {
        where.OR = [
          { programs: { some: { programId: criteria.programId } } },
          { streamDataStatus: 'UNKNOWN' },
        ];
      } else {
        where.programs = { some: { programId: criteria.programId } };
      }
    }

    if (criteria.q) {
      const textMatch: Prisma.InstitutionWhereInput[] = [
        { name: { contains: criteria.q, mode: 'insensitive' } },
        { schoolCode: { contains: criteria.q, mode: 'insensitive' } },
        { externalId: { contains: criteria.q, mode: 'insensitive' } },
        { address: { contains: criteria.q, mode: 'insensitive' } },
      ];
      if (where.OR) {
        where.AND = [{ OR: where.OR }, { OR: textMatch }];
        delete where.OR;
      } else {
        where.OR = textMatch;
      }
    }

    const [items, total] = await Promise.all([
      db.institution.findMany({
        where,
        include: {
          board: { select: { code: true, name: true, shortName: true } },
          region: { select: { id: true, name: true } },
          district: { select: { id: true, name: true } },
        },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: criteria.skip,
        take: criteria.take,
      }),
      db.institution.count({ where }),
    ]);

    return { items, total };
  }

  async findInstitutionById(
    id: string,
    db: DbClient = getDb(),
  ): Promise<InstitutionWithRelations | null> {
    return db.institution.findFirst({
      where: { id, isActive: true },
      include: {
        board: { select: { code: true, name: true, shortName: true } },
        region: { select: { id: true, name: true } },
        district: { select: { id: true, name: true } },
        programs: {
          include: {
            program: { select: { id: true, slug: true, name: true } },
          },
        },
      },
    });
  }
}

export const higherEdRepository = new HigherEdRepository();
