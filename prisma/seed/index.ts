import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import {
  type BillingInterval,
  type BoardCategory,
  type CareerNodeType,
  type CareerSectorType,
  type ContentStatus,
  type GenderType,
  type InstitutionEducationLevel,
  type InstitutionType,
  type MembershipTier,
  PrismaClient,
  type ProgramNodeType,
  type RegionType,
  type StreamDataStatus,
} from '../../src/generated/prisma/client.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');

interface SeedStage {
  code: string;
  label: string;
  classLevel: number | null;
  sortOrder: number;
  isActive: boolean;
}

interface SeedBoard {
  code: string;
  name: string;
  shortName: string;
  category: BoardCategory;
  sortOrder: number;
  isActive: boolean;
}

interface SeedDistrict {
  slug: string;
  name: string;
  aliases: string[];
  isActive: boolean;
}

interface SeedRegion {
  code: string;
  slug: string;
  name: string;
  regionType: RegionType;
  aliases: string[];
  sortOrder: number;
  isActive: boolean;
  districts: SeedDistrict[];
}

interface SeedProgram {
  slug: string;
  parentSlug: string | null;
  name: string;
  nodeType: ProgramNodeType;
  entryStageCodes: string[];
  durationLabel: string | null;
  durationMinMonths: number | null;
  durationMaxMonths: number | null;
  description?: string | null;
  contentStatus: ContentStatus;
  sortOrder: number;
  isActive: boolean;
  metadata: Record<string, unknown>;
}

interface SeedCareerNode {
  slug: string;
  parentSlug: string | null;
  name: string;
  depth: number;
  nodeType: CareerNodeType;
  visibleStageCodes: string[];
  description?: string | null;
  contentStatus: ContentStatus;
  sortOrder: number;
  isActive: boolean;
  metadata: Record<string, unknown>;
}

interface SeedCareerRole {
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
  contentStatus: ContentStatus;
  isActive: boolean;
  metadata: Record<string, unknown>;
}

interface SeedCareerNodeRole {
  careerNodeSlug: string;
  careerRoleSlug: string;
  groupLabel: string | null;
  sortOrder: number;
}

interface SeedExam {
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
  contentStatus: ContentStatus;
  sortOrder: number;
  isActive: boolean;
  metadata: Record<string, unknown>;
}

interface SeedRoleExam {
  careerRoleSlug: string;
  examSlug: string;
  notes: string | null;
}

interface SeedCareersPayload {
  nodes: SeedCareerNode[];
  roles: SeedCareerRole[];
  nodeRoles: SeedCareerNodeRole[];
  exams: SeedExam[];
  roleExams: SeedRoleExam[];
}

interface SeedPillar {
  code: string;
  title: string;
  subtitle: string;
  visibleStageCodes: string[];
  isPaid: boolean;
  minPlanTier: MembershipTier | null;
  sortOrder: number;
  isActive: boolean;
  metadata: Record<string, unknown>;
}

interface SeedPlanFeature {
  featureKey: string;
  label: string;
  isIncluded: boolean;
  limitValue: number | null;
  sortOrder: number;
}

interface SeedPlan {
  tier: MembershipTier;
  name: string;
  tagline: string;
  priceInrPaise: number;
  currency: string;
  billingInterval: BillingInterval;
  applicableStageCodes: string[];
  unlocksPersonalRoadmap: boolean;
  isRecommended: boolean;
  sortOrder: number;
  isActive: boolean;
  metadata: Record<string, unknown>;
  features: SeedPlanFeature[];
}

interface SeedInstitution {
  boardCode: string;
  institutionType: InstitutionType;
  externalId: string;
  schoolCode: string | null;
  name: string;
  educationLevel: InstitutionEducationLevel;
  genderType: GenderType;
  streamDataStatus: StreamDataStatus;
  regionSlug: string;
  districtSlug: string | null;
  rawStateName: string | null;
  rawDistrictName: string | null;
  address: string | null;
  principalName: string | null;
  websiteUrl: string | null;
  sourceUrl: string | null;
  metadata: Record<string, unknown>;
}

async function readJson<T>(filename: string): Promise<{ raw: string; data: T }> {
  const fullPath = path.join(DATA_DIR, filename);
  const raw = await fs.readFile(fullPath, 'utf-8');
  return { raw, data: JSON.parse(raw) as T };
}

