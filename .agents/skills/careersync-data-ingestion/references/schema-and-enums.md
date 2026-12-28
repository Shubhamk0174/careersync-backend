# CareerSync Schema & Enum Reference (`careersync` schema)

Source of truth: [schema.prisma](../../../../prisma/schema.prisma). Never modify `"careersync_auth"` for catalog ingestion.

## Boards (`boards.json`)

| `code` | `shortName` | `category` | Purpose |
| --- | --- | --- | --- |
| `CBSE` | `CBSE` | `SCHOOL_BOARD` | CBSE affiliated schools (`externalId` = Aff. No.) |
| `ICSE` | `ICSE` | `SCHOOL_BOARD` | CISCE ICSE/ISC schools (`externalId` = Affiliation Code, e.g., `KA223`) |
| `STATE_BOARD` | `State Board` | `SCHOOL_BOARD` | State boards (prefix `externalId` by state: `OD-*`, `AP-*`, etc.; tag board name in `metadata.stateBoard`) |
| `AISHE` | `AISHE / Higher Ed` | `TECHNICAL_COUNCIL` | All AISHE Higher Ed institutions (`externalId` = AISHE Code: `U-*`, `C-*`, `S-*`, `R-*`) |

## Education Stages (`education_stages.json`)

Valid codes:
- `CLASS_1` .. `CLASS_12` (`classLevel`: `1`..`12`)
- `DIPLOMA`, `UNDERGRADUATE`, `POSTGRADUATE` (`classLevel`: `null`)

Use `entryStageCodes: ["CLASS_10"]` for post-10th pathways, `["CLASS_12"]` for post-12th pathways, and `visibleStageCodes: []` on `career_nodes` to share career trees across all classes.

## Key Enums

- `InstitutionType`: `SCHOOL` | `POLYTECHNIC` | `ITI` | `PARAMEDICAL` | `COLLEGE` | `UNIVERSITY` | `VOCATIONAL_CENTER`
- `InstitutionEducationLevel`: `MIDDLE` | `SECONDARY` | `SENIOR_SECONDARY` | `DIPLOMA` | `UNDERGRADUATE` | `VOCATIONAL` | `UNKNOWN`
- `GenderType`: `BOYS` | `GIRLS` | `CO_ED` | `UNKNOWN`
- `StreamDataStatus`: `CONFIRMED` | `UNKNOWN`
- `ProgramNodeType`: `CATEGORY` | `COURSE` | `STREAM` | `TRADE`
- `CareerNodeType`: `SECTOR` | `TRACK` | `SUB_TRACK` | `SPECIALIZATION`
- `CareerSectorType`: `GOVERNMENT` | `PRIVATE` | `RESEARCH` | `CLINICAL` | `DEFENCE` | `ACADEMIC` | `MIXED`
- `ContentStatus`: `DRAFT` | `PUBLISHED` | `ARCHIVED`

## Unique Constraints (Deduplication Keys)

| Table | Unique Key |
| --- | --- |
| `institutions` | `@@unique([boardId, externalId])` |
| `regions` | `code @unique`, `slug @unique` |
| `districts` | `@@unique([regionId, slug])` |
| `boards` | `code @unique` |
| `education_programs` | `slug @unique` |
| `career_nodes` | `slug @unique` |
| `career_roles` | `slug @unique` |
| `competitive_exams` | `slug @unique` |
| `career_node_roles` | `@@id([careerNodeId, careerRoleId])` |
| `career_role_exams` | `@@id([careerRoleId, examId])` |
| `institution_programs` | `@@id([institutionId, programId])` |
| `data_import_batches` | Track `(sourceName, sourceHash, status, totalRows)` for SHA-256 skip logic |

## `institutions` Column Length Limits (`VarChar`)

Check these before seeding any new JSON file:
- `externalId`: `100`
- `schoolCode`: `60`
- `name`: `300` (if longer, truncate to `297 + "..."` and store full text in `metadata.fullName`)
- `rawStateName`: `150`
- `rawDistrictName`: `150`
- `websiteUrl`: `500`
- `sourceUrl`: `500`
- `principalName`: `200`

## Baseline Live Counts (as of 2026-12-28)

- `regions`: `36` (28 States + 8 UTs), `districts`: `790`
- `education_stages`: `15`, `boards`: `4`
- `education_programs`: `115` (`CLASS_10`: `40`, `CLASS_12`: `75`)
- `career_nodes`: `61`, `career_roles`: `165` (`198` links), `competitive_exams`: `40` (`56` links)
- `institutions`: `111,327`
  - `CBSE`: `33,130`
  - `ICSE`: `249` (Karnataka)
  - `STATE_BOARD`: `4,404` (Odisha `1,471`, Andhra Pradesh `2,933`)
  - `AISHE`: `73,544` (Universities/INIs `1,443`, Standalone `17,176`, R&D `296`, Colleges `54,629`)
