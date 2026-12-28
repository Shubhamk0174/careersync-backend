---
name: careersync-data-ingestion
description: >-
  Ingests, deduplicates, validates, and seeds new education, institution,
  program, career, or exam datasets into the CareerSync PostgreSQL backend.
  Use when the user drops new files (XLSX, CSV, DOCX, PDF, or ZIP) under
  `local/` or asks to analyse, clean, deduplicate, add, or re-seed catalog data
  into the CareerSync database.
---

# CareerSync Backend Data Ingestion

Runbook for safely adding future datasets to the `careersync` PostgreSQL schema without introducing duplicates, breaking existing Class 10 / Class 12 separation, or corrupting live Supabase data.

## References & Helpers

- Schema, enums, unique keys, and `VarChar` limits: [schema-and-enums.md](./references/schema-and-enums.md)
- Existing ETL scripts, file formats, and alias conventions: [source-adapters.md](./references/source-adapters.md)
- Snapshot validator (run before seeding): [audit_snapshot.py](./scripts/audit_snapshot.py)
- Live DB verifier (run after seeding): [verify_db_counts.mjs](./scripts/verify_db_counts.mjs)

## Core Rules (Never Violate)

1. **`local/` is `.gitignore`d** — never bundle, commit, or import raw `.xlsx`/`.docx`/`.pdf`/`.zip` files into runtime code or Vercel lambdas.
2. **Never touch `"careersync_auth"`** — all catalog and membership tables live in `"careersync"`.
3. **Deduplicate before inserting**:
   - First compare **full SHA-256** (and byte equality / inner ZIP entries for renamed files like `*-2.docx`) against existing files in `local/`.
   - Deduplicate records across files by canonical key (`(boardCode, externalId)` for institutions, `slug` for programs/nodes/roles/exams). When duplicates carry extra attributes (e.g., PM Vidyalaxmi, INI status, Govt Jr College list, cross-stream eligibility), **enrich the existing record's `metadata` instead of inserting a second row**.
   - Never use random IDs for records missing official codes; compute a deterministic prefix + `sha256` slice (e.g., `AP-NC-<hash10>`, `OD-NC-<hash10>`).
4. **Stay honest with missing data**:
   - Set `genderType = "UNKNOWN"` and `streamDataStatus = "UNKNOWN"` unless the source file has an explicit column for them.
   - Do **not** fabricate district mappings. Add verified spelling aliases to `regions.json` and `extract_local.py` (`STATE_ALIASES` / `DISTRICT_ALIASES`); leave genuinely missing districts as `districtSlug = null` while preserving `rawDistrictName`.
   - Sanitize malformed websites (`websiteUrl = null`), storing original text in `metadata.rawWebsite` and `metadata.websiteWarning`.
   - Skip obvious corrupt/placeholder rows (e.g., `"xxxxxxx"`) and log them in the import report.
5. **Protect Class 10 Intermediate (+2) queries**:
   - `higherEdRepository.countSeniorSecondarySchools()` counts `institutionType = "SCHOOL"` AND `educationLevel = "SENIOR_SECONDARY"`.
   - Never put colleges, universities, polytechnics, or paramedical institutes under `SCHOOL` + `SENIOR_SECONDARY` or under school boards (`CBSE`/`ICSE`/`STATE_BOARD`). Use `AISHE` board with accurate `institutionType` (`UNIVERSITY`, `COLLEGE`, `POLYTECHNIC`, `PARAMEDICAL`, `VOCATIONAL_CENTER`) and `educationLevel` (`UNDERGRADUATE`, `DIPLOMA`, `UNKNOWN`).
6. **Windows PowerShell 5.1**: chain commands with `;` (not `&&`/`||`), check `$LASTEXITCODE`, and use Python UTF-8 file writes (not `>` redirection).

## Step-by-Step Workflow

