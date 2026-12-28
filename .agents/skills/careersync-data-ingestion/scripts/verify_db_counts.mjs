import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../../..');
const dbModuleUrl = pathToFileURL(path.join(repoRoot, 'dist/config/database.js')).href;

const { getDb, disconnectDatabase } = await import(dbModuleUrl);
const db = getDb();

const boards = await db.board.findMany({ orderBy: { sortOrder: 'asc' } });
const bMap = Object.fromEntries(boards.map((b) => [b.id, b.code]));

const [
  totalInst,
  byBoard,
  byType,
  byLevel,
  seniorSchoolsOnly,
  regionsCount,
  districtsCount,
  stagesCount,
  programsTotal,
  programs10,
  programs12,
  nodesCount,
  rolesCount,
  examsCount,
  batches,
  dupInst,
  unmatchedByBoard,
] = await Promise.all([
  db.institution.count(),
  db.institution.groupBy({ by: ['boardId'], _count: { _all: true } }),
  db.institution.groupBy({ by: ['institutionType'], _count: { _all: true } }),
  db.institution.groupBy({ by: ['educationLevel'], _count: { _all: true } }),
  db.institution.count({
    where: { isActive: true, institutionType: 'SCHOOL', educationLevel: 'SENIOR_SECONDARY' },
  }),
  db.region.count(),
  db.district.count(),
  db.educationStage.count(),
  db.educationProgram.count(),
  db.educationProgram.count({ where: { entryStageCodes: { has: 'CLASS_10' } } }),
  db.educationProgram.count({ where: { entryStageCodes: { has: 'CLASS_12' } } }),
  db.careerNode.count(),
  db.careerRole.count(),
  db.competitiveExam.count(),
  db.dataImportBatch.findMany({ orderBy: { completedAt: 'desc' }, take: 10 }),
  db.$queryRaw`
    SELECT COUNT(*)::int AS dup_groups
    FROM (
      SELECT board_id, external_id
      FROM careersync.institutions
      GROUP BY board_id, external_id
      HAVING COUNT(*) > 1
    ) t
  `,
  db.$queryRaw`
    SELECT b.code AS board, COUNT(*)::int AS cnt
    FROM careersync.institutions i
    JOIN careersync.boards b ON b.id = i.board_id
    WHERE i.district_id IS NULL
    GROUP BY b.code
    ORDER BY cnt DESC
  `,
]);

console.log(
  JSON.stringify(
    {
      totalInstitutions: totalInst,
      byBoard: byBoard.map((x) => ({ board: bMap[x.boardId], count: x._count._all })),
      byInstitutionType: Object.fromEntries(byType.map((x) => [x.institutionType, x._count._all])),
      byEducationLevel: Object.fromEntries(byLevel.map((x) => [x.educationLevel, x._count._all])),
      seniorSecondarySchoolsForPlus2: seniorSchoolsOnly,
      duplicateInstitutionGroups: dupInst[0].dup_groups,
      unmatchedDistrictsByBoard: unmatchedByBoard,
      masterCounts: {
        regions: regionsCount,
        districts: districtsCount,
        stages: stagesCount,
        programs: { total: programsTotal, class10: programs10, class12: programs12 },
        careerNodes: nodesCount,
        careerRoles: rolesCount,
        exams: examsCount,
      },
      recentBatches: batches.map((b) => ({
        source: b.sourceName,
        status: b.status,
        total: b.totalRows,
        inserted: b.insertedRows,
        skipped: b.skippedRows,
        completedAt: b.completedAt,
      })),
    },
    null,
    2,
  ),
);

await disconnectDatabase();
