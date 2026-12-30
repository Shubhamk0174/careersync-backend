/**
 * Idempotent Merger: Imports reviewed Phases 1, 2, and 3 National Career CSVs
 * into `prisma/seed/data/careers.json` with full provenance metadata and
 * strict schema/VarChar/reference validation.
 *
 * Writes `prisma/seed/data/import_report_national_careers.json`.
 *
 * Usage (from `d:/CarrerSync/backend`):
 *   node scripts/import/merge_national_career_phases.mjs
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const DATA_DIR = path.join(ROOT, 'prisma/seed/data');
const CAREERS_PATH = path.join(DATA_DIR, 'careers.json');
const STAGES_PATH = path.join(DATA_DIR, 'education_stages.json');
const REPORT_PATH = path.join(DATA_DIR, 'import_report_national_careers.json');
const CSV_DIR = path.join(ROOT, 'docs/career_research');

const VALID_SECTORS = new Set([
  'GOVERNMENT',
  'PRIVATE',
  'RESEARCH',
  'CLINICAL',
  'DEFENCE',
  'ACADEMIC',
  'MIXED',
]);

function sha256(str) {
  return crypto.createHash('sha256').update(str, 'utf8').digest('hex');
}

function parseCsv(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQ = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQ) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQ = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' && clean[i + 1] === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const [headers, ...body] = rows.filter((r) => r.some((c) => c !== ''));
  return body.map((r) => Object.fromEntries(headers.map((h, idx) => [h, r[idx] ?? ''])));
}

const nullIfEmpty = (v) => {
  const s = String(v ?? '').trim();
  return s === '' ? null : s;
};

async function main() {
  const rawBefore = await fs.readFile(CAREERS_PATH, 'utf8');
  const hashBefore = sha256(rawBefore);
  const data = JSON.parse(rawBefore);
  const stages = JSON.parse(await fs.readFile(STAGES_PATH, 'utf8'));
  const validStageCodes = new Set(stages.map((s) => s.code));

  const roleFiles = [
    { file: 'phase1_national_career_roles.csv', phase: 'PHASE_1_NATIONAL' },
    { file: 'phase2_national_career_roles.csv', phase: 'PHASE_2_NATIONAL' },
    { file: 'phase3_national_career_roles.csv', phase: 'PHASE_3_NATIONAL' },
  ];
  const examFiles = [
    { file: 'phase1_national_competitive_exams.csv', phase: 'PHASE_1_NATIONAL' },
    { file: 'phase2_national_competitive_exams.csv', phase: 'PHASE_2_NATIONAL' },
    { file: 'phase3_national_competitive_exams.csv', phase: 'PHASE_3_NATIONAL' },
  ];

  const countsBefore = {
    nodes: data.nodes.length,
    roles: data.roles.length,
    nodeRoles: data.nodeRoles.length,
    exams: data.exams.length,
    roleExams: data.roleExams.length,
  };

  const examBySlug = new Map(data.exams.map((e) => [e.slug, e]));
  const roleBySlug = new Map(data.roles.map((r) => [r.slug, r]));
  const nodeRoleKeys = new Set(data.nodeRoles.map((x) => `${x.careerNodeSlug}::${x.careerRoleSlug}`));
  const roleExamKeys = new Set(data.roleExams.map((x) => `${x.careerRoleSlug}::${x.examSlug}`));
  const nodeSlugs = new Set(data.nodes.map((n) => n.slug));

  const nextExamSortOrder = Math.max(0, ...data.exams.map((e) => e.sortOrder || 0)) + 1;
  let examSortCursor = nextExamSortOrder;

  const sourceHashes = {};
  let examsAdded = 0;
  let examsUpdated = 0;
  let rolesAdded = 0;
  let rolesUpdated = 0;
  let nodeRolesAdded = 0;
  let roleExamsAdded = 0;

  // 1. Merge exams first
  for (const { file, phase } of examFiles) {
    const raw = await fs.readFile(path.join(CSV_DIR, file), 'utf8');
    sourceHashes[file] = sha256(raw);
    const rows = parseCsv(raw);

    for (const r of rows) {
      const slug = r.examSlug.trim();
      const payInt = nullIfEmpty(r.indicativeBasicPayInr);
      const branches = String(r.eligibleBranches || '')
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean);

      const examObj = {
        slug,
        name: r.name.trim(),
        shortName: nullIfEmpty(r.shortName),
        conductingBody: r.conductingBody.trim(),
        minEntryStageCode: nullIfEmpty(r.minEntryStageCode),
        postsSummary: nullIfEmpty(r.postsSummary),
        indicativeBasicPayInr: payInt !== null ? Number.parseInt(payInt, 10) : null,
        payDisplayText: nullIfEmpty(r.payDisplayText),
        eligibleBranches: branches,
        eligibilitySummary: nullIfEmpty(r.eligibilitySummary),
        contentStatus: 'PUBLISHED',
        sortOrder: examBySlug.has(slug) ? examBySlug.get(slug).sortOrder : examSortCursor++,
        isActive: true,
        metadata: {
          ...(examBySlug.get(slug)?.metadata || {}),
          source: phase,
          sourceFile: `docs/career_research/${file}`,
          officialWebsiteUrl: nullIfEmpty(r.officialWebsiteUrl),
          verificationSourceNote: nullIfEmpty(r.verificationSourceNote),
          verifiedAudit: nullIfEmpty(r.verificationDate),
          ...(nullIfEmpty(r.eligibleBranches) ? { eligibleStreamsSummary: r.eligibleBranches.trim() } : {}),
        },
      };

      if (examBySlug.has(slug)) {
        const idx = data.exams.findIndex((e) => e.slug === slug);
        data.exams[idx] = examObj;
        examBySlug.set(slug, examObj);
        examsUpdated += 1;
      } else {
        data.exams.push(examObj);
        examBySlug.set(slug, examObj);
        examsAdded += 1;
      }
    }
  }

  // 2. Merge roles + nodeRoles + roleExams
  const nextSortByNode = new Map();
  for (const nr of data.nodeRoles) {
    nextSortByNode.set(
      nr.careerNodeSlug,
      Math.max(nextSortByNode.get(nr.careerNodeSlug) || 0, nr.sortOrder || 0),
    );
  }

  for (const { file, phase } of roleFiles) {
    const raw = await fs.readFile(path.join(CSV_DIR, file), 'utf8');
    sourceHashes[file] = sha256(raw);
    const rows = parseCsv(raw);

    for (const r of rows) {
      const slug = r.roleSlug.trim();
      const roleObj = {
        slug,
        title: r.title.trim(),
        shortCode: nullIfEmpty(r.shortCode),
        sectorType: r.sectorType.trim(),
        serviceGroup: nullIfEmpty(r.serviceGroup),
        minQualificationStageCode: nullIfEmpty(r.minQualificationStageCode),
        summary: nullIfEmpty(r.summary),
        typicalQualification: nullIfEmpty(r.typicalQualification),
        researchDomain: roleBySlug.get(slug)?.researchDomain ?? null,
        engineeringBranches: roleBySlug.get(slug)?.engineeringBranches ?? [],
        recruitingOrg: nullIfEmpty(r.recruitingOrg),
        contentStatus: 'PUBLISHED',
        isActive: true,
        metadata: {
          ...(roleBySlug.get(slug)?.metadata || {}),
          source: phase,
          sourceFile: `docs/career_research/${file}`,
          officialWebsiteUrl: nullIfEmpty(r.officialWebsiteUrl),
          verificationSourceNote: nullIfEmpty(r.verificationSourceNote),
          verifiedAudit: nullIfEmpty(r.verificationDate),
          ...(nullIfEmpty(r.payInfoVerified) ? { payInfoVerified: r.payInfoVerified.trim() } : {}),
        },
      };

      if (roleBySlug.has(slug)) {
        const idx = data.roles.findIndex((x) => x.slug === slug);
        data.roles[idx] = roleObj;
        roleBySlug.set(slug, roleObj);
        rolesUpdated += 1;
      } else {
        data.roles.push(roleObj);
        roleBySlug.set(slug, roleObj);
        rolesAdded += 1;
      }

      // Link role -> node
      const nodeSlug = r.careerNodeSlug.trim();
      const nrKey = `${nodeSlug}::${slug}`;
      if (!nodeRoleKeys.has(nrKey)) {
        const nextSort = (nextSortByNode.get(nodeSlug) || 0) + 1;
        nextSortByNode.set(nodeSlug, nextSort);
        data.nodeRoles.push({
          careerNodeSlug: nodeSlug,
          careerRoleSlug: slug,
          groupLabel: nullIfEmpty(r.groupLabel),
          sortOrder: nextSort,
        });
        nodeRoleKeys.add(nrKey);
        nodeRolesAdded += 1;
      }

      // Link role -> exam (if present)
      const examSlug = nullIfEmpty(r.examSlug);
      if (examSlug) {
        const reKey = `${slug}::${examSlug}`;
        if (!roleExamKeys.has(reKey)) {
          data.roleExams.push({
            careerRoleSlug: slug,
            examSlug,
            notes: null,
          });
          roleExamKeys.add(reKey);
          roleExamsAdded += 1;
        }
      }
    }
  }

  // 3. Strict validation before writing
  const errors = [];
  if (new Set(data.nodes.map((n) => n.slug)).size !== data.nodes.length) errors.push('Duplicate node slugs');
  if (new Set(data.roles.map((r) => r.slug)).size !== data.roles.length) errors.push('Duplicate role slugs');
  if (new Set(data.exams.map((e) => e.slug)).size !== data.exams.length) errors.push('Duplicate exam slugs');

  for (const r of data.roles) {
    if (!VALID_SECTORS.has(r.sectorType)) errors.push(`Invalid sectorType: ${r.slug}`);
    if (r.minQualificationStageCode && !validStageCodes.has(r.minQualificationStageCode)) {
      errors.push(`Invalid role stage: ${r.slug} -> ${r.minQualificationStageCode}`);
    }
    if (r.slug.length > 200 || r.title.length > 250) errors.push(`Role VarChar overflow: ${r.slug}`);
    if (r.shortCode && r.shortCode.length > 40) errors.push(`Role shortCode overflow: ${r.slug}`);
    if (r.serviceGroup && r.serviceGroup.length > 100) errors.push(`Role serviceGroup overflow: ${r.slug}`);
    if (r.recruitingOrg && r.recruitingOrg.length > 250) errors.push(`Role recruitingOrg overflow: ${r.slug}`);
  }
  for (const e of data.exams) {
    if (e.minEntryStageCode && !validStageCodes.has(e.minEntryStageCode)) {
      errors.push(`Invalid exam stage: ${e.slug} -> ${e.minEntryStageCode}`);
    }
    if (e.slug.length > 180 || e.name.length > 220 || e.conductingBody.length > 180) {
      errors.push(`Exam VarChar overflow: ${e.slug}`);
    }
    if (e.shortName && e.shortName.length > 80) errors.push(`Exam shortName overflow: ${e.slug}`);
    if (e.payDisplayText && e.payDisplayText.length > 120) errors.push(`Exam payDisplayText overflow: ${e.slug}`);
    if (e.indicativeBasicPayInr !== null && !Number.isInteger(e.indicativeBasicPayInr)) {
      errors.push(`Exam non-integer pay: ${e.slug}`);
    }
  }
  for (const nr of data.nodeRoles) {
    if (!nodeSlugs.has(nr.careerNodeSlug) || !roleBySlug.has(nr.careerRoleSlug)) {
      errors.push(`Broken nodeRole: ${JSON.stringify(nr)}`);
    }
    if (nr.groupLabel && nr.groupLabel.length > 150) errors.push(`groupLabel overflow: ${nr.groupLabel}`);
  }
  for (const re of data.roleExams) {
    if (!roleBySlug.has(re.careerRoleSlug) || !examBySlug.has(re.examSlug)) {
      errors.push(`Broken roleExam: ${JSON.stringify(re)}`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`Merged careers.json validation failed:\n${errors.join('\n')}`);
  }

  // Compute remaining empty leaf nodes
  const byParent = new Map();
  for (const n of data.nodes) {
    const k = n.parentSlug || '__ROOT__';
    if (!byParent.has(k)) byParent.set(k, []);
    byParent.get(k).push(n);
  }
  const roleCount = new Map();
  for (const nr of data.nodeRoles) {
    roleCount.set(nr.careerNodeSlug, (roleCount.get(nr.careerNodeSlug) || 0) + 1);
  }
  const emptyLeafSlugs = data.nodes
    .filter(
      (n) =>
        !(byParent.get(n.slug) || []).length &&
        !(roleCount.get(n.slug) || 0) &&
        !((n.metadata && n.metadata.branchGuides) || []).length,
    )
    .map((n) => n.slug);

  const unlinkedExams = data.exams
    .filter((e) => !data.roleExams.some((re) => re.examSlug === e.slug))
    .map((e) => e.slug);

  const rawAfter = JSON.stringify(data, null, 2) + '\n';
  const report = {
    importDate: '2026-12-30',
    sourceHashes,
    careersHashBefore: hashBefore,
    careersHashAfter: sha256(rawAfter),
    countsBefore,
    countsAfter: {
      nodes: data.nodes.length,
      roles: data.roles.length,
      nodeRoles: data.nodeRoles.length,
      exams: data.exams.length,
      roleExams: data.roleExams.length,
    },
    delta: {
      examsAdded,
      examsUpdated,
      rolesAdded,
      rolesUpdated,
      nodeRolesAdded,
      roleExamsAdded,
    },
    validation: {
      errorsCount: 0,
      unlinkedExams,
      emptyLeafNodesRemaining: emptyLeafSlugs.length,
      emptyLeafSlugsRemaining: emptyLeafSlugs,
    },
  };

  await fs.writeFile(CAREERS_PATH, rawAfter, 'utf8');
  await fs.writeFile(REPORT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
