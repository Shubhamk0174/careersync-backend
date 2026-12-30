# Career Options Data Audit & Cleanup (`2026-12-30`)

## Policy

- **Zero hallucination / zero guessing:** Every modified fact was verified against official Indian exam/recruiting body rules.
- **Empty (`null`) beats wrong:** Fields that vary by state, organisation, recruitment cycle, or pay matrix—or were not verified from an official source—were intentionally left `null` (or explicitly labeled as varying by notification).
- **Machine-readable diff & hashes:** [cleanup_report_careers.json](../prisma/seed/data/cleanup_report_careers.json)
- **Reproducible scripts:**
  - Data cleanup: [cleanup_careers_audit.mjs](../scripts/import/cleanup_careers_audit.mjs)
  - Live DB stale-row prune (with bookmark safety check): [prune_stale_careers.mjs](../scripts/import/prune_stale_careers.mjs)

---

## Counts Before vs. After

| Entity | Before | After | Delta |
| --- | ---: | ---: | ---: |
| `career_nodes` | `61` | `61` | `0` |
| `career_roles` | `165` | `164` | `-1` *(+2 split roles, -2 combined roles, -1 duplicate exam-named role)* |
| `career_node_roles` | `198` | `201` | `+3` |
| `competitive_exams` | `40` | `40` | `0` *(+2 split exams, -2 combined exams)* |
| `career_role_exams` | `56` | `62` | `+6` |
| Unlinked exams (`0` roles) | `4` | `0` | `-4` |
| Exams missing `eligibilitySummary` | `40` | `0` | `-40` |

---

## What Was Fixed

### 1. Reclassified Role
- **`forest-guard` (`Forest Guard`):** Removed from `government-jobs-fire-service` (*Fire service*) and moved under `government-jobs` (*Government Jobs*, group `State Uniformed & Forest Services`).
  - Honest side effect: `government-jobs-fire-service` is now empty (`0` roles) instead of displaying a wrong role.

### 2. Split Combined / Overlapping UPSC Exams & Roles
| Removed Combined Slug | Split Into | Reason |
| --- | --- | --- |
| `combined-defence-services-cds-and-nda-na` (exam + role) | `nda` (`CLASS_12`) + `upsc-cds` / `upsc-cds-officer` (`UNDERGRADUATE`) | Previously listed under `CLASS_12`, which is only true for NDA/NA; CDS requires a Bachelor’s degree. |
| `combined-geo-scientist-and-combined-medical-services-cms` (exam + role) | `upsc-cms` / `medical-officer-upsc-combined-medical-services-cms` (`UNDERGRADUATE` / MBBS) + `upsc-geo-scientist` / `upsc-geo-scientist-officer` (`POSTGRADUATE` / M.Sc.) | Two separate UPSC examinations with completely different qualifications and pay structures. |

### 3. Removed Duplicate Role
- **`engineering-services-examination-ese-ies`** (role titled after an exam name) merged into **`indian-engineering-services-officer`**, now linked under both `engineering` and `administrative-service-central-government-through-upsc`.

### 4. Fixed Incorrect Minimum Qualification Stages
| Record | Before | After | Reason |
| --- | --- | --- | --- |
| `banking-office-assistant` (role) | `CLASS_12` | `UNDERGRADUATE` | IBPS Clerk, IBPS RRB Office Assistant, and SBI Clerk all require Graduation. |
| `india-post-gds` (exam + role) | `CLASS_12` | `CLASS_10` | India Post GDS requires Class 10 pass (Maths, English, and local language). |
| `rrb-group-d` (exam) & `railway-group-d-staff` (role) | `CLASS_12` | `CLASS_10` | RRB Group D (Level 1) accepts Class 10 pass / ITI / NAC. |
| `ssc-je`, `rrb-je` (exams) | `UNDERGRADUATE` | `DIPLOMA` | Both accept a 3-year Diploma or Engineering Degree. |
| `agniveer` (Indian Army exam) | `CLASS_12` | `CLASS_10` | GD/Tradesman accept Class 10 (Tradesman 8th pass also exists); Technical/Clerk require Class 12. Breakdown noted in `eligibilitySummary`. |
| `coast-guard-navik` (exam) | `CLASS_12` | `CLASS_10` | Navik (DB) is Class 10 pass; Navik (GD) is Class 12 with Maths & Physics. Breakdown noted in `eligibilitySummary`. |
| `state-police-constable` (exam + role) | `CLASS_12` | `null` | Varies by state (typically Class 10 or Class 12 + PST/PET). |
| `forest-guard` (exam + role) | `CLASS_12` | `null` | Varies by state (typically Class 10 or Class 12 + endurance test). |

