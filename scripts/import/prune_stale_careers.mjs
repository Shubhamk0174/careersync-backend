/**
 * Safely removes stale career rows/links superseded by `cleanup_careers_audit.mjs`
 * after verifying no `careersync.student_bookmarks` rows reference them.
 *
 * Reads `prisma/seed/data/cleanup_report_careers.json`.
 * Run AFTER `npm run db:seed` so replacement rows (`upsc-cds`, `upsc-geo-scientist`,
 * corrected `forest-guard` link, etc.) are already present.
 *
 * Usage (from `d:/CarrerSync/backend`):
 *   node scripts/import/prune_stale_careers.mjs
 */

import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { PrismaClient } from '../../src/generated/prisma/client.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPORT_PATH = path.resolve(__dirname, '../../prisma/seed/data/cleanup_report_careers.json');

function resolveSsl(connectionString) {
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

async function main() {
  const report = JSON.parse(await fs.readFile(REPORT_PATH, 'utf8'));
  const {
    removedStaleExamSlugs = [],
    removedStaleRoleSlugs = [],
    removedStaleNodeRoles = [],
    removedStaleRoleExams = [],
  } = report.changes || {};

  const connectionString = (process.env.DIRECT_URL || process.env.DATABASE_URL || '').trim();
  if (!connectionString) {
    throw new Error('DIRECT_URL or DATABASE_URL must be set.');
  }

  const ssl = resolveSsl(connectionString);
  const pool = new pg.Pool({
    connectionString,
    ...(ssl !== undefined ? { ssl } : {}),
    max: 5,
    connectionTimeoutMillis: 30_000,
  });
  const adapter = new PrismaPg(pool, { disposeExternalPool: true });
  const prisma = new PrismaClient({ adapter });

  try {
    const staleExams = removedStaleExamSlugs.length
      ? await prisma.competitiveExam.findMany({
          where: { slug: { in: removedStaleExamSlugs } },
          select: { id: true, slug: true },
        })
      : [];
    const staleRoles = removedStaleRoleSlugs.length
      ? await prisma.careerRole.findMany({
          where: { slug: { in: removedStaleRoleSlugs } },
          select: { id: true, slug: true },
        })
      : [];

    const staleExamIds = staleExams.map((e) => e.id);
    const staleRoleIds = staleRoles.map((r) => r.id);

    // Safety guard: refuse deletion if any student bookmark references these IDs
    // unless explicit --remap-bookmarks migration is requested for split exams.
    const remapBookmarks = process.argv.includes('--remap-bookmarks');
    const EXAM_SPLIT_MAP = {
      'combined-defence-services-cds-and-nda-na': ['upsc-cds', 'nda'],
      'combined-geo-scientist-and-combined-medical-services-cms': ['upsc-cms', 'upsc-geo-scientist'],
    };

    const staleExamById = new Map(staleExams.map((e) => [e.id, e.slug]));
    const examBookmarks = staleExamIds.length
      ? await prisma.studentBookmark.findMany({
          where: { entityType: 'EXAM', entityId: { in: staleExamIds } },
          select: { id: true, userId: true, entityType: true, entityId: true, note: true },
        })
      : [];
    const roleBookmarks = staleRoleIds.length
      ? await prisma.studentBookmark.findMany({
          where: { entityType: 'CAREER_ROLE', entityId: { in: staleRoleIds } },
          select: { id: true, userId: true, entityType: true, entityId: true, note: true },
        })
      : [];

    if (!remapBookmarks && (examBookmarks.length > 0 || roleBookmarks.length > 0)) {
      console.error('ABORTED: Existing student bookmarks reference stale rows:', [
        ...examBookmarks.map((b) => ({ id: b.id, entityType: b.entityType, entityId: b.entityId })),
        ...roleBookmarks.map((b) => ({ id: b.id, entityType: b.entityType, entityId: b.entityId })),
      ]);
      process.exitCode = 1;
      return;
    }
    if (roleBookmarks.length > 0) {
      console.error('ABORTED: Role bookmarks exist and have no automatic remap:', roleBookmarks);
      process.exitCode = 1;
      return;
    }

    const replacementSlugs = [...new Set(Object.values(EXAM_SPLIT_MAP).flat())];
    const replacementExams = await prisma.competitiveExam.findMany({
      where: { slug: { in: replacementSlugs } },
      select: { id: true, slug: true, shortName: true, name: true },
    });
    const replacementBySlug = new Map(replacementExams.map((e) => [e.slug, e]));

    const nodeRolesToDelete = [];
    for (const pair of removedStaleNodeRoles) {
      const node = await prisma.careerNode.findUnique({ where: { slug: pair.careerNodeSlug }, select: { id: true } });
      const role = await prisma.careerRole.findUnique({ where: { slug: pair.careerRoleSlug }, select: { id: true } });
      if (node && role) {
        nodeRolesToDelete.push({ careerNodeId: node.id, careerRoleId: role.id });
      }
    }

    const roleExamsToDelete = [];
    for (const pair of removedStaleRoleExams) {
      const role = await prisma.careerRole.findUnique({ where: { slug: pair.careerRoleSlug }, select: { id: true } });
      const exam = await prisma.competitiveExam.findUnique({ where: { slug: pair.examSlug }, select: { id: true } });
      if (role && exam) {
        roleExamsToDelete.push({ careerRoleId: role.id, examId: exam.id });
      }
    }

    const result = await prisma.$transaction(
      async (tx) => {
        let remappedBookmarks = 0;
        if (remapBookmarks && examBookmarks.length > 0) {
          for (const bm of examBookmarks) {
            const oldSlug = staleExamById.get(bm.entityId);
            const targets = EXAM_SPLIT_MAP[oldSlug] || [];
            if (targets.length === 0) {
              throw new Error(`No bookmark remap targets defined for exam ${oldSlug}`);
            }
            for (const targetSlug of targets) {
              const target = replacementBySlug.get(targetSlug);
              if (!target) {
                throw new Error(`Replacement exam not found in DB: ${targetSlug}`);
              }
              await tx.studentBookmark.upsert({
                where: {
                  userId_entityType_entityId: {
                    userId: bm.userId,
                    entityType: 'EXAM',
                    entityId: target.id,
                  },
                },
                update: {},
                create: {
                  userId: bm.userId,
                  entityType: 'EXAM',
                  entityId: target.id,
                  note: target.shortName ?? target.name,
                },
              });
            }
            await tx.studentBookmark.delete({ where: { id: bm.id } });
            remappedBookmarks += 1;
          }
        }

        let deletedNodeRoles = 0;
        for (const pair of nodeRolesToDelete) {
          const res = await tx.careerNodeRole.deleteMany({ where: pair });
          deletedNodeRoles += res.count;
        }

        let deletedRoleExams = 0;
        for (const pair of roleExamsToDelete) {
          const res = await tx.careerRoleExam.deleteMany({ where: pair });
          deletedRoleExams += res.count;
        }

        const deletedExamsRes = staleExamIds.length
          ? await tx.competitiveExam.deleteMany({ where: { id: { in: staleExamIds } } })
          : { count: 0 };
        const deletedRolesRes = staleRoleIds.length
          ? await tx.careerRole.deleteMany({ where: { id: { in: staleRoleIds } } })
          : { count: 0 };

        return {
          remappedBookmarks,
          deletedNodeRoles,
          deletedRoleExams,
          deletedExams: deletedExamsRes.count,
          deletedRoles: deletedRolesRes.count,
        };
      },
      { timeout: 30_000 },
    );

    console.log(JSON.stringify({ status: 'OK', staleExamSlugsFound: staleExams.map((e) => e.slug), staleRoleSlugsFound: staleRoles.map((r) => r.slug), ...result }, null, 2));
  } finally {
    await prisma.$disconnect();
    if (!pool.ended) await pool.end();
  }
}

main().catch((err) => {
  console.error('Prune failed:', err);
  process.exit(1);
});
