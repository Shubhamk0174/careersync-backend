# Existing ETL Scripts & Source Format Patterns

All extractors live in `d:\CarrerSync\backend\scripts\import\` and output normalized JSON into `d:\CarrerSync\backend\prisma\seed\data\`.

## Scripts

| Script | Inputs | Outputs |
| --- | --- | --- |
| [extract_local.py](../../../../scripts/import/extract_local.py) | Master DOCXs (states/districts, Class 10 courses, career tree, UPSC/Research/Engg-Med jobs) + CBSE paired `.xlsx` (`local/**/*.xlsx`) | `education_stages.json`, `boards.json`, `regions.json`, `education_programs.json`, `careers.json`, `exploration_pillars.json`, `membership_plans.json`, `institutions_cbse.json`, `import_report.json` |
| [extract_new_datasets.py](../../../../scripts/import/extract_new_datasets.py) | `ICSE schools list Karnataka.pdf`, `Plus 2 Colleges Odisha.zip`, `Intermediate Colleges List in Andhra Pradesh State.docx`, Class 12 Science/Arts/Commerce DOCXs | `institutions_icse_ka.json`, `institutions_odisha_plus2.json`, `institutions_ap_inter.json`, merges `CLASS_12` into `education_programs.json` & `careers.json`, updates `regions.json`, writes `import_report_new.json` |
| [extract_aishe_zip.py](../../../../scripts/import/extract_aishe_zip.py) | `Universities downloded.zip` (40 AISHE `.xlsx` + 2 INI `.docx`) | `institutions_aishe_universities.json`, `institutions_aishe_standalone.json`, `institutions_aishe_rd.json`, `institutions_aishe_colleges.json`, updates `regions.json`, writes `import_report_aishe.json` |

## Adding a Future Batch

1. Create a focused script `scripts/import/extract_<batch>.py` reusing the same helpers:
   - `slugify()`, `sha256_file()`, `clean_text()` (with `html.unescape`), `sanitize_website()`.
   - Load `prisma/seed/data/regions.json` to build `state_lookup` and `district_lookup`.
   - Maintain any newly discovered verified state/district aliases in both `regions.json` **and** `scripts/import/extract_local.py` so re-running base extraction never drops them.
2. External ID conventions (prevent cross-state or cross-source collisions within a shared board):
   - `CBSE`: exact Affiliation No. (e.g., `2130001`)
   - `ICSE`: exact CISCE code (e.g., `KA223`)
   - `STATE_BOARD`: `<STATE_2LETTER>-<SOURCE_CODE>` (e.g., `OD-DA01`, `AP-26271`); for rows missing a code, use `<STATE_2LETTER>-NC-<sha256[:10].upper()>`. For state-level scanned supplements, use `<STATE_2LETTER>-<SOURCE_TAG>-<SL_NO>` only after cross-checking against the primary list.
   - `AISHE`: exact AISHE code (`U-0496`, `C-59634`, `S-1802`, `R-10001`).
3. Cross-file enrichment pattern:
   - Process authoritative primary lists first (e.g., INI → University → College → Standalone → R&D), and overlay lists last (e.g., PM Vidyalaxmi, Govt Jr College list).
   - When an overlay record matches an existing key, set a boolean flag and metadata field (e.g., `pmVidyalaxmi: true`, `isGovtJuniorCollege: true`, `isInstituteOfNationalImportance: true`) and fill blank `websiteUrl` without creating a duplicate row.
4. `education_programs.json` cross-stream courses:
   - Courses shared across multiple streams (e.g., `BCA`, `B.Des`, `BHM`, `B.Sc. Forensic Science`, `CA`/`CS`/`CMA`) use a single canonical `slug` with `metadata.eligibleStreams` listing all streams.
5. `careers.json` reuse rule:
   - Before adding an exam or role, check existing slugs (e.g., reuse `upsc-cse`, `central-armed-police-forces-capf-ac`) and link via `career_role_exams` / `career_node_roles`.
6. Register new institution snapshot files in `institutionFiles` inside [prisma/seed/index.ts](../../../../prisma/seed/index.ts).

## Known Unmatched Districts in Source `regions.json`

These districts do not exist in the original DOCX district list and should remain `districtSlug = null` (with `rawDistrictName` preserved) unless a new authoritative district list is provided:
- `delhi::SHAHDARA`
- `puducherry::MAHE`, `puducherry::YANAM`
- `rajasthan::ANUPGARH`, `GANGAPUR CITY`, `KEKRI`, `NEEM KA THANA`, `SANCHORE`, `SHAHPURA`

## Notes on Environment

- Python has `pymupdf` installed (use `import pymupdf`, not deprecated `fitz`) for PDF table extraction and rendering scanned PDFs (`page.get_pixmap(dpi=250)`).
- Seed script `prisma/seed/index.ts` reads `DIRECT_URL || DATABASE_URL` from `.env` and uses `CHUNK_SIZE = 1000`.