function resolveSsl(connectionString: string): pg.PoolConfig['ssl'] {
  if (connectionString.includes('sslmode=disable')) return false;
  if (
    connectionString.includes('sslmode=require') ||
    connectionString.includes('sslmode=verify-full') ||
    connectionString.includes('supabase.com') ||
    connectionString.includes('supabase.co')
  ) {
    return { rejectUnauthorized: connectionString.includes('sslmode=verify-full') };
  }
  return undefined;
}

async function bulkUpsertInstitutions(
  pool: pg.Pool,
  prisma: PrismaClient,
  sourceName: string,
  institutions: SeedInstitution[],
  sourceHash: string,
  boardIdByCode: Map<string, string>,
  regionIdBySlug: Map<string, string>,
  districtIdByKey: Map<string, string>,
  force: boolean,
): Promise<void> {
  if (!force) {
    const existingBatch = await prisma.dataImportBatch.findFirst({
      where: {
        sourceName,
        sourceHash,
        status: 'COMPLETED',
        totalRows: institutions.length,
      },
      orderBy: { completedAt: 'desc' },
    });
    if (existingBatch) {
      console.warn(
        `Skipping unchanged ${sourceName} (${institutions.length} rows already COMPLETED, hash ${sourceHash.slice(0, 12)})`,
      );
      return;
    }
  }

  const batch = await prisma.dataImportBatch.create({
    data: {
      sourceName,
      sourceHash,
      entityType: 'INSTITUTION',
      status: 'RUNNING',
      totalRows: institutions.length,
    },
  });

  const warnings: Array<{ externalId: string; issue: string }> = [];
  const CHUNK_SIZE = 1000;
  let processed = 0;
  let skipped = 0;

  try {
    for (let i = 0; i < institutions.length; i += CHUNK_SIZE) {
      const chunk = institutions.slice(i, i + CHUNK_SIZE);
      const values: unknown[] = [];
      const rowPlaceholders: string[] = [];

      for (const rec of chunk) {
        const boardId = boardIdByCode.get(rec.boardCode);
        const regionId = regionIdBySlug.get(rec.regionSlug);
        if (!boardId || !regionId) {
          skipped += 1;
          warnings.push({
            externalId: rec.externalId,
            issue: `missing_board_or_region:${rec.boardCode}:${rec.regionSlug}`,
          });
          continue;
        }
        const districtId = rec.districtSlug
          ? (districtIdByKey.get(`${rec.regionSlug}::${rec.districtSlug}`) ?? null)
          : null;
        if (rec.rawDistrictName && !districtId) {
          warnings.push({
            externalId: rec.externalId,
            issue: `unmatched_district:${rec.regionSlug}:${rec.rawDistrictName}`,
          });
        }

        const base = values.length;
        values.push(
          crypto.randomUUID(),
          rec.institutionType,
          boardId,
          rec.externalId,
          rec.schoolCode,
          rec.name,
          rec.educationLevel,
          rec.genderType,
          regionId,
          districtId,
          rec.rawStateName,
          rec.rawDistrictName,
          rec.address,
          rec.principalName,
          rec.websiteUrl,
          rec.sourceUrl,
          rec.streamDataStatus,
          batch.id,
          true,
          JSON.stringify(rec.metadata ?? {}),
        );

        rowPlaceholders.push(
          `($${base + 1}::uuid, $${base + 2}::"careersync"."institution_type", $${base + 3}::uuid, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}::"careersync"."institution_education_level", $${base + 8}::"careersync"."gender_type", $${base + 9}::uuid, $${base + 10}::uuid, $${base + 11}, $${base + 12}, $${base + 13}, $${base + 14}, $${base + 15}, $${base + 16}, $${base + 17}::"careersync"."stream_data_status", $${base + 18}::uuid, $${base + 19}::boolean, $${base + 20}::jsonb, NOW(), NOW())`,
        );
      }

      if (rowPlaceholders.length > 0) {
        const sql = `
          INSERT INTO "careersync"."institutions" (
            "id", "institution_type", "board_id", "external_id", "school_code",
            "name", "education_level", "gender_type", "region_id", "district_id",
            "raw_state_name", "raw_district_name", "address", "principal_name",
            "website_url", "source_url", "stream_data_status", "import_batch_id",
            "is_active", "metadata", "created_at", "updated_at"
          )
          VALUES ${rowPlaceholders.join(',\n')}
          ON CONFLICT ("board_id", "external_id") DO UPDATE SET
            "institution_type" = EXCLUDED."institution_type",
            "school_code" = EXCLUDED."school_code",
            "name" = EXCLUDED."name",
            "education_level" = EXCLUDED."education_level",
            "gender_type" = EXCLUDED."gender_type",
            "region_id" = EXCLUDED."region_id",
            "district_id" = EXCLUDED."district_id",
            "raw_state_name" = EXCLUDED."raw_state_name",
            "raw_district_name" = EXCLUDED."raw_district_name",
            "address" = EXCLUDED."address",
            "principal_name" = EXCLUDED."principal_name",
            "website_url" = EXCLUDED."website_url",
            "source_url" = EXCLUDED."source_url",
            "stream_data_status" = EXCLUDED."stream_data_status",
            "import_batch_id" = EXCLUDED."import_batch_id",
            "is_active" = EXCLUDED."is_active",
            "metadata" = EXCLUDED."metadata",
            "updated_at" = NOW();
        `;
        await pool.query(sql, values);
        processed += rowPlaceholders.length;
        if (institutions.length >= 10000 && processed % 10000 < CHUNK_SIZE) {
          console.warn(`  ... ${sourceName}: ${processed}/${institutions.length} rows`);
        }
      }
    }

    await prisma.dataImportBatch.update({
      where: { id: batch.id },
      data: {
        status: 'COMPLETED',
        insertedRows: processed,
        skippedRows: skipped,
        warnings: warnings.slice(0, 200),
        completedAt: new Date(),
      },
    });
    console.warn(
      `Seeded ${processed} institutions from ${sourceName} (skipped: ${skipped}, warnings logged: ${warnings.length})`,
    );
  } catch (error) {
    await prisma.dataImportBatch.update({
      where: { id: batch.id },
      data: {
        status: 'FAILED',
        skippedRows: skipped,
        warnings: [{ externalId: 'batch', issue: String(error) }],
        completedAt: new Date(),
      },
    });
    throw error;
  }
}

