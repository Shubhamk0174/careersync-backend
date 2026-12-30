/**
 * Phase 2 National-Level / General Career Data Research Generator (CSV for Review).
 *
 * Covers the 6 Phase 2 empty leaf nodes:
 *   technician, general-service, self-employment, start-up, business, contracting
 *
 * Outputs Excel-ready UTF-8-BOM CSV files under `docs/career_research/`.
 * Does NOT modify `careers.json` or the live database until user reviews/approves.
 *
 * Usage (from `d:/CarrerSync/backend`):
 *   node scripts/import/generate_phase2_career_csvs.mjs
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const CAREERS_PATH = path.join(ROOT, 'prisma/seed/data/careers.json');
const STAGES_PATH = path.join(ROOT, 'prisma/seed/data/education_stages.json');
const PHASE1_EXAMS_PATH = path.join(ROOT, 'docs/career_research/phase1_national_competitive_exams.csv');
const PHASE1_ROLES_PATH = path.join(ROOT, 'docs/career_research/phase1_national_career_roles.csv');
const OUT_DIR = path.join(ROOT, 'docs/career_research');
const VERIFICATION_DATE = '2026-12-30';

const VALID_SECTORS = new Set([
  'GOVERNMENT',
  'PRIVATE',
  'RESEARCH',
  'CLINICAL',
  'DEFENCE',
  'ACADEMIC',
  'MIXED',
]);

function csvCell(val) {
  if (val === null || val === undefined) return '';
  const s = String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function toCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(',')];
  for (const r of rows) {
    lines.push(headers.map((h) => csvCell(r[h])).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

function extractFirstColSlugs(csvText) {
  const lines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  return new Set(lines.slice(1).map((line) => line.split(',')[0].replace(/^"|"$/g, '')));
}

function extractNamedCol(csvText, colName) {
  const lines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  if (lines.length === 0) return new Set();
  const headers = lines[0].split(',');
  const idx = headers.indexOf(colName);
  if (idx === -1) return new Set();
  const out = new Set();
  for (const line of lines.slice(1)) {
    // Simple RFC-4180 field extraction for slug columns (no commas/quotes in slugs)
    const cells = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = !inQ;
      else if (ch === ',' && !inQ) { cells.push(cur); cur = ''; }
      else cur += ch;
    }
    cells.push(cur);
    if (cells[idx]) out.add(cells[idx]);
  }
  return out;
}

// ============================================================================
// VERIFIED NATIONAL-LEVEL EXAMS / QUALIFYING PATHWAYS (PHASE 2)
// ============================================================================
const exams = [
  {
    examSlug: 'rrb-alp',
    existingInDb: 'NO',
    name: 'RRB Assistant Loco Pilot (ALP)',
    shortName: 'RRB ALP',
    conductingBody: 'Railway Recruitment Board (RRB)',
    minEntryStageCode: 'CLASS_10',
    postsSummary: 'Assistant Loco Pilot (running staff) in Indian Railways',
    indicativeBasicPayInr: 19900,
    payDisplayText: '₹19,900 (Level 2 + Running Allowance)',
    eligibleBranches: 'ITI relevant trades / Act Apprenticeship / Diploma or Degree in Mech, Elec, Electronics, Auto',
    eligibilitySummary: 'Matriculation/SSLC + ITI (NCVT/SCVT) in specified trades, OR Act Apprenticeship, OR Diploma/Degree in Mechanical, Electrical, Electronics, or Automobile Engineering. Medical fitness standards apply.',
    officialWebsiteUrl: 'https://rrb.indianrailways.gov.in',
    verificationSourceNote: 'RRB ALP official Centralised Employment Notice (CEN)',
    verificationDate: VERIFICATION_DATE,
  },
  {
    examSlug: 'rrb-technician',
    existingInDb: 'NO',
    name: 'RRB Technician (Grade I Signal & Grade III)',
    shortName: 'RRB Tech',
    conductingBody: 'Railway Recruitment Board (RRB)',
    minEntryStageCode: 'CLASS_10',
    postsSummary: 'Technician Grade I Signal (Level 5) and Technician Grade III (Level 2) in Indian Railways',
    indicativeBasicPayInr: '',
    payDisplayText: 'Level 2 (₹19,900) / Level 5 (₹29,200)',
    eligibleBranches: 'Grade III: ITI / Act Apprenticeship; Grade I Signal: B.Sc. (Physics/Electronics/CS/IT/Inst.) or 3-yr Diploma',
    eligibilitySummary: 'Grade III: Matriculation/SSLC + ITI (NCVT/SCVT) or Act Apprenticeship in relevant trade. Grade I Signal: B.Sc. in Physics/Electronics/CS/IT/Instrumentation OR 3-yr Diploma in relevant engineering disciplines.',
    officialWebsiteUrl: 'https://rrb.indianrailways.gov.in',
    verificationSourceNote: 'RRB Technician official CEN notification',
    verificationDate: VERIFICATION_DATE,
  },
  {
    examSlug: 'drdo-ceptam-sta-b',
    existingInDb: 'NO',
    name: 'DRDO CEPTAM – Senior Technical Assistant-B (STA-B)',
    shortName: 'DRDO STA-B',
    conductingBody: 'DRDO (CEPTAM)',
    minEntryStageCode: 'DIPLOMA',
    postsSummary: 'Senior Technical Assistant-B (Group B, Non-Gazetted, DRTC)',
    indicativeBasicPayInr: 35400,
    payDisplayText: '₹35,400 (Level 6)',
    eligibleBranches: '3-yr Diploma in Engg/Tech/Science OR B.Sc.',
    eligibilitySummary: 'Bachelor’s degree in Science (B.Sc.) OR 3-year Diploma in Engineering/Technology/Computer Science/allied subjects in the notified discipline from a recognised institution.',
    officialWebsiteUrl: 'https://www.drdo.gov.in',
    verificationSourceNote: 'DRDO CEPTAM official advertisement',
    verificationDate: VERIFICATION_DATE,
  },
  {
    examSlug: 'drdo-ceptam-tech-a',
    existingInDb: 'NO',
    name: 'DRDO CEPTAM – Technician-A (Tech-A)',
    shortName: 'DRDO Tech-A',
    conductingBody: 'DRDO (CEPTAM)',
    minEntryStageCode: 'CLASS_10',
    postsSummary: 'Technician-A (Group C, Non-Gazetted) across DRDO labs',
    indicativeBasicPayInr: 19900,
    payDisplayText: '₹19,900 (Level 2)',
    eligibleBranches: 'ITI / NTC / NAC in specified trade',
    eligibilitySummary: 'Class 10 (SSC/Matriculation) pass from a recognised board AND ITI / National Trade Certificate (NTC) / National Apprenticeship Certificate (NAC) in the specified trade.',
    officialWebsiteUrl: 'https://www.drdo.gov.in',
    verificationSourceNote: 'DRDO CEPTAM official advertisement',
    verificationDate: VERIFICATION_DATE,
  },
  {
    examSlug: 'isro-technician-b',
    existingInDb: 'NO',
    name: 'ISRO Technician-B',
    shortName: 'ISRO Tech-B',
    conductingBody: 'Indian Space Research Organisation (ISRO Centres)',
    minEntryStageCode: 'CLASS_10',
    postsSummary: 'Technician-B (Group C) at ISRO centres',
    indicativeBasicPayInr: 21700,
    payDisplayText: '₹21,700 (Level 3)',
    eligibleBranches: 'ITI / NTC / NAC in specified trade',
    eligibilitySummary: 'SSLC/SSC/Matriculation (Class 10) pass AND ITI / NTC / NAC in the specified trade (exact trade/centre requirements vary by advertisement).',
    officialWebsiteUrl: 'https://www.isro.gov.in',
    verificationSourceNote: 'ISRO centres official Technician-B advertisements',
    verificationDate: VERIFICATION_DATE,
  },
  {
    examSlug: 'ssc-mts-havaldar',
    existingInDb: 'NO',
    name: 'SSC Multi-Tasking (Non-Technical) Staff (MTS) & Havaldar',
    shortName: 'SSC MTS',
    conductingBody: 'Staff Selection Commission (SSC)',
    minEntryStageCode: 'CLASS_10',
    postsSummary: 'MTS in Central Govt ministries/offices & Havaldar in CBIC and CBN (Group C, Non-Gazetted)',
    indicativeBasicPayInr: 18000,
    payDisplayText: '₹18,000 (Level 1)',
    eligibleBranches: 'Any (Class 10 pass)',
    eligibilitySummary: 'Matriculation (Class 10) pass from a recognised board (no minimum %). Havaldar additionally requires PET/PST (walking test + physical standards). Age generally 18–25 or 18–27 yrs depending on post/department.',
    officialWebsiteUrl: 'https://ssc.gov.in',
    verificationSourceNote: 'SSC MTS & Havaldar official notification',
    verificationDate: VERIFICATION_DATE,
  },
];

// ============================================================================
// VERIFIED NATIONAL-LEVEL CAREER ROLES (PHASE 2 — 6 EMPTY LEAF NODES)
// ============================================================================
const roles = [
  // ---- TECHNICIAN (previously EMPTY LEAF) ----
  {
    careerNodeSlug: 'technician',
    groupLabel: 'Central Govt, Railways & R&D Technical Cadres',
    roleSlug: 'assistant-loco-pilot-rrb',
    title: 'Assistant Loco Pilot (Indian Railways)',
    shortCode: 'RRB ALP',
    sectorType: 'GOVERNMENT',
    serviceGroup: 'Level 2 (Running Staff)',
    minQualificationStageCode: 'CLASS_10',
    typicalQualification: 'Class 10 + ITI (NCVT/SCVT) / Act Apprenticeship / Diploma or Degree in Mech, Elec, Electronics, Auto.',
    recruitingOrg: 'Indian Railways (via RRB)',
    examSlug: 'rrb-alp',
    summary: 'Assisting loco pilots in operating electric and diesel locomotives, safety checks, and signal adherence.',
    payInfoVerified: '₹19,900 (Level 2 + Running Allowance)',
    officialWebsiteUrl: 'https://rrb.indianrailways.gov.in',
    verificationSourceNote: 'RRB ALP official CEN notification',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'technician',
    groupLabel: 'Central Govt, Railways & R&D Technical Cadres',
    roleSlug: 'railway-technician-grade-iii',
    title: 'Railway Technician Grade III',
    shortCode: 'Tech Gr III',
    sectorType: 'GOVERNMENT',
    serviceGroup: 'Level 2',
    minQualificationStageCode: 'CLASS_10',
    typicalQualification: 'Class 10 + ITI (NCVT/SCVT) or Act Apprenticeship in relevant trade.',
    recruitingOrg: 'Indian Railways (via RRB)',
    examSlug: 'rrb-technician',
    summary: 'Maintenance and repair of rolling stock, electrical, signal, mechanical, and workshop systems.',
    payInfoVerified: '₹19,900 (Level 2)',
    officialWebsiteUrl: 'https://rrb.indianrailways.gov.in',
    verificationSourceNote: 'RRB Technician official CEN notification',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'technician',
    groupLabel: 'Central Govt, Railways & R&D Technical Cadres',
    roleSlug: 'railway-technician-grade-i-signal',
    title: 'Railway Technician Grade I (Signal)',
    shortCode: 'Tech Gr I',
    sectorType: 'GOVERNMENT',
    serviceGroup: 'Level 5',
    minQualificationStageCode: 'DIPLOMA',
    typicalQualification: 'B.Sc. (Physics/Electronics/CS/IT/Inst.) or 3-year Diploma in relevant engineering branch.',
    recruitingOrg: 'Indian Railways (via RRB)',
    examSlug: 'rrb-technician',
    summary: 'Electronic signalling, interlocking, and telecom maintenance for Indian Railways.',
    payInfoVerified: '₹29,200 (Level 5)',
    officialWebsiteUrl: 'https://rrb.indianrailways.gov.in',
    verificationSourceNote: 'RRB Technician official CEN notification',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'technician',
    groupLabel: 'Central Govt, Railways & R&D Technical Cadres',
    roleSlug: 'drdo-senior-technical-assistant-b',
    title: 'Senior Technical Assistant-B (DRDO STA-B)',
    shortCode: 'STA-B',
    sectorType: 'GOVERNMENT',
    serviceGroup: 'Group B (Non-Gazetted, DRTC)',
    minQualificationStageCode: 'DIPLOMA',
    typicalQualification: '3-year Diploma in Engineering/Tech/CS or B.Sc. in notified discipline.',
    recruitingOrg: 'DRDO (via CEPTAM)',
    examSlug: 'drdo-ceptam-sta-b',
    summary: 'Technical lab support, testing, instrumentation, and prototyping across defence R&D laboratories.',
    payInfoVerified: '₹35,400 (Level 6)',
    officialWebsiteUrl: 'https://www.drdo.gov.in',
    verificationSourceNote: 'DRDO CEPTAM official advertisement',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'technician',
    groupLabel: 'Central Govt, Railways & R&D Technical Cadres',
    roleSlug: 'drdo-technician-a',
    title: 'Technician-A (DRDO Tech-A)',
    shortCode: 'Tech-A',
    sectorType: 'GOVERNMENT',
    serviceGroup: 'Group C (Non-Gazetted)',
    minQualificationStageCode: 'CLASS_10',
    typicalQualification: 'Class 10 pass + ITI / NTC / NAC in specified trade.',
    recruitingOrg: 'DRDO (via CEPTAM)',
    examSlug: 'drdo-ceptam-tech-a',
    summary: 'Workshop machining, electrical/electronic assembly, calibration, and lab equipment maintenance.',
    payInfoVerified: '₹19,900 (Level 2)',
    officialWebsiteUrl: 'https://www.drdo.gov.in',
    verificationSourceNote: 'DRDO CEPTAM official advertisement',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'technician',
    groupLabel: 'Central Govt, Railways & R&D Technical Cadres',
    roleSlug: 'isro-technician-b',
    title: 'Technician-B (ISRO Centres)',
    shortCode: 'Tech-B',
    sectorType: 'GOVERNMENT',
    serviceGroup: 'Group C',
    minQualificationStageCode: 'CLASS_10',
    typicalQualification: 'SSLC/Class 10 pass + ITI / NTC / NAC in specified trade.',
    recruitingOrg: 'ISRO Centres (VSSC, URSC, SDSC, etc.)',
    examSlug: 'isro-technician-b',
    summary: 'Precision fabrication, electronics assembly, electrical maintenance, and space-hardware testing support.',
    payInfoVerified: '₹21,700 (Level 3)',
    officialWebsiteUrl: 'https://www.isro.gov.in',
    verificationSourceNote: 'ISRO centres official Technician-B notifications',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'technician',
    groupLabel: 'Apprenticeships & Skilled Trade Pathways',
    roleSlug: 'iti-certified-tradesperson-apprentice',
    title: 'Certified Industrial Technician / Trade Apprentice (ITI & NAPS)',
    shortCode: 'NAPS/CTS',
    sectorType: 'MIXED',
    serviceGroup: '',
    minQualificationStageCode: 'CLASS_10',
    typicalQualification: 'Class 10 (or trade-specific Class 8) + ITI / CTS (NCVT/SCVT) or Apprenticeship registration (NAC).',
    recruitingOrg: 'PSUs, Factories, Utilities & Private Industry (via NAPS / DGT)',
    examSlug: '',
    summary: 'Hands-on industrial roles across Electrician, Fitter, Welder, Machinist, Mechanic, Refrigeration/HVAC, and Electronics trades.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://www.apprenticeshipindia.gov.in',
    verificationSourceNote: 'DGT / NAPS official apprenticeship portal (dgt.gov.in)',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'technician',
    groupLabel: 'Apprenticeships & Skilled Trade Pathways',
    roleSlug: 'diploma-engineering-technician-nats',
    title: 'Diploma Technician / Graduate Apprentice (NATS)',
    shortCode: 'NATS',
    sectorType: 'MIXED',
    serviceGroup: '',
    minQualificationStageCode: 'DIPLOMA',
    typicalQualification: '3-year Diploma in Engineering/Technology (or B.E./B.Tech / general graduate for notified streams).',
    recruitingOrg: 'CPSEs, Manufacturing, Construction, IT & Service Organisations',
    examSlug: '',
    summary: 'Structured paid apprenticeship and plant/field supervisory roles via the National Apprenticeship Training Scheme.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://nats.education.gov.in',
    verificationSourceNote: 'Ministry of Education NATS official portal',
    verificationDate: VERIFICATION_DATE,
  },

  // ---- GENERAL SERVICE (previously EMPTY LEAF) ----
  {
    careerNodeSlug: 'general-service',
    groupLabel: 'Central Government General & Support Services',
    roleSlug: 'ssc-mts-staff',
    title: 'Multi-Tasking (Non-Technical) Staff (MTS)',
    shortCode: 'SSC MTS',
    sectorType: 'GOVERNMENT',
    serviceGroup: 'Group C (Level 1)',
    minQualificationStageCode: 'CLASS_10',
    typicalQualification: 'Matriculation (Class 10) pass from a recognised board.',
    recruitingOrg: 'Central Govt Ministries & Departments (via SSC)',
    examSlug: 'ssc-mts-havaldar',
    summary: 'General office operations, record upkeep, mail/dispatch, and routine clerical/support duties in Central Govt offices.',
    payInfoVerified: '₹18,000 (Level 1)',
    officialWebsiteUrl: 'https://ssc.gov.in',
    verificationSourceNote: 'SSC MTS & Havaldar official notification',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'general-service',
    groupLabel: 'Central Government General & Support Services',
    roleSlug: 'ssc-havaldar-cbic-cbn',
    title: 'Havaldar (CBIC & CBN)',
    shortCode: 'Havaldar',
    sectorType: 'GOVERNMENT',
    serviceGroup: 'Group C (Level 1)',
    minQualificationStageCode: 'CLASS_10',
    typicalQualification: 'Matriculation (Class 10) pass + PST/PET (walking test & physical standards).',
    recruitingOrg: 'CBIC & Central Bureau of Narcotics (via SSC)',
    examSlug: 'ssc-mts-havaldar',
    summary: 'Security, watch-and-ward, escort, and field support duties in GST/Customs and Narcotics offices.',
    payInfoVerified: '₹18,000 (Level 1)',
    officialWebsiteUrl: 'https://ssc.gov.in',
    verificationSourceNote: 'SSC MTS & Havaldar official notification',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'general-service',
    groupLabel: 'Office, Facility & Service Operations',
    roleSlug: 'office-administration-executive',
    title: 'Office Administration & Facilities Coordinator',
    shortCode: '',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: 'CLASS_12',
    typicalQualification: 'Class 12 or Bachelor’s degree + computer literacy (word processing/spreadsheets).',
    recruitingOrg: 'Corporates, Hospitals, Educational Institutes & Offices',
    examSlug: '',
    summary: 'Front-desk coordination, vendor scheduling, record management, and daily office operations.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://www.ncs.gov.in',
    verificationSourceNote: 'National Career Service (NCS) occupational portal',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'general-service',
    groupLabel: 'Office, Facility & Service Operations',
    roleSlug: 'customer-service-executive',
    title: 'Customer Service & Support Executive',
    shortCode: '',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: 'CLASS_12',
    typicalQualification: 'Class 12 or Bachelor’s degree + communication & basic computer skills.',
    recruitingOrg: 'Banking, Telecom, Retail, E-commerce, BPO & Service Sectors',
    examSlug: '',
    summary: 'Client query resolution, service ticketing, onboarding support, and multi-channel communication.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://www.ncs.gov.in',
    verificationSourceNote: 'National Career Service (NCS) occupational portal',
    verificationDate: VERIFICATION_DATE,
  },

  // ---- SELF-EMPLOYMENT (previously EMPTY LEAF) ----
  {
    careerNodeSlug: 'self-employment',
    groupLabel: 'Government-Backed Self-Employment & Micro-Enterprise Pathways',
    roleSlug: 'artisan-craftsperson-pm-vishwakarma',
    title: 'Traditional Artisan / Craftsperson (PM Vishwakarma)',
    shortCode: 'Vishwakarma',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Age ≥18 yrs, engaged in one of 18 notified traditional hand/tool trades (carpentry, blacksmithing, goldsmithing, pottery, tailoring, etc.). No minimum formal degree.',
    recruitingOrg: 'Self-Employed (Ministry of MSME scheme)',
    examSlug: '',
    summary: 'Self-employed traditional trades with ID/certificate, skill training stipend (₹500/day), ₹15,000 toolkit e-voucher, and concessional loans up to ₹3 lakh.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://pmvishwakarma.gov.in',
    verificationSourceNote: 'PM Vishwakarma official scheme portal',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'self-employment',
    groupLabel: 'Government-Backed Self-Employment & Micro-Enterprise Pathways',
    roleSlug: 'micro-enterprise-owner-pmegp',
    title: 'Micro-Enterprise Owner (Manufacturing / Service – PMEGP)',
    shortCode: 'PMEGP',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Age ≥18 yrs; min Class 8 pass required only for manufacturing projects >₹10 lakh or service projects >₹5 lakh. New units only.',
    recruitingOrg: 'Self-Employed (KVIC / Ministry of MSME)',
    examSlug: '',
    summary: 'Setting up a new micro-unit (up to ₹50 lakh manufacturing / ₹20 lakh service) with 15%–35% margin money subsidy.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://www.kviconline.gov.in/pmegpeportal/pmegphome/index.jsp',
    verificationSourceNote: 'KVIC PMEGP & JanSamarth official portals',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'self-employment',
    groupLabel: 'Government-Backed Self-Employment & Micro-Enterprise Pathways',
    roleSlug: 'small-enterprise-mudra-pmmy',
    title: 'Independent Shop / Service / Trade Operator (MUDRA – PMMY)',
    shortCode: 'PMMY',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Indian citizen with viable non-farm income-generating plan and clean credit history (no fixed degree required).',
    recruitingOrg: 'Self-Employed (Banks / MFIs / NBFCs under PMMY)',
    examSlug: '',
    summary: 'Self-employed non-corporate micro-units funded under Shishu (≤₹50k), Kishore (≤₹5 lakh), Tarun (≤₹10 lakh), and Tarun Plus (≤₹20 lakh for repeat borrowers).',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://www.jansamarth.in',
    verificationSourceNote: 'JanSamarth / myScheme PMMY official guidelines',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'self-employment',
    groupLabel: 'Government-Backed Self-Employment & Micro-Enterprise Pathways',
    roleSlug: 'independent-skilled-service-provider',
    title: 'Freelancer / Independent Skilled Service Provider',
    shortCode: '',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Skill/trade certification or domain portfolio (electrical, plumbing, repair, IT, design, tutoring, consulting, etc.).',
    recruitingOrg: 'Self-Employed / Clients / Digital Platforms',
    examSlug: '',
    summary: 'Independent client-based service practice offering technical, creative, educational, or professional services.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://www.skillindia.gov.in',
    verificationSourceNote: 'Skill India / MSDE national skilling ecosystem',
    verificationDate: VERIFICATION_DATE,
  },

  // ---- START UP (previously EMPTY LEAF) ----
  {
    careerNodeSlug: 'start-up',
    groupLabel: 'DPIIT-Recognised Startup & Innovation Tracks',
    roleSlug: 'startup-founder-dpiit',
    title: 'Startup Founder / Co-Founder (DPIIT-Recognised)',
    shortCode: 'Startup',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'No mandatory degree. Eligible entity (Pvt Ltd, LLP, Registered Partnership, or Cooperative Society), ≤10 yrs old, turnover ≤₹200 Cr (2026 DPIIT revision), working on innovation/scalable model.',
    recruitingOrg: 'Self-Founded Venture (Startup India / DPIIT)',
    examSlug: '',
    summary: 'Building and scaling an innovative product or service venture eligible for DPIIT recognition benefits, self-certification, and seed/policy programmes.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://www.dpiit.gov.in',
    verificationSourceNote: 'DPIIT Startup India revised recognition norms (₹200 Cr turnover cap; Co-op Societies added)',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'start-up',
    groupLabel: 'DPIIT-Recognised Startup & Innovation Tracks',
    roleSlug: 'deep-tech-startup-founder',
    title: 'Deep Tech Startup Founder (R&D / Science / Defence)',
    shortCode: 'Deep Tech',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'DPIIT Deep Tech category: up to 20 yrs from incorporation and turnover ≤₹300 Cr; strong technical/R&D team typically from STEM, engineering, or research backgrounds.',
    recruitingOrg: 'Self-Founded R&D Venture / Incubators / iDEX',
    examSlug: '',
    summary: 'Research-intensive, long-gestation ventures in AI, semiconductors, biotech, space, robotics, clean energy, and defence tech.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://www.dpiit.gov.in',
    verificationSourceNote: 'DPIIT / PIB 2026 Deep Tech startup category (20 yrs / ₹300 Cr)',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'start-up',
    groupLabel: 'DPIIT-Recognised Startup & Innovation Tracks',
    roleSlug: 'social-impact-enterprise-founder',
    title: 'Greenfield Entrepreneur (Stand-Up India – SC/ST/Women)',
    shortCode: 'Stand-Up',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Age ≥18 yrs; SC/ST or Woman entrepreneur (≥51% shareholding & controlling stake in non-individual firms); first-time (greenfield) venture.',
    recruitingOrg: 'Self-Founded Enterprise (Scheduled Commercial Banks)',
    examSlug: '',
    summary: 'First-time manufacturing, services, or trading venture supported by bank loans from ₹10 lakh to ₹1 crore.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://www.standupmitra.in',
    verificationSourceNote: 'Stand-Up India official portal (myScheme / SIDBI)',
    verificationDate: VERIFICATION_DATE,
  },

  // ---- BUSINESS (previously EMPTY LEAF) ----
  {
    careerNodeSlug: 'business',
    groupLabel: 'Registered Enterprise & Trade Ownership',
    roleSlug: 'msme-enterprise-owner-udyam',
    title: 'MSME Owner – Manufacturing / Services (Udyam Registered)',
    shortCode: 'MSME',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Free Aadhaar-based Udyam registration (post-Apr 2025 limits: Micro ≤₹2.5 Cr inv / ≤₹10 Cr turnover; Small ≤₹25 Cr / ≤₹100 Cr; Medium ≤₹125 Cr / ≤₹500 Cr). No mandatory degree.',
    recruitingOrg: 'Self-Owned Enterprise (Ministry of MSME)',
    examSlug: '',
    summary: 'Operating a formally registered micro, small, or medium business accessing priority-sector credit, GeM benefits, and MSME schemes.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://udyamregistration.gov.in',
    verificationSourceNote: 'Ministry of MSME / PIB revised classification effective 1 Apr 2025',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'business',
    groupLabel: 'Registered Enterprise & Trade Ownership',
    roleSlug: 'company-llp-director-business-owner',
    title: 'Private Limited Company / LLP Director (MCA Registered)',
    shortCode: 'Director',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Incorporation through Ministry of Corporate Affairs (MCA) + PAN/TAN/GST registration as applicable (no fixed academic degree required).',
    recruitingOrg: 'Self-Owned / Co-Owned Company or LLP',
    examSlug: '',
    summary: 'Running a scaled trading, manufacturing, retail, healthcare, hospitality, or professional services company with limited liability.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://www.mca.gov.in',
    verificationSourceNote: 'Ministry of Corporate Affairs (MCA) official portal',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'business',
    groupLabel: 'Registered Enterprise & Trade Ownership',
    roleSlug: 'export-import-business-owner-dgft',
    title: 'Exporter / Importer (Foreign Trade – IEC Holder)',
    shortCode: 'EXIM',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Importer-Exporter Code (IEC) from DGFT + GST/business entity registration (export turnover excluded from MSME classification cap).',
    recruitingOrg: 'Self-Owned Export/Import Firm',
    examSlug: '',
    summary: 'Cross-border merchandise or services trade, customs compliance, and international buyer/supplier operations.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://www.dgft.gov.in',
    verificationSourceNote: 'Directorate General of Foreign Trade (DGFT) official portal',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'business',
    groupLabel: 'Registered Enterprise & Trade Ownership',
    roleSlug: 'wholesale-retail-distributor',
    title: 'Retail / Wholesale Trader & Distributor (GST Registered)',
    shortCode: 'Trade',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'GST registration above statutory threshold & applicable local trade/sector licenses (e.g., FSSAI for food businesses).',
    recruitingOrg: 'Self-Owned Business / Authorised Distributorship',
    examSlug: '',
    summary: 'Operating retail outlets, regional wholesale supply chains, or authorised FMCG/consumer/industrial dealerships.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://www.gst.gov.in',
    verificationSourceNote: 'GST official portal (gst.gov.in)',
    verificationDate: VERIFICATION_DATE,
  },

  // ---- CONTRACTING (previously EMPTY LEAF) ----
  {
    careerNodeSlug: 'contracting',
    groupLabel: 'Public Works & Government Procurement Contracting',
    roleSlug: 'cpwd-enlisted-contractor',
    title: 'CPWD Enlisted Contractor (Civil / Electrical / Horticulture)',
    shortCode: 'CPWD',
    sectorType: 'PRIVATE',
    serviceGroup: 'Class V to Class I (Super)',
    minQualificationStageCode: '',
    typicalQualification: 'Legal entity + PAN/GST/ITR + financial solvency + prior similar-work experience + qualified Degree/Diploma engineers on payroll (class-specific). Enlisted via CEMS (5-yr validity).',
    recruitingOrg: 'Independent Contractor / Contracting Firm (CPWD CEMS)',
    examSlug: '',
    summary: 'Bidding and executing central government building, road, electrical, and horticulture infrastructure contracts.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://cems.cpwd.gov.in',
    verificationSourceNote: 'CPWD Contractor Enlistment Management System (CEMS) rules',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'contracting',
    groupLabel: 'Public Works & Government Procurement Contracting',
    roleSlug: 'gem-registered-vendor-contractor',
    title: 'Government Supplier / Service Contractor (GeM Seller)',
    shortCode: 'GeM',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Verified seller profile on Government e-Marketplace (GeM) with PAN, bank details, and GSTIN (as applicable).',
    recruitingOrg: 'Independent Vendor / MSME / Firm supplying Govt buyers',
    examSlug: '',
    summary: 'Supplying standardised goods, IT/manpower/maintenance services, and bidding in reverse auctions for Central/State Govt buyers.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://gem.gov.in',
    verificationSourceNote: 'Government e-Marketplace (GeM) official portal',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'contracting',
    groupLabel: 'Public Works & Government Procurement Contracting',
    roleSlug: 'cppp-etender-contractor',
    title: 'Public Infrastructure & Works Bidder (CPPP / e-Procurement)',
    shortCode: 'CPPP',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Class III Digital Signature Certificate (DSC), entity registration (PAN/GST), and tender-specific technical/financial credentials.',
    recruitingOrg: 'Contracting Firms bidding on Central Ministry / PSU Tenders',
    examSlug: '',
    summary: 'Participating in digital tenders across central ministries, CPSEs, and public infrastructure agencies.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://eprocure.gov.in',
    verificationSourceNote: 'Central Public Procurement Portal (CPPP) official portal',
    verificationDate: VERIFICATION_DATE,
  },
];

async function main() {
  const careers = JSON.parse(await fs.readFile(CAREERS_PATH, 'utf8'));
  const stages = JSON.parse(await fs.readFile(STAGES_PATH, 'utf8'));
  const p1ExamCsv = await fs.readFile(PHASE1_EXAMS_PATH, 'utf8');
  const p1RoleCsv = await fs.readFile(PHASE1_ROLES_PATH, 'utf8');

  const validNodeSlugs = new Set(careers.nodes.map((n) => n.slug));
  const existingExamSlugs = new Set([
    ...careers.exams.map((e) => e.slug),
    ...extractFirstColSlugs(p1ExamCsv),
  ]);
  const existingRoleSlugs = new Set([
    ...careers.roles.map((r) => r.slug),
    ...extractNamedCol(p1RoleCsv, 'roleSlug'),
  ]);
  const validStageCodes = new Set(stages.map((s) => s.code));

  const newExamSlugs = new Set();
  const errors = [];

  for (const e of exams) {
    if (newExamSlugs.has(e.examSlug)) errors.push(`Duplicate Phase 2 examSlug: ${e.examSlug}`);
    newExamSlugs.add(e.examSlug);
    if (existingExamSlugs.has(e.examSlug)) errors.push(`Exam already in DB/Phase1: ${e.examSlug}`);
    if (!validStageCodes.has(e.minEntryStageCode)) errors.push(`Invalid stage on exam ${e.examSlug}: ${e.minEntryStageCode}`);
    if (!e.officialWebsiteUrl.startsWith('https://')) errors.push(`Invalid URL on exam ${e.examSlug}: ${e.officialWebsiteUrl}`);
  }

  const allExamSlugs = new Set([...existingExamSlugs, ...newExamSlugs]);
  const newRoleSlugs = new Set();

  for (const r of roles) {
    if (newRoleSlugs.has(r.roleSlug)) errors.push(`Duplicate Phase 2 roleSlug: ${r.roleSlug}`);
    newRoleSlugs.add(r.roleSlug);
    if (existingRoleSlugs.has(r.roleSlug)) errors.push(`Role already in DB/Phase1: ${r.roleSlug}`);
    if (!validNodeSlugs.has(r.careerNodeSlug)) errors.push(`Unknown careerNodeSlug on role ${r.roleSlug}: ${r.careerNodeSlug}`);
    if (!VALID_SECTORS.has(r.sectorType)) errors.push(`Invalid sectorType on role ${r.roleSlug}: ${r.sectorType}`);
    if (r.minQualificationStageCode && !validStageCodes.has(r.minQualificationStageCode)) {
      errors.push(`Invalid stage on role ${r.roleSlug}: ${r.minQualificationStageCode}`);
    }
    if (r.examSlug && !allExamSlugs.has(r.examSlug)) {
      errors.push(`Unknown examSlug on role ${r.roleSlug}: ${r.examSlug}`);
    }
    if (!r.officialWebsiteUrl.startsWith('https://')) errors.push(`Invalid URL on role ${r.roleSlug}: ${r.officialWebsiteUrl}`);
  }

  if (errors.length > 0) {
    throw new Error(`Phase 2 CSV validation failed:\n${errors.join('\n')}`);
  }

  const targetLeaves = ['technician', 'general-service', 'self-employment', 'start-up', 'business', 'contracting'];
  const coverageRows = targetLeaves.map((slug) => {
    const node = careers.nodes.find((n) => n.slug === slug);
    const added = roles.filter((r) => r.careerNodeSlug === slug).length;
    return {
      careerNodeSlug: slug,
      nodeName: node?.name || slug,
      rolesBefore: 0,
      rolesAddedPhase2: added,
      statusAfterPhase2: added > 0 ? 'FILLED_PHASE_2' : 'PENDING',
    };
  });

  await fs.mkdir(OUT_DIR, { recursive: true });

  const roleHeaders = [
    'careerNodeSlug',
    'groupLabel',
    'roleSlug',
    'title',
    'shortCode',
    'sectorType',
    'serviceGroup',
    'minQualificationStageCode',
    'typicalQualification',
    'recruitingOrg',
    'examSlug',
    'summary',
    'payInfoVerified',
    'officialWebsiteUrl',
    'verificationSourceNote',
    'verificationDate',
  ];

  const examHeaders = [
    'examSlug',
    'existingInDb',
    'name',
    'shortName',
    'conductingBody',
    'minEntryStageCode',
    'postsSummary',
    'indicativeBasicPayInr',
    'payDisplayText',
    'eligibleBranches',
    'eligibilitySummary',
    'officialWebsiteUrl',
    'verificationSourceNote',
    'verificationDate',
  ];

  const coverageHeaders = [
    'careerNodeSlug',
    'nodeName',
    'rolesBefore',
    'rolesAddedPhase2',
    'statusAfterPhase2',
  ];

  await fs.writeFile(path.join(OUT_DIR, 'phase2_national_career_roles.csv'), toCsv(roleHeaders, roles), 'utf8');
  await fs.writeFile(path.join(OUT_DIR, 'phase2_national_competitive_exams.csv'), toCsv(examHeaders, exams), 'utf8');
  await fs.writeFile(path.join(OUT_DIR, 'phase2_coverage_summary.csv'), toCsv(coverageHeaders, coverageRows), 'utf8');

  console.log(JSON.stringify({
    status: 'OK',
    outputDir: OUT_DIR,
    rolesCount: roles.length,
    examsCount: exams.length,
    phase2LeavesFilled: coverageRows.filter((r) => r.statusAfterPhase2 === 'FILLED_PHASE_2').length,
    remainingLeavesForPhase3AndState: 10,
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
