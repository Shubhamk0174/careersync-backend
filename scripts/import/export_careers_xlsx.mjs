/**
 * Plain, single-sheet OOXML (.xlsx) Exporter — zero external dependencies.
 *
 * Combines all Phase 1–3 career roles with their linked exam details and
 * verification URLs into ONE plain unstyled sheet:
 *   `docs/career_research/careersync_national_careers_all_phases.xlsx`
 *
 * Usage (from `d:/CarrerSync/backend`):
 *   node scripts/import/export_careers_xlsx.mjs
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const CSV_DIR = path.join(ROOT, 'docs/career_research');
const CAREERS_PATH = path.join(ROOT, 'prisma/seed/data/careers.json');
const OUT_XLSX = path.join(CSV_DIR, 'career_options_simple.xlsx');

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
  const nonEmpty = rows.filter((r) => r.some((c) => c !== ''));
  const headers = nonEmpty[0] || [];
  return nonEmpty.slice(1).map((r) =>
    Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ''])),
  );
}

function xmlEsc(str) {
  return String(str ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(colIdx0) {
  let n = colIdx0 + 1;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const rawBuf = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
    const compBuf = zlib.deflateRawSync(rawBuf);
    const crc = crc32(rawBuf);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(0x559e, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(compBuf.length, 18);
    lh.writeUInt32LE(rawBuf.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    localParts.push(lh, nameBuf, compBuf);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(0x559e, 12);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(compBuf.length, 20);
    ch.writeUInt32LE(rawBuf.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    centralParts.push(ch, nameBuf);

    offset += lh.length + nameBuf.length + compBuf.length;
  }
  const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

const PLAIN_STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="1">
    <font><sz val="11"/><name val="Calibri"/></font>
  </fonts>
  <fills count="2">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

async function main() {
  const readCsv = async (name) => parseCsv(await fs.readFile(path.join(CSV_DIR, name), 'utf8'));
  const [p1Roles, p2Roles, p3Roles, p1Exams, p2Exams, p3Exams, careersJson] = await Promise.all([
    readCsv('phase1_national_career_roles.csv'),
    readCsv('phase2_national_career_roles.csv'),
    readCsv('phase3_national_career_roles.csv'),
    readCsv('phase1_national_competitive_exams.csv'),
    readCsv('phase2_national_competitive_exams.csv'),
    readCsv('phase3_national_competitive_exams.csv'),
    fs.readFile(CAREERS_PATH, 'utf8').then((t) => JSON.parse(t)),
  ]);

  // Build exam lookup from existing DB snapshot + Phase 1–3 CSVs
  const examMap = new Map();
  for (const e of careersJson.exams) {
    examMap.set(e.slug, {
      name: e.name ?? '',
      conductingBody: e.conductingBody ?? '',
      minEntryStageCode: e.minEntryStageCode ?? '',
      postsSummary: e.postsSummary ?? '',
      indicativeBasicPayInr: e.indicativeBasicPayInr ?? '',
      payDisplayText: e.payDisplayText ?? '',
      eligibleBranches: Array.isArray(e.eligibleBranches) ? e.eligibleBranches.join('; ') : '',
      eligibilitySummary: e.eligibilitySummary ?? '',
      officialWebsiteUrl: e.metadata?.officialWebsiteUrl ?? '',
    });
  }
  for (const e of [...p1Exams, ...p2Exams, ...p3Exams]) {
    examMap.set(e.examSlug, {
      name: e.name ?? '',
      conductingBody: e.conductingBody ?? '',
      minEntryStageCode: e.minEntryStageCode ?? '',
      postsSummary: e.postsSummary ?? '',
      indicativeBasicPayInr: e.indicativeBasicPayInr ?? '',
      payDisplayText: e.payDisplayText ?? '',
      eligibleBranches: e.eligibleBranches ?? '',
      eligibilitySummary: e.eligibilitySummary ?? '',
      officialWebsiteUrl: e.officialWebsiteUrl ?? '',
    });
  }

  const headers = [
    'phase',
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
    'summary',
    'payInfoVerified',
    'examSlug',
    'examName',
    'examConductingBody',
    'examMinEntryStageCode',
    'examPostsSummary',
    'examIndicativeBasicPayInr',
    'examPayDisplayText',
    'examEligibleBranches',
    'examEligibilitySummary',
    'officialWebsiteUrl',
    'examOfficialWebsiteUrl',
    'verificationSourceNote',
    'verificationDate',
  ];

  const allRoles = [
    ...p1Roles.map((r) => ({ phase: 'Phase 1', ...r })),
    ...p2Roles.map((r) => ({ phase: 'Phase 2', ...r })),
    ...p3Roles.map((r) => ({ phase: 'Phase 3', ...r })),
  ];

  const rows = [headers];
  const hyperlinks = [];
  allRoles.forEach((r, idx) => {
    const rowNum = idx + 2;
    const ex = r.examSlug ? examMap.get(r.examSlug) : null;
    const rowObj = {
      phase: r.phase,
      careerNodeSlug: r.careerNodeSlug,
      groupLabel: r.groupLabel,
      roleSlug: r.roleSlug,
      title: r.title,
      shortCode: r.shortCode,
      sectorType: r.sectorType,
      serviceGroup: r.serviceGroup,
      minQualificationStageCode: r.minQualificationStageCode,
      typicalQualification: r.typicalQualification,
      recruitingOrg: r.recruitingOrg,
      summary: r.summary,
      payInfoVerified: r.payInfoVerified,
      examSlug: r.examSlug,
      examName: ex?.name ?? '',
      examConductingBody: ex?.conductingBody ?? '',
      examMinEntryStageCode: ex?.minEntryStageCode ?? '',
      examPostsSummary: ex?.postsSummary ?? '',
      examIndicativeBasicPayInr: ex?.indicativeBasicPayInr ?? '',
      examPayDisplayText: ex?.payDisplayText ?? '',
      examEligibleBranches: ex?.eligibleBranches ?? '',
      examEligibilitySummary: ex?.eligibilitySummary ?? '',
      officialWebsiteUrl: r.officialWebsiteUrl,
      examOfficialWebsiteUrl: ex?.officialWebsiteUrl ?? '',
      verificationSourceNote: r.verificationSourceNote,
      verificationDate: r.verificationDate,
    };

    const rowVals = headers.map((h, c0) => {
      const val = rowObj[h] ?? '';
      if ((h === 'officialWebsiteUrl' || h === 'examOfficialWebsiteUrl') && /^https:\/\//.test(String(val))) {
        const rId = `rId${hyperlinks.length + 1}`;
        hyperlinks.push({ ref: `${colLetter(c0)}${rowNum}`, rId, url: String(val) });
      }
      return val;
    });
    rows.push(rowVals);
  });

  const sheetDataXml = rows
    .map((r, rIdx0) => {
      const r1 = rIdx0 + 1;
      const cells = r
        .map((v, c0) => {
          const addr = `${colLetter(c0)}${r1}`;
          if (v === '' || v === null || v === undefined) return '';
          if (typeof v === 'number' && Number.isFinite(v)) {
            return `<c r="${addr}" t="n"><v>${v}</v></c>`;
          }
          if (typeof v === 'string' && /^\d+$/.test(v) && headers[c0] === 'examIndicativeBasicPayInr') {
            return `<c r="${addr}" t="n"><v>${v}</v></c>`;
          }
          return `<c r="${addr}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
        })
        .join('');
      return `<row r="${r1}">${cells}</row>`;
    })
    .join('');

  const hyperlinksXml = hyperlinks.length
    ? `<hyperlinks>${hyperlinks.map((h) => `<hyperlink ref="${h.ref}" r:id="${h.rId}"/>`).join('')}</hyperlinks>`
    : '';

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetData>${sheetDataXml}</sheetData>
  ${hyperlinksXml}
</worksheet>`;

  const sheetRelsXml = hyperlinks.length
    ? `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${hyperlinks.map((h) => `<Relationship Id="${h.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xmlEsc(h.url)}" TargetMode="External"/>`).join('\n  ')}
</Relationships>`
    : null;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Career Options" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const entries = [
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'xl/workbook.xml', data: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
    { name: 'xl/styles.xml', data: PLAIN_STYLES_XML },
    { name: 'xl/worksheets/sheet1.xml', data: sheetXml },
  ];
  if (sheetRelsXml) {
    entries.push({ name: 'xl/worksheets/_rels/sheet1.xml.rels', data: sheetRelsXml });
  }

  const buf = buildZip(entries);
  await fs.writeFile(OUT_XLSX, buf);
  console.log(
    JSON.stringify(
      {
        status: 'OK',
        outputFile: OUT_XLSX,
        sizeBytes: buf.length,
        sheet: 'Career Options',
        rows: allRoles.length,
        columns: headers.length,
        hyperlinks: hyperlinks.length,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
