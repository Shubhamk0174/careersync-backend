"""
Offline ETL extractor for CareerSync `local/new/` datasets.

Handles:
1. Exact SHA-256 duplicate file detection against `local/` root (skips duplicates).
2. ICSE / ISC Karnataka Schools PDF -> `institutions_icse_ka.json`.
3. Odisha Plus 2 / Junior Colleges ZIP (29 text PDFs + verified scanned GOVTJR odisha.pdf)
   -> `institutions_odisha_plus2.json` (deduplicates the 44 overlapping Govt Jr colleges
   and inserts only the 7 genuinely missing ones: DAV Koraput + 6 Sundargarh).
4. Andhra Pradesh Intermediate Colleges DOCX -> `institutions_ap_inter.json`
   (skips corrupt placeholder row 'xxxxxxx' S.No. 65; deterministic hashes for no-code rows).
5. Class 12 Courses, Careers & Exams DOCXs (Science PCM/PCB, Arts, Commerce)
   -> idempotently merges deduplicated CLASS_12 programs into `education_programs.json`
   and deduplicated roles/exams into `careers.json`.
6. Updates `regions.json` with missing AP/Odisha district aliases (idempotent).
"""

from __future__ import annotations

import hashlib
import json
import re
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from pathlib import Path
from typing import Any

import pymupdf

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"

BASE_DIR = Path(r"d:\CarrerSync\backend\local")
NEW_DIR = BASE_DIR / "new"
SEED_DATA_DIR = Path(r"d:\CarrerSync\backend\prisma\seed\data")

NEW_DISTRICT_ALIASES: dict[tuple[str, str], str] = {
    ("andhra-pradesh", "anantapur"): "Ananthapuramu",
    ("andhra-pradesh", "nellore"): "Sri Potti Sriramulu Nellore",
    ("odisha", "angul"): "Anugola",
    ("odisha", "balasore"): "Baleshwar",
    ("odisha", "baragarh"): "Baragada",
    ("odisha", "bolangir"): "Balangir",
    ("odisha", "boudha"): "Boudh",
    ("odisha", "jagatsinghpur"): "Jagatsinghapur",
    ("odisha", "khurda"): "Khordha",
    ("odisha", "khurdha"): "Khordha",
    ("odisha", "korput"): "Koraput",
    ("odisha", "nawarangpur"): "Nabarangpur",
    ("odisha", "nuapara"): "Nuapada",
    ("odisha", "phulbani"): "Kandhamala",
    ("odisha", "sundergarh"): "Sundaragada",
}

# Verified transcription of scanned single-page PDF: `GOVTJR odisha.pdf`
# Tuple: (sl_no, raw_district, name, matched_hss_code_in_district_pdf_or_None)
ODISHA_GOVTJR_ROWS: list[tuple[int, str, str, str | None]] = [
    (1, "ANGUL", "Government (Junior) College", "DA08"),
    (2, "BALASORE", "Fakir Mohan (Junior) College", "AA16"),
    (3, "BALASORE", "Kuntala Kumari Sabat Women's (Junior) College", "AA23"),
    (4, "BARGARH", "Panchayat (Junior) College", "NA20"),
    (5, "BHADRAK", "Bhadrak (Junior) College", "AB08"),
    (6, "BOLANGIR", "Government (Junior) College", "BA06"),
    (7, "BOLANGIR", "Rajendra (Junior) College", "BA32"),
    (8, "BOLANGIR", "Government Women's (Junior) College", "BA37"),
    (9, "BOLANGIR", "Government Women's (Junior) College, Titlagarh", "BA38"),
    (10, "CUTTACK", "Ravenshaw (Junior) College", "CA45"),
    (11, "CUTTACK", "Jatiya Kabi Bira Kishore Government (Junior) College", "CA22"),
    (12, "CUTTACK", "Shailabala Women's (Junior) College", "CA46"),
    (13, "DHENKANAL", "Dhenkanal (Junior) College", "DB08"),
    (14, "DHENKANAL", "Dhenkanal Women's Jr College", "DB09"),
    (15, "GAJAPATI", "Government (Junior) Science College, Zeerango", "EB13"),
    (16, "GAJAPATI", "Sri Krushna Chandra Gajapati (Junior) College", "EB03"),
    (17, "GANJAM", "Binayak Acharya (Junior) College", "EA05"),
    (18, "GANJAM", "Khallikote (Junior) College", "EA21"),
    (19, "GANJAM", "Government (Junior) College, Chhatrapur", "EA15"),
    (20, "GANJAM", "Niranjan Government (Junior) College", "EA28"),
    (21, "GANJAM", "S.B.R.G (Junior) Women's College", "EA47"),
    (22, "JAJPUR", "Narasingh Choudhury (Junior) College", "CC35"),
    (23, "KALAHANDI", "Government (Junior) College, Bhawanipatna", "FA04"),
    (24, "KALAHANDI", "Government Women's (Junior) College", "FA05"),
    (25, "KANDHAMAL", "Government (Junior) College", "LB03"),
    (26, "KANDHAMAL", "S.M. Government Women's (Junior) College", "LB10"),
    (27, "KENDRAPARA", "Government (Junior) Science College, Ayeba", "CD57"),
    (28, "KEONJHAR", "Dharanidhar (Junior) College", "GA15"),
    (29, "KEONJHAR", "Government Women's (Junior) College", "GA18"),
    (30, "KHURDHA", "Baxi Jagabandhu Bidyadhar (Junior) College", "MA03"),
    (31, "KHURDHA", "Rajdhani Jr College", "MA31"),
    (32, "KHURDHA", "Rama Devi Women's (Junior) College", "MA28"),
    (33, "KORAPUT", "Vikram Deb (Junior) College", "HA10"),
    (34, "KORAPUT", "D.A.V. (Junior) College", None),
    (35, "KORAPUT", "Government (Junior) Women's College, Koraput", "HA03"),
    (36, "KORAPUT", "Government Women's (Junior) College Jeypore", "HA04"),
    (37, "MALKANGIRI", "Government (Junior) Science College", "HB08"),
    (38, "MAYURBHANJ", "Maharaja Purna Chandra (Junior) College", "KA31"),
    (39, "MAYURBHANJ", "Government (Junior) Science College, Tiring", "KA77"),
    (40, "NUAPADA", "Government (Junior) Science College", "FB11"),
    (41, "PURI", "Samanta Chandra Sekhar (Junior) College", "MC27"),
    (42, "PURI", "Government Women's Junior College", "MC30"),
    (43, "SAMBALPUR", "N.S.C.B. (Junior) College", "ND15"),
    (44, "SAMBALPUR", "Gangadhar Meher (Junior) College", "ND06"),
    (45, "SAMBALPUR", "Government Women's (Junior) College", "ND22"),
    (46, "SUNDARGARH", "Government (Junior) Science College, Kutra", None),
    (47, "SUNDARGARH", "Government (Junior) College, Sundergarh", None),
    (48, "SUNDARGARH", "Rourkela (Junior) College", None),
    (49, "SUNDARGARH", "Government (Junior) College, Rourkela", None),
    (50, "SUNDARGARH", "Sushilabati Government Women's (Junior) College", None),
    (51, "SUNDARGARH", "Government Women's (Junior) College, Sundergarh", None),
]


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


def short_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:10].upper()


def read_docx_paragraphs(path: Path) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    with zipfile.ZipFile(path) as z:
        root = ET.fromstring(z.read("word/document.xml"))
    body = root.find(f"{{{W_NS}}}body")
    if body is None:
        return result
    for p in body.findall(f"{{{W_NS}}}p"):
        parts: list[str] = []
        for r in p.iter(f"{{{W_NS}}}r"):
            for el in r:
                tag = el.tag.split("}")[-1]
                if tag == "tab":
                    parts.append("\t")
                elif tag == "t" and el.text:
                    parts.append(el.text)
        raw = "".join(parts).replace("\xa0", " ")
        text = raw.strip()
        if text:
            result.append({"text": text, "raw": raw})
    return result


def split_tab_cols(raw: str) -> list[str]:
    return [c.strip() for c in re.split(r"\t+", raw.strip()) if c.strip()]