### 1. Inspect Raw Files & Check Exact Duplicates
- List every file under the target folder (and recursively inside any `.zip`).
- Compute full SHA-256 hashes against files already in `d:\CarrerSync\backend\local\`. Skip byte-for-byte duplicates and record them in the report.
- For PDFs, check text length with `pymupdf` (`import pymupdf`). If `len(text) < 50`, render pages to PNG (`dpi=250`) and read visually to transcribe scanned tables accurately.
- For `.docx`, check both paragraphs (`w:p`) and tables (`w:tbl`), plus HTML entities / bold headers / multi-line records.
- For `.xlsx`, stream rows via `xml.etree.ElementTree.iterparse` (handles 50k+ rows cleanly with stdlib only), handle header offsets, and check for embedded hyperlinks.

### 2. Audit Cross-File Overlaps & Geography
- Identify the natural unique key (`Aff. No.`, `AISHE Code`, `HSS Code`, `College Code`, affiliation code).
- Check intra-file and cross-file duplicates (including name+address overlap against previously seeded JSON snapshots in `prisma/seed/data/`).
- Verify state and district names against `prisma/seed/data/regions.json`. Check unmatched states (fix via `STATE_ALIASES`) and districts (add verified spelling/historical aliases to both `regions.json` and `scripts/import/extract_local.py`).

### 3. Write or Extend an Extractor in `scripts/import/`
- Prefer a focused script under `scripts/import/` rather than bloating `extract_local.py` (see [source-adapters.md](./references/source-adapters.md)).
- Emit compact JSON (`separators=(",", ":")`) for large institution files (split logical batches over ~50k rows for maintainability and independent SHA-256 batch skipping).
- Write a summary JSON report (`prisma/seed/data/import_report_<batch>.json`) capturing: source SHA-256, skipped duplicate files, corrupt rows skipped, duplicates merged/enriched, malformed websites sanitized, district match rate, and counts by level/type.
- Ensure re-running the extractor is **100% idempotent** (keyed merges, deterministic IDs, sorted aliases).
- Decode HTML entities (`html.unescape`) and collapse whitespace (`re.sub(r"\s+", " ", s).strip()`).
- Record source provenance in `metadata` (`sourceArchive`, `sourceFile`, `sourceKind`, state board name, etc.).

### 4. Validate Snapshots Before Touching the DB
Run [audit_snapshot.py](./scripts/audit_snapshot.py) on every new or modified JSON file:

```powershell
python .\.agents\skills\careersync-data-ingestion\scripts\audit_snapshot.py
```

Verify:
- `0` `VarChar` overflows
- `0` duplicate `(boardCode, externalId)` keys or duplicate slugs
- `0` broken `parentSlug`, `careerNodeSlug`, `careerRoleSlug`, or `examSlug` references
- `0` unmatched `regionSlug` values
- No unintended corrupt/placeholder names

### 5. Wire New Snapshots into `prisma/seed/index.ts`
- Add any new board to `prisma/seed/data/boards.json` (only if no existing board fits).
- Append new institution JSON filenames to `institutionFiles` in `prisma/seed/index.ts`.
- Do **not** remove the SHA-256 batch skip check: unchanged `COMPLETED` files are skipped automatically unless `--force` is passed.
- Ensure `prisma/seed/index.ts` upserts every new field (e.g., `description`, `metadata`, `entryStageCodes`).
- Only create a Prisma migration if a genuinely new enum value, column, or table is required — never duplicate existing enum semantics.

### 6. Seed the Database
```powershell
npm run db:seed
```
- Uses bulk parameterized `INSERT ... ON CONFLICT ("board_id", "external_id") DO UPDATE` with `CHUNK_SIZE = 1000` (20k bind params/chunk, well under PG's 65,535 limit).
- Large batches (>30k rows) take 1–3 minutes against Supabase `eu-central-1`; run with an appropriate notification timeout and do not poll in a loop.
- Pass `-- --force` only when intentionally re-upserting an unchanged batch.

### 7. Verify Live Database & Backend Health
Run [verify_db_counts.mjs](./scripts/verify_db_counts.mjs) (uses `./dist/config/database.js`, so build first if `src/` changed):

```powershell
node .\.agents\skills\careersync-data-ingestion\scripts\verify_db_counts.mjs
```

Confirm:
- `duplicateInstitutionGroups === 0`
- Exact expected counts by `board`, `institutionType`, `educationLevel`, `programs` (by `entryStageCodes`), `careerNodes`, `careerRoles`, `competitiveExams`
- `seniorSecondarySchoolsForPlus2` was not polluted by colleges/universities
- Latest `data_import_batches` rows show `COMPLETED` with `skipped: 0`

If any `.ts` file was edited (e.g., `prisma/seed/index.ts` or API modules), also run:
```powershell
npm run typecheck; npm run test -- --run; npm run build
```

## Notes for Frontend Impact
After adding new `educationLevel`, `board`, or `entryStageCodes` data, check whether `src/modules/higher-education/higherEd.service.ts` (`getFilters()`, `INTERMEDIATE_SLUGS`) and the frontend (`src/screens/higher-education/`) expose the new tracks/filters as intended, and explicitly inform the user if a UI wiring follow-up is needed.
