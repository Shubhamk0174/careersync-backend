"""
Pre-seed validator for CareerSync JSON snapshots in `prisma/seed/data/`.

Checks:
- VarChar length limits matching `prisma/schema.prisma`
- Duplicate `(boardCode, externalId)` keys across all `institutions_*.json`
- Valid `boardCode`, `regionSlug`, `districtSlug`, `institutionType`, `educationLevel`,
  `genderType`, and `streamDataStatus`
- Unique slugs and valid foreign references in `education_programs.json` and `careers.json`
"""

from __future__ import annotations

import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
DATA_DIR = ROOT / "prisma" / "seed" / "data"

INST_LIMITS = {
    "externalId": 100,
    "schoolCode": 60,
    "name": 300,
    "rawStateName": 150,
    "rawDistrictName": 150,
    "websiteUrl": 500,
    "sourceUrl": 500,
    "principalName": 200,
}

VALID_INST_TYPES = {
    "SCHOOL", "POLYTECHNIC", "ITI", "PARAMEDICAL", "COLLEGE", "UNIVERSITY", "VOCATIONAL_CENTER",
}
VALID_EDU_LEVELS = {
    "MIDDLE", "SECONDARY", "SENIOR_SECONDARY", "DIPLOMA", "UNDERGRADUATE", "VOCATIONAL", "UNKNOWN",
}
VALID_GENDERS = {"BOYS", "GIRLS", "CO_ED", "UNKNOWN"}
VALID_STREAM_STATUS = {"CONFIRMED", "UNKNOWN"}


def main() -> int:
    errors: list[str] = []

    boards = {b["code"] for b in json.loads((DATA_DIR / "boards.json").read_text(encoding="utf-8"))}
    regions_data = json.loads((DATA_DIR / "regions.json").read_text(encoding="utf-8"))
    regions = {r["slug"] for r in regions_data}
    districts = {
        (r["slug"], d["slug"]) for r in regions_data for d in r.get("districts", [])
    }

    # 1. Validate education_programs.json
    programs = json.loads((DATA_DIR / "education_programs.json").read_text(encoding="utf-8"))
    prog_slugs = [p["slug"] for p in programs]
    prog_set = set(prog_slugs)
    dup_progs = [k for k, v in Counter(prog_slugs).items() if v > 1]
    if dup_progs:
        errors.append(f"Duplicate program slugs: {dup_progs[:10]}")
    bad_prog_parents = [p["slug"] for p in programs if p.get("parentSlug") and p["parentSlug"] not in prog_set]
    if bad_prog_parents:
        errors.append(f"Broken program parentSlug refs: {bad_prog_parents[:10]}")

    # 2. Validate careers.json
    careers = json.loads((DATA_DIR / "careers.json").read_text(encoding="utf-8"))
    node_slugs = [n["slug"] for n in careers["nodes"]]
    role_slugs = [r["slug"] for r in careers["roles"]]
    exam_slugs = [e["slug"] for e in careers["exams"]]
    node_set, role_set, exam_set = set(node_slugs), set(role_slugs), set(exam_slugs)
    for label, arr in [("career node", node_slugs), ("career role", role_slugs), ("exam", exam_slugs)]:
        dups = [k for k, v in Counter(arr).items() if v > 1]
        if dups:
            errors.append(f"Duplicate {label} slugs: {dups[:10]}")
    bad_nr = [
        x for x in careers["nodeRoles"]
        if x["careerNodeSlug"] not in node_set or x["careerRoleSlug"] not in role_set
    ]
    if bad_nr:
        errors.append(f"Broken career nodeRole refs: {len(bad_nr)} sample={bad_nr[:5]}")
    bad_re = [
        x for x in careers["roleExams"]
        if x["careerRoleSlug"] not in role_set or x["examSlug"] not in exam_set
    ]
    if bad_re:
        errors.append(f"Broken career roleExam refs: {len(bad_re)} sample={bad_re[:5]}")

    # 3. Validate all institutions_*.json files
    seen_inst_keys: dict[tuple[str, str], str] = {}
    inst_files = sorted(DATA_DIR.glob("institutions_*.json"))
    total_inst = 0
    unmatched_dists = 0

    for fp in inst_files:
        recs = json.loads(fp.read_text(encoding="utf-8"))
        total_inst += len(recs)
        for r in recs:
            key = (r.get("boardCode", ""), r.get("externalId", ""))
            if not key[0] or not key[1]:
                errors.append(f"{fp.name}: missing boardCode/externalId in {r.get('name')}")
                continue
            if key in seen_inst_keys:
                errors.append(f"Duplicate institution key {key} across {seen_inst_keys[key]} and {fp.name}")
            else:
                seen_inst_keys[key] = fp.name

            if key[0] not in boards:
                errors.append(f"{fp.name}: unknown boardCode {key[0]}")
            if r.get("regionSlug") not in regions:
                errors.append(f"{fp.name}: unknown regionSlug {r.get('regionSlug')} ({key})")
            elif r.get("districtSlug") and (r["regionSlug"], r["districtSlug"]) not in districts:
                errors.append(f"{fp.name}: unknown districtSlug {r['regionSlug']}::{r['districtSlug']} ({key})")
            if not r.get("districtSlug"):
                unmatched_dists += 1

            if r.get("institutionType") not in VALID_INST_TYPES:
                errors.append(f"{fp.name}: invalid institutionType {r.get('institutionType')} ({key})")
            if r.get("educationLevel") not in VALID_EDU_LEVELS:
                errors.append(f"{fp.name}: invalid educationLevel {r.get('educationLevel')} ({key})")
            if r.get("genderType") not in VALID_GENDERS:
                errors.append(f"{fp.name}: invalid genderType {r.get('genderType')} ({key})")
            if r.get("streamDataStatus") not in VALID_STREAM_STATUS:
                errors.append(f"{fp.name}: invalid streamDataStatus {r.get('streamDataStatus')} ({key})")

            for field, limit in INST_LIMITS.items():
                val = r.get(field)
                if val is not None and len(str(val)) > limit:
                    errors.append(f"{fp.name}: {field} len={len(str(val))}>{limit} ({key})")

    summary = {
        "institutionFiles": [f.name for f in inst_files],
        "totalInstitutions": total_inst,
        "institutionsWithoutDistrictSlug": unmatched_dists,
        "programs": len(programs),
        "careerNodes": len(node_slugs),
        "careerRoles": len(role_slugs),
        "exams": len(exam_slugs),
        "errorsCount": len(errors),
        "errorsSample": errors[:25],
    }
    print(json.dumps(summary, indent=2))
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
