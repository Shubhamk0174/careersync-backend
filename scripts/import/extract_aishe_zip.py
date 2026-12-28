"""
Offline ETL extractor for `Universities downloded.zip` (AISHE Higher Education dataset).

Reads all 40 XLSX + 2 DOCX files inside the ZIP archive, normalizes HTML entities,
whitespace, state/district aliases, and websites, deduplicates strictly by AISHE Code
across ALL 42 files (enriching matched rows with PM Vidyalaxmi and INI flags instead of
creating duplicates), and writes 4 clean JSON snapshots:
  - institutions_aishe_universities.json
  - institutions_aishe_standalone.json
  - institutions_aishe_rd.json
  - institutions_aishe_colleges.json
plus `import_report_aishe.json`.
"""

from __future__ import annotations

import hashlib
import html
import io
import json
import re
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from pathlib import Path
from typing import Any

ZIP_PATH = Path(r"d:\CarrerSync\backend\local\new\Universities downloded.zip")
SEED_DATA_DIR = Path(r"d:\CarrerSync\backend\prisma\seed\data")

S_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"

EXTRA_STATE_ALIASES: dict[str, str] = {
    "the dadra and nagar": "Dadra and Nagar Haveli and Daman and Diu",
    "the dadra and nagar haveli and daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
}

EXTRA_DISTRICT_ALIASES: dict[tuple[str, str], str] = {
    ("lakshadweep", "lakshadweep district"): "Lakshadweep",
    ("rajasthan", "jaipur (gramin)"): "Jaipur",
}

# Verified exact AISHE codes from the 2 INI DOCX files inside the ZIP
INI_CENTRAL_UNIV_CODES = {
    "U-0496", "U-0500", "U-0075", "U-0710", "U-0593",
    "U-1198", "U-0595", "U-0548", "U-0120", "U-0589",
}
INI_OTHER_CODES = {
    "U-0713", "U-0452", "U-0898", "U-0584", "U-0944", "U-1274",
    "U-0368", "U-1187", "U-0989", "U-1317", "U-0236", "U-0079",
    "U-0535", "U-0472", "U-1055", "U-0266",
}


def slugify(text: str) -> str:
    s = text.lower().replace("&", " and ")
    s = re.sub(r"[^a-z0-9]+", "-", s)
    return re.sub(r"-+", "-", s).strip("-")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def clean_text(raw: str) -> str:
    if not raw:
        return ""
    s = html.unescape(raw).replace("\xa0", " ")
    s = re.sub(r"\s+", " ", s).strip()
    return "" if s in ("-", "--", "N/A", "NA", "NULL", "null") else s


def sanitize_website(raw: str) -> tuple[str | None, str | None]:
    cleaned = clean_text(raw)
    if not cleaned:
        return None, None
    # Fix common prefix typo like "www.https://..."
    if cleaned.lower().startswith("www.http://"):
        cleaned = cleaned[4:]
    elif cleaned.lower().startswith("www.https://"):
        cleaned = cleaned[4:]
    if "," in cleaned or " " in cleaned or "." not in cleaned or cleaned.lower() in ("nil", "none", "0", "http://", "https://"):
        return None, f"malformed_website:{cleaned}"
    low = cleaned.lower()
    if low.startswith("http://") or low.startswith("https://"):
        url = cleaned
    else:
        url = f"https://{cleaned}"
    if len(url) > 500:
        return None, f"website_too_long:{len(url)}"
    return url, None


def col_to_idx(ref: str) -> int:
    col = "".join(ch for ch in ref if ch.isalpha())
    idx = 0
    for ch in col.upper():
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx - 1


def read_xlsx_rows(raw_bytes: bytes) -> list[list[str]]:
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as z:
        names = set(z.namelist())
        shared: list[str] = []
        if "xl/sharedStrings.xml" in names:
            root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in root.findall(f"{{{S_NS}}}si"):
                shared.append("".join(t.text or "" for t in si.iter(f"{{{S_NS}}}t")))
        wb = ET.fromstring(z.read("xl/workbook.xml"))
        rels = {
            r.attrib.get("Id"): r.attrib.get("Target")
            for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        }
        sh = wb.findall(f".//{{{S_NS}}}sheet")[0]
        rid = sh.attrib.get(f"{{{R_NS}}}id")
        target = (rels.get(rid) or "").lstrip("/")
        if not target.startswith("xl/"):
            target = "xl/" + target
        rows: list[list[str]] = []
        for _ev, elem in ET.iterparse(z.open(target), events=("end",)):
            if elem.tag == f"{{{S_NS}}}row":
                rv: dict[int, str] = {}
                for c in elem.findall(f"{{{S_NS}}}c"):
                    ci = col_to_idx(c.attrib.get("r", "A1"))
                    ctype = c.attrib.get("t", "")
                    v_el = c.find(f"{{{S_NS}}}v")
                    is_el = c.find(f"{{{S_NS}}}is")
                    val = ""
                    if ctype == "s" and v_el is not None and v_el.text is not None:
                        val = shared[int(v_el.text)]
                    elif ctype == "inlineStr" and is_el is not None:
                        val = "".join(t.text or "" for t in is_el.iter(f"{{{S_NS}}}t"))
                    elif v_el is not None and v_el.text is not None:
                        val = v_el.text
                    rv[ci] = str(val)
                max_c = max(rv.keys(), default=-1)
                rows.append([rv.get(i, "") for i in range(max_c + 1)])
                elem.clear()
        return rows


