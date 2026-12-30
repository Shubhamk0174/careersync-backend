/**
 * Phase 3 National-Level / General Career Data Research Generator (CSV for Review).
 *
 * Covers the 9 remaining national empty leaf nodes:
 *   Fine Arts: fine-arts-dance, fine-arts-sculpture, fine-arts-painting,
 *              fine-arts-singing, fine-arts-script-writing
 *   Sports & Games: sports-and-games-sports-athletics, sports-and-games-games-cricket,
 *                   sports-and-games-games-hockey, sports-and-games-games-football
 *
 * Outputs Excel-ready UTF-8-BOM CSV files under `docs/career_research/`.
 * Does NOT modify `careers.json` or the live database until user reviews/approves.
 *
 * Usage (from `d:/CarrerSync/backend`):
 *   node scripts/import/generate_phase3_career_csvs.mjs
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const CAREERS_PATH = path.join(ROOT, 'prisma/seed/data/careers.json');
const STAGES_PATH = path.join(ROOT, 'prisma/seed/data/education_stages.json');
const P1_EXAMS = path.join(ROOT, 'docs/career_research/phase1_national_competitive_exams.csv');
const P2_EXAMS = path.join(ROOT, 'docs/career_research/phase2_national_competitive_exams.csv');
const P1_ROLES = path.join(ROOT, 'docs/career_research/phase1_national_career_roles.csv');
const P2_ROLES = path.join(ROOT, 'docs/career_research/phase2_national_career_roles.csv');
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

function extractNamedCol(csvText, colName) {
  const lines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  if (lines.length === 0) return new Set();
  const headers = lines[0].split(',');
  const idx = headers.indexOf(colName);
  if (idx === -1) return new Set();
  const out = new Set();
  for (const line of lines.slice(1)) {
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
// VERIFIED NATIONAL-LEVEL EXAMS / AUDITIONS / CERTIFICATIONS (PHASE 3)
// ============================================================================
const exams = [
  {
    examSlug: 'ftii-srfti-jet',
    existingInDb: 'NO',
    name: 'FTII–SRFTI Joint Entrance Test (JET)',
    shortName: 'JET (FTII/SRFTI)',
    conductingBody: 'FTII Pune & SRFTI Kolkata',
    minEntryStageCode: 'UNDERGRADUATE',
    postsSummary: 'Admission to PG Diploma programmes including Screenwriting (Film, TV & Web Series) and Direction & Screenplay Writing',
    indicativeBasicPayInr: '',
    payDisplayText: '',
    eligibleBranches: 'Any discipline',
    eligibilitySummary: 'Bachelor’s degree in any discipline from a recognised university (final-year students eligible provisionally). Minimum age 21 yrs; no upper age limit. Written test followed by orientation/interview.',
    officialWebsiteUrl: 'https://ftii.ac.in',
    verificationSourceNote: 'FTII Pune (ftii.ac.in) & SRFTI Kolkata (srfti.ac.in) official admission guidelines',
    verificationDate: VERIFICATION_DATE,
  },
  {
    examSlug: 'nsd-diploma-admission',
    existingInDb: 'NO',
    name: 'National School of Drama (NSD) Diploma Admission & Audition',
    shortName: 'NSD Audition',
    conductingBody: 'National School of Drama (NSD)',
    minEntryStageCode: 'UNDERGRADUATE',
    postsSummary: '3-Year Full-Time Residential Diploma in Dramatics (New Delhi) & 1-Year Certificate courses (regional centres)',
    indicativeBasicPayInr: '',
    payDisplayText: '',
    eligibleBranches: 'Any discipline + theatre production experience',
    eligibilitySummary: 'Graduation in any discipline + participation in at least 6 theatre productions (3-yr Diploma) or 4 plays (1-yr Certificate), working knowledge of Hindi or English, age generally 18–30 yrs (+relaxations).',
    officialWebsiteUrl: 'https://nsd.gov.in',
    verificationSourceNote: 'NSD official admission guidelines',
    verificationDate: VERIFICATION_DATE,
  },
  {
    examSlug: 'prasar-bharati-audition',
    existingInDb: 'NO',
    name: 'Prasar Bharati (AIR & Doordarshan) Artist Audition & Gradation',
    shortName: 'AIR / DD Audition',
    conductingBody: 'Prasar Bharati (All India Radio & Doordarshan)',
    minEntryStageCode: '',
    postsSummary: 'Professional broadcasting artist gradation (B, B-High, A, Top) for Classical/Folk/Light Music & Dance',
    indicativeBasicPayInr: '',
    payDisplayText: '',
    eligibleBranches: 'Classical/Folk/Light Music & Classical/Folk Dance',
    eligibilitySummary: 'Open to Indian citizens (no upper age limit for general music/dance auditions; junior/juvenile brackets exist). Top grade requires holding A grade in that genre for min 10 yrs. Upgrade cooling period typically 1 yr.',
    officialWebsiteUrl: 'https://prasarbharati.gov.in',
    verificationSourceNote: 'Prasar Bharati / AIR & Doordarshan official audition guidelines',
    verificationDate: VERIFICATION_DATE,
  },
  {
    examSlug: 'culture-young-artists-scholarship',
    existingInDb: 'NO',
    name: 'Ministry of Culture Scholarship to Young Artists (SYA)',
    shortName: 'Young Artists Scholarship',
    conductingBody: 'Ministry of Culture / CCRT',
    minEntryStageCode: '',
    postsSummary: '400 scholarships/year (₹5,000/month for 2 years) for advanced training in Music, Dance, Theatre, Visual Arts & Folk Arts',
    indicativeBasicPayInr: '',
    payDisplayText: '',
    eligibleBranches: 'Classical/Light Music, Classical/Folk Dance, Painting, Sculpture, Graphics, Theatre',
    eligibilitySummary: 'Indian nationals aged 18–25 yrs (exact DOB window per annual batch) with min 5 years of training under a recognised Guru or reputed institution; must practise min 3 hrs/day during award tenure.',
    officialWebsiteUrl: 'https://indiaculture.gov.in',
    verificationSourceNote: 'Ministry of Culture (indiaculture.gov.in / culture.gov.in) & PIB official scheme guidelines',
    verificationDate: VERIFICATION_DATE,
  },
  {
    examSlug: 'sai-nsnis-diploma-coaching',
    existingInDb: 'NO',
    name: 'SAI NSNIS Patiala – Diploma in Sports Coaching',
    shortName: 'NSNIS Patiala',
    conductingBody: 'Sports Authority of India (NSNIS Patiala)',
    minEntryStageCode: 'CLASS_12',
    postsSummary: 'Recognised Diploma Course in Sports Coaching across Patiala, Bengaluru, Kolkata & Thiruvananthapuram centres',
    indicativeBasicPayInr: '',
    payDisplayText: '',
    eligibleBranches: 'Recognised sports disciplines + Senior National/International/Inter-University participation',
    eligibilitySummary: 'Eligibility varies by route (direct admission for outstanding/past champion athletes or regular route with academic + sports achievement criteria). Admission via verification, test, physical fitness & skill assessment.',
    officialWebsiteUrl: 'https://nsnis.org',
    verificationSourceNote: 'SAI NSNIS Patiala official portal (dipsc.nsnis.in / sportsauthorityofindia.nic.in)',
    verificationDate: VERIFICATION_DATE,
  },
  {
    examSlug: 'lnipe-nsu-sports-admission',
    existingInDb: 'NO',
    name: 'LNIPE / NSU Manipur Sports Coaching Programmes',
    shortName: 'LNIPE / NSU',
    conductingBody: 'LNIPE Gwalior & National Sports University (NSU) Manipur',
    minEntryStageCode: 'CLASS_12',
    postsSummary: 'B.Sc./M.Sc. Sports Coaching (NSU — 4-yr B.Sc. equivalent to NSNIS PG Diploma) & DSC/PGDSC (LNIPE)',
    indicativeBasicPayInr: '',
    payDisplayText: '',
    eligibleBranches: 'Sports coaching, physical education & sports sciences',
    eligibilitySummary: 'LNIPE PGDSC: Graduation (45%; 40% SC/ST) + Inter-University/National participation. NSU PG Coaching: relevant Bachelor’s (50%; 45% SC/ST) + NSUEE written, skill & interview. Verify yearly brochures.',
    officialWebsiteUrl: 'https://www.nsu.ac.in',
    verificationSourceNote: 'NSU Manipur (nsu.ac.in) & LNIPE Gwalior (lnipe.edu.in) official portals',
    verificationDate: VERIFICATION_DATE,
  },
  {
    examSlug: 'aiff-coach-education',
    existingInDb: 'NO',
    name: 'AIFF Coach Education Pathway (D Certificate to AFC Pro Diploma)',
    shortName: 'AIFF Coaching',
    conductingBody: 'All India Football Federation (AIFF)',
    minEntryStageCode: '',
    postsSummary: 'Progressive national/AFC football coaching certification (AIFF D → AFC C → B → A → Pro Diploma)',
    indicativeBasicPayInr: '',
    payDisplayText: '',
    eligibleBranches: 'Football players, coaches & physical educators',
    eligibilitySummary: 'Entry begins with AIFF D Certificate; progression to AFC C, B, A, and Pro Diplomas requires holding prior certifications and prescribed active coaching experience per AIFF/AFC guidelines.',
    officialWebsiteUrl: 'https://the-aiff.com',
    verificationSourceNote: 'All India Football Federation official Coach Education portal',
    verificationDate: VERIFICATION_DATE,
  },
];

// ============================================================================
// VERIFIED NATIONAL-LEVEL CAREER ROLES (PHASE 3 — 9 EMPTY LEAF NODES)
// ============================================================================
const roles = [
  // ---- FINE ARTS > DANCE ----
  {
    careerNodeSlug: 'fine-arts-dance',
    groupLabel: 'Performing & Cultural Institutions',
    roleSlug: 'classical-folk-dancer-doordarshan',
    title: 'Classical / Folk Dancer & Performing Artist',
    shortCode: 'Dancer',
    sectorType: 'MIXED',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Long-term Guru-Shishya / academy training (e.g., 5+ yrs for Ministry of Culture Young Artists Scholarship); optional BA/MA Performing Arts or Doordarshan artist gradation.',
    recruitingOrg: 'Independent / Cultural Troupes / Doordarshan Empanelment / Academies',
    examSlug: 'prasar-bharati-audition',
    summary: 'Stage, festival, broadcasting, and cultural-exchange performances in Indian classical (Bharatanatyam, Kathak, Odissi, Kuchipudi, Kathakali, Manipuri, Mohiniyattam, Sattriya) and folk traditions.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://prasarbharati.gov.in',
    verificationSourceNote: 'Prasar Bharati Doordarshan Dance Audition & Sangeet Natak Akademi framework',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'fine-arts-dance',
    groupLabel: 'Performing & Cultural Institutions',
    roleSlug: 'choreographer-dance-educator',
    title: 'Choreographer / Dance Educator',
    shortCode: '',
    sectorType: 'MIXED',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Diploma/Degree in Dance/Performing Arts or recognised training + portfolio/experience (Ministry of Culture SYA supports advanced training age 18–25).',
    recruitingOrg: 'Dance Academies, Film/TV/Stage Productions, Schools & Universities',
    examSlug: 'culture-young-artists-scholarship',
    summary: 'Designing choreography for stage, cinema, TV, and events, or teaching classical/contemporary dance.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://sangeetnatak.gov.in',
    verificationSourceNote: 'Sangeet Natak Akademi & Ministry of Culture (indiaculture.gov.in)',
    verificationDate: VERIFICATION_DATE,
  },

  // ---- FINE ARTS > SCULPTURE ----
  {
    careerNodeSlug: 'fine-arts-sculpture',
    groupLabel: 'Visual Arts, Public Art & Heritage',
    roleSlug: 'sculptor-fine-arts',
    title: 'Sculptor / 3D Visual Artist',
    shortCode: 'Sculptor',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'BFA / MFA in Sculpture (optional via CUET UG/PG) or apprenticeship/portfolio; Ministry of Culture SYA supports eligible young artists (5+ yrs training).',
    recruitingOrg: 'Independent Studio / Galleries / Architecture & Public Art Commissions',
    examSlug: 'culture-young-artists-scholarship',
    summary: 'Creating stone, bronze, wood, ceramic, clay, and mixed-media sculptures for exhibitions, architecture, and cultural commissions.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://lalitkala.gov.in',
    verificationSourceNote: 'Lalit Kala Akademi & Ministry of Culture SYA guidelines',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'fine-arts-sculpture',
    groupLabel: 'Visual Arts, Public Art & Heritage',
    roleSlug: 'museum-heritage-conservator-sculptural',
    title: 'Art Conservator / Restorer (Sculpture & Heritage)',
    shortCode: '',
    sectorType: 'MIXED',
    serviceGroup: '',
    minQualificationStageCode: 'UNDERGRADUATE',
    typicalQualification: 'BFA / B.Sc. Chemistry / Archaeology / History + specialised PG/training in Art Conservation & Restoration.',
    recruitingOrg: 'Museums, ASI, Cultural Trusts & Private Conservation Studios',
    examSlug: '',
    summary: 'Preservation, structural conservation, and documentation of stone, metal, and museum art objects.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://indiaculture.gov.in',
    verificationSourceNote: 'Ministry of Culture heritage ecosystem',
    verificationDate: VERIFICATION_DATE,
  },

  // ---- FINE ARTS > PAINTING ----
  {
    careerNodeSlug: 'fine-arts-painting',
    groupLabel: 'Visual Arts & Illustration',
    roleSlug: 'fine-artist-painter',
    title: 'Painter / Fine Artist',
    shortCode: 'Painter',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'BFA / MFA in Painting (e.g., via CUET UG/PG) or strong exhibition portfolio; eligible young artists may apply for Ministry of Culture SYA.',
    recruitingOrg: 'Independent Studio / Galleries / Residencies / Commissions',
    examSlug: 'culture-young-artists-scholarship',
    summary: 'Original painting, contemporary visual art, gallery exhibitions, and commissioned fine art works.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://lalitkala.gov.in',
    verificationSourceNote: 'Lalit Kala Akademi & Ministry of Culture SYA guidelines',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'fine-arts-painting',
    groupLabel: 'Visual Arts & Illustration',
    roleSlug: 'illustrator-concept-artist',
    title: 'Illustrator / Concept Artist',
    shortCode: '',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Portfolio-led; BFA / Design (B.Des.) / Animation degrees commonly pursued.',
    recruitingOrg: 'Publishing Houses, Animation/Gaming Studios, Agencies & Freelance',
    examSlug: '',
    summary: 'Creating editorial, book, advertising, film/game concept art, and digital illustrations.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://www.ncs.gov.in',
    verificationSourceNote: 'National Career Service (NCS) creative occupations; pay varies by employer/commission',
    verificationDate: VERIFICATION_DATE,
  },

  // ---- FINE ARTS > SINGING ----
  {
    careerNodeSlug: 'fine-arts-singing',
    groupLabel: 'Vocal Music, Broadcasting & Performance',
    roleSlug: 'classical-vocalist-air-artist',
    title: 'Classical / Light / Folk Vocalist (AIR Graded Artist)',
    shortCode: 'Vocalist',
    sectorType: 'MIXED',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Formal Hindustani/Carnatic/Light/Folk vocal training + All India Radio (Prasar Bharati) gradation audition for broadcasting (no upper age limit).',
    recruitingOrg: 'Independent / Concerts / Prasar Bharati (AIR) Empanelment',
    examSlug: 'prasar-bharati-audition',
    summary: 'Concert, devotional, folk, and broadcast vocal performances across classical (Hindustani/Carnatic) and light traditions.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://prasarbharati.gov.in',
    verificationSourceNote: 'Prasar Bharati / All India Radio official music audition guidelines',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'fine-arts-singing',
    groupLabel: 'Vocal Music, Broadcasting & Performance',
    roleSlug: 'playback-session-singer-music-educator',
    title: 'Playback / Session Singer & Vocal Educator',
    shortCode: '',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Vocal training & portfolio (Degree/Diploma in Music helpful for teaching in schools/universities).',
    recruitingOrg: 'Film/OTT/Music Industry, Studios, Academies & Educational Institutes',
    examSlug: 'culture-young-artists-scholarship',
    summary: 'Studio recording for cinema/digital media, live stage shows, jingles, and formal vocal training.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://sangeetnatak.gov.in',
    verificationSourceNote: 'Sangeet Natak Akademi performing arts ecosystem',
    verificationDate: VERIFICATION_DATE,
  },

  // ---- FINE ARTS > SCRIPT WRITING ----
  {
    careerNodeSlug: 'fine-arts-script-writing',
    groupLabel: 'Film, TV, OTT & Theatre Writing',
    roleSlug: 'screenwriter-film-tv-ott',
    title: 'Screenwriter / Scriptwriter (Film, TV & Web Series)',
    shortCode: 'Screenwriter',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Portfolio-led; formal PG Diploma in Screenwriting available at FTII Pune & SRFTI Kolkata via JET (requires Bachelor’s degree, min age 21).',
    recruitingOrg: 'Film/OTT Production Houses, Broadcasters, Agencies & Freelance',
    examSlug: 'ftii-srfti-jet',
    summary: 'Writing stories, screenplays, dialogues, and episodic scripts for feature films, TV, web series, and documentaries.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://ftii.ac.in',
    verificationSourceNote: 'FTII Pune (ftii.ac.in) & SRFTI Kolkata (srfti.ac.in) official JET portals',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'fine-arts-script-writing',
    groupLabel: 'Film, TV, OTT & Theatre Writing',
    roleSlug: 'playwright-theatre-director',
    title: 'Playwright / Theatre Script & Drama Practitioner',
    shortCode: 'Theatre',
    sectorType: 'MIXED',
    serviceGroup: '',
    minQualificationStageCode: 'UNDERGRADUATE',
    typicalQualification: 'Graduation + theatre production experience (NSD 3-yr Diploma requires ≥6 plays; 1-yr Certificate requires ≥4 plays).',
    recruitingOrg: 'Theatre Repertories, NSD, Cultural Institutions & Independent Groups',
    examSlug: 'nsd-diploma-admission',
    summary: 'Writing, adapting, and staging dramatic works for theatre festivals, cultural bodies, and media.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://nsd.gov.in',
    verificationSourceNote: 'National School of Drama (NSD) official admission guidelines',
    verificationDate: VERIFICATION_DATE,
  },

  // ---- SPORTS > ATHLETICS ----
  {
    careerNodeSlug: 'sports-and-games-sports-athletics',
    groupLabel: 'Competitive Athlete, Quota & Coaching Pathways',
    roleSlug: 'track-field-athlete-sports-quota',
    title: 'Track & Field Athlete (National / Sports Quota Pathway)',
    shortCode: 'Athletics',
    sectorType: 'MIXED',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Recognised AFI/State/National championship achievements; meritorious athletes eligible for DoPT Central Govt, Railway (RRC), Defence & CAPF sports quota recruitment.',
    recruitingOrg: 'AFI / SAI / Indian Railways / Armed Forces / CAPFs / Central Govt',
    examSlug: '',
    summary: 'Competitive sprinting, middle/long-distance running, jumps, throws, and combined events with government sports-quota employment pathways.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://indianathletics.in',
    verificationSourceNote: 'Athletics Federation of India (AFI) & DoPT 65-discipline sports quota framework',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'sports-and-games-sports-athletics',
    groupLabel: 'Competitive Athlete, Quota & Coaching Pathways',
    roleSlug: 'athletics-coach-technical-official',
    title: 'Athletics Coach / Technical Official',
    shortCode: 'Coach',
    sectorType: 'MIXED',
    serviceGroup: '',
    minQualificationStageCode: 'CLASS_12',
    typicalQualification: 'SAI NSNIS Patiala Diploma in Sports Coaching / LNIPE DSC-PGDSC / NSU B.Sc.-M.Sc. Sports Coaching, or AFI coach/official certification.',
    recruitingOrg: 'SAI, State Sports Departments, Railways, Schools, Universities & Academies',
    examSlug: 'sai-nsnis-diploma-coaching',
    summary: 'Training track & field athletes, periodisation/fitness planning, and officiating certified competitions.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://nsnis.org',
    verificationSourceNote: 'SAI NSNIS Patiala (nsnis.org), LNIPE & AFI official portals',
    verificationDate: VERIFICATION_DATE,
  },

  // ---- SPORTS > CRICKET ----
  {
    careerNodeSlug: 'sports-and-games-games-cricket',
    groupLabel: 'Player, Match Official & Coaching Pathways',
    roleSlug: 'professional-cricketer-sports-quota',
    title: 'Domestic / National Cricketer (BCCI & Sports Quota Pathway)',
    shortCode: 'Cricket',
    sectorType: 'MIXED',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Progression via district/state associations affiliated with BCCI; eligible for Central Govt (DoPT), Railways, PSUs & institutional teams under sports quota.',
    recruitingOrg: 'State Cricket Associations / BCCI / Railways / PSUs / Franchises',
    examSlug: '',
    summary: 'Competitive cricket pathway across age-group, domestic first-class/List A/T20, national, and institutional squads.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://www.bcci.tv',
    verificationSourceNote: 'BCCI official portal & DoPT 65-discipline sports quota framework',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'sports-and-games-games-cricket',
    groupLabel: 'Player, Match Official & Coaching Pathways',
    roleSlug: 'cricket-umpire-coach-bcci',
    title: 'Cricket Umpire / Coach (BCCI & State Association Pathway)',
    shortCode: 'Umpire/Coach',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'Registration through affiliated State Cricket Associations for BCCI Level 1 & Level 2 umpiring exams/workshops or coaching certification.',
    recruitingOrg: 'State Cricket Associations / BCCI / Academies',
    examSlug: '',
    summary: 'Officiating domestic/national matches or coaching players in technique, tactics, and conditioning.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://www.bcci.tv',
    verificationSourceNote: 'BCCI official umpiring & coaching pathway',
    verificationDate: VERIFICATION_DATE,
  },

  // ---- SPORTS > HOCKEY ----
  {
    careerNodeSlug: 'sports-and-games-games-hockey',
    groupLabel: 'Player, Coach & Technical Official Pathways',
    roleSlug: 'field-hockey-player-sports-quota',
    title: 'Field Hockey Player (National / Sports Quota Pathway)',
    shortCode: 'Hockey',
    sectorType: 'MIXED',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'State/National championships affiliated with Hockey India; eligible for DoPT Central Govt, Railway (RRC), Armed Forces & CAPF sports quota recruitment.',
    recruitingOrg: 'Hockey India / SAI / Indian Railways / Armed Forces / CAPFs / PSUs',
    examSlug: '',
    summary: 'Competitive field hockey across state, national, institutional, and international representation.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://www.hockeyindia.org',
    verificationSourceNote: 'Hockey India official portal & DoPT 65-discipline sports quota framework',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'sports-and-games-games-hockey',
    groupLabel: 'Player, Coach & Technical Official Pathways',
    roleSlug: 'hockey-coach-umpire-official',
    title: 'Hockey Coach / Umpire / Technical Official',
    shortCode: 'Coach/Official',
    sectorType: 'MIXED',
    serviceGroup: '',
    minQualificationStageCode: 'CLASS_12',
    typicalQualification: 'Hockey India coaching/umpiring/technical official programmes, or NSNIS Patiala / NSU / LNIPE sports coaching qualifications.',
    recruitingOrg: 'Hockey India, SAI, Academies, Schools & Universities',
    examSlug: 'lnipe-nsu-sports-admission',
    summary: 'Coaching youth/senior squads, tournament officiating, and sports science-backed athlete development.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://www.hockeyindia.org',
    verificationSourceNote: 'Hockey India, NSU Manipur & LNIPE Gwalior official portals',
    verificationDate: VERIFICATION_DATE,
  },

  // ---- SPORTS > FOOTBALL ----
  {
    careerNodeSlug: 'sports-and-games-games-football',
    groupLabel: 'Player, Coach & Referee Pathways',
    roleSlug: 'football-player-sports-quota',
    title: 'Football Player (Club / National / Sports Quota Pathway)',
    shortCode: 'Football',
    sectorType: 'MIXED',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'State association / AIFF youth & senior competitions; eligible for DoPT Central Govt, Railways, Armed Forces & CAPF sports quota recruitment.',
    recruitingOrg: 'Clubs / State Associations / AIFF / Railways / Armed Forces / CAPFs',
    examSlug: '',
    summary: 'Competitive football across grassroots, state/national leagues, institutional teams, and national squads.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://the-aiff.com',
    verificationSourceNote: 'All India Football Federation (AIFF) & DoPT 65-discipline sports quota framework',
    verificationDate: VERIFICATION_DATE,
  },
  {
    careerNodeSlug: 'sports-and-games-games-football',
    groupLabel: 'Player, Coach & Referee Pathways',
    roleSlug: 'football-coach-aiff-licensed',
    title: 'AIFF-Licensed Football Coach / Referee',
    shortCode: 'AIFF Coach',
    sectorType: 'PRIVATE',
    serviceGroup: '',
    minQualificationStageCode: '',
    typicalQualification: 'AIFF Coach Education pathway (AIFF D Certificate → AFC C, B, A, Pro Diplomas) or AIFF/state refereeing certification.',
    recruitingOrg: 'Football Clubs, Academies, Schools, Universities & State Associations',
    examSlug: 'aiff-coach-education',
    summary: 'Structured grassroots to professional football coaching, tactical analysis, and match officiating.',
    payInfoVerified: '',
    officialWebsiteUrl: 'https://the-aiff.com',
    verificationSourceNote: 'AIFF official Coach Education portal',
    verificationDate: VERIFICATION_DATE,
  },
];

async function main() {
  const careers = JSON.parse(await fs.readFile(CAREERS_PATH, 'utf8'));
  const stages = JSON.parse(await fs.readFile(STAGES_PATH, 'utf8'));
  const p1ExamCsv = await fs.readFile(P1_EXAMS, 'utf8');
  const p2ExamCsv = await fs.readFile(P2_EXAMS, 'utf8');
  const p1RoleCsv = await fs.readFile(P1_ROLES, 'utf8');
  const p2RoleCsv = await fs.readFile(P2_ROLES, 'utf8');

  const validNodeSlugs = new Set(careers.nodes.map((n) => n.slug));
  const existingExamSlugs = new Set([
    ...careers.exams.map((e) => e.slug),
    ...extractNamedCol(p1ExamCsv, 'examSlug'),
    ...extractNamedCol(p2ExamCsv, 'examSlug'),
  ]);
  const existingRoleSlugs = new Set([
    ...careers.roles.map((r) => r.slug),
    ...extractNamedCol(p1RoleCsv, 'roleSlug'),
    ...extractNamedCol(p2RoleCsv, 'roleSlug'),
  ]);
  const validStageCodes = new Set(stages.map((s) => s.code));

  const newExamSlugs = new Set();
  const errors = [];

  for (const e of exams) {
    if (newExamSlugs.has(e.examSlug)) errors.push(`Duplicate Phase 3 examSlug: ${e.examSlug}`);
    newExamSlugs.add(e.examSlug);
    if (existingExamSlugs.has(e.examSlug)) errors.push(`Exam already in DB/P1/P2: ${e.examSlug}`);
    if (e.minEntryStageCode && !validStageCodes.has(e.minEntryStageCode)) {
      errors.push(`Invalid stage on exam ${e.examSlug}: ${e.minEntryStageCode}`);
    }
    if (!e.officialWebsiteUrl.startsWith('https://')) errors.push(`Invalid URL on exam ${e.examSlug}: ${e.officialWebsiteUrl}`);
  }

  const allExamSlugs = new Set([...existingExamSlugs, ...newExamSlugs]);
  const newRoleSlugs = new Set();

  for (const r of roles) {
    if (newRoleSlugs.has(r.roleSlug)) errors.push(`Duplicate Phase 3 roleSlug: ${r.roleSlug}`);
    newRoleSlugs.add(r.roleSlug);
    if (existingRoleSlugs.has(r.roleSlug)) errors.push(`Role already in DB/P1/P2: ${r.roleSlug}`);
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
    throw new Error(`Phase 3 CSV validation failed:\n${errors.join('\n')}`);
  }

  const targetLeaves = [
    'fine-arts-dance',
    'fine-arts-sculpture',
    'fine-arts-painting',
    'fine-arts-singing',
    'fine-arts-script-writing',
    'sports-and-games-sports-athletics',
    'sports-and-games-games-cricket',
    'sports-and-games-games-hockey',
    'sports-and-games-games-football',
  ];
  const coverageRows = targetLeaves.map((slug) => {
    const node = careers.nodes.find((n) => n.slug === slug);
    const added = roles.filter((r) => r.careerNodeSlug === slug).length;
    return {
      careerNodeSlug: slug,
      nodeName: node?.name || slug,
      rolesBefore: 0,
      rolesAddedPhase3: added,
      statusAfterPhase3: added > 0 ? 'FILLED_PHASE_3' : 'PENDING',
    };
  });

  // Also emit combined summary across ALL 31 previously empty leaves
  const byParent = new Map();
  for (const n of careers.nodes) {
    const k = n.parentSlug || '__ROOT__';
    if (!byParent.has(k)) byParent.set(k, []);
    byParent.get(k).push(n);
  }
  const existingRoleCount = new Map();
  for (const nr of careers.nodeRoles) {
    existingRoleCount.set(nr.careerNodeSlug, (existingRoleCount.get(nr.careerNodeSlug) || 0) + 1);
  }
  const countByCol = (csvText) => {
    const m = new Map();
    const lines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
    const headers = lines[0].split(',');
    const idx = headers.indexOf('careerNodeSlug');
    for (const line of lines.slice(1)) {
      const slug = line.split(',')[idx].replace(/^"|"$/g, '');
      m.set(slug, (m.get(slug) || 0) + 1);
    }
    return m;
  };
  const p1Counts = countByCol(p1RoleCsv);
  const p2Counts = countByCol(p2RoleCsv);
  const p3Counts = new Map();
  for (const r of roles) p3Counts.set(r.careerNodeSlug, (p3Counts.get(r.careerNodeSlug) || 0) + 1);

  const emptyLeavesOriginal = careers.nodes.filter(
    (n) =>
      !(byParent.get(n.slug) || []).length &&
      !(existingRoleCount.get(n.slug) || 0) &&
      !((n.metadata && n.metadata.branchGuides) || []).length,
  );
  const allCoverageRows = emptyLeavesOriginal.map((n) => {
    const p1 = p1Counts.get(n.slug) || 0;
    const p2 = p2Counts.get(n.slug) || 0;
    const p3 = p3Counts.get(n.slug) || 0;
    const total = p1 + p2 + p3;
    return {
      careerNodeSlug: n.slug,
      nodeName: n.name,
      rolesPhase1: p1,
      rolesPhase2: p2,
      rolesPhase3: p3,
      totalNewRoles: total,
      status: total > 0 ? 'FILLED_IN_CSV' : 'DEFERRED_STATE_LEVEL',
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

  await fs.writeFile(path.join(OUT_DIR, 'phase3_national_career_roles.csv'), toCsv(roleHeaders, roles), 'utf8');
  await fs.writeFile(path.join(OUT_DIR, 'phase3_national_competitive_exams.csv'), toCsv(examHeaders, exams), 'utf8');
  await fs.writeFile(
    path.join(OUT_DIR, 'phase3_coverage_summary.csv'),
    toCsv(['careerNodeSlug', 'nodeName', 'rolesBefore', 'rolesAddedPhase3', 'statusAfterPhase3'], coverageRows),
    'utf8',
  );
  await fs.writeFile(
    path.join(OUT_DIR, 'all_phases_national_coverage.csv'),
    toCsv(['careerNodeSlug', 'nodeName', 'rolesPhase1', 'rolesPhase2', 'rolesPhase3', 'totalNewRoles', 'status'], allCoverageRows),
    'utf8',
  );

  const filledAll = allCoverageRows.filter((r) => r.status === 'FILLED_IN_CSV').length;
  console.log(JSON.stringify({
    status: 'OK',
    outputDir: OUT_DIR,
    phase3RolesCount: roles.length,
    phase3ExamsCount: exams.length,
    phase3LeavesFilled: coverageRows.filter((r) => r.statusAfterPhase3 === 'FILLED_PHASE_3').length,
    totalsAcrossAll3Phases: {
      newRoles: extractNamedCol(p1RoleCsv, 'roleSlug').size + extractNamedCol(p2RoleCsv, 'roleSlug').size + roles.length,
      newExams: extractNamedCol(p1ExamCsv, 'examSlug').size + extractNamedCol(p2ExamCsv, 'examSlug').size + exams.length,
      emptyLeavesFilled: filledAll,
      emptyLeavesTotal: allCoverageRows.length,
      deferredStateLeaves: allCoverageRows.filter((r) => r.status === 'DEFERRED_STATE_LEVEL').map((r) => r.careerNodeSlug),
    },
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