def parse_duration_months(label: str | None) -> tuple[int | None, int | None]:
    if not label:
        return None, None
    low = label.lower()
    raw_part = low
    nums = [float(n) for n in re.findall(r"\d+(?:\.\d+)?", raw_part)]
    if not nums:
        return None, None
    if "month" in raw_part and "year" not in raw_part:
        if len(nums) == 1:
            return round(nums[0]), round(nums[0])
        return round(nums[0]), round(nums[-1])
    if "year" in raw_part:
        if len(nums) == 1:
            return round(nums[0] * 12), round(nums[0] * 12)
        return round(nums[0] * 12), round(nums[-1] * 12)
    return None, None


def update_regions_and_build_lookup() -> tuple[dict[str, dict[str, str]], list[str]]:
    rpath = SEED_DATA_DIR / "regions.json"
    regions = json.loads(rpath.read_text(encoding="utf-8"))
    added_aliases: list[str] = []

    for r in regions:
        rslug = r["slug"]
        for d in r["districts"]:
            dslug = d["slug"]
            existing = {a.lower() for a in d["aliases"]}
            for (ar_slug, raw_alias), target_name in NEW_DISTRICT_ALIASES.items():
                if ar_slug == rslug and slugify(target_name) == dslug:
                    if raw_alias.lower() not in existing:
                        d["aliases"].append(raw_alias.lower())
                        existing.add(raw_alias.lower())
                        added_aliases.append(f"{rslug}::{raw_alias} -> {d['name']}")
            d["aliases"] = sorted(existing)

    rpath.write_text(json.dumps(regions, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    district_lookup: dict[str, dict[str, str]] = {}
    for r in regions:
        dmap: dict[str, str] = {}
        for d in r["districts"]:
            dmap[d["name"].lower()] = d["slug"]
            dmap[d["slug"]] = d["slug"]
            for a in d["aliases"]:
                dmap[a.lower()] = d["slug"]
        district_lookup[r["slug"]] = dmap
    return district_lookup, added_aliases


def extract_icse_karnataka(pdf_path: Path, district_lookup: dict[str, dict[str, str]]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    doc = pymupdf.open(pdf_path)
    dedup: dict[tuple[str, str], dict[str, Any]] = {}
    dups_dropped = 0
    level_counts: Counter[str] = Counter()
    dist_counts: Counter[str] = Counter()
    unmatched: Counter[str] = Counter()

    for page in doc:
        for tbl in page.find_tables().tables:
            for row in tbl.extract():
                cells = [re.sub(r"\s+", " ", (c or "")).strip() for c in row]
                if not cells or cells[0].lower().startswith("sl"):
                    continue
                if len(cells) < 6 or not cells[0].isdigit():
                    continue
                _sl, name, address, code, school_type, phone = cells[:6]
                code_norm = code.strip().upper()
                st_norm = school_type.strip().upper()
                edu_level = "SENIOR_SECONDARY" if st_norm == "ISC" else "SECONDARY"

                addr_clean = re.sub(r"-\s+(\d{3})\s*(\d{3})\s*$", r"-\1\2", address)
                addr_clean = re.sub(r"(\d{3})\s+(\d{3})\s*$", r"\1\2", addr_clean).strip()
                pin_match = re.search(r"(\d{6})\s*$", addr_clean)
                pincode = pin_match.group(1) if pin_match else None

                if "bangalore rural" in addr_clean.lower() or "bengaluru rural" in addr_clean.lower():
                    raw_dist = "Bengaluru Rural"
                elif "bengaluru" in addr_clean.lower() or "bangalore" in addr_clean.lower():
                    raw_dist = "Bengaluru Urban"
                else:
                    raw_dist = "Unknown"

                dslug = district_lookup["karnataka"].get(raw_dist.lower())
                if not dslug:
                    unmatched[raw_dist] += 1
                else:
                    dist_counts[dslug] += 1

                phones_clean = None if phone.strip().upper() in ("", "N/A", "NA", "-") else phone.strip()
                key = ("ICSE", code_norm)
                if key in dedup:
                    dups_dropped += 1
                    continue

                meta: dict[str, Any] = {
                    "sourceFile": pdf_path.name,
                    "sourceKind": "ICSE_ISC_SCHOOL",
                    "schoolType": st_norm,
                }
                if phones_clean:
                    meta["phoneNumbers"] = phones_clean
                if pincode:
                    meta["pincode"] = pincode

                dedup[key] = {
                    "boardCode": "ICSE",
                    "institutionType": "SCHOOL",
                    "externalId": code_norm,
                    "schoolCode": code_norm,
                    "name": name.strip(),
                    "educationLevel": edu_level,
                    "genderType": "UNKNOWN",
                    "streamDataStatus": "UNKNOWN",
                    "regionSlug": "karnataka",
                    "districtSlug": dslug,
                    "rawStateName": "Karnataka",
                    "rawDistrictName": raw_dist,
                    "address": addr_clean or None,
                    "principalName": None,
                    "websiteUrl": None,
                    "sourceUrl": None,
                    "metadata": meta,
                }
                level_counts[edu_level] += 1

    records = list(dedup.values())
    stats = {
        "file": pdf_path.name,
        "sha256": sha256_file(pdf_path),
        "totalRecords": len(records),
        "duplicatesDropped": dups_dropped,
        "byLevel": dict(level_counts),
        "byDistrict": dict(dist_counts),
        "unmatchedDistricts": dict(unmatched),
    }
    return records, stats


def extract_odisha_plus2(zip_path: Path, district_lookup: dict[str, dict[str, str]]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    dedup: dict[tuple[str, str], dict[str, Any]] = {}
    by_hss_code: dict[str, dict[str, Any]] = {}
    dups_dropped = 0
    missing_code_count = 0
    unmatched: Counter[str] = Counter()
    source_files_parsed: list[str] = []

    od_dist_map = district_lookup["odisha"]

    with zipfile.ZipFile(zip_path) as z:
        for info in sorted(z.infolist(), key=lambda x: x.filename):
            if not info.filename.lower().endswith(".pdf") or "govtjr" in info.filename.lower():
                continue
            fname = Path(info.filename).name
            source_files_parsed.append(fname)
            doc = pymupdf.open(stream=z.read(info.filename), filetype="pdf")
            file_dist: str | None = None

            for page in doc:
                for tbl in page.find_tables().tables:
                    for row in tbl.extract():
                        cells = [re.sub(r"\s+", " ", (c or "")).strip() for c in row]
                        if not any(cells):
                            continue
                        if cells[0].lower() in ("district name", "sl. no.", "sl no", "s.no."):
                            continue
                        if len(cells) >= 3 and cells[1] == "" and cells[2] == "":
                            file_dist = cells[0].strip()
                            continue

                        raw_dist = ""
                        raw_code = ""
                        name = ""
                        if len(cells) == 3 and cells[0].isdigit():
                            raw_dist = file_dist or fname.replace(".pdf", "")
                            raw_code = cells[1].strip().upper()
                            name = cells[2].strip()
                        elif len(cells) == 3:
                            raw_dist = cells[0].strip()
                            raw_code = cells[1].strip().upper()
                            name = cells[2].strip()
                        else:
                            continue

                        if not name:
                            continue

                        dslug = od_dist_map.get(raw_dist.lower())
                        if not dslug:
                            unmatched[raw_dist] += 1

                        meta: dict[str, Any] = {
                            "sourceFile": fname,
                            "sourceArchive": zip_path.name,
                            "sourceKind": "HIGHER_SECONDARY_SCHOOL",
                            "stateBoard": "CHSE Odisha",
                        }
                        if raw_code:
                            ext_id = f"OD-{raw_code}"
                            school_code: str | None = raw_code
                        else:
                            missing_code_count += 1
                            norm_key = f"{raw_dist.lower()}::{re.sub(r'[^a-z0-9]+', ' ', name.lower()).strip()}"
                            ext_id = f"OD-NC-{short_hash(norm_key)}"
                            school_code = None
                            meta["missingCode"] = True

                        key = ("STATE_BOARD", ext_id)
                        if key in dedup:
                            dups_dropped += 1
                            continue

                        rec = {
                            "boardCode": "STATE_BOARD",
                            "institutionType": "SCHOOL",
                            "externalId": ext_id,
                            "schoolCode": school_code,
                            "name": name,
                            "educationLevel": "SENIOR_SECONDARY",
                            "genderType": "UNKNOWN",
                            "streamDataStatus": "UNKNOWN",
                            "regionSlug": "odisha",
                            "districtSlug": dslug,
                            "rawStateName": "Odisha",
                            "rawDistrictName": raw_dist,
                            "address": None,
                            "principalName": None,
                            "websiteUrl": None,
                            "sourceUrl": None,
                            "metadata": meta,
                        }
                        dedup[key] = rec
                        if school_code:
                            by_hss_code[school_code] = rec

    # Cross-check & merge scanned GOVTJR odisha.pdf (51 rows: 44 enriched, 7 new)
    govtjr_enriched = 0
    govtjr_added = 0
    for sl_no, raw_dist, gj_name, matched_code in ODISHA_GOVTJR_ROWS:
        if matched_code and matched_code in by_hss_code:
            existing = by_hss_code[matched_code]
            existing["metadata"]["isGovtJuniorCollege"] = True
            existing["metadata"]["govtJrSlNo"] = sl_no
            existing["metadata"]["govtJrName"] = gj_name
            govtjr_enriched += 1
        else:
            dslug = od_dist_map.get(raw_dist.lower())
            if not dslug:
                unmatched[raw_dist] += 1
            ext_id = f"OD-GOVTJR-{sl_no:02d}"
            key = ("STATE_BOARD", ext_id)
            if key in dedup:
                dups_dropped += 1
                continue
            dedup[key] = {
                "boardCode": "STATE_BOARD",
                "institutionType": "SCHOOL",
                "externalId": ext_id,
                "schoolCode": None,
                "name": gj_name,
                "educationLevel": "SENIOR_SECONDARY",
                "genderType": "UNKNOWN",
                "streamDataStatus": "UNKNOWN",
                "regionSlug": "odisha",
                "districtSlug": dslug,
                "rawStateName": "Odisha",
                "rawDistrictName": raw_dist,
                "address": None,
                "principalName": None,
                "websiteUrl": None,
                "sourceUrl": None,
                "metadata": {
                    "sourceFile": "GOVTJR odisha.pdf",
                    "sourceArchive": zip_path.name,
                    "sourceKind": "GOVT_JUNIOR_COLLEGE",
                    "stateBoard": "CHSE Odisha",
                    "isGovtJuniorCollege": True,
                    "govtJrSlNo": sl_no,
                    "missingCode": True,
                },
            }
            govtjr_added += 1

    records = list(dedup.values())
    stats = {
        "file": zip_path.name,
        "sha256": sha256_file(zip_path),
        "districtPdfsParsed": len(source_files_parsed),
        "totalRecords": len(records),
        "missingCodeRecords": missing_code_count,
        "govtJrEnrichedExisting": govtjr_enriched,
        "govtJrAddedNew": govtjr_added,
        "duplicatesDropped": dups_dropped,
        "distinctDistrictsCovered": len({r["districtSlug"] for r in records if r["districtSlug"]}),
        "unmatchedDistricts": dict(unmatched),
    }
    return records, stats


def extract_ap_inter(docx_path: Path, district_lookup: dict[str, dict[str, str]]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    paras = [p["text"] for p in read_docx_paragraphs(docx_path)]
    hdr_idx = next(i for i, t in enumerate(paras) if t == "College Address") + 1

    raw_records: list[list[str]] = []
    expected_sno = 1
    cur: list[str] | None = None
    for t in paras[hdr_idx:]:
        if t == str(expected_sno):
            if cur is not None:
                raw_records.append(cur)
            cur = [t]
            expected_sno += 1
        elif cur is not None:
            cur.append(t)
    if cur is not None:
        raw_records.append(cur)

    ap_dist_map = district_lookup["andhra-pradesh"]
    dedup: dict[tuple[str, str], dict[str, Any]] = {}
    dups_dropped = 0
    skipped_corrupt: list[dict[str, Any]] = []
    missing_code_count = 0
    unmatched: Counter[str] = Counter()
    categories: Counter[str] = Counter()

    for r in raw_records:
        if len(r) < 5:
            skipped_corrupt.append({"sno": r[0] if r else None, "raw": r, "reason": "too_few_fields"})
            continue
        sno, mandal, raw_name, raw_cat = r[0].strip(), r[1].strip(), r[2].strip(), r[3].strip()
        if not raw_name or re.fullmatch(r"[xX\s.\-]+", raw_name):
            skipped_corrupt.append({"sno": sno, "name": raw_name, "mandal": mandal, "reason": "placeholder_name"})
            continue

        addr = re.sub(r"\s*,\s*,+", ", ", ", ".join(r[4:])).strip(" ,.")
        addr = re.sub(r"\s+", " ", addr)

        code_match = re.search(r"-\s*(\d{4,6})\s*$", raw_name)
        if code_match:
            college_code: str | None = code_match.group(1)
            clean_name = raw_name[: code_match.start()].strip()
            ext_id = f"AP-{college_code}"
        else:
            college_code = None
            clean_name = raw_name
            missing_code_count += 1
            norm_key = f"{mandal.lower()}::{re.sub(r'[^a-z0-9]+', ' ', clean_name.lower()).strip()}::{re.sub(r'[^a-z0-9]+', ' ', addr.lower()).strip()}"
            ext_id = f"AP-NC-{short_hash(norm_key)}"

        # Flexible district + optional/truncated pincode match
        dist_match = re.search(r",\s*([A-Za-z.\s()]+?)\s*-\s*(\d*)\s*$", addr)
        raw_dist = dist_match.group(1).strip() if dist_match else None
        raw_pin = dist_match.group(2).strip() if dist_match and dist_match.group(2) else None
        pincode = raw_pin if raw_pin and len(raw_pin) == 6 else None

        dslug = ap_dist_map.get(raw_dist.lower()) if raw_dist else None
        if not dslug:
            unmatched[str(raw_dist)] += 1

        key = ("STATE_BOARD", ext_id)
        if key in dedup:
            dups_dropped += 1
            continue

        categories[raw_cat] += 1
        meta: dict[str, Any] = {
            "sourceFile": docx_path.name,
            "sourceKind": "INTERMEDIATE_COLLEGE",
            "stateBoard": "BIEAP",
            "mandal": mandal,
            "rawCategory": raw_cat,
        }
        if pincode:
            meta["pincode"] = pincode
        if raw_pin and not pincode:
            meta["rawPincodeTruncated"] = raw_pin
        if college_code is None:
            meta["missingCode"] = True

        dedup[key] = {
            "boardCode": "STATE_BOARD",
            "institutionType": "SCHOOL",
            "externalId": ext_id,
            "schoolCode": college_code,
            "name": clean_name,
            "educationLevel": "SENIOR_SECONDARY",
            "genderType": "UNKNOWN",
            "streamDataStatus": "UNKNOWN",
            "regionSlug": "andhra-pradesh",
            "districtSlug": dslug,
            "rawStateName": "Andhra Pradesh",
            "rawDistrictName": raw_dist,
            "address": addr or None,
            "principalName": None,
            "websiteUrl": None,
            "sourceUrl": None,
            "metadata": meta,
        }

    records = list(dedup.values())
    stats = {
        "file": docx_path.name,
        "sha256": sha256_file(docx_path),
        "rawParsedCount": len(raw_records),
        "totalRecords": len(records),
        "skippedCorruptRows": skipped_corrupt,
        "missingCodeRecords": missing_code_count,
        "duplicatesDropped": dups_dropped,
        "distinctDistrictsCovered": len({r["districtSlug"] for r in records if r["districtSlug"]}),
        "unmatchedDistricts": dict(unmatched),
        "categories": dict(categories.most_common()),
    }
    return records, stats


# Canonical slugs for courses that appear across multiple Class 12 streams
COURSE_CANONICAL_MAP: dict[str, tuple[str, str]] = {
    "b.tech / b.e.": ("btech-be", "B.Tech / B.E."),
    "b.arch": ("b-arch", "B.Arch"),
    "b.sc. physics": ("bsc-physics", "B.Sc. Physics"),
    "b.sc. mathematics": ("bsc-mathematics", "B.Sc. Mathematics"),
    "b.sc. computer science": ("bsc-computer-science", "B.Sc. Computer Science"),
    "bca": ("bca", "BCA (Bachelor of Computer Applications)"),
    "b.sc. statistics": ("bsc-statistics", "B.Sc. Statistics"),
    "b.sc. aviation": ("bsc-aviation", "B.Sc. Aviation"),
    "commercial pilot training": ("commercial-pilot-training", "Commercial Pilot Training"),
    "commercial pilot licence": ("commercial-pilot-training", "Commercial Pilot Training"),
    "merchant navy": ("merchant-navy", "Merchant Navy"),
    "b.sc. forensic science": ("bsc-forensic-science", "B.Sc. Forensic Science"),
    "b.des": ("b-des", "B.Des (Bachelor of Design)"),
    "b.des (design)": ("b-des", "B.Des (Bachelor of Design)"),
    "b.plan": ("b-plan", "B.Plan"),
    "b.sc. agriculture": ("bsc-agriculture", "B.Sc. Agriculture"),
    "b.sc. geology": ("bsc-geology", "B.Sc. Geology"),
    "b.sc. defence studies": ("bsc-defence-studies", "B.Sc. Defence Studies"),
    "mbbs": ("mbbs", "MBBS"),
    "bds": ("bds", "BDS"),
    "bams": ("bams", "BAMS"),
    "bhms": ("bhms", "BHMS"),
    "b.sc. nursing": ("bsc-nursing", "B.Sc. Nursing"),
    "bpt": ("bpt", "BPT (Bachelor of Physiotherapy)"),
    "b.pharm": ("b-pharm", "B.Pharm"),
    "pharm.d": ("pharm-d", "Pharm.D"),
    "b.sc. biotechnology": ("bsc-biotechnology", "B.Sc. Biotechnology"),
    "b.sc. microbiology": ("bsc-microbiology", "B.Sc. Microbiology"),
    "b.sc. biochemistry": ("bsc-biochemistry", "B.Sc. Biochemistry"),
    "b.sc. zoology": ("bsc-zoology", "B.Sc. Zoology"),
    "b.sc. botany": ("bsc-botany", "B.Sc. Botany"),
    "b.sc. medical laboratory technology": ("bsc-mlt", "B.Sc. Medical Laboratory Technology"),
    "b.sc. radiology / imaging technology": ("bsc-radiology-imaging", "B.Sc. Radiology / Imaging Technology"),
    "b.sc. nutrition": ("bsc-nutrition", "B.Sc. Nutrition"),
    "b.sc. genetics": ("bsc-genetics", "B.Sc. Genetics"),
    "b.sc. chemistry": ("bsc-chemistry", "B.Sc. Chemistry"),
    "b.sc. astronomy / astrophysics": ("bsc-astronomy-astrophysics", "B.Sc. Astronomy / Astrophysics"),
    "bs-ms integrated science": ("bs-ms-integrated-science", "BS-MS Integrated Science"),
    "b.sc. environmental science": ("bsc-environmental-science", "B.Sc. Environmental Science"),
    "ba (bachelor of arts)": ("ba-general", "BA (Bachelor of Arts)"),
    "ba english": ("ba-english", "BA English"),
    "ba political science": ("ba-political-science", "BA Political Science"),
    "ba history": ("ba-history", "BA History"),
    "ba economics": ("ba-economics", "BA Economics"),
    "ba sociology": ("ba-sociology", "BA Sociology"),
    "ba psychology": ("ba-psychology", "BA Psychology"),
    "ba geography": ("ba-geography", "BA Geography"),
    "ba public administration": ("ba-public-administration", "BA Public Administration"),
    "ba journalism and mass communication": ("ba-journalism-mass-comm", "BA Journalism and Mass Communication"),
    "bsw (social work)": ("bsw", "BSW (Bachelor of Social Work)"),
    "bachelor of social work": ("bsw", "BSW (Bachelor of Social Work)"),
    "bfa (fine arts)": ("bfa", "BFA (Fine Arts)"),
    "bba": ("bba", "BBA (Bachelor of Business Administration)"),
    "bhm (hotel management)": ("bhm", "BHM (Bachelor of Hotel Management)"),
    "bachelor of hotel management": ("bhm", "BHM (Bachelor of Hotel Management)"),
    "hotel management": ("bhm", "BHM (Bachelor of Hotel Management)"),
    "ba llb": ("ba-llb", "BA LLB (5-Year Integrated)"),
    "bba llb": ("bba-llb", "BBA LLB (5-Year Integrated)"),
    "law (5-year integrated ba llb / bba llb)": ("integrated-law-5yr", "Integrated Law (BA LLB / BBA LLB)"),
    "bachelor of library science": ("b-lib-sc", "Bachelor of Library Science"),
    "b.com": ("bcom", "B.Com"),
    "b.com (hons.)": ("bcom-hons", "B.Com (Hons.)"),
    "bba in finance": ("bba-finance", "BBA in Finance"),
    "bba in marketing": ("bba-marketing", "BBA in Marketing"),
    "bba in international business": ("bba-international-business", "BBA in International Business"),
    "bba in business analytics": ("bba-business-analytics", "BBA in Business Analytics"),
    "bms": ("bms", "BMS (Bachelor of Management Studies)"),
    "chartered accountancy (ca)": ("ca-chartered-accountancy", "Chartered Accountancy (CA)"),
    "company secretary (cs)": ("cs-company-secretary", "Company Secretary (CS)"),
    "cost and management accountancy (cma)": ("cma-cost-management-accountancy", "Cost and Management Accountancy (CMA)"),
    "cfa (chartered financial analyst)": ("cfa-chartered-financial-analyst", "CFA (Chartered Financial Analyst)"),
    "fashion designing": ("fashion-designing-ug", "Fashion Designing"),
    "animation and multimedia": ("animation-multimedia-ug", "Animation and Multimedia"),
    "actuarial science": ("actuarial-science", "Actuarial Science"),
    "sports management": ("sports-management", "Sports Management"),
}


def merge_class12_programs(sci_path: Path, arts_path: Path, com_path: Path) -> dict[str, Any]:
    ppath = SEED_DATA_DIR / "education_programs.json"
    programs: list[dict[str, Any]] = json.loads(ppath.read_text(encoding="utf-8"))
    by_slug: dict[str, dict[str, Any]] = {p["slug"]: p for p in programs}
    initial_count = len(programs)

    # Ensure 5 Class 12 categories exist (idempotent)
    max_root_order = max((p["sortOrder"] for p in programs if p["parentSlug"] is None), default=0)
    class12_categories = [
        ("undergraduate-science-pcm", "Science (PCM) Courses", "3–5 years", 36, 60, "Degree and career pathways after Class 12 Science (Physics, Chemistry, Mathematics)."),
        ("undergraduate-science-pcb", "Science (PCB) Courses", "3–6 years", 36, 72, "Medical, allied health, and life science pathways after Class 12 Science (Physics, Chemistry, Biology)."),
        ("undergraduate-commerce", "Commerce Degree Courses", "3–4 years", 36, 48, "Undergraduate degree courses in commerce, finance, business, and analytics after Class 12."),
        ("undergraduate-arts", "Arts & Humanities Degree Courses", "3–5 years", 36, 60, "Undergraduate degree courses in humanities, social sciences, media, design, and law after Class 12."),
        ("professional-courses-after-12th", "Professional Courses (After 12th)", None, None, None, "Chartered, legal, aviation, creative, and specialized professional qualifications after Class 12."),
    ]
    for offset, (slug, name, dur_label, min_m, max_m, desc) in enumerate(class12_categories, start=1):
        if slug not in by_slug:
            rec = {
                "slug": slug,
                "parentSlug": None,
                "name": name,
                "nodeType": "CATEGORY",
                "entryStageCodes": ["CLASS_12"],
                "durationLabel": dur_label,
                "durationMinMonths": min_m,
                "durationMaxMonths": max_m,
                "contentStatus": "PUBLISHED",
                "sortOrder": max_root_order + offset,
                "isActive": True,
                "metadata": {"stage": "AFTER_CLASS_12"},
            }
            programs.append(rec)
            by_slug[slug] = rec

    child_orders: Counter[str] = Counter()
    for p in programs:
        if p["parentSlug"]:
            child_orders[p["parentSlug"]] = max(child_orders[p["parentSlug"]], p["sortOrder"])

    added = 0
    dedup_merged = 0

    def upsert_course(
        raw_name: str,
        parent_slug: str,
        stream_tag: str,
        duration: str | None = None,
        career_opps: str | None = None,
        description: str | None = None,
        source_file: str = "",
    ) -> None:
        nonlocal added, dedup_merged
        key = raw_name.strip().lower()
        if key in COURSE_CANONICAL_MAP:
            slug, canonical_name = COURSE_CANONICAL_MAP[key]
        else:
            canonical_name = raw_name.strip()
            slug = slugify(canonical_name)

        min_m, max_m = parse_duration_months(duration)
        if slug in by_slug:
            ex = by_slug[slug]
            # Merge metadata cleanly without creating duplicates
            meta = ex.setdefault("metadata", {})
            streams = sorted(set(meta.get("eligibleStreams", [])) | {stream_tag})
            meta["eligibleStreams"] = streams
            sources = sorted(set(meta.get("sourceFiles", [])) | ({source_file} if source_file else set()))
            meta["sourceFiles"] = sources
            if career_opps:
                existing_opps = [o.strip() for o in meta.get("careerOpportunities", "").split(",") if o.strip()]
                new_opps = [o.strip() for o in career_opps.split(",") if o.strip()]
                merged_opps = list(dict.fromkeys(existing_opps + new_opps))
                meta["careerOpportunities"] = ", ".join(merged_opps)
            if duration and not ex.get("durationLabel"):
                ex["durationLabel"] = duration
                ex["durationMinMonths"] = min_m
                ex["durationMaxMonths"] = max_m
            if description and not ex.get("description"):
                ex["description"] = description
            dedup_merged += 1
            return

        child_orders[parent_slug] += 1
        meta = {
            "eligibleStreams": [stream_tag],
            "sourceFiles": [source_file] if source_file else [],
        }
        if career_opps:
            meta["careerOpportunities"] = career_opps
        rec: dict[str, Any] = {
            "slug": slug,
            "parentSlug": parent_slug,
            "name": canonical_name,
            "nodeType": "COURSE",
            "entryStageCodes": ["CLASS_12"],
            "durationLabel": duration,
            "durationMinMonths": min_m,
            "durationMaxMonths": max_m,
            "description": description,
            "contentStatus": "PUBLISHED",
            "sortOrder": child_orders[parent_slug],
            "isActive": True,
            "metadata": meta,
        }
        programs.append(rec)
        by_slug[slug] = rec
        added += 1

    # 1. Science DOCX
    sci_mode = ""
    for p in read_docx_paragraphs(sci_path):
        t = p["text"]
        if t.startswith("Career options after 12th Science (PCM)"):
            sci_mode = "pcm"
            continue
        if t.startswith("Career options after 12th Science (PCB)"):
            sci_mode = "pcb"
            continue
        if t.startswith("Defence and government jobs"):
            sci_mode = "skip"
            continue
        if t.startswith("Research and scientific careers"):
            sci_mode = "res"
            continue
        if t.startswith("Professional courses after 12th Science"):
            sci_mode = "prof"
            continue
        if t.startswith("Best career options according to interest"):
            sci_mode = "skip"
            continue
        if t.startswith("PCM =") or t.startswith("PCB =") or t.startswith("Course") or t.startswith("Students interested"):
            continue
        cols = split_tab_cols(p["raw"])
        if sci_mode == "pcm" and len(cols) >= 3:
            upsert_course(cols[0], "undergraduate-science-pcm", "PCM", cols[1], cols[2], source_file=sci_path.name)
        elif sci_mode == "pcb" and len(cols) >= 3:
            upsert_course(cols[0], "undergraduate-science-pcb", "PCB", cols[1], cols[2], source_file=sci_path.name)
        elif sci_mode == "res" and len(cols) >= 2:
            parent = "undergraduate-science-pcb" if any(k in cols[0].lower() for k in ("bio", "micro", "genetic", "zool", "botan")) else "undergraduate-science-pcm"
            upsert_course(cols[0], parent, "SCIENCE", None, cols[1], source_file=sci_path.name)
        elif sci_mode == "prof":
            upsert_course(t, "professional-courses-after-12th", "SCIENCE", source_file=sci_path.name)

    # 2. Arts DOCX
    arts_mode = ""
    for p in read_docx_paragraphs(arts_path):
        t = p["text"]
        if t == "Degree courses after 12th Arts":
            arts_mode = "deg"
            continue
        if t.startswith("Professional courses after 12th Arts"):
            arts_mode = "skip"
            continue
        if t.startswith("Course\t") or t.startswith("Eligibility for BBA"):
            continue
        cols = split_tab_cols(p["raw"])
        if arts_mode == "deg" and len(cols) >= 3:
            upsert_course(cols[0], "undergraduate-arts", "ARTS", cols[1], cols[2], source_file=arts_path.name)

    # 3. Commerce DOCX
    com_mode = ""
    for p in read_docx_paragraphs(com_path):
        t = p["text"]
        if t == "Degree courses after 12th Commerce":
            com_mode = "deg"
            continue
        if t.startswith("Professional courses after 12th Commerce"):
            com_mode = "prof_detail"
            continue
        if t.startswith("Government jobs after 12th Commerce"):
            com_mode = "skip"
            continue
        if t.startswith("Course\t") or t.startswith("Eligibility for BCA") or t.startswith("These qualifications"):
            continue
        cols = split_tab_cols(p["raw"])
        if com_mode == "deg" and len(cols) >= 3:
            upsert_course(cols[0], "undergraduate-commerce", "COMMERCE", cols[1], cols[2], source_file=com_path.name)
        elif com_mode == "prof_detail":
            if t == "Chartered Accountancy (CA)":
                upsert_course(t, "professional-courses-after-12th", "COMMERCE", description="Conducted by ICAI. Career: Chartered Accountant, Auditor, Tax Consultant, Finance Manager.", source_file=com_path.name)
            elif t == "Company Secretary (CS)":
                upsert_course(t, "professional-courses-after-12th", "COMMERCE", description="Conducted by ICSI. Career: Company Secretary, Corporate Governance Professional, Compliance Officer.", source_file=com_path.name)
            elif t == "Cost and Management Accountancy (CMA)":
                upsert_course(t, "professional-courses-after-12th", "COMMERCE", description="Conducted by ICMAI. Career: Cost Accountant, Cost Auditor, Financial Controller.", source_file=com_path.name)
            elif t == "CFA (Chartered Financial Analyst)":
                upsert_course(t, "professional-courses-after-12th", "COMMERCE", description="International finance qualification. Typically requires a bachelor's degree or qualifying professional experience.", source_file=com_path.name)

    ppath.write_text(json.dumps(programs, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return {
        "initialProgramsCount": initial_count,
        "finalProgramsCount": len(programs),
        "newCategoriesAndCoursesAdded": len(programs) - initial_count,
        "crossStreamDuplicatesMerged": dedup_merged,
    }


def merge_class12_careers_and_exams(sci_path: Path, arts_path: Path, com_path: Path) -> dict[str, Any]:
    cpath = SEED_DATA_DIR / "careers.json"
    data = json.loads(cpath.read_text(encoding="utf-8"))
    nodes: list[dict[str, Any]] = data["nodes"]
    roles: list[dict[str, Any]] = data["roles"]
    node_roles: list[dict[str, Any]] = data["nodeRoles"]
    exams: list[dict[str, Any]] = data["exams"]
    role_exams: list[dict[str, Any]] = data["roleExams"]

    init_roles, init_exams, init_nr, init_re = len(roles), len(exams), len(node_roles), len(role_exams)

    roles_by_slug = {r["slug"]: r for r in roles}
    exams_by_slug = {e["slug"]: e for e in exams}
    nr_seen = {(x["careerNodeSlug"], x["careerRoleSlug"]) for x in node_roles}
    re_seen = {(x["careerRoleSlug"], x["examSlug"]) for x in role_exams}
    max_order_by_node: Counter[str] = Counter()
    for nr in node_roles:
        max_order_by_node[nr["careerNodeSlug"]] = max(max_order_by_node[nr["careerNodeSlug"]], nr["sortOrder"])
    max_exam_order = max((e["sortOrder"] for e in exams), default=0)

    def upsert_exam(
        slug: str,
        name: str,
        conducting_body: str,
        *,
        short_name: str | None = None,
        min_entry_stage: str = "CLASS_12",
        posts_summary: str | None = None,
        eligible_branches: list[str] | None = None,
        eligibility_summary: str | None = None,
    ) -> str:
        nonlocal max_exam_order
        if slug in exams_by_slug:
            ex = exams_by_slug[slug]
            if eligible_branches:
                ex["eligibleBranches"] = sorted(set(ex.get("eligibleBranches", [])) | set(eligible_branches))
            if posts_summary and not ex.get("postsSummary"):
                ex["postsSummary"] = posts_summary
            return slug
        max_exam_order += 1
        rec = {
            "slug": slug,
            "name": name,
            "shortName": short_name,
            "conductingBody": conducting_body,
            "minEntryStageCode": min_entry_stage,
            "postsSummary": posts_summary,
            "indicativeBasicPayInr": None,
            "payDisplayText": None,
            "eligibleBranches": list(eligible_branches or []),
            "eligibilitySummary": eligibility_summary,
            "contentStatus": "PUBLISHED",
            "sortOrder": max_exam_order,
            "isActive": True,
            "metadata": {"source": "local/new Class 12 guides"},
        }
        exams.append(rec)
        exams_by_slug[slug] = rec
        return slug

    def upsert_role(
        slug: str,
        title: str,
        sector_type: str,
        *,
        min_qual_stage: str = "CLASS_12",
        summary: str | None = None,
        typical_qualification: str | None = None,
        recruiting_org: str | None = None,
    ) -> str:
        if slug in roles_by_slug:
            ex = roles_by_slug[slug]
            if summary and not ex.get("summary"):
                ex["summary"] = summary
            if typical_qualification and not ex.get("typicalQualification"):
                ex["typicalQualification"] = typical_qualification
            return slug
        rec = {
            "slug": slug,
            "title": title,
            "shortCode": None,
            "sectorType": sector_type,
            "serviceGroup": None,
            "minQualificationStageCode": min_qual_stage,
            "summary": summary,
            "typicalQualification": typical_qualification,
            "researchDomain": None,
            "engineeringBranches": [],
            "recruitingOrg": recruiting_org,
            "contentStatus": "PUBLISHED",
            "isActive": True,
            "metadata": {"source": "local/new Class 12 guides"},
        }
        roles.append(rec)
        roles_by_slug[slug] = rec
        return slug

    def link_nr(node_slug: str, role_slug: str, group_label: str) -> None:
        if (node_slug, role_slug) in nr_seen:
            return
        max_order_by_node[node_slug] += 1
        node_roles.append({
            "careerNodeSlug": node_slug,
            "careerRoleSlug": role_slug,
            "groupLabel": group_label,
            "sortOrder": max_order_by_node[node_slug],
        })
        nr_seen.add((node_slug, role_slug))

    def link_re(role_slug: str, exam_slug: str, notes: str | None = None) -> None:
        if (role_slug, exam_slug) in re_seen:
            return
        role_exams.append({"careerRoleSlug": role_slug, "examSlug": exam_slug, "notes": notes})
        re_seen.add((role_slug, exam_slug))

    # --- Competitive & Entrance Exams (deduplicated against existing 15 exams!) ---
    e_nda = upsert_exam("nda", "National Defence Academy (NDA)", "UPSC", short_name="NDA", min_entry_stage="CLASS_12", posts_summary="Indian Army, Navy, and Air Force Officer Entry", eligible_branches=["Science", "Commerce (Army Wing)", "Arts (Army Wing)"])
    e_agniveer = upsert_exam("agniveer", "Agniveer (Indian Army)", "Indian Army", short_name="Agniveer", min_entry_stage="CLASS_12", posts_summary="Indian Armed Forces entry after Class 12", eligible_branches=["Science", "Commerce", "Arts"])
    e_ag_vayu = upsert_exam("agniveer-vayu", "Agniveer Vayu (Indian Air Force)", "Indian Air Force", short_name="Agniveer Vayu", min_entry_stage="CLASS_12", posts_summary="Air Force recruitment after Class 12", eligible_branches=["Science"])
    e_ag_ssr = upsert_exam("agniveer-ssr", "Agniveer SSR (Indian Navy)", "Indian Navy", short_name="Agniveer SSR", min_entry_stage="CLASS_12", posts_summary="Indian Navy Senior Secondary Recruit", eligible_branches=["Science"])
    e_coast = upsert_exam("coast-guard-navik", "Indian Coast Guard Navik", "Indian Coast Guard", short_name="Coast Guard Navik", min_entry_stage="CLASS_12", posts_summary="Sailor entry in Indian Coast Guard", eligible_branches=["Science"])
    e_chsl = upsert_exam("ssc-chsl", "SSC Combined Higher Secondary Level (CHSL)", "SSC", short_name="SSC CHSL", min_entry_stage="CLASS_12", posts_summary="LDC, JSA, and Data Entry Operator posts in Central Government", eligible_branches=["Science", "Commerce", "Arts"])
    e_steno = upsert_exam("ssc-stenographer", "SSC Stenographer", "SSC", short_name="SSC Stenographer", min_entry_stage="CLASS_12", posts_summary="Stenographer Grade C & D in Central Government", eligible_branches=["Science", "Commerce", "Arts"])
    e_rrb_ntpc = upsert_exam("rrb-ntpc-ug", "RRB NTPC Undergraduate", "Railway Recruitment Board", short_name="RRB NTPC UG", min_entry_stage="CLASS_12", posts_summary="Non-Technical Popular Categories posts in Indian Railways", eligible_branches=["Science", "Commerce", "Arts"])
    e_rrb_gd = upsert_exam("rrb-group-d", "RRB Group D", "Railway Recruitment Board", short_name="RRB Group D", min_entry_stage="CLASS_12", posts_summary="Track maintainer and operational posts in Indian Railways", eligible_branches=["Science", "Commerce", "Arts"])
    e_gds = upsert_exam("india-post-gds", "India Post GDS", "Department of Posts", short_name="India Post GDS", min_entry_stage="CLASS_12", posts_summary="Gramin Dak Sevak recruitment", eligible_branches=["Science", "Commerce", "Arts"])
    e_police = upsert_exam("state-police-constable", "State Police Constable Recruitment", "State Police Boards", short_name="Police Constable", min_entry_stage="CLASS_12", posts_summary="Constable posts in State Police Departments", eligible_branches=["Science", "Commerce", "Arts"])
    e_forest = upsert_exam("forest-guard", "Forest Guard Recruitment", "State Forest Department", short_name="Forest Guard", min_entry_stage="CLASS_12", posts_summary="Forest Guard posts in State Forest Departments", eligible_branches=["Science", "Arts"])
    e_opsc = upsert_exam("opsc-civil-services", "OPSC Civil Services Examination", "OPSC", short_name="OPSC OCS", min_entry_stage="UNDERGRADUATE", posts_summary="Odisha Administrative Service, Odisha Police Service, and state Group A/B posts")
    e_cgl = upsert_exam("ssc-cgl", "SSC Combined Graduate Level (CGL)", "SSC", short_name="SSC CGL", min_entry_stage="UNDERGRADUATE", posts_summary="Central Government Group B & C Officer posts")
    e_spsc = upsert_exam("state-psc-civil-services", "State PSC Civil Services", "State Public Service Commissions", short_name="State PSC", min_entry_stage="UNDERGRADUATE", posts_summary="State Administrative Officer posts")
    e_ugc_net = upsert_exam("ugc-net", "UGC NET", "NTA / UGC", short_name="UGC NET", min_entry_stage="POSTGRADUATE", posts_summary="Assistant Professor eligibility and Junior Research Fellowship (JRF)")
    e_cuet = upsert_exam("cuet-ug", "CUET UG", "NTA", short_name="CUET UG", min_entry_stage="CLASS_12", posts_summary="Admission to Central and participating universities", eligible_branches=["Science", "Commerce", "Arts"])
    e_ipmat = upsert_exam("ipmat", "IPMAT", "IIM Indore / IIM Rohtak", short_name="IPMAT", min_entry_stage="CLASS_12", posts_summary="5-year Integrated Programme in Management", eligible_branches=["Science", "Commerce", "Arts"])
    e_npat = upsert_exam("npat", "NPAT", "NMIMS", short_name="NPAT", min_entry_stage="CLASS_12", posts_summary="NMIMS undergraduate programmes", eligible_branches=["Science", "Commerce", "Arts"])
    e_set = upsert_exam("set-symbiosis", "SET (Symbiosis Entrance Test)", "Symbiosis International University", short_name="SET", min_entry_stage="CLASS_12", posts_summary="Symbiosis undergraduate programmes", eligible_branches=["Science", "Commerce", "Arts"])
    e_clat = upsert_exam("clat", "CLAT (Common Law Admission Test)", "Consortium of NLUs", short_name="CLAT", min_entry_stage="CLASS_12", posts_summary="Admission to National Law Universities (BA LLB / BBA LLB)", eligible_branches=["Science", "Commerce", "Arts"])
    e_ailet = upsert_exam("ailet", "AILET", "NLU Delhi", short_name="AILET", min_entry_stage="CLASS_12", posts_summary="Admission to National Law University Delhi", eligible_branches=["Science", "Commerce", "Arts"])
    e_caf = upsert_exam("ca-foundation", "CA Foundation", "ICAI", short_name="CA Foundation", min_entry_stage="CLASS_12", posts_summary="Entry exam for Chartered Accountancy (CA)", eligible_branches=["Science", "Commerce", "Arts"])
    e_cseet = upsert_exam("cseet", "CSEET", "ICSI", short_name="CSEET", min_entry_stage="CLASS_12", posts_summary="Company Secretary Executive Entrance Test", eligible_branches=["Science", "Commerce", "Arts"])
    e_cmaf = upsert_exam("cma-foundation", "CMA Foundation", "ICMAI", short_name="CMA Foundation", min_entry_stage="CLASS_12", posts_summary="Entry exam for Cost and Management Accountancy (CMA)", eligible_branches=["Science", "Commerce", "Arts"])

    # Note: Existing `upsc-cse` and `central-armed-police-forces-capf-ac` are reused (NOT duplicated!)

    # --- Career Roles after Class 12 (deduplicated & linked to existing tree nodes) ---
    role_defs = [
        ("nda-defence-officer", "NDA Officer (Army / Navy / Air Force)", "DEFENCE", "CLASS_12", "Commissioned officer entry after Class 12 via NDA.", "10+2 (PCM required for Air Force & Navy)", "Indian Armed Forces", [("military-service", "After Class 12 Entry")], [e_nda]),
        ("agniveer-armed-forces", "Agniveer (Army / Air Force / Navy)", "DEFENCE", "CLASS_12", "Short-service entry into Indian Armed Forces after Class 12.", "10+2", "Indian Armed Forces", [("military-service", "After Class 12 Entry")], [e_agniveer, e_ag_vayu, e_ag_ssr]),
        ("coast-guard-navik", "Coast Guard Navik", "DEFENCE", "CLASS_12", "Sailor entry in the Indian Coast Guard.", "10+2 (Science/Maths)", "Indian Coast Guard", [("military-service", "After Class 12 Entry")], [e_coast]),
        ("ssc-chsl-clerk-deo", "Central Government LDC / JSA / DEO", "GOVERNMENT", "CLASS_12", "Clerical and data entry posts across Central Government ministries.", "10+2 (Any Stream)", "Central Government", [("government-jobs", "After Class 12 Government Jobs")], [e_chsl]),
        ("central-govt-stenographer", "Stenographer (Central Government)", "GOVERNMENT", "CLASS_12", "Grade C & D stenographer roles in Central Government offices.", "10+2 (Any Stream)", "Central Government", [("government-jobs", "After Class 12 Government Jobs")], [e_steno]),
        ("railway-ntpc-undergraduate", "Railway NTPC Undergraduate Posts", "GOVERNMENT", "CLASS_12", "Clerical, accounts, and station support posts in Indian Railways.", "10+2 (Any Stream)", "Indian Railways", [("railway", "After Class 12 Entry")], [e_rrb_ntpc]),
        ("railway-group-d-staff", "Railway Group D Staff", "GOVERNMENT", "CLASS_12", "Track maintainer and operational support staff in Indian Railways.", "10th / 10+2", "Indian Railways", [("railway", "After Class 12 Entry")], [e_rrb_gd]),
        ("india-post-gds", "Gramin Dak Sevak (India Post GDS)", "GOVERNMENT", "CLASS_12", "Branch postmaster and postal delivery roles across India.", "10th / 10+2", "Department of Posts", [("government-jobs", "After Class 12 Government Jobs")], [e_gds]),
        ("state-police-constable", "Police Constable", "GOVERNMENT", "CLASS_12", "State Police constable recruitment after Class 12.", "10+2 (subject to state notification)", "State Police Department", [("government-jobs-police", "After Class 12 Entry")], [e_police]),
        ("forest-guard", "Forest Guard", "GOVERNMENT", "CLASS_12", "Forest protection and wildlife conservation field roles.", "10+2", "State Forest Department", [("government-jobs-fire-service", "Related Uniformed Services")], [e_forest]),
        ("state-govt-clerk", "State Government Clerk", "GOVERNMENT", "CLASS_12", "Clerical posts across state government departments.", "10+2 (Any Stream)", "State Government", [("government-jobs", "After Class 12 Government Jobs")], []),
        ("banking-office-assistant", "Banking Office Assistant", "GOVERNMENT", "CLASS_12", "Entry-level clerical banking roles (where eligible by notification).", "10+2 / Graduation (varies)", "Public & Regional Rural Banks", [("banking-clerk", "Entry Roles")], []),
        ("chartered-accountant", "Chartered Accountant (CA)", "PRIVATE", "CLASS_12", "Auditor, Tax Consultant, and Finance Manager.", "CA Foundation + Intermediate + Final (ICAI)", "ICAI / Practice / Corporate", [("management-finance", "Professional Finance Roles")], [e_caf]),
        ("company-secretary", "Company Secretary (CS)", "PRIVATE", "CLASS_12", "Corporate Governance Professional and Compliance Officer.", "CSEET + Executive + Professional (ICSI)", "ICSI / Corporate", [("management-finance", "Professional Finance Roles")], [e_cseet]),
        ("cost-management-accountant", "Cost and Management Accountant (CMA)", "PRIVATE", "CLASS_12", "Cost Accountant, Cost Auditor, and Financial Controller.", "CMA Foundation + Intermediate + Final (ICMAI)", "ICMAI / Corporate", [("management-finance", "Professional Finance Roles")], [e_cmaf]),
        ("chartered-financial-analyst", "Chartered Financial Analyst (CFA)", "PRIVATE", "UNDERGRADUATE", "Investment Analyst, Portfolio Manager, and Equity Research Analyst.", "Bachelor's degree + CFA Levels I–III", "Global Finance / Investment Firms", [("management-finance", "Professional Finance Roles")], []),
        ("actuary", "Actuary", "PRIVATE", "CLASS_12", "Financial risk modelling across insurance, pensions, and banking.", "Actuarial Science exams", "Insurance & Consulting Firms", [("management-finance", "Professional Finance Roles")], []),
        ("corporate-lawyer", "Corporate Lawyer / Legal Advisor", "PRIVATE", "UNDERGRADUATE", "Corporate legal advisory, contracts, M&A, and compliance.", "5-year BA LLB / BBA LLB", "Law Firms / Corporate", [("law-advocate", "Legal Careers")], [e_clat, e_ailet]),
        ("commercial-pilot", "Commercial Pilot", "PRIVATE", "CLASS_12", "Commercial airline flight operations.", "10+2 (PCM) + Commercial Pilot Licence (CPL)", "Airlines / Aviation", [("private-sector", "Aviation")], []),
        ("psychologist-counsellor", "Psychologist / Counsellor", "CLINICAL", "POSTGRADUATE", "Clinical, counselling, and behavioural research roles (independent clinical practice requires recognized licensing).", "BA/B.Sc. Psychology + Master's / RCI qualification", "Hospitals / Clinics / Schools", [("medical-jobs", "Allied & Behavioural Health")], [e_cuet]),
        ("journalist-news-anchor", "Journalist / News Anchor / Reporter", "PRIVATE", "UNDERGRADUATE", "News reporting, editing, broadcasting, and digital content.", "BA Journalism and Mass Communication", "Media & Publishing Houses", [("private-sector", "Media & Communication")], [e_cuet]),
        ("ui-ux-graphic-designer", "Graphic & UI/UX Designer", "PRIVATE", "UNDERGRADUATE", "Visual, digital product, and user experience design.", "B.Des / Graphic Design / UI/UX", "Tech & Design Studios", [("fine-arts-art", "Applied Design")], []),
        ("archaeologist-curator", "Archaeologist / Museum Curator", "RESEARCH", "UNDERGRADUATE", "Heritage research, excavation, and museum curation.", "BA History / Archaeology / Heritage Studies", "ASI / Museums / Research Bodies", [("research", "Humanities & Heritage Research")], []),
        ("policy-analyst-diplomat", "Policy Analyst / International Affairs Researcher", "GOVERNMENT", "UNDERGRADUATE", "Foreign affairs, policy analysis, and diplomatic services.", "BA Political Science / International Relations", "Think Tanks / Government", [("administrative-service", "Policy & Diplomatic Tracks")], ["upsc-cse"]),
        ("opsc-administrative-officer", "Odisha Administrative & Police Services Officer", "GOVERNMENT", "UNDERGRADUATE", "State administrative and police services via OPSC.", "Graduation (Any Stream)", "Odisha Public Service Commission", [("administrative-service-state-government-through-state-psc", "State Civil Services")], [e_opsc]),
        ("central-govt-officer-cgl", "Central Government Officer (SSC CGL)", "GOVERNMENT", "UNDERGRADUATE", "Group B & C officer posts in Central Government departments.", "Graduation (Any Stream)", "Staff Selection Commission", [("government-jobs", "Graduate Government Jobs")], [e_cgl]),
        ("state-administrative-officer", "State Administrative Officer (State PSC)", "GOVERNMENT", "UNDERGRADUATE", "Executive and administrative roles through State PSC examinations.", "Graduation (Any Stream)", "State PSCs", [("administrative-service-state-government-through-state-psc", "State Civil Services")], [e_spsc]),
        ("assistant-professor", "Assistant Professor", "ACADEMIC", "POSTGRADUATE", "College and university teaching & research eligibility via UGC NET/SET.", "Master's Degree + UGC NET/SET", "Universities & Colleges", [("teaching-professor", "Higher Education Teaching")], [e_ugc_net]),
        ("school-teacher-bed", "School Teacher (Subject Specialist)", "ACADEMIC", "UNDERGRADUATE", "Subject teaching across secondary and higher secondary schools.", "BA/B.Sc. + B.Ed", "Government & Private Schools", [("teaching-teacher-high-school", "Qualified Teaching Pathways")], []),
        ("management-consultant", "Management Consultant", "PRIVATE", "UNDERGRADUATE", "Business strategy and operations advisory.", "BBA / MBA", "Consulting Firms", [("management", "Business & Strategy")], [e_ipmat, e_npat, e_set]),
    ]

    for slug, title, sector, min_stage, summary, typ_qual, org, nlinks, elinks in role_defs:
        rslug = upsert_role(
            slug,
            title,
            sector,
            min_qual_stage=min_stage,
            summary=summary,
            typical_qualification=typ_qual,
            recruiting_org=org,
        )
        for nslug, grp in nlinks:
            link_nr(nslug, rslug, grp)
        for eslug in elinks:
            link_re(rslug, eslug)

    # Link existing UPSC CAPF role to Arts guide note without duplicating
    # Sort deterministically
    roles.sort(key=lambda x: x["slug"])
    exams.sort(key=lambda x: (x["sortOrder"], x["slug"]))

    cpath.write_text(
        json.dumps(
            {
                "nodes": nodes,
                "roles": roles,
                "nodeRoles": node_roles,
                "exams": exams,
                "roleExams": role_exams,
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    return {
        "initialRoles": init_roles,
        "finalRoles": len(roles),
        "newRolesAdded": len(roles) - init_roles,
        "initialExams": init_exams,
        "finalExams": len(exams),
        "newExamsAdded": len(exams) - init_exams,
        "newNodeRoleLinks": len(node_roles) - init_nr,
        "newRoleExamLinks": len(role_exams) - init_re,
    }


def write_compact_json(path: Path, data: Any) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def main() -> None:
    # 1. Exact SHA-256 duplicate file detection against local/ root
    base_hashes: dict[str, str] = {}
    for p in sorted(BASE_DIR.iterdir()):
        if p.is_file():
            base_hashes[sha256_file(p)] = p.name

    skipped_duplicate_files: list[dict[str, str]] = []
    unique_new_files: list[Path] = []
    for p in sorted(NEW_DIR.iterdir()):
        if not p.is_file():
            continue
        h = sha256_file(p)
        if h in base_hashes:
            skipped_duplicate_files.append({
                "file": p.name,
                "duplicateOf": base_hashes[h],
                "sha256": h,
            })
        else:
            unique_new_files.append(p)

    # 2. Update district aliases in regions.json and build lookup
    district_lookup, added_aliases = update_regions_and_build_lookup()

    # 3. Extract the 3 new institution datasets
    icse_records, icse_stats = extract_icse_karnataka(
        NEW_DIR / "ICSE schools list Karnataka.pdf", district_lookup
    )
    odisha_records, odisha_stats = extract_odisha_plus2(
        NEW_DIR / "Plus 2 Colleges Odisha.zip", district_lookup
    )
    ap_records, ap_stats = extract_ap_inter(
        NEW_DIR / "Intermediate Colleges List in Andhra Pradesh State.docx", district_lookup
    )

    write_compact_json(SEED_DATA_DIR / "institutions_icse_ka.json", icse_records)
    write_compact_json(SEED_DATA_DIR / "institutions_odisha_plus2.json", odisha_records)
    write_compact_json(SEED_DATA_DIR / "institutions_ap_inter.json", ap_records)

    # 4. Merge the 3 new Class 12 courses/careers/exams DOCXs idempotently
    sci_path = NEW_DIR / "Career options after 12th Science.docx"
    arts_path = NEW_DIR / "Degree courses after 12th Arts.docx"
    com_path = NEW_DIR / "Degree courses after 12th Commerce.docx"

    programs_stats = merge_class12_programs(sci_path, arts_path, com_path)
    careers_stats = merge_class12_careers_and_exams(sci_path, arts_path, com_path)

    report = {
        "skippedDuplicateFiles": skipped_duplicate_files,
        "uniqueNewFilesProcessed": [p.name for p in unique_new_files],
        "districtAliasesAdded": added_aliases,
        "institutions": {
            "icseKarnataka": icse_stats,
            "odishaPlus2": odisha_stats,
            "andhraPradeshInter": ap_stats,
            "totalNewInstitutions": len(icse_records) + len(odisha_records) + len(ap_records),
        },
        "class12Programs": programs_stats,
        "class12CareersAndExams": careers_stats,
    }
    (SEED_DATA_DIR / "import_report_new.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