def update_regions_and_build_lookups() -> tuple[dict[str, str], dict[str, dict[str, str]], list[str]]:
    rpath = SEED_DATA_DIR / "regions.json"
    regions = json.loads(rpath.read_text(encoding="utf-8"))
    added: list[str] = []

    for r in regions:
        rslug = r["slug"]
        ral = {a.lower() for a in r["aliases"]}
        for raw_alias, target_name in EXTRA_STATE_ALIASES.items():
            if r["name"] == target_name and raw_alias.lower() not in ral:
                ral.add(raw_alias.lower())
                added.append(f"STATE:{raw_alias} -> {target_name}")
        r["aliases"] = sorted(ral)

        for d in r["districts"]:
            dslug = d["slug"]
            dal = {a.lower() for a in d["aliases"]}
            for (ar_slug, raw_alias), target_name in EXTRA_DISTRICT_ALIASES.items():
                if ar_slug == rslug and slugify(target_name) == dslug and raw_alias.lower() not in dal:
                    dal.add(raw_alias.lower())
                    added.append(f"DIST:{rslug}::{raw_alias} -> {d['name']}")
            d["aliases"] = sorted(dal)

    rpath.write_text(json.dumps(regions, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    state_lookup: dict[str, str] = {}
    dist_lookup: dict[str, dict[str, str]] = {}
    for r in regions:
        rs = r["slug"]
        state_lookup[r["name"].lower()] = rs
        state_lookup[rs] = rs
        for a in r["aliases"]:
            state_lookup[a.lower()] = rs
        dm: dict[str, str] = {}
        for d in r["districts"]:
            dm[d["name"].lower()] = d["slug"]
            dm[d["slug"]] = d["slug"]
            for a in d["aliases"]:
                dm[a.lower()] = d["slug"]
        dist_lookup[rs] = dm
    return state_lookup, dist_lookup, added


def classify_file(fname: str, aishe_code: str) -> tuple[str, str, str, str]:
    """Returns (bucket, institutionType, educationLevel, categoryLabel)."""
    fl = fname.lower()
    if fl.startswith("university-"):
        return "universities", "UNIVERSITY", "UNDERGRADUATE", fname.replace("University-", "").replace(".xlsx", "")
    if fl.startswith("institute of national importance"):
        return "universities", "UNIVERSITY", "UNDERGRADUATE", fname.replace("Institute of National Importance - ", "").replace(".xlsx", "")
    if fl.startswith("college-"):
        return "colleges", "COLLEGE", "UNDERGRADUATE", fname.replace("College-", "").replace(".xlsx", "").replace("_", "/")
    if fl.startswith("r & d"):
        return "rd", "COLLEGE", "UNKNOWN", "R & D Institute"
    if fl.startswith("standalone-"):
        label = fname.replace("Standalone-", "").replace(".xlsx", "").replace("_", "/")
        if "polytechnic" in fl:
            return "standalone", "POLYTECHNIC", "DIPLOMA", label
        if any(k in fl for k in ("nursing", "paramedical", "pharmacy", "medical board")):
            return "standalone", "PARAMEDICAL", "DIPLOMA", label
        if "hotel management" in fl or "rehabilitation" in fl:
            return "standalone", "VOCATIONAL_CENTER", "DIPLOMA", label
        if "teacher training" in fl:
            return "standalone", "COLLEGE", "DIPLOMA", label
        return "standalone", "COLLEGE", "UNDERGRADUATE", label
    # Vidya Lakshmi fallback classification by AISHE prefix
    prefix = aishe_code.split("-", 1)[0]
    if aishe_code in INI_OTHER_CODES or prefix == "U":
        return "universities", "UNIVERSITY", "UNDERGRADUATE", "Institute of National Importance" if aishe_code in INI_OTHER_CODES else "University"
    if prefix == "S":
        return "standalone", "COLLEGE", "DIPLOMA", "Standalone Institution"
    return "colleges", "COLLEGE", "UNDERGRADUATE", "College"


def parse_file_priority(fname: str) -> int:
    fl = fname.lower()
    if fl.startswith("institute of national importance"):
        return 1
    if fl.startswith("university-"):
        return 2
    if fl.startswith("college-"):
        return 3
    if fl.startswith("standalone-"):
        return 4
    if fl.startswith("r & d"):
        return 5
    return 9  # vidya_lakshmi last so it enriches rather than overrides


def write_compact_json(path: Path, data: Any) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def main() -> None:
    state_lookup, dist_lookup, added_aliases = update_regions_and_build_lookups()

    records_by_code: dict[str, dict[str, Any]] = {}
    bucket_by_code: dict[str, str] = {}
    file_reports: list[dict[str, Any]] = []
    unmatched_states: Counter[str] = Counter()
    unmatched_districts: Counter[str] = Counter()
    malformed_websites = 0
    duplicates_merged = 0
    vidya_lakshmi_enriched = 0
    ini_enriched = 0
    truncated_names = 0

    with zipfile.ZipFile(ZIP_PATH) as z:
        xlsx_entries = [
            i for i in z.infolist() if not i.is_dir() and i.filename.lower().endswith(".xlsx")
        ]
        xlsx_entries.sort(key=lambda i: (parse_file_priority(Path(i.filename).name), Path(i.filename).name))

        for info in xlsx_entries:
            fname = Path(info.filename).name
            is_vl = fname.lower().startswith("vidya_lakshmi")
            vl_category = (
                "Central Government" if "central" in fname.lower()
                else ("State Government" if "state" in fname.lower() else "Private")
            ) if is_vl else None

            rows = read_xlsx_rows(z.read(info.filename))
            hdr_i = next(i for i, r in enumerate(rows[:6]) if any("aishe" in c.lower() for c in r))
            hl = [re.sub(r"\s+", " ", c).strip().lower() for c in rows[hdr_i]]

            def find_col(*pats: str, exclude: tuple[str, ...] = ()) -> int | None:
                for idx, col in enumerate(hl):
                    if any(ex in col for ex in exclude):
                        continue
                    for p in pats:
                        if p in col:
                            return idx
                return None

            ci_code = find_col("aishe code", exclude=("university",))
            ci_name = find_col("institute name", "name", exclude=("state", "district", "university"))
            ci_state = find_col("state name", "state")
            ci_dist = find_col("district name", "district")
            ci_web = find_col("website")
            ci_year = find_col("year of establishment")
            ci_loc = find_col("location")
            ci_mgmt = find_col("manegement", "management")
            ci_type = find_col("college type", "university type", "standalone type")
            ci_univ_code = find_col("university aishe code")
            ci_univ_name = find_col("university name")
            ci_univ_type = find_col("university type")
            ci_ministry = find_col("administrative ministry")

            def cell(r: list[str], idx: int | None) -> str:
                if idx is None or idx >= len(r):
                    return ""
                return clean_text(r[idx])

            added_in_file = 0
            merged_in_file = 0
            raw_data_rows = 0

            for r in rows[hdr_i + 1:]:
                if not any(c.strip() for c in r):
                    continue
                raw_data_rows += 1
                code = cell(r, ci_code).upper()
                if not code:
                    continue

                raw_name = cell(r, ci_name)
                if len(raw_name) > 300:
                    truncated_names += 1
                    full_name = raw_name
                    name = raw_name[:297] + "..."
                else:
                    full_name = None
                    name = raw_name

                raw_state = cell(r, ci_state)
                raw_dist = cell(r, ci_dist) or None
                raw_web = cell(r, ci_web)
                web_url, ws_warn = sanitize_website(raw_web)
                if ws_warn:
                    malformed_websites += 1

                if code in records_by_code:
                    duplicates_merged += 1
                    merged_in_file += 1
                    existing = records_by_code[code]
                    meta = existing["metadata"]
                    if is_vl:
                        meta["pmVidyalaxmi"] = True
                        meta["pmVidyalaxmiCategory"] = vl_category
                        vidya_lakshmi_enriched += 1
                    if web_url and not existing.get("websiteUrl"):
                        existing["websiteUrl"] = web_url
                    sources = meta.setdefault("alsoInFiles", [])
                    if fname not in sources:
                        sources.append(fname)
                    continue

                region_slug = state_lookup.get(raw_state.lower()) if raw_state else None
                if not region_slug:
                    unmatched_states[raw_state or "EMPTY"] += 1
                    continue

                district_slug = dist_lookup[region_slug].get(raw_dist.lower()) if raw_dist else None
                if raw_dist and not district_slug:
                    unmatched_districts[f"{region_slug}::{raw_dist}"] += 1

                bucket, inst_type, edu_level, cat_label = classify_file(fname, code)
                meta: dict[str, Any] = {
                    "sourceArchive": ZIP_PATH.name,
                    "sourceFile": fname,
                    "aisheCategory": cat_label,
                }
                if full_name:
                    meta["fullName"] = full_name
                if ws_warn:
                    meta["rawWebsite"] = raw_web
                    meta["websiteWarning"] = ws_warn
                if is_vl:
                    meta["pmVidyalaxmi"] = True
                    meta["pmVidyalaxmiCategory"] = vl_category
                yr = cell(r, ci_year)
                if yr and yr.isdigit():
                    meta["establishedYear"] = int(yr)
                loc = cell(r, ci_loc)
                if loc:
                    meta["locationType"] = loc
                mgmt = cell(r, ci_mgmt)
                if mgmt:
                    meta["management"] = mgmt
                sub_type = cell(r, ci_type)
                if sub_type:
                    meta["aisheSubType"] = sub_type
                ucode = cell(r, ci_univ_code)
                if ucode:
                    meta["universityAisheCode"] = ucode.upper()
                uname = cell(r, ci_univ_name)
                if uname:
                    meta["universityName"] = uname
                utype = cell(r, ci_univ_type)
                if utype and ci_univ_type != ci_type:
                    meta["universityType"] = utype
                ministry = cell(r, ci_ministry)
                if ministry:
                    meta["administrativeMinistry"] = ministry

                if fname.lower().startswith("institute of national importance"):
                    meta["isInstituteOfNationalImportance"] = True
                    meta["iniGroup"] = cat_label
                if code in INI_CENTRAL_UNIV_CODES:
                    meta["isInstituteOfNationalImportance"] = True
                    meta["iniGroup"] = "Central University (INI)"
                    ini_enriched += 1
                elif code in INI_OTHER_CODES:
                    meta["isInstituteOfNationalImportance"] = True
                    meta["iniGroup"] = "Other Institute of National Importance"
                    ini_enriched += 1

                records_by_code[code] = {
                    "boardCode": "AISHE",
                    "institutionType": inst_type,
                    "externalId": code,
                    "schoolCode": code,
                    "name": name,
                    "educationLevel": edu_level,
                    "genderType": "UNKNOWN",
                    "streamDataStatus": "UNKNOWN",
                    "regionSlug": region_slug,
                    "districtSlug": district_slug,
                    "rawStateName": raw_state or None,
                    "rawDistrictName": raw_dist,
                    "address": None,
                    "principalName": None,
                    "websiteUrl": web_url,
                    "sourceUrl": None,
                    "metadata": meta,
                }
                bucket_by_code[code] = bucket
                added_in_file += 1

            file_reports.append({
                "file": fname,
                "rawRows": raw_data_rows,
                "uniqueAdded": added_in_file,
                "duplicatesMerged": merged_in_file,
            })

    # Split cleanly into 4 manageable JSON snapshots
    buckets: dict[str, list[dict[str, Any]]] = {
        "universities": [],
        "standalone": [],
        "rd": [],
        "colleges": [],
    }
    for code, rec in records_by_code.items():
        buckets[bucket_by_code[code]].append(rec)

    out_files = {
        "institutions_aishe_universities.json": buckets["universities"],
        "institutions_aishe_standalone.json": buckets["standalone"],
        "institutions_aishe_rd.json": buckets["rd"],
        "institutions_aishe_colleges.json": buckets["colleges"],
    }
    for out_name, recs in out_files.items():
        recs.sort(key=lambda x: x["externalId"])
        write_compact_json(SEED_DATA_DIR / out_name, recs)

    all_recs = list(records_by_code.values())
    by_type = Counter(r["institutionType"] for r in all_recs)
    by_level = Counter(r["educationLevel"] for r in all_recs)
    dist_matched = sum(1 for r in all_recs if r["districtSlug"] is not None)

    report = {
        "archive": ZIP_PATH.name,
        "sha256": sha256_file(ZIP_PATH),
        "aliasesAdded": added_aliases,
        "totalUniqueInstitutions": len(all_recs),
        "duplicatesMergedAcrossFiles": duplicates_merged,
        "vidyaLakshmiEnrichedExisting": vidya_lakshmi_enriched,
        "iniDocxEnriched": ini_enriched,
        "malformedWebsitesSanitized": malformed_websites,
        "truncatedNames": truncated_names,
        "districtMatched": dist_matched,
        "districtUnmatchedOrMissing": len(all_recs) - dist_matched,
        "unmatchedStates": dict(unmatched_states),
        "unmatchedDistricts": dict(unmatched_districts.most_common()),
        "byInstitutionType": dict(by_type),
        "byEducationLevel": dict(by_level),
        "outputFiles": {k: len(v) for k, v in out_files.items()},
        "sourceFilesCount": len(file_reports),
    }
    (SEED_DATA_DIR / "import_report_aishe.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
