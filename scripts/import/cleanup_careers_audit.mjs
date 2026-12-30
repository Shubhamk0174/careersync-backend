/**
 * Idempotent Audit & Cleanup Script for CareerSync `careers.json` (2026-12-30).
 *
 * Principles:
 * - Zero hallucinated, guessed, or unverified information.
 * - Variable / state-specific / organisation-specific fields are left `null`
 *   (or explicitly labelled as varying by notification).
 * - Fixes only factually verified errors, misclassifications, duplicate/combined
 *   records, and broken/missing exam-role links.
 * - Emits a full before/after audit report at `prisma/seed/data/cleanup_report_careers.json`.
 *
 * Usage (from `d:/CarrerSync/backend`):
 *   node scripts/import/cleanup_careers_audit.mjs
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../prisma/seed/data');
const CAREERS_PATH = path.join(DATA_DIR, 'careers.json');
const REPORT_PATH = path.join(DATA_DIR, 'cleanup_report_careers.json');
const AUDIT_DATE = '2026-12-30';

function sha256(str) {
  return crypto.createHash('sha256').update(str, 'utf8').digest('hex');
}

function uniqNodeRoles(list) {
  const seen = new Set();
  const out = [];
  for (const x of list) {
    const k = `${x.careerNodeSlug}::${x.careerRoleSlug}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(x);
    }
  }
  return out;
}

function uniqRoleExams(list) {
  const seen = new Set();
  const out = [];
  for (const x of list) {
    const k = `${x.careerRoleSlug}::${x.examSlug}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(x);
    }
  }
  return out;
}

async function main() {
  const rawBefore = await fs.readFile(CAREERS_PATH, 'utf8');
  const hashBefore = sha256(rawBefore);
  const data = JSON.parse(rawBefore);

  const report = {
    auditDate: AUDIT_DATE,
    policy: 'Verified facts only; unverified or variable fields kept null.',
    sourceHashBefore: hashBefore,
    countsBefore: {
      nodes: data.nodes.length,
      roles: data.roles.length,
      nodeRoles: data.nodeRoles.length,
      exams: data.exams.length,
      roleExams: data.roleExams.length,
    },
    changes: {
      reclassifiedNodeRoles: [],
      splitExams: [],
      removedDuplicateRoles: [],
      updatedExams: [],
      updatedRoles: [],
      addedRoleExamLinks: [],
      removedStaleExamSlugs: [],
      removedStaleRoleSlugs: [],
      removedStaleNodeRoles: [],
      removedStaleRoleExams: [],
    },
    officialSourcesUsed: [
      'UPSC (upsc.gov.in): CSE, IFoS, ESE, CDS, NDA/NA, CAPF (AC), CMS, Combined Geo-Scientist, IES/ISS',
      'SSC (ssc.gov.in): CGL, CHSL, JE, Stenographer',
      'RRB (rrb.indianrailways.gov.in): NTPC UG, JE, Group D (Level 1)',
      '7th CPC Pay Matrix (Central Govt Group A/B/C/Level 1 entry cells)',
      'BARC (barc.gov.in), DRDO RAC, ISRO ICRB official recruitment norms',
      'OPSC (opsc.gov.in) & Odisha Revised Scales of Pay (ORSP) Rules, 2017',
      'IBPS (ibps.in) & SBI (sbi.co.in/web/careers): Clerk / Office Assistant / Junior Associate',
      'Department of Posts (India Post GDS)',
      'Indian Army / Indian Air Force (Agnipath Vayu) / Indian Navy (Agniveer SSR) / Indian Coast Guard',
      'NTA (nta.ac.in / ugcnetonline.in): UGC NET (incl. 4-year UG PhD rule), CUET UG',
      'ICAI (CA Foundation), ICSI (CSEET), ICMAI (CMA Foundation)',
      'Consortium of NLUs (CLAT), NLU Delhi (AILET)',
      'IIM Indore (iimidr.ac.in), IIM Rohtak (iimrohtak.ac.in), NMIMS (npat.nmims.edu), Symbiosis (set-test.org)',
      'PSU Career Portals (NTPC, BHEL, POWERGRID, NPCIL) for GATE recruitment notes',
    ],
  };

  const examBySlug = new Map(data.exams.map((e) => [e.slug, e]));
  const roleBySlug = new Map(data.roles.map((r) => [r.slug, r]));

  const tagAudit = (obj, sourceNote) => {
    obj.metadata = { ...(obj.metadata || {}), verifiedAudit: AUDIT_DATE };
    if (sourceNote) {
      obj.metadata.verifiedSource = sourceNote;
    }
  };

  // =========================================================================
  // 1. Move Forest Guard out of Fire service -> Government Jobs
  // =========================================================================
  const wrongFgIdx = data.nodeRoles.findIndex(
    (nr) => nr.careerNodeSlug === 'government-jobs-fire-service' && nr.careerRoleSlug === 'forest-guard',
  );
  if (wrongFgIdx !== -1) {
    data.nodeRoles.splice(wrongFgIdx, 1);
    report.changes.removedStaleNodeRoles.push({
      careerNodeSlug: 'government-jobs-fire-service',
      careerRoleSlug: 'forest-guard',
      reason: 'Misclassified: Forest Guard is a State Forest Department role, not Fire Service.',
    });
    const hasCorrected = data.nodeRoles.some(
      (nr) => nr.careerNodeSlug === 'government-jobs' && nr.careerRoleSlug === 'forest-guard',
    );
    if (!hasCorrected) {
      data.nodeRoles.push({
        careerNodeSlug: 'government-jobs',
        careerRoleSlug: 'forest-guard',
        groupLabel: 'State Uniformed & Forest Services',
        sortOrder: 60,
      });
    }
    report.changes.reclassifiedNodeRoles.push({
      careerRoleSlug: 'forest-guard',
      from: 'government-jobs-fire-service',
      to: 'government-jobs',
      groupLabel: 'State Uniformed & Forest Services',
    });
  }

  // =========================================================================
  // 2. Split combined UPSC exams & roles that conflated distinct qualifications
  // =========================================================================
  // 2a. Combined Defence Services (CDS) & NDA/NA -> keep `nda` (CLASS_12) + add `upsc-cds` (UNDERGRADUATE)
  const oldCdsNdaExam = 'combined-defence-services-cds-and-nda-na';
  if (examBySlug.has(oldCdsNdaExam)) {
    data.exams = data.exams.filter((e) => e.slug !== oldCdsNdaExam);
    examBySlug.delete(oldCdsNdaExam);
    report.changes.removedStaleExamSlugs.push(oldCdsNdaExam);
    report.changes.splitExams.push({
      from: oldCdsNdaExam,
      into: ['nda', 'upsc-cds'],
      reason: 'NDA/NA requires Class 12; CDS requires Graduation. Combining them under CLASS_12 was inaccurate.',
    });
  }
  if (!examBySlug.has('upsc-cds')) {
    const cdsExam = {
      slug: 'upsc-cds',
      name: 'Combined Defence Services Examination (CDS)',
      shortName: 'UPSC CDS',
      conductingBody: 'UPSC',
      minEntryStageCode: 'UNDERGRADUATE',
      postsSummary: 'Officer entry into IMA, OTA, INA, and Air Force Academy (AFA).',
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibleBranches: [],
      eligibilitySummary:
        'IMA & OTA: Degree from a recognised university. INA: Engineering degree. AFA: Degree (with Physics & Mathematics at 10+2) or B.E./B.Tech. Final-year students may apply provisionally.',
      contentStatus: 'PUBLISHED',
      sortOrder: 13,
      isActive: true,
      metadata: { verifiedAudit: AUDIT_DATE, verifiedSource: 'UPSC CDS notification' },
    };
    data.exams.push(cdsExam);
    examBySlug.set(cdsExam.slug, cdsExam);
  }
  if (roleBySlug.has(oldCdsNdaExam)) {
    data.roles = data.roles.filter((r) => r.slug !== oldCdsNdaExam);
    roleBySlug.delete(oldCdsNdaExam);
    report.changes.removedStaleRoleSlugs.push(oldCdsNdaExam);
    data.nodeRoles = data.nodeRoles.filter((nr) => {
      if (nr.careerRoleSlug === oldCdsNdaExam) {
        report.changes.removedStaleNodeRoles.push({
          careerNodeSlug: nr.careerNodeSlug,
          careerRoleSlug: nr.careerRoleSlug,
          reason: 'Split into upsc-cds-officer (Graduation) and existing nda-defence-officer (Class 12).',
        });
        return false;
      }
      return true;
    });
    data.roleExams = data.roleExams.filter((re) => {
      if (re.careerRoleSlug === oldCdsNdaExam || re.examSlug === oldCdsNdaExam) {
        report.changes.removedStaleRoleExams.push(re);
        return false;
      }
      return true;
    });
  }
  if (!roleBySlug.has('upsc-cds-officer')) {
    const cdsRole = {
      slug: 'upsc-cds-officer',
      title: 'Commissioned Officer (CDS – Army / Navy / Air Force)',
      shortCode: 'CDS',
      sectorType: 'DEFENCE',
      serviceGroup: null,
      minQualificationStageCode: 'UNDERGRADUATE',
      summary: 'Officer entry into the Indian Military Academy, Officers Training Academy, Indian Naval Academy, and Air Force Academy via UPSC CDS.',
      typicalQualification: 'Bachelor’s degree (Engineering degree for INA; Physics & Maths at 10+2 or B.E./B.Tech for AFA).',
      researchDomain: null,
      engineeringBranches: [],
      recruitingOrg: 'UPSC / Indian Armed Forces',
      contentStatus: 'PUBLISHED',
      isActive: true,
      metadata: { verifiedAudit: AUDIT_DATE, verifiedSource: 'UPSC CDS notification' },
    };
    data.roles.push(cdsRole);
    roleBySlug.set(cdsRole.slug, cdsRole);
    data.nodeRoles.push({
      careerNodeSlug: 'administrative-service-central-government-through-upsc',
      careerRoleSlug: 'upsc-cds-officer',
      groupLabel: 'Other Major UPSC Exam Streams',
      sortOrder: 22,
    });
    data.nodeRoles.push({
      careerNodeSlug: 'military-service',
      careerRoleSlug: 'upsc-cds-officer',
      groupLabel: 'After Graduation Entry',
      sortOrder: 10,
    });
    data.roleExams.push({
      careerRoleSlug: 'upsc-cds-officer',
      examSlug: 'upsc-cds',
      notes: 'Twice-yearly officer entry exam',
    });
    report.changes.addedRoleExamLinks.push({ careerRoleSlug: 'upsc-cds-officer', examSlug: 'upsc-cds' });
  }
  // Ensure existing NDA officer also appears under UPSC exam streams cleanly
  if (roleBySlug.has('nda-defence-officer')) {
    data.nodeRoles.push({
      careerNodeSlug: 'administrative-service-central-government-through-upsc',
      careerRoleSlug: 'nda-defence-officer',
      groupLabel: 'Other Major UPSC Exam Streams',
      sortOrder: 23,
    });
  }

  // 2b. Combined Geo-Scientist & CMS -> keep `upsc-cms` (UNDERGRADUATE / MBBS) + add `upsc-geo-scientist` (POSTGRADUATE)
  const oldGeoCms = 'combined-geo-scientist-and-combined-medical-services-cms';
  if (examBySlug.has(oldGeoCms)) {
    data.exams = data.exams.filter((e) => e.slug !== oldGeoCms);
    examBySlug.delete(oldGeoCms);
    report.changes.removedStaleExamSlugs.push(oldGeoCms);
    report.changes.splitExams.push({
      from: oldGeoCms,
      into: ['upsc-cms', 'upsc-geo-scientist'],
      reason: 'Two separate UPSC examinations with completely different qualifications (MBBS vs M.Sc.).',
    });
  }
  if (!examBySlug.has('upsc-geo-scientist')) {
    const geoExam = {
      slug: 'upsc-geo-scientist',
      name: 'UPSC Combined Geo-Scientist Examination',
      shortName: 'UPSC Geo-Scientist',
      conductingBody: 'UPSC',
      minEntryStageCode: 'POSTGRADUATE',
      postsSummary: 'Geologist, Geophysicist, Chemist (Group A), and Junior Hydrogeologist / Scientist B posts in GSI and CGWB.',
      indicativeBasicPayInr: null,
      payDisplayText: 'Level 8 (₹47,600) / Level 10 (₹56,100)',
      eligibleBranches: [],
      eligibilitySummary:
        'Master’s degree in Geology, Applied Geology, Marine Geology, Hydrogeology, Physics/Geophysics, or Chemistry/Analytical Chemistry depending on the post.',
      contentStatus: 'PUBLISHED',
      sortOrder: 15,
      isActive: true,
      metadata: { verifiedAudit: AUDIT_DATE, verifiedSource: 'UPSC Combined Geo-Scientist notification' },
    };
    data.exams.push(geoExam);
    examBySlug.set(geoExam.slug, geoExam);
  }
  if (roleBySlug.has(oldGeoCms)) {
    data.roles = data.roles.filter((r) => r.slug !== oldGeoCms);
    roleBySlug.delete(oldGeoCms);
    report.changes.removedStaleRoleSlugs.push(oldGeoCms);
    data.nodeRoles = data.nodeRoles.filter((nr) => {
      if (nr.careerRoleSlug === oldGeoCms) {
        report.changes.removedStaleNodeRoles.push({
          careerNodeSlug: nr.careerNodeSlug,
          careerRoleSlug: nr.careerRoleSlug,
          reason: 'Split into upsc-geo-scientist-officer (M.Sc.) and existing medical-officer-upsc-combined-medical-services-cms (MBBS).',
        });
        return false;
      }
      return true;
    });
    data.roleExams = data.roleExams.filter((re) => {
      if (re.careerRoleSlug === oldGeoCms || re.examSlug === oldGeoCms) {
        report.changes.removedStaleRoleExams.push(re);
        return false;
      }
      return true;
    });
  }
  if (!roleBySlug.has('upsc-geo-scientist-officer')) {
    const geoRole = {
      slug: 'upsc-geo-scientist-officer',
      title: 'Geo-Scientist (Geologist / Geophysicist / Chemist / Hydrogeologist)',
      shortCode: 'CGSE',
      sectorType: 'GOVERNMENT',
      serviceGroup: 'Group A & Group B',
      minQualificationStageCode: 'POSTGRADUATE',
      summary: 'Scientific earth-science and groundwater roles in the Geological Survey of India (GSI) and Central Ground Water Board (CGWB).',
      typicalQualification: 'Master’s degree in Geology, Geophysics, Physics, Chemistry, or Hydrogeology (post-specific).',
      researchDomain: 'Earth Sciences & Hydrogeology',
      engineeringBranches: [],
      recruitingOrg: 'UPSC (GSI / CGWB)',
      contentStatus: 'PUBLISHED',
      isActive: true,
      metadata: { verifiedAudit: AUDIT_DATE, verifiedSource: 'UPSC Combined Geo-Scientist notification' },
    };
    data.roles.push(geoRole);
    roleBySlug.set(geoRole.slug, geoRole);
    data.nodeRoles.push({
      careerNodeSlug: 'administrative-service-central-government-through-upsc',
      careerRoleSlug: 'upsc-geo-scientist-officer',
      groupLabel: 'Other Major UPSC Exam Streams',
      sortOrder: 24,
    });
    data.roleExams.push({
      careerRoleSlug: 'upsc-geo-scientist-officer',
      examSlug: 'upsc-geo-scientist',
      notes: 'Annual UPSC scientific services examination',
    });
    report.changes.addedRoleExamLinks.push({
      careerRoleSlug: 'upsc-geo-scientist-officer',
      examSlug: 'upsc-geo-scientist',
    });
  }
  if (roleBySlug.has('medical-officer-upsc-combined-medical-services-cms')) {
    data.nodeRoles.push({
      careerNodeSlug: 'administrative-service-central-government-through-upsc',
      careerRoleSlug: 'medical-officer-upsc-combined-medical-services-cms',
      groupLabel: 'Other Major UPSC Exam Streams',
      sortOrder: 25,
    });
  }

  // =========================================================================
  // 3. Deduplicate ESE exam-named role (`engineering-services-examination-ese-ies`)
  //    Keep `indian-engineering-services-officer` and link it to both nodes
  // =========================================================================
  const dupEseRole = 'engineering-services-examination-ese-ies';
  if (roleBySlug.has(dupEseRole) && roleBySlug.has('indian-engineering-services-officer')) {
    data.roles = data.roles.filter((r) => r.slug !== dupEseRole);
    roleBySlug.delete(dupEseRole);
    report.changes.removedStaleRoleSlugs.push(dupEseRole);
    report.changes.removedDuplicateRoles.push({
      removed: dupEseRole,
      kept: 'indian-engineering-services-officer',
      reason: 'Duplicate role representing the same ESE/IES officer career path (previously titled with exam name).',
    });
    data.nodeRoles = data.nodeRoles.filter((nr) => {
      if (nr.careerRoleSlug === dupEseRole) {
        report.changes.removedStaleNodeRoles.push({
          careerNodeSlug: nr.careerNodeSlug,
          careerRoleSlug: dupEseRole,
          reason: 'Merged into indian-engineering-services-officer.',
        });
        return false;
      }
      return true;
    });
    data.roleExams = data.roleExams.filter((re) => {
      if (re.careerRoleSlug === dupEseRole) {
        report.changes.removedStaleRoleExams.push(re);
        return false;
      }
      return true;
    });
    data.nodeRoles.push({
      careerNodeSlug: 'administrative-service-central-government-through-upsc',
      careerRoleSlug: 'indian-engineering-services-officer',
      groupLabel: 'Other Major UPSC Exam Streams',
      sortOrder: 20,
    });
  }

  // =========================================================================
  // 4. Add missing exam <-> role links for previously unlinked exams
  // =========================================================================
  const addRoleExam = (careerRoleSlug, examSlug, notes = null) => {
    if (!roleBySlug.has(careerRoleSlug) || !examBySlug.has(examSlug)) return;
    const exists = data.roleExams.some(
      (re) => re.careerRoleSlug === careerRoleSlug && re.examSlug === examSlug,
    );
    if (!exists) {
      data.roleExams.push({ careerRoleSlug, examSlug, notes });
      report.changes.addedRoleExamLinks.push({ careerRoleSlug, examSlug, notes });
    }
  };

  addRoleExam('junior-engineer-je', 'ssc-je', 'Central Govt departments (Civil, Electrical, Mechanical)');
  addRoleExam('junior-engineer-je', 'rrb-je', 'Indian Railways technical departments');
  addRoleExam('assistant-engineer-ae', 'state-psc-ae', 'State engineering departments via respective State PSC');
  addRoleExam('executive-trainee', 'gate-based-psu-recruitment', 'NTPC recruits Engineering Executive Trainees via GATE');
  addRoleExam('engineer-trainee', 'gate-based-psu-recruitment', 'BHEL recruits Engineer Trainees via GATE or own CBT (varies by notification)');
  addRoleExam('graduate-engineer-trainee', 'gate-based-psu-recruitment', 'POWERGRID recruits Engineer Trainees via GATE');
  addRoleExam('engineering-executive-trainee', 'gate-based-psu-recruitment', 'NPCIL recruits Executive Trainees via GATE');

  // =========================================================================
  // 5. Verified updates to Competitive Exams (zero guessing!)
  // =========================================================================
  const examUpdates = {
    'upsc-cse': {
      minEntryStageCode: 'UNDERGRADUATE',
      indicativeBasicPayInr: 56100,
      payDisplayText: '₹56,100 (Level 10)',
      eligibilitySummary:
        'Bachelor’s degree in any discipline from a recognised university. Final-year students may apply provisionally (subject to cutoff rules in the notification).',
    },
    'upsc-ifos': {
      minEntryStageCode: 'UNDERGRADUATE',
      indicativeBasicPayInr: 56100,
      payDisplayText: '₹56,100 (Level 10)',
      eligibilitySummary:
        'Bachelor’s degree with at least one of Animal Husbandry & Veterinary Science, Botany, Chemistry, Geology, Mathematics, Physics, Statistics, Zoology, or a degree in Agriculture, Forestry, or Engineering.',
    },
    'upsc-ese': {
      minEntryStageCode: 'UNDERGRADUATE',
      indicativeBasicPayInr: 56100,
      payDisplayText: '₹56,100 (Level 10)',
      eligibleBranches: ['Civil', 'Mechanical', 'Electrical', 'Electronics & Telecommunication'],
      eligibilitySummary:
        'Degree in Engineering (Civil, Mechanical, Electrical, or Electronics & Telecommunication) from a recognised university/institution, or equivalent (e.g., Sections A & B of Institution of Engineers (India)).',
    },
    'ssc-je': {
      minEntryStageCode: 'DIPLOMA',
      indicativeBasicPayInr: 35400,
      payDisplayText: '₹35,400 (Level 6)',
      eligibleBranches: ['Civil', 'Electrical', 'Mechanical'],
      eligibilitySummary:
        'Diploma or Degree in Civil, Electrical, or Mechanical Engineering (plus Telecom where notified) from a recognised university/institution. Certain departments (e.g., BRO/MES) require work experience with a Diploma.',
    },
    'rrb-je': {
      minEntryStageCode: 'DIPLOMA',
      indicativeBasicPayInr: 35400,
      payDisplayText: '₹35,400 (Level 6)',
      eligibilitySummary:
        '3-year Diploma or Degree in Engineering in relevant disciplines as specified per post in the official RRB CEN notification.',
    },
    'gate-based-psu-recruitment': {
      shortName: 'GATE (PSU)',
      conductingBody: 'IITs / IISc (GATE) & Recruiting PSUs',
      minEntryStageCode: 'UNDERGRADUATE',
      indicativeBasicPayInr: null,
      payDisplayText: 'Organisation-specific',
      eligibilitySummary:
        'Full-time B.E./B.Tech (or equivalent) in relevant branch with a valid GATE score. Minimum percentage, age limit, and accepted GATE paper codes vary by PSU notification.',
    },
    'state-psc-ae': {
      conductingBody: 'State Public Service Commissions',
      minEntryStageCode: 'UNDERGRADUATE',
      indicativeBasicPayInr: null,
      payDisplayText: 'State-specific',
      eligibilitySummary:
        'Degree in Engineering in the notified branch. Exact eligibility, state domicile, age limit, and pay scale vary by State PSC notification.',
    },
    'barc-oces-dgfs': {
      minEntryStageCode: 'UNDERGRADUATE',
      indicativeBasicPayInr: 56100,
      payDisplayText: '₹56,100 (Level 10 after training)',
      eligibilitySummary:
        'B.E./B.Tech/B.Sc. (Engg.)/Integrated M.Tech in eligible branches or M.Sc. in relevant sciences with at least 60% aggregate marks. Screening via CBT or valid GATE score, followed by interview. Monthly training stipend: ₹74,000.',
    },
    'drdo-rac': {
      minEntryStageCode: 'UNDERGRADUATE',
      indicativeBasicPayInr: 56100,
      payDisplayText: '₹56,100 (Level 10)',
      eligibilitySummary:
        'First Class Bachelor’s degree in Engineering/Technology or First Class Master’s degree in Science (branch-specific). Valid GATE score is generally required for engineering streams.',
    },
    'isro-icrb': {
      minEntryStageCode: 'UNDERGRADUATE',
      indicativeBasicPayInr: 56100,
      payDisplayText: '₹56,100 (Level 10)',
      eligibilitySummary:
        'First Class B.E./B.Tech (or equivalent) in notified engineering disciplines with at least 65% aggregate marks or CGPA 6.84/10 (average of all semesters/years; CGPA-to-percentage conversion not permitted). Selection via written test and interview.',
    },
    'upsc-cms': {
      minEntryStageCode: 'UNDERGRADUATE',
      indicativeBasicPayInr: 56100,
      payDisplayText: '₹56,100 (Level 10 + 20% NPA)',
      eligibilitySummary:
        'Passed written and practical parts of the final MBBS examination (candidates awaiting compulsory rotating internship completion may apply provisionally).',
    },
    'indian-economic-service-ies-and-indian-statistical-service-iss': {
      shortName: 'UPSC IES / ISS',
      minEntryStageCode: 'UNDERGRADUATE',
      indicativeBasicPayInr: 56100,
      payDisplayText: '₹56,100 (Level 10)',
      eligibilitySummary:
        'IES: Postgraduate degree in Economics, Applied Economics, Business Economics, or Econometrics. ISS: Bachelor’s degree with Statistics/Mathematical Statistics/Applied Statistics as a subject, or Master’s in the same.',
    },
    'central-armed-police-forces-capf-ac': {
      shortName: 'UPSC CAPF (AC)',
      minEntryStageCode: 'UNDERGRADUATE',
      indicativeBasicPayInr: 56100,
      payDisplayText: '₹56,100 (Level 10)',
      eligibilitySummary:
        'Bachelor’s degree from a recognised university (physical and medical standards apply per UPSC notification).',
    },
    nda: {
      name: 'National Defence Academy & Naval Academy (NDA/NA)',
      shortName: 'NDA/NA',
      minEntryStageCode: 'CLASS_12',
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibilitySummary:
        'Army Wing: Class 12 pass from a recognised board. Air Force, Naval Wings & 10+2 Cadet Entry (INA): Class 12 pass with Physics, Chemistry, and Mathematics. Appearing candidates may apply.',
    },
    agniveer: {
      minEntryStageCode: 'CLASS_10',
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibleBranches: [],
      eligibilitySummary:
        'Varies by trade: Class 8 pass (Tradesman 8th pass); Class 10 pass (GD / Tradesman 10th pass); Class 12 Science with PCM & English (Technical); Class 12 any stream with 60% & English + Maths/Accounts (Clerk/SKT). Age 17½–21 years.',
    },
    'agniveer-vayu': {
      minEntryStageCode: 'CLASS_12',
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibleBranches: ['Science (PCM)', 'Diploma in Engineering', 'Other Streams (10+2)'],
      eligibilitySummary:
        'Science: Class 12 with Maths, Physics & English (50% aggregate & 50% in English), or 3-year Engineering Diploma, or 2-year vocational course. Other than Science: Class 12 in any stream (50% aggregate & 50% in English).',
    },
    'agniveer-ssr': {
      minEntryStageCode: 'CLASS_12',
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibleBranches: ['Science (Physics & Mathematics)'],
      eligibilitySummary:
        'Class 12 pass with Mathematics and Physics, plus at least one of Chemistry, Biology, or Computer Science from a recognised board. Age 17½–21 years.',
    },
    'coast-guard-navik': {
      minEntryStageCode: 'CLASS_10',
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibleBranches: ['Class 10 (Domestic Branch)', 'Class 12 with Maths & Physics (GD)'],
      eligibilitySummary:
        'Navik (Domestic Branch): Class 10 pass. Navik (General Duty): Class 12 pass with Mathematics and Physics from a COBSE-recognised board. Age 18–22 years (relaxations per rules).',
    },
    'ssc-chsl': {
      minEntryStageCode: 'CLASS_12',
      indicativeBasicPayInr: null,
      payDisplayText: 'Level 2–5 (₹19,900–₹29,200)',
      eligibilitySummary:
        'Class 12 (10+2) or equivalent from a recognised board/university (some DEO posts require Science with Mathematics at 10+2 as notified).',
    },
    'ssc-stenographer': {
      minEntryStageCode: 'CLASS_12',
      indicativeBasicPayInr: null,
      payDisplayText: 'Level 4 (₹25,500) / Level 6 (₹35,400)',
      eligibilitySummary:
        'Class 12 (10+2) or equivalent from a recognised board/university, plus qualifying shorthand/stenography skill test (Grade D: 80 wpm; Grade C: 100 wpm).',
    },
    'rrb-ntpc-ug': {
      minEntryStageCode: 'CLASS_12',
      indicativeBasicPayInr: null,
      payDisplayText: 'Level 2–3 (₹19,900–₹21,700)',
      eligibilitySummary:
        'Class 12 (+2 stage) or equivalent from a recognised board/university. Typing proficiency applies for clerical typist posts.',
    },
    'rrb-group-d': {
      minEntryStageCode: 'CLASS_10',
      indicativeBasicPayInr: 18000,
      payDisplayText: '₹18,000 (Level 1)',
      eligibilitySummary:
        'Class 10 (SSLC/Matriculation) pass from a recognised board, or ITI (NCVT/SCVT) / National Apprenticeship Certificate as specified per post.',
    },
    'india-post-gds': {
      minEntryStageCode: 'CLASS_10',
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibleBranches: [],
      eligibilitySummary:
        'Class 10 pass from a recognised board with Mathematics and English, plus local language studied up to Class 10. Basic computer knowledge and cycling proficiency required. Age 18–40 years.',
    },
    'state-police-constable': {
      minEntryStageCode: null,
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibleBranches: [],
      eligibilitySummary:
        'Varies by state notification: typically Class 12 pass (some states accept Class 10 pass), plus state-specific domicile, physical standards (PST), and physical efficiency (PET) tests.',
    },
    'forest-guard': {
      minEntryStageCode: null,
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibleBranches: [],
      eligibilitySummary:
        'Varies by state notification: typically Class 10 or Class 12 pass, plus physical endurance and walking tests mandated by the respective State Forest Department.',
    },
    'opsc-civil-services': {
      minEntryStageCode: 'UNDERGRADUATE',
      indicativeBasicPayInr: null,
      payDisplayText: '₹44,900 (Grp B) / ₹56,100 (Grp A)',
      eligibilitySummary:
        'Bachelor’s degree in any discipline from a recognised university, plus ability to read, write, and speak Odia (passed ME/Matriculation with Odia as specified by OPSC). Pay per ORSP Rules, 2017.',
    },
    'ssc-cgl': {
      minEntryStageCode: 'UNDERGRADUATE',
      indicativeBasicPayInr: null,
      payDisplayText: 'Level 4–8 (₹25,500–₹47,600)',
      eligibilitySummary:
        'Bachelor’s degree in any discipline from a recognised university (specific subject requirements apply for posts such as Junior Statistical Officer).',
    },
    'state-psc-civil-services': {
      minEntryStageCode: 'UNDERGRADUATE',
      indicativeBasicPayInr: null,
      payDisplayText: 'State-specific',
      eligibilitySummary:
        'Bachelor’s degree in any discipline from a recognised university. Age limit, regional language requirement, attempts, and pay scale vary by State PSC.',
    },
    'ugc-net': {
      minEntryStageCode: 'POSTGRADUATE',
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibilitySummary:
        'Master’s degree (55% General/EWS; 50% reserved categories) for Assistant Professor & JRF/PhD. Candidates with a 4-year Bachelor’s degree (75% aggregate, 5% relaxation for reserved categories) may apply for JRF/PhD admission only (not Assistant Professor).',
    },
    'cuet-ug': {
      minEntryStageCode: 'CLASS_12',
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibilitySummary:
        'Passed or appearing in Class 12 / equivalent examination (no overall age limit by NTA). Individual participating universities set subject-mapping and minimum percentage criteria.',
    },
    ipmat: {
      minEntryStageCode: 'CLASS_12',
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibilitySummary:
        'Class 10 and Class 12 pass/appearing (any stream). IIM Indore: no minimum % required; max age 20 yrs (25 yrs SC/ST/PwD). IIM Rohtak: min 60% in Class 10 & 12 (55% SC/ST/DAP), max age 20 yrs (25 yrs SC/ST/DAP).',
    },
    npat: {
      minEntryStageCode: 'CLASS_12',
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibilitySummary:
        'Passed or appearing in Class 12 (10+2) or equivalent from a recognised board. Minimum marks, subject rules, and maximum age (typically 25 years) vary by NMIMS programme.',
    },
    'set-symbiosis': {
      minEntryStageCode: 'CLASS_12',
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibilitySummary:
        'Class 12 (10+2) pass/appearing from a recognised board with minimum 50% aggregate (45% for SC/ST). Specific courses may require Mathematics; no upper age limit.',
    },
    clat: {
      minEntryStageCode: 'CLASS_12',
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibilitySummary:
        'Class 12 (10+2) pass/appearing with at least 45% marks (General/OBC/PwD/NRI/PIO/OCI) or 40% marks (SC/ST). No upper age limit.',
    },
    ailet: {
      minEntryStageCode: 'CLASS_12',
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibilitySummary:
        'Class 12 (10+2) pass/appearing with at least 45% marks (42% OBC-NCL; 40% SC/ST/PwD). No upper age limit.',
    },
    'ca-foundation': {
      minEntryStageCode: 'CLASS_12',
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibilitySummary:
        'Provisional registration allowed after Class 10; appearing in the exam requires Class 12 completion/appearance from a recognised board (open to all streams). No age limit.',
    },
    cseet: {
      minEntryStageCode: 'CLASS_12',
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibilitySummary:
        'Indian nationals passed or appearing in Class 12 (10+2) or equivalent in any stream (direct-entry exemptions apply for graduates/postgraduates/specified professionals). From June 2026, ICSI conducts CSEET as an offline, centre-based exam (3 subjective + 1 OMR paper, 3×/year).',
    },
    'cma-foundation': {
      minEntryStageCode: 'CLASS_12',
      indicativeBasicPayInr: null,
      payDisplayText: null,
      eligibilitySummary:
        'Registration allowed after Class 10; appearing in the exam requires passing Class 12 (10+2) or equivalent (or AICTE-recognised diploma).',
    },
  };

  for (const [slug, patch] of Object.entries(examUpdates)) {
    const ex = examBySlug.get(slug);
    if (!ex) continue;
    const changedFields = [];
    for (const [k, v] of Object.entries(patch)) {
      if (JSON.stringify(ex[k]) !== JSON.stringify(v)) {
        changedFields.push({ field: k, from: ex[k], to: v });
        ex[k] = v;
      }
    }
    if (changedFields.length > 0) {
      tagAudit(ex);
      report.changes.updatedExams.push({ slug, changedFields });
    }
  }

  // =========================================================================
  // 6. Verified fixes to Career Roles (only factual corrections!)
  // =========================================================================
  const roleUpdates = {
    'banking-office-assistant': {
      minQualificationStageCode: 'UNDERGRADUATE',
      summary: 'Entry-level clerical / customer support roles in Public Sector Banks, SBI, and Regional Rural Banks (IBPS Clerk, SBI Clerk, IBPS RRB Office Assistant).',
      typicalQualification: 'Bachelor’s degree in any discipline from a recognised university (plus local language proficiency; computer knowledge required/desirable depending on bank).',
      recruitingOrg: 'IBPS / SBI / Regional Rural Banks',
    },
    'india-post-gds': {
      minQualificationStageCode: 'CLASS_10',
      typicalQualification: 'Class 10 pass with Mathematics, English, and local language studied up to Class 10.',
    },
    'railway-group-d-staff': {
      minQualificationStageCode: 'CLASS_10',
      typicalQualification: 'Class 10 pass (or ITI NCVT/SCVT / National Apprenticeship Certificate depending on post).',
    },
    'state-police-constable': {
      minQualificationStageCode: null,
      summary: 'State Police constable recruitment (minimum qualification varies by state: typically Class 10 or Class 12 pass).',
      typicalQualification: 'Varies by state notification (typically Class 10 or Class 12 pass, plus PST/PET).',
    },
    'forest-guard': {
      minQualificationStageCode: null,
      summary: 'Forest protection and wildlife conservation field roles in State Forest Departments (minimum qualification varies by state).',
      typicalQualification: 'Varies by state notification (typically Class 10 or Class 12 pass, plus physical endurance test).',
    },
    'railway-linked-group-a-cadres-varies-by-notification-cadre-restructuring': {
      title: 'Indian Railway Management Service (IRMS – Non-Technical)',
      shortCode: 'IRMS',
      summary: 'Non-technical Group A railway management cadres (Traffic, Personnel, Accounts) recruited via UPSC CSE. Technical IRMS branches are recruited via UPSC ESE.',
      typicalQualification: 'Bachelor’s degree in any discipline (for CSE non-technical sub-cadres).',
      recruitingOrg: 'UPSC / Ministry of Railways',
    },
    'chartered-financial-analyst': {
      typicalQualification: 'CFA Program Level I may be taken within 23 months of expected bachelor’s graduation; Level II within 11 months; Level III requires a bachelor’s degree (or 4,000 hours of work experience).',
    },
  };

  for (const [slug, patch] of Object.entries(roleUpdates)) {
    const role = roleBySlug.get(slug);
    if (!role) continue;
    const changedFields = [];
    for (const [k, v] of Object.entries(patch)) {
      if (JSON.stringify(role[k]) !== JSON.stringify(v)) {
        changedFields.push({ field: k, from: role[k], to: v });
        role[k] = v;
      }
    }
    if (changedFields.length > 0) {
      tagAudit(role);
      report.changes.updatedRoles.push({ slug, changedFields });
    }
  }

  // Deduplicate links defensively
  data.nodeRoles = uniqNodeRoles(data.nodeRoles);
  data.roleExams = uniqRoleExams(data.roleExams);

  // =========================================================================
  // 7. Integrity & VarChar Validation (fails loudly before writing!)
  // =========================================================================
  const nodeSet = new Set(data.nodes.map((n) => n.slug));
  const roleSet = new Set(data.roles.map((r) => r.slug));
  const examSet = new Set(data.exams.map((e) => e.slug));
  const errors = [];

  if (nodeSet.size !== data.nodes.length) errors.push('Duplicate career node slugs');
  if (roleSet.size !== data.roles.length) errors.push('Duplicate career role slugs');
  if (examSet.size !== data.exams.length) errors.push('Duplicate exam slugs');
  for (const n of data.nodes) {
    if (n.parentSlug && !nodeSet.has(n.parentSlug)) errors.push(`Broken node parent: ${n.slug} -> ${n.parentSlug}`);
    if (n.slug.length > 180 || n.name.length > 200) errors.push(`Node VarChar overflow: ${n.slug}`);
  }
  for (const r of data.roles) {
    if (r.slug.length > 200 || r.title.length > 250) errors.push(`Role VarChar overflow: ${r.slug}`);
  }
  for (const e of data.exams) {
    if (e.slug.length > 180 || e.name.length > 220 || (e.shortName && e.shortName.length > 80) || e.conductingBody.length > 180 || (e.payDisplayText && e.payDisplayText.length > 120)) {
      errors.push(`Exam VarChar overflow: ${e.slug}`);
    }
  }
  for (const nr of data.nodeRoles) {
    if (!nodeSet.has(nr.careerNodeSlug) || !roleSet.has(nr.careerRoleSlug)) {
      errors.push(`Broken nodeRole: ${JSON.stringify(nr)}`);
    }
    if (nr.groupLabel && nr.groupLabel.length > 150) errors.push(`groupLabel overflow: ${nr.groupLabel}`);
  }
  for (const re of data.roleExams) {
    if (!roleSet.has(re.careerRoleSlug) || !examSet.has(re.examSlug)) {
      errors.push(`Broken roleExam: ${JSON.stringify(re)}`);
    }
    if (re.notes && re.notes.length > 250) errors.push(`roleExam notes overflow: ${re.notes}`);
  }

  if (errors.length > 0) {
    throw new Error(`Validation failed:\n${errors.join('\n')}`);
  }

  const rawAfter = JSON.stringify(data, null, 2) + '\n';
  report.sourceHashAfter = sha256(rawAfter);
  report.countsAfter = {
    nodes: data.nodes.length,
    roles: data.roles.length,
    nodeRoles: data.nodeRoles.length,
    exams: data.exams.length,
    roleExams: data.roleExams.length,
  };
  const byParentAfter = new Map();
  for (const n of data.nodes) {
    const key = n.parentSlug || '__ROOT__';
    if (!byParentAfter.has(key)) byParentAfter.set(key, []);
    byParentAfter.get(key).push(n);
  }
  const roleCountAfter = new Map();
  for (const nr of data.nodeRoles) {
    roleCountAfter.set(nr.careerNodeSlug, (roleCountAfter.get(nr.careerNodeSlug) || 0) + 1);
  }
  const emptyLeafSlugs = data.nodes
    .filter(
      (n) =>
        !(byParentAfter.get(n.slug) || []).length &&
        !(roleCountAfter.get(n.slug) || 0) &&
        !((n.metadata && n.metadata.branchGuides) || []).length,
    )
    .map((n) => n.slug);

  report.remainingGapsLeftIntentionallyNull = {
    emptyLeafNodes: emptyLeafSlugs.length,
    emptyLeafSlugs,
    nodesWithoutDescription: data.nodes.filter((n) => !n.description).length,
    rolesMissingSummary: data.roles.filter((r) => !r.summary).length,
    rolesMissingTypicalQualification: data.roles.filter((r) => !r.typicalQualification).length,
    rolesMissingMinQualificationStageCode: data.roles.filter((r) => !r.minQualificationStageCode).length,
    rolesMissingRecruitingOrg: data.roles.filter((r) => !r.recruitingOrg).length,
    examsMissingPayDisplayText: data.exams.filter((e) => !e.payDisplayText).length,
    examsMissingIndicativeBasicPayInr: data.exams.filter((e) => e.indicativeBasicPayInr == null).length,
    examsMissingEligibilitySummary: data.exams.filter((e) => !e.eligibilitySummary).length,
    unlinkedExams: data.exams.filter((e) => !data.roleExams.some((re) => re.examSlug === e.slug)).map((e) => e.slug),
  };

  await fs.writeFile(CAREERS_PATH, rawAfter, 'utf8');
  await fs.writeFile(REPORT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');

  console.log(JSON.stringify({
    status: 'OK',
    countsBefore: report.countsBefore,
    countsAfter: report.countsAfter,
    updatedExams: report.changes.updatedExams.length,
    updatedRoles: report.changes.updatedRoles.length,
    addedRoleExamLinks: report.changes.addedRoleExamLinks.length,
    removedStaleExamSlugs: report.changes.removedStaleExamSlugs,
    removedStaleRoleSlugs: report.changes.removedStaleRoleSlugs,
    remainingGapsLeftIntentionallyNull: report.remainingGapsLeftIntentionallyNull,
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