### 5. Linked Previously Unlinked Exams (`career_role_exams`)
- `ssc-je` → `junior-engineer-je`
- `rrb-je` → `junior-engineer-je`
- `state-psc-ae` → `assistant-engineer-ae`
- `gate-based-psu-recruitment` → `executive-trainee` (NTPC), `engineer-trainee` (BHEL), `graduate-engineer-trainee` (POWERGRID), `engineering-executive-trainee` (NPCIL)

### 6. Cleaned Titles, Conducting Bodies & Pay Fields
- Fixed `gate-based-psu-recruitment` (`shortName`: `GATE (PSU)`, `conductingBody`: `IITs / IISc (GATE) & Recruiting PSUs`).
- Fixed `state-psc-ae` (`conductingBody`: `State Public Service Commissions`).
- Added missing `shortName` on `central-armed-police-forces-capf-ac` (`UPSC CAPF (AC)`) and `indian-economic-service-ies-and-indian-statistical-service-iss` (`UPSC IES / ISS`).
- Renamed `railway-linked-group-a-cadres-varies-by-notification-cadre-restructuring` title to **Indian Railway Management Service (IRMS – Non-Technical)** (`shortCode`: `IRMS`).
- Clarified **CFA** Level I/II/III undergraduate timing rules (23 months / 11 months before graduation).
- Populated verified 7th CPC / ORSP 2017 entry pay where standardized (left `null` for admission/eligibility exams, state-variable posts, and multi-level/non-7th-CPC schemes).

### 7. Fixed Seed Script & Exam Display Gaps
- [prisma/seed/index.ts](../prisma/seed/index.ts): Added `description: n.description ?? null` to `careerNode.upsert()` (both `update` and `create`) so verified descriptions persist once added in future batches.
- [frontend/src/screens/careers/exams-screen.tsx](../../frontend/src/screens/careers/exams-screen.tsx): Replaced binary `CLASS_12` / `"After Graduation"` label logic with accurate labels for `CLASS_10`, `CLASS_12`, `DIPLOMA`, `UNDERGRADUATE`, and `POSTGRADUATE` (preventing Class 10/Diploma/PG exams from displaying `"After Graduation"`), added matching filter chips, and rendered `eligibilitySummary`.

---

## Remaining Gaps Intentionally Left Empty

These are **not** bugs—they are unpopulated fields left empty until verified data batches are gathered:

- **`31` empty leaf `career_nodes`** (full slug list in `cleanup_report_careers.json`, including `government-jobs-fire-service`, `banking-po`, `law-judge`, `technician`, `public-sector`, `self-employment`, `start-up`, `business`, `fine-arts-*`, `sports-and-games-*`, etc.)
- **`61` nodes** without `description`
- **`57` roles** missing `summary`, **`92`** missing `typicalQualification`, **`62`** missing `minQualificationStageCode`, **`72`** missing `recruitingOrg`
- **`19` exams** without `payDisplayText` (`28` without single `indicativeBasicPayInr`) — admission/eligibility exams or variable/state/PSU pay
- **`0` rows** in `program_career_links` and `career_node_stage_guidance`

---

## Official Sources Used

- UPSC (`upsc.gov.in`) — CSE, IFoS, ESE, CDS, NDA/NA, CAPF (AC), CMS, Combined Geo-Scientist, IES/ISS
- SSC (`ssc.gov.in`) — CGL, CHSL, JE, Stenographer
- RRB (`rrb.indianrailways.gov.in`) — NTPC UG, JE, Group D (Level 1)
- 7th Central Pay Commission (7th CPC) Pay Matrix
- BARC (`barc.gov.in`), DRDO RAC, ISRO ICRB
- OPSC (`opsc.gov.in`) & Odisha Revised Scales of Pay (ORSP) Rules, 2017
- IBPS (`ibps.in`) & SBI (`sbi.co.in/web/careers`) — Clerk / Office Assistant / Junior Associate
- Department of Posts (India Post GDS)
- Indian Army / Indian Air Force (Agnipath Vayu) / Indian Navy (Agniveer SSR) / Indian Coast Guard
- NTA (`nta.ac.in` / `ugcnetonline.in`) — UGC NET (incl. 4-year UG rule), CUET UG
- ICAI (CA Foundation), ICSI (CSEET), ICMAI (CMA Foundation)
- Consortium of NLUs (CLAT), NLU Delhi (AILET)
- IIM Indore (`iimidr.ac.in`), IIM Rohtak (`iimrohtak.ac.in`), NMIMS (`npat.nmims.edu`), Symbiosis (`set-test.org`)
- PSU Career Portals (NTPC, BHEL, POWERGRID, NPCIL)
- CFA Institute (`cfainstitute.org`)

---

## Official Re-Verification Pass (Pre-Production, `2026-12-30`)