async function runSeed(): Promise<void> {
  const connectionString = (process.env.DIRECT_URL || process.env.DATABASE_URL || '').trim();
  if (!connectionString) {
    throw new Error('DIRECT_URL or DATABASE_URL must be set to run seed.');
  }

  const ssl = resolveSsl(connectionString);
  const pool = new pg.Pool({
    connectionString,
    ...(ssl !== undefined ? { ssl } : {}),
    max: 5,
    connectionTimeoutMillis: 15_000,
  });
  const adapter = new PrismaPg(pool, { disposeExternalPool: true });
  const prisma = new PrismaClient({ adapter });

  try {
    console.warn('Starting idempotent CareerSync catalog seed...');

    // 1. Education Stages
    const { data: stages } = await readJson<SeedStage[]>('education_stages.json');
    for (const s of stages) {
      await prisma.educationStage.upsert({
        where: { code: s.code },
        update: {
          label: s.label,
          classLevel: s.classLevel,
          sortOrder: s.sortOrder,
          isActive: s.isActive,
        },
        create: s,
      });
    }
    console.warn(`Seeded ${stages.length} education stages`);

    // 2. Boards
    const { data: boards } = await readJson<SeedBoard[]>('boards.json');
    const boardIdByCode = new Map<string, string>();
    for (const b of boards) {
      const saved = await prisma.board.upsert({
        where: { code: b.code },
        update: {
          name: b.name,
          shortName: b.shortName,
          category: b.category,
          sortOrder: b.sortOrder,
          isActive: b.isActive,
        },
        create: b,
      });
      boardIdByCode.set(saved.code, saved.id);
    }
    console.warn(`Seeded ${boards.length} boards`);

    // 3. Regions & Districts (chunked createMany for districts)
    const { data: regions } = await readJson<SeedRegion[]>('regions.json');
    const regionIdBySlug = new Map<string, string>();
    const districtIdByKey = new Map<string, string>();
    let totalDistricts = 0;

    for (const r of regions) {
      const savedRegion = await prisma.region.upsert({
        where: { slug: r.slug },
        update: {
          code: r.code,
          name: r.name,
          regionType: r.regionType,
          aliases: r.aliases,
          sortOrder: r.sortOrder,
          isActive: r.isActive,
        },
        create: {
          code: r.code,
          slug: r.slug,
          name: r.name,
          regionType: r.regionType,
          aliases: r.aliases,
          sortOrder: r.sortOrder,
          isActive: r.isActive,
        },
      });
      regionIdBySlug.set(savedRegion.slug, savedRegion.id);

      if (r.districts.length > 0) {
        await prisma.district.createMany({
          data: r.districts.map((d) => ({
            regionId: savedRegion.id,
            slug: d.slug,
            name: d.name,
            aliases: d.aliases,
            isActive: d.isActive,
          })),
          skipDuplicates: true,
        });
        // Keep aliases fresh in case extractor updates them
        const existingDistricts = await prisma.district.findMany({
          where: { regionId: savedRegion.id },
          select: { id: true, slug: true, aliases: true },
        });
        const existingBySlug = new Map(existingDistricts.map((ed) => [ed.slug, ed]));
        for (const d of r.districts) {
          const ex = existingBySlug.get(d.slug);
          if (ex) {
            districtIdByKey.set(`${r.slug}::${d.slug}`, ex.id);
            const sortedNew = [...d.aliases].sort().join('|');
            const sortedOld = [...ex.aliases].sort().join('|');
            if (sortedNew !== sortedOld) {
              await prisma.district.update({
                where: { id: ex.id },
                data: { name: d.name, aliases: d.aliases, isActive: d.isActive },
              });
            }
          }
        }
        totalDistricts += r.districts.length;
      }
    }
    console.warn(`Seeded ${regions.length} regions and ${totalDistricts} districts`);

    // 4. Education Programs (parents first, then children)
    const { data: programs } = await readJson<SeedProgram[]>('education_programs.json');
    const programIdBySlug = new Map<string, string>();
    const roots = programs.filter((p) => !p.parentSlug);
    const children = programs.filter((p) => p.parentSlug);

    for (const p of roots) {
      const saved = await prisma.educationProgram.upsert({
        where: { slug: p.slug },
        update: {
          parentId: null,
          name: p.name,
          nodeType: p.nodeType,
          entryStageCodes: p.entryStageCodes,
          durationLabel: p.durationLabel,
          durationMinMonths: p.durationMinMonths,
          durationMaxMonths: p.durationMaxMonths,
          description: p.description ?? null,
          contentStatus: p.contentStatus,
          sortOrder: p.sortOrder,
          isActive: p.isActive,
          metadata: p.metadata as object,
        },
        create: {
          slug: p.slug,
          parentId: null,
          name: p.name,
          nodeType: p.nodeType,
          entryStageCodes: p.entryStageCodes,
          durationLabel: p.durationLabel,
          durationMinMonths: p.durationMinMonths,
          durationMaxMonths: p.durationMaxMonths,
          description: p.description ?? null,
          contentStatus: p.contentStatus,
          sortOrder: p.sortOrder,
          isActive: p.isActive,
          metadata: p.metadata as object,
        },
      });
      programIdBySlug.set(saved.slug, saved.id);
    }

    for (const p of children) {
      const parentId = p.parentSlug ? (programIdBySlug.get(p.parentSlug) ?? null) : null;
      const saved = await prisma.educationProgram.upsert({
        where: { slug: p.slug },
        update: {
          parentId,
          name: p.name,
          nodeType: p.nodeType,
          entryStageCodes: p.entryStageCodes,
          durationLabel: p.durationLabel,
          durationMinMonths: p.durationMinMonths,
          durationMaxMonths: p.durationMaxMonths,
          description: p.description ?? null,
          contentStatus: p.contentStatus,
          sortOrder: p.sortOrder,
          isActive: p.isActive,
          metadata: p.metadata as object,
        },
        create: {
          slug: p.slug,
          parentId,
          name: p.name,
          nodeType: p.nodeType,
          entryStageCodes: p.entryStageCodes,
          durationLabel: p.durationLabel,
          durationMinMonths: p.durationMinMonths,
          durationMaxMonths: p.durationMaxMonths,
          description: p.description ?? null,
          contentStatus: p.contentStatus,
          sortOrder: p.sortOrder,
          isActive: p.isActive,
          metadata: p.metadata as object,
        },
      });
      programIdBySlug.set(saved.slug, saved.id);
    }
    console.warn(`Seeded ${programs.length} education programs`);

    // 5. Careers (tree ordered by depth, deduplicated roles, exams & join tables)
    const { data: careers } = await readJson<SeedCareersPayload>('careers.json');
    const careerNodeIdBySlug = new Map<string, string>();
    const sortedNodes = [...careers.nodes].sort((a, b) => a.depth - b.depth || a.sortOrder - b.sortOrder);
    for (const n of sortedNodes) {
      const parentId = n.parentSlug ? (careerNodeIdBySlug.get(n.parentSlug) ?? null) : null;
      const saved = await prisma.careerNode.upsert({
        where: { slug: n.slug },
        update: {
          parentId,
          name: n.name,
          depth: n.depth,
          nodeType: n.nodeType,
          visibleStageCodes: n.visibleStageCodes,
          description: n.description ?? null,
          contentStatus: n.contentStatus,
          sortOrder: n.sortOrder,
          isActive: n.isActive,
          metadata: n.metadata as object,
        },
        create: {
          slug: n.slug,
          parentId,
          name: n.name,
          depth: n.depth,
          nodeType: n.nodeType,
          visibleStageCodes: n.visibleStageCodes,
          description: n.description ?? null,
          contentStatus: n.contentStatus,
          sortOrder: n.sortOrder,
          isActive: n.isActive,
          metadata: n.metadata as object,
        },
      });
      careerNodeIdBySlug.set(saved.slug, saved.id);
    }

    const careerRoleIdBySlug = new Map<string, string>();
    for (const role of careers.roles) {
      const saved = await prisma.careerRole.upsert({
        where: { slug: role.slug },
        update: {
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
          contentStatus: role.contentStatus,
          isActive: role.isActive,
          metadata: role.metadata as object,
        },
        create: {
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
          contentStatus: role.contentStatus,
          isActive: role.isActive,
          metadata: role.metadata as object,
        },
      });
      careerRoleIdBySlug.set(saved.slug, saved.id);
    }

    const examIdBySlug = new Map<string, string>();
    for (const ex of careers.exams) {
      const saved = await prisma.competitiveExam.upsert({
        where: { slug: ex.slug },
        update: {
          name: ex.name,
          shortName: ex.shortName,
          conductingBody: ex.conductingBody,
          minEntryStageCode: ex.minEntryStageCode,
          postsSummary: ex.postsSummary,
          indicativeBasicPayInr: ex.indicativeBasicPayInr,
          payDisplayText: ex.payDisplayText,
          eligibleBranches: ex.eligibleBranches,
          eligibilitySummary: ex.eligibilitySummary,
          contentStatus: ex.contentStatus,
          sortOrder: ex.sortOrder,
          isActive: ex.isActive,
          metadata: ex.metadata as object,
        },
        create: {
          slug: ex.slug,
          name: ex.name,
          shortName: ex.shortName,
          conductingBody: ex.conductingBody,
          minEntryStageCode: ex.minEntryStageCode,
          postsSummary: ex.postsSummary,
          indicativeBasicPayInr: ex.indicativeBasicPayInr,
          payDisplayText: ex.payDisplayText,
          eligibleBranches: ex.eligibleBranches,
          eligibilitySummary: ex.eligibilitySummary,
          contentStatus: ex.contentStatus,
          sortOrder: ex.sortOrder,
          isActive: ex.isActive,
          metadata: ex.metadata as object,
        },
      });
      examIdBySlug.set(saved.slug, saved.id);
    }

    await prisma.careerNodeRole.createMany({
      data: careers.nodeRoles
        .map((nr) => {
          const careerNodeId = careerNodeIdBySlug.get(nr.careerNodeSlug);
          const careerRoleId = careerRoleIdBySlug.get(nr.careerRoleSlug);
          if (!careerNodeId || !careerRoleId) return null;
          return {
            careerNodeId,
            careerRoleId,
            groupLabel: nr.groupLabel,
            sortOrder: nr.sortOrder,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
      skipDuplicates: true,
    });

    await prisma.careerRoleExam.createMany({
      data: careers.roleExams
        .map((re) => {
          const careerRoleId = careerRoleIdBySlug.get(re.careerRoleSlug);
          const examId = examIdBySlug.get(re.examSlug);
          if (!careerRoleId || !examId) return null;
          return {
            careerRoleId,
            examId,
            notes: re.notes,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
      skipDuplicates: true,
    });

    console.warn(
      `Seeded ${careers.nodes.length} career nodes, ${careers.roles.length} roles, ${careers.exams.length} exams`,
    );

    // 6. Exploration Pillars
    const { data: pillars } = await readJson<SeedPillar[]>('exploration_pillars.json');
    for (const pillar of pillars) {
      await prisma.explorationPillar.upsert({
        where: { code: pillar.code },
        update: {
          title: pillar.title,
          subtitle: pillar.subtitle,
          visibleStageCodes: pillar.visibleStageCodes,
          isPaid: pillar.isPaid,
          minPlanTier: pillar.minPlanTier,
          sortOrder: pillar.sortOrder,
          isActive: pillar.isActive,
          metadata: pillar.metadata as object,
        },
        create: {
          code: pillar.code,
          title: pillar.title,
          subtitle: pillar.subtitle,
          visibleStageCodes: pillar.visibleStageCodes,
          isPaid: pillar.isPaid,
          minPlanTier: pillar.minPlanTier,
          sortOrder: pillar.sortOrder,
          isActive: pillar.isActive,
          metadata: pillar.metadata as object,
        },
      });
    }
    console.warn(`Seeded ${pillars.length} exploration pillars`);

    // 7. Membership Plans & Features
    const { data: plans } = await readJson<SeedPlan[]>('membership_plans.json');
    for (const plan of plans) {
      const savedPlan = await prisma.membershipPlan.upsert({
        where: { tier: plan.tier },
        update: {
          name: plan.name,
          tagline: plan.tagline,
          priceInrPaise: plan.priceInrPaise,
          currency: plan.currency,
          billingInterval: plan.billingInterval,
          applicableStageCodes: plan.applicableStageCodes,
          unlocksPersonalRoadmap: plan.unlocksPersonalRoadmap,
          isRecommended: plan.isRecommended,
          sortOrder: plan.sortOrder,
          isActive: plan.isActive,
          metadata: plan.metadata as object,
        },
        create: {
          tier: plan.tier,
          name: plan.name,
          tagline: plan.tagline,
          priceInrPaise: plan.priceInrPaise,
          currency: plan.currency,
          billingInterval: plan.billingInterval,
          applicableStageCodes: plan.applicableStageCodes,
          unlocksPersonalRoadmap: plan.unlocksPersonalRoadmap,
          isRecommended: plan.isRecommended,
          sortOrder: plan.sortOrder,
          isActive: plan.isActive,
          metadata: plan.metadata as object,
        },
      });

      for (const feat of plan.features) {
        await prisma.planFeature.upsert({
          where: {
            planId_featureKey: {
              planId: savedPlan.id,
              featureKey: feat.featureKey,
            },
          },
          update: {
            label: feat.label,
            isIncluded: feat.isIncluded,
            limitValue: feat.limitValue,
            sortOrder: feat.sortOrder,
          },
          create: {
            planId: savedPlan.id,
            featureKey: feat.featureKey,
            label: feat.label,
            isIncluded: feat.isIncluded,
            limitValue: feat.limitValue,
            sortOrder: feat.sortOrder,
          },
        });
      }
    }
    console.warn(`Seeded ${plans.length} membership plans`);

    // 8. Institutions (bulk chunked upsert; skips unchanged completed files unless --force)
    const force = process.argv.includes('--force');
    const institutionFiles = [
      'institutions_cbse.json',
      'institutions_icse_ka.json',
      'institutions_odisha_plus2.json',
      'institutions_ap_inter.json',
      'institutions_aishe_universities.json',
      'institutions_aishe_standalone.json',
      'institutions_aishe_rd.json',
      'institutions_aishe_colleges.json',
    ];
    for (const sourceName of institutionFiles) {
      const { raw: instRaw, data: institutions } = await readJson<SeedInstitution[]>(sourceName);
      const sourceHash = crypto.createHash('sha256').update(instRaw).digest('hex');
      await bulkUpsertInstitutions(
        pool,
        prisma,
        sourceName,
        institutions,
        sourceHash,
        boardIdByCode,
        regionIdBySlug,
        districtIdByKey,
        force,
      );
    }

    console.warn('CareerSync catalog seed completed successfully.');
  } finally {
    await prisma.$disconnect();
    if (!pool.ended) {
      await pool.end();
    }
  }
}

runSeed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