Every modified eligibility rule and pay figure was re-checked directly against official portals before production push. **2 real errors and 5 precision/2026 updates** were caught and fixed:

| Exam Slug | Previous Text | Corrected Official Text | Official Domain |
| --- | --- | --- | --- |
| `isro-icrb` | `60% aggregate marks (or CGPA 6.32/10)` | **`65% aggregate marks or CGPA 6.84/10`** (no conversion allowed) | `isro.gov.in`, `ursc.gov.in` |
| `clat` | `(40% for SC/ST; verify PwD rules)` | **`45%` Gen/OBC/PwD/NRI/PIO/OCI; `40%` SC/ST** *(CLAT UG; 40% PwD applies to CLAT PG only)* | `consortiumofnlus.ac.in` |
| `set-symbiosis` | `45% for SC/ST/PwD` | **`45% for SC/ST`** (no unverified PwD claim) | `set-test.org` |
| `cseet` | 2025 generic wording | Added **June 2026 restructuring** (offline centre-based, 3 subjective + 1 OMR paper, 3×/year; Indian nationals) | `icsi.edu` |
| `ssc-je` | Civil, Electrical, Mechanical | Added Telecom where notified & department-specific Diploma experience (e.g., BRO/MES) | `ssc.gov.in` |
| `ipmat` | Generic reference | Added exact **IIM Indore** (no min %, age ≤20/25) & **IIM Rohtak** (60%/55% best-5, age ≤20/25) rules | `iimidr.ac.in`, `iimrohtak.ac.in` |
| `barc-oces-dgfs` | Screening & pay only | Added confirmed **`₹74,000/month`** training stipend | `barc.gov.in` |

> **Pay Commission Status (`2026-12-30`):** Per `pib.gov.in`, the 8th Central Pay Commission was formally constituted on **November 3, 2025** with an 18-month reporting timeline (~May 2027). No revised pay matrix has been enacted yet, so **7th CPC** entry levels (Central Govt) and **ORSP Rules 2017** (Odisha/OPSC) remain the officially active scales.

---

## Live Database Sync Verification (`2026-12-30`)

- Seeded via `npm run db:seed`: `61` career nodes, `164` roles, `40` exams (all 8 unchanged institution batches skipped cleanly; `111,327` institutions and `29,620` `SENIOR_SECONDARY` schools untouched).
- Pruned via `npx tsx scripts/import/prune_stale_careers.mjs --remap-bookmarks`:
  - Remapped `1` existing student bookmark from `combined-defence-services-cds-and-nda-na` to both `upsc-cds` and `nda` (no data loss).
  - Deleted `2` stale combined exams, `3` stale roles, `4` stale `career_node_roles` links, and `3` stale `career_role_exams` links.
- Verified live DB state: `61` nodes, `164` roles, `201` node-role links, `40` exams, `62` role-exam links, `0` unlinked exams, `0` exams missing `eligibilitySummary`, `0` stale slugs remaining, `forest-guard` removed from `government-jobs-fire-service` and linked under `government-jobs`.

---

## National Career Phases 1–3 Import (`2026-12-30`)

Merged reviewed Excel-ready CSVs (`docs/career_research/phase{1,2,3}_*.csv`) into `careers.json` via [merge_national_career_phases.mjs](../scripts/import/merge_national_career_phases.mjs) (idempotent, full provenance in `metadata.officialWebsiteUrl`, `metadata.verificationSourceNote`, `metadata.verifiedAudit`, `metadata.payInfoVerified`):

- **Report:** [import_report_national_careers.json](../prisma/seed/data/import_report_national_careers.json)
- **Phase 1 (Banking, Regulatory, Law/Judiciary, PSUs, Fire, Excise, Central Police/IB, Teaching, Marketing, HR):** `+51` roles, `+25` exams (`15` leaves filled)
- **Phase 2 (Technician, General Service, Self-Employment, Start Up, Business, Contracting):** `+26` roles, `+6` exams (`6` leaves filled)
- **Phase 3 (Fine Arts & Sports):** `+18` roles, `+7` exams (`9` leaves filled)
- **Final Live DB Counts:** `61` career nodes, **`259` roles**, **`296` node-role links**, **`78` exams**, **`120` role-exam links**, `0` unlinked exams, `111,327` institutions untouched (`0` duplicate groups), `29,620` `SENIOR_SECONDARY` schools untouched.
- **Empty Leaf Nodes Remaining:** **`1`** (`administrative-service-state-government-through-state-psc-tehsildar-bdo`, deferred to the State-Level phase).
- **Pre-merge checks:** `0` exam overlaps, `0` invalid URLs across `56` official hosts, `0` `VarChar` overflows, byte-for-byte merge idempotency, `42/42` backend tests passing.
