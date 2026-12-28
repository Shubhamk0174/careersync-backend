"""
Offline ETL extractor for CareerSync local datasets.

Reads DOCX and XLSX files from `d:\\CarrerSync\\backend\\local` (or `--input`)
using Python stdlib only, normalizes and deduplicates records, and outputs
clean JSON snapshots plus an import quality report into `prisma/seed/data/`.

Designed to stay extensible for future batches (CBSE L-Z, ICSE, State Boards,
Polytechnics/ITIs, Class 11/12/UG programs, flat CSV/XLSX imports).
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import re
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
S_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"

REGION_CODES: dict[str, tuple[str, str]] = {
    "Andhra Pradesh": ("IN-AP", "STATE"),
    "Arunachal Pradesh": ("IN-AR", "STATE"),
    "Assam": ("IN-AS", "STATE"),
    "Bihar": ("IN-BR", "STATE"),
    "Chhattisgarh": ("IN-CG", "STATE"),
    "Goa": ("IN-GA", "STATE"),
    "Gujarat": ("IN-GJ", "STATE"),
    "Haryana": ("IN-HR", "STATE"),
    "Himachal Pradesh": ("IN-HP", "STATE"),
    "Jharkhand": ("IN-JH", "STATE"),
    "Karnataka": ("IN-KA", "STATE"),
    "Kerala": ("IN-KL", "STATE"),
    "Madhya Pradesh": ("IN-MP", "STATE"),
    "Maharashtra": ("IN-MH", "STATE"),
    "Manipur": ("IN-MN", "STATE"),
    "Meghalaya": ("IN-ML", "STATE"),
    "Mizoram": ("IN-MZ", "STATE"),
    "Nagaland": ("IN-NL", "STATE"),
    "Odisha": ("IN-OR", "STATE"),
    "Punjab": ("IN-PB", "STATE"),
    "Rajasthan": ("IN-RJ", "STATE"),
    "Sikkim": ("IN-SK", "STATE"),
    "Tamil Nadu": ("IN-TN", "STATE"),
    "Telangana": ("IN-TG", "STATE"),
    "Tripura": ("IN-TR", "STATE"),
    "Uttar Pradesh": ("IN-UP", "STATE"),
    "Uttarakhand": ("IN-UK", "STATE"),
    "West Bengal": ("IN-WB", "STATE"),
    "Andaman and Nicobar": ("IN-AN", "UNION_TERRITORY"),
    "Chandigarh": ("IN-CH", "UNION_TERRITORY"),
    "Dadra and Nagar Haveli and Daman and Diu": ("IN-DH", "UNION_TERRITORY"),
    "Delhi": ("IN-DL", "UNION_TERRITORY"),
    "Jammu and Kashmir": ("IN-JK", "UNION_TERRITORY"),
    "Ladakh": ("IN-LA", "UNION_TERRITORY"),
    "Lakshadweep": ("IN-LD", "UNION_TERRITORY"),
    "Puducherry": ("IN-PY", "UNION_TERRITORY"),
}

STATE_ALIASES: dict[str, str] = {
    "andaman": "Andaman and Nicobar",
    "andaman & nicobar": "Andaman and Nicobar",
    "andaman and nicobar islands": "Andaman and Nicobar",
    "chattisgarh": "Chhattisgarh",
    "chatishgarh": "Chhattisgarh",
    "dadar & nagar haveli": "Dadra and Nagar Haveli and Daman and Diu",
    "dadar and nagar haveli": "Dadra and Nagar Haveli and Daman and Diu",
    "dadra & nagar haveli": "Dadra and Nagar Haveli and Daman and Diu",
    "daman & diu": "Dadra and Nagar Haveli and Daman and Diu",
    "daman diu": "Dadra and Nagar Haveli and Daman and Diu",
    "jammu & kashmir": "Jammu and Kashmir",
    "jammu and kashmir": "Jammu and Kashmir",
    "lakhyadweep": "Lakshadweep",
    "maharastra": "Maharashtra",
    "nct of delhi": "Delhi",
    "orissa": "Odisha",
    "pondicherry": "Puducherry",
    "puducheri": "Puducherry",
    "pubjab": "Punjab",
    "tamilnadu": "Tamil Nadu",
    "telengana": "Telangana",
    "the dadra and nagar": "Dadra and Nagar Haveli and Daman and Diu",
    "the dadra and nagar haveli and daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
    "uttaranchal": "Uttarakhand",
}

DISTRICT_ALIASES: dict[tuple[str, str], str] = {
    ("andaman-and-nicobar", "nicobar"): "Nicobars",
    ("andaman-and-nicobar", "south andaman"): "South Andamans",
    ("andhra-pradesh", "anantapur"): "Ananthapuramu",
    ("andhra-pradesh", "nellore"): "Sri Potti Sriramulu Nellore",
    ("andhra-pradesh", "vijayawada"): "Ntr",
    ("andhra-pradesh", "y.s.r."): "Y.S.R. Kadapa",
    ("andhra-pradesh", "kadapa"): "Y.S.R. Kadapa",
    ("assam", "kamrup metropolitan"): "Kamrup Metro",
    ("assam", "karimganj"): "Sribhumi",
    ("bihar", "champaran east"): "Purbi Champaran",
    ("bihar", "champaran west"): "Pashchim Champaran",
    ("bihar", "kaimur"): "Kaimur (Bhabua)",
    ("chhattisgarh", "baloda bazar"): "Balodabazar-Bhatapara",
    ("chhattisgarh", "balrampur ramanujganj"): "Balrampur-Ramanujganj",
    ("chhattisgarh", "dantewada"): "Dakshin Bastar Dantewada",
    ("chhattisgarh", "kanker"): "Uttar Bastar Kanker",
    ("chhattisgarh", "manendragarh chirmiri bharatpur mcb"): "Manendragarh-Chirmiri-Bharatpur(M C B)",
    ("chhattisgarh", "sarangarh bilaigarh"): "Sarangarh-Bilaigarh",
    ("delhi", "central delhi"): "Central",
    ("delhi", "east delhi"): "East",
    ("delhi", "north delhi"): "North",
    ("delhi", "north east delhi"): "North East",
    ("delhi", "north west delhi"): "North West",
    ("delhi", "south delhi"): "South",
    ("delhi", "south east delhi"): "South East",
    ("delhi", "south west delhi"): "South West",
    ("delhi", "west delhi"): "West",
    ("goa", "goa north"): "North Goa",
    ("goa", "goa south"): "South Goa",
    ("gujarat", "banaskantha"): "Banas Kantha",
    ("gujarat", "dang"): "Dangs",
    ("gujarat", "dohad"): "Dahod",
    ("gujarat", "sabarkantha"): "Sabar Kantha",
    ("haryana", "hissar"): "Hisar",
    ("himachal-pradesh", "lahul and spiti"): "Lahaul And Spiti",
    ("jharkhand", "east singhbhum"): "East Singhbhum",
    ("jharkhand", "east singhbum"): "East Singhbhum",
    ("karnataka", "chamarajanagara"): "Chamarajanagar",
    ("karnataka", "davangere"): "Davanagere",
    ("karnataka", "ramanagara"): "Bengaluru South",
    ("karnataka", "vijayanagar"): "Vijayanagara",
    ("ladakh", "leh"): "Leh Ladakh",
    ("lakshadweep", "lakshadweep district"): "Lakshadweep",
    ("madhya-pradesh", "agar malwa"): "Agar-Malwa",
    ("madhya-pradesh", "khandwa"): "Khandwa (East Nimar)",
    ("madhya-pradesh", "khargone"): "Khargone (West Nimar)",
    ("madhya-pradesh", "narsinghpur"): "Narsimhapur",
    ("odisha", "angul"): "Anugola",
    ("odisha", "anugul"): "Anugola",
    ("odisha", "balasore"): "Baleshwar",
    ("odisha", "baragarh"): "Baragada",
    ("odisha", "bargarh"): "Baragada",
    ("odisha", "bolangir"): "Balangir",
    ("odisha", "boudha"): "Boudh",
    ("odisha", "cuttack"): "Kataka",
    ("odisha", "deogarh"): "Debagada",
    ("odisha", "jagatsinghpur"): "Jagatsinghapur",
    ("odisha", "kandhamal"): "Kandhamala",
    ("odisha", "kendrapara"): "Kendrapada",
    ("odisha", "keonjhar"): "Kendujhar",
    ("odisha", "khurda"): "Khordha",
    ("odisha", "khurdha"): "Khordha",
    ("odisha", "korput"): "Koraput",
    ("odisha", "nawarangpur"): "Nabarangpur",
    ("odisha", "nayagarh"): "Nayagada",
    ("odisha", "nuapara"): "Nuapada",
    ("odisha", "phulbani"): "Kandhamala",
    ("odisha", "sonepur"): "Subarnapur",
    ("odisha", "sundargarh"): "Sundaragada",
    ("odisha", "sundergarh"): "Sundaragada",
    ("punjab", "sas nagar"): "S.A.S Nagar",
    ("rajasthan", "beaware"): "Beawar",
    ("rajasthan", "dheeg"): "Deeg",
    ("rajasthan", "didwana kuchaman"): "Didwana-Kuchaman",
    ("rajasthan", "jaipur (gramin)"): "Jaipur",
    ("rajasthan", "jaipur rural"): "Jaipur",
    ("rajasthan", "jodhpur rural"): "Jodhpur",
    ("rajasthan", "khairthal tijara"): "Khairthal-Tijara",
    ("rajasthan", "sri ganganagar"): "Ganganagar",
    ("sikkim", "east sikkim"): "Gangtok",
    ("sikkim", "north sikkim"): "Mangan",
    ("sikkim", "south sikkim"): "Namchi",
    ("sikkim", "west sikkim"): "Gyalshing",
    ("tamil-nadu", "kanchipuram"): "Kancheepuram",
    ("tamil-nadu", "kanyakumari"): "Kanniyakumari",
    ("tamil-nadu", "nilgiris"): "The Nilgiris",
    ("telangana", "rangareddy"): "Ranga Reddy",
    ("uttar-pradesh", "barabanki"): "Bara Banki",
    ("uttar-pradesh", "bulandshahar"): "Bulandshahr",
    ("uttar-pradesh", "lakhimpur kheri"): "Kheri",
    ("uttar-pradesh", "maharajganj"): "Mahrajganj",
    ("uttar-pradesh", "raebareli"): "Rae Bareli",
    ("uttar-pradesh", "siddharth nagar"): "Siddharthnagar",
    ("west-bengal", "north 24-pargana"): "North 24 Parganas",
    ("west-bengal", "south 24-pargana"): "South 24 Parganas",
}

DISTRICT_TYPO_FIXES: dict[str, str] = {
    "East Singhbum": "East Singhbhum",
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


def read_docx_paragraphs(path: Path) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    with zipfile.ZipFile(path) as z:
        root = ET.fromstring(z.read("word/document.xml"))
    body = root.find(f"{{{W_NS}}}body")
    if body is None:
        return result
    for p in body.findall(f"{{{W_NS}}}p"):
        tabs = 0
        parts: list[str] = []
        has_bold = False
        for r in p.iter(f"{{{W_NS}}}r"):
            rpr = r.find(f"{{{W_NS}}}rPr")
            if rpr is not None:
                b = rpr.find(f"{{{W_NS}}}b")
                if b is not None and b.attrib.get(f"{{{W_NS}}}val", "1") not in ("0", "false"):
                    has_bold = True
            for el in r:
                tag = el.tag.split("}")[-1]
                if tag == "tab":
                    tabs += 1
                    parts.append("\t")
                elif tag == "t" and el.text:
                    parts.append(el.text)
        raw = "".join(parts).replace("\xa0", " ")
        text = raw.strip()
        if not text:
            continue
        ppr = p.find(f"{{{W_NS}}}pPr")
        ilvl: int | None = None
        if ppr is not None:
            ilvl_el = ppr.find(f"{{{W_NS}}}numPr/{{{W_NS}}}ilvl")
            if ilvl_el is not None:
                val = ilvl_el.attrib.get(f"{{{W_NS}}}val")
                if val is not None and val.isdigit():
                    ilvl = int(val)
        result.append({"text": text, "raw": raw, "tabs": tabs, "ilvl": ilvl, "bold": has_bold})
    return result


def col_to_idx(cell_ref: str) -> int:
    col = "".join(ch for ch in cell_ref if ch.isalpha())
    idx = 0
    for ch in col.upper():
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx - 1


def sanitize_website(raw: str) -> tuple[str | None, str | None]:
    if not raw:
        return None, None
    cleaned = raw.strip()
    if not cleaned:
        return None, None
    # Obvious invalid characters or missing domain dot
    if "," in cleaned or " " in cleaned or "." not in cleaned:
        return None, f"malformed_website:{cleaned}"
    lower = cleaned.lower()
    if lower.startswith("http://") or lower.startswith("https://"):
        return cleaned, None
    if lower.startswith("www."):
        return f"https://{cleaned}", None
    return f"https://{cleaned}", None


def extract_education_stages() -> list[dict[str, Any]]:
    stages: list[dict[str, Any]] = []
    for cls in range(1, 13):
        stages.append(
            {
                "code": f"CLASS_{cls}",
                "label": f"Class {cls}",
                "classLevel": cls,
                "sortOrder": cls,
                "isActive": True,
            }
        )
    stages.extend(
        [
            {"code": "DIPLOMA", "label": "Diploma", "classLevel": None, "sortOrder": 13, "isActive": True},
            {"code": "UNDERGRADUATE", "label": "Undergraduate", "classLevel": None, "sortOrder": 14, "isActive": True},
            {"code": "POSTGRADUATE", "label": "Postgraduate", "classLevel": None, "sortOrder": 15, "isActive": True},
        ]
    )
    return stages


def extract_boards() -> list[dict[str, Any]]:
    return [
        {
            "code": "CBSE",
            "name": "Central Board of Secondary Education",
            "shortName": "CBSE",
            "category": "SCHOOL_BOARD",
            "sortOrder": 1,
            "isActive": True,
        },
        {
            "code": "ICSE",
            "name": "Indian Certificate of Secondary Education",
            "shortName": "ICSE",
            "category": "SCHOOL_BOARD",
            "sortOrder": 2,
            "isActive": True,
        },
        {
            "code": "STATE_BOARD",
            "name": "State Board of Secondary Education",
            "shortName": "State Board",
            "category": "SCHOOL_BOARD",
            "sortOrder": 3,
            "isActive": True,
        },
    ]


def extract_regions_and_districts(docx_path: Path) -> tuple[list[dict[str, Any]], dict[str, str], dict[str, dict[str, str]]]:
    paras = read_docx_paragraphs(docx_path)
    idx = next(i for i, p in enumerate(paras) if p["text"] == "List of districts") + 1

    regions_map: dict[str, dict[str, Any]] = {}
    current_region_slug: str | None = None
    region_order = 0

    for p in paras[idx:]:
        text = p["text"]
        # Normalize known casing quirk in DOCX ("Jammu And Kashmir")
        canonical_name = STATE_ALIASES.get(text.lower(), text)
        if p["bold"] and canonical_name in REGION_CODES:
            region_order += 1
            code, region_type = REGION_CODES[canonical_name]
            rslug = slugify(canonical_name)
            aliases = sorted({a for a, target in STATE_ALIASES.items() if target == canonical_name})
            regions_map[rslug] = {
                "code": code,
                "slug": rslug,
                "name": canonical_name,
                "regionType": region_type,
                "aliases": aliases,
                "sortOrder": region_order,
                "isActive": True,
                "districts": [],
            }
            current_region_slug = rslug
        elif current_region_slug is not None:
            fixed_name = DISTRICT_TYPO_FIXES.get(text, text)
            dslug = slugify(fixed_name)
            aliases: set[str] = set()
            if fixed_name != text:
                aliases.add(text.lower())
            for (ar_slug, raw_alias), target_name in DISTRICT_ALIASES.items():
                if ar_slug == current_region_slug and slugify(target_name) == dslug:
                    aliases.add(raw_alias)
            # Avoid duplicate district within the same region
            existing_slugs = {d["slug"] for d in regions_map[current_region_slug]["districts"]}
            if dslug not in existing_slugs:
                regions_map[current_region_slug]["districts"].append(
                    {
                        "slug": dslug,
                        "name": fixed_name,
                        "aliases": sorted(aliases),
                        "isActive": True,
                    }
                )

    regions = list(regions_map.values())
    state_lookup: dict[str, str] = {}
    district_lookup: dict[str, dict[str, str]] = {}
    for r in regions:
        rslug = r["slug"]
        state_lookup[r["name"].lower()] = rslug
        state_lookup[rslug] = rslug
        for a in r["aliases"]:
            state_lookup[a.lower()] = rslug
        dmap: dict[str, str] = {}
        for d in r["districts"]:
            dmap[d["name"].lower()] = d["slug"]
            dmap[d["slug"]] = d["slug"]
            for a in d["aliases"]:
                dmap[a.lower()] = d["slug"]
        district_lookup[rslug] = dmap

    return regions, state_lookup, district_lookup


def parse_duration(label: str) -> tuple[str | None, int | None, int | None]:
    m = re.search(r"\(([^)]*(?:year|month)[^)]*)\)", label, re.IGNORECASE)
    if not m:
        return None, None, None
    raw = m.group(1).strip()
    low = raw.lower()
    if "months to 1" in low and "2" in low:
        return raw, 3, 24
    nums = [int(n) for n in re.findall(r"\d+", raw)]
    if "year" in low and nums:
        if len(nums) == 1:
            return raw, nums[0] * 12, nums[0] * 12
        return raw, nums[0] * 12, nums[-1] * 12
    return raw, None, None


def strip_duration_suffix(name: str) -> str:
    return re.sub(r"\s*\([^)]*(?:year|month)[^)]*\)\s*$", "", name, flags=re.IGNORECASE).strip()


def extract_programs(docx_path: Path) -> list[dict[str, Any]]:
    paras = read_docx_paragraphs(docx_path)
    programs: list[dict[str, Any]] = []
    current_parent_slug: str | None = None
    cat_order = 0
    child_order = 0

    for p in paras:
        ilvl = p["ilvl"]
        text = p["text"]
        if ilvl is None:
            continue
        if ilvl == 0:
            cat_order += 1
            child_order = 0
            dur_label, min_m, max_m = parse_duration(text)
            clean_name = strip_duration_suffix(text)
            slug = slugify(clean_name)
            programs.append(
                {
                    "slug": slug,
                    "parentSlug": None,
                    "name": clean_name,
                    "nodeType": "CATEGORY",
                    "entryStageCodes": ["CLASS_10"],
                    "durationLabel": dur_label,
                    "durationMinMonths": min_m,
                    "durationMaxMonths": max_m,
                    "contentStatus": "PUBLISHED",
                    "sortOrder": cat_order,
                    "isActive": True,
                    "metadata": {},
                }
            )
            current_parent_slug = slug
        elif ilvl == 1 and current_parent_slug:
            # Fix misfiled "Diploma in Agriculture" under ITI & Vocational Trades
            if text.strip().lower() == "diploma in agriculture":
                agri_slug = "agriculture-diploma"
                if not any(pr["slug"] == agri_slug for pr in programs):
                    cat_order += 1
                    programs.append(
                        {
                            "slug": agri_slug,
                            "parentSlug": None,
                            "name": "Agriculture Diploma",
                            "nodeType": "CATEGORY",
                            "entryStageCodes": ["CLASS_10"],
                            "durationLabel": "1-3 years",
                            "durationMinMonths": 12,
                            "durationMaxMonths": 36,
                            "contentStatus": "PUBLISHED",
                            "sortOrder": cat_order,
                            "isActive": True,
                            "metadata": {"sourceCorrection": "Created from misfiled item under ITI & Vocational Trades"},
                        }
                    )
                programs.append(
                    {
                        "slug": slugify(text),
                        "parentSlug": agri_slug,
                        "name": text,
                        "nodeType": "COURSE",
                        "entryStageCodes": ["CLASS_10"],
                        "durationLabel": None,
                        "durationMinMonths": None,
                        "durationMaxMonths": None,
                        "contentStatus": "PUBLISHED",
                        "sortOrder": 1,
                        "isActive": True,
                        "metadata": {"originalCategory": "ITI & Vocational Trades (1–2 Years)"},
                    }
                )
                continue

            child_order += 1
            node_type = "STREAM" if current_parent_slug == "intermediate-plus-2" else (
                "TRADE" if "iti" in current_parent_slug else "COURSE"
            )
            pslug = slugify(f"{current_parent_slug}-{text}") if node_type == "STREAM" else slugify(text)
            if node_type == "STREAM":
                pslug = slugify(text)
            programs.append(
                {
                    "slug": pslug,
                    "parentSlug": current_parent_slug,
                    "name": text,
                    "nodeType": node_type,
                    "entryStageCodes": ["CLASS_10"],
                    "durationLabel": None,
                    "durationMinMonths": None,
                    "durationMaxMonths": None,
                    "contentStatus": "PUBLISHED",
                    "sortOrder": child_order,
                    "isActive": True,
                    "metadata": {},
                }
            )
    return programs


def fix_career_label(label: str) -> str:
    fixes = {
        "Foorball": "Football",
        "Tahasildar / BDO": "Tehsildar / BDO",
        "UP School": "Upper Primary (UP) School",
    }
    return fixes.get(label.strip(), label.strip())


def extract_career_tree(docx_path: Path) -> list[dict[str, Any]]:
    paras = read_docx_paragraphs(docx_path)
    nodes: list[dict[str, Any]] = []
    stack: dict[int, str] = {}
    order_by_parent: defaultdict[str | None, int] = defaultdict(int)
    node_types = {0: "SECTOR", 1: "TRACK", 2: "SUB_TRACK", 3: "SPECIALIZATION"}

    for p in paras:
        if p["text"].strip().lower() == "future plan":
            continue
        depth = min(p["tabs"], 3)
        name = fix_career_label(p["text"])
        parent_slug = stack.get(depth - 1) if depth > 0 else None
        order_by_parent[parent_slug] += 1
        slug_base = f"{parent_slug}-{name}" if parent_slug else name
        slug = slugify(slug_base)
        stack[depth] = slug
        # Clear deeper stack keys
        for k in list(stack.keys()):
            if k > depth:
                del stack[k]
        nodes.append(
            {
                "slug": slug,
                "parentSlug": parent_slug,
                "name": name,
                "depth": depth,
                "nodeType": node_types.get(depth, "SPECIALIZATION"),
                "visibleStageCodes": [],  # Empty = shared across ALL classes/levels!
                "contentStatus": "PUBLISHED",
                "sortOrder": order_by_parent[parent_slug],
                "isActive": True,
                "metadata": {},
            }
        )
    return nodes


def split_tab_cols(raw: str) -> list[str]:
    return [c.strip() for c in re.split(r"\t+", raw.strip()) if c.strip()]


def parse_pay_inr(text: str) -> int | None:
    m = re.search(r"₹\s*([\d,]+)", text)
    if not m:
        return None
    return int(m.group(1).replace(",", ""))


def extract_roles_and_exams(
    upsc_path: Path, research_path: Path, engg_med_path: Path
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    roles_by_slug: dict[str, dict[str, Any]] = {}
    node_roles: list[dict[str, Any]] = []
    node_role_seen: set[tuple[str, str]] = set()
    exams_by_slug: dict[str, dict[str, Any]] = {}
    role_exams: list[dict[str, Any]] = []
    role_exam_seen: set[tuple[str, str]] = set()
    branch_guides: list[dict[str, Any]] = []

    def upsert_role(
        title: str,
        sector_type: str,
        *,
        short_code: str | None = None,
        service_group: str | None = None,
        min_qual_stage: str | None = None,
        summary: str | None = None,
        typical_qualification: str | None = None,
        research_domain: str | None = None,
        engineering_branches: list[str] | None = None,
        recruiting_org: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> str:
        clean_title = title.strip()
        slug = slugify(clean_title)
        if slug not in roles_by_slug:
            roles_by_slug[slug] = {
                "slug": slug,
                "title": clean_title,
                "shortCode": short_code,
                "sectorType": sector_type,
                "serviceGroup": service_group,
                "minQualificationStageCode": min_qual_stage,
                "summary": summary,
                "typicalQualification": typical_qualification,
                "researchDomain": research_domain,
                "engineeringBranches": list(engineering_branches or []),
                "recruitingOrg": recruiting_org,
                "contentStatus": "PUBLISHED",
                "isActive": True,
                "metadata": dict(metadata or {}),
            }
        else:
            existing = roles_by_slug[slug]
            for key, val in [
                ("shortCode", short_code),
                ("serviceGroup", service_group),
                ("minQualificationStageCode", min_qual_stage),
                ("summary", summary),
                ("typicalQualification", typical_qualification),
                ("researchDomain", research_domain),
                ("recruitingOrg", recruiting_org),
            ]:
                if val and not existing.get(key):
                    existing[key] = val
            if engineering_branches:
                merged = set(existing["engineeringBranches"]) | set(engineering_branches)
                existing["engineeringBranches"] = sorted(merged)
            if metadata:
                existing["metadata"].update(metadata)
        return slug

    def link_node_role(node_slug: str, role_slug: str, group_label: str, sort_order: int) -> None:
        key = (node_slug, role_slug)
        if key not in node_role_seen:
            node_role_seen.add(key)
            node_roles.append(
                {
                    "careerNodeSlug": node_slug,
                    "careerRoleSlug": role_slug,
                    "groupLabel": group_label,
                    "sortOrder": sort_order,
                }
            )

    def upsert_exam(
        name: str,
        conducting_body: str,
        *,
        short_name: str | None = None,
        min_entry_stage: str | None = None,
        posts_summary: str | None = None,
        indicative_basic_pay_inr: int | None = None,
        pay_display_text: str | None = None,
        eligible_branches: list[str] | None = None,
        eligibility_summary: str | None = None,
        sort_order: int = 0,
    ) -> str:
        slug = slugify(short_name or name)
        if slug not in exams_by_slug:
            exams_by_slug[slug] = {
                "slug": slug,
                "name": name.strip(),
                "shortName": short_name,
                "conductingBody": conducting_body,
                "minEntryStageCode": min_entry_stage,
                "postsSummary": posts_summary,
                "indicativeBasicPayInr": indicative_basic_pay_inr,
                "payDisplayText": pay_display_text,
                "eligibleBranches": list(eligible_branches or []),
                "eligibilitySummary": eligibility_summary,
                "contentStatus": "PUBLISHED",
                "sortOrder": sort_order,
                "isActive": True,
                "metadata": {},
            }
        else:
            existing = exams_by_slug[slug]
            if posts_summary and not existing.get("postsSummary"):
                existing["postsSummary"] = posts_summary
            if indicative_basic_pay_inr and not existing.get("indicativeBasicPayInr"):
                existing["indicativeBasicPayInr"] = indicative_basic_pay_inr
            if pay_display_text and not existing.get("payDisplayText"):
                existing["payDisplayText"] = pay_display_text
        return slug

    def link_role_exam(role_slug: str, exam_slug: str, notes: str | None = None) -> None:
        key = (role_slug, exam_slug)
        if key not in role_exam_seen:
            role_exam_seen.add(key)
            role_exams.append({"careerRoleSlug": role_slug, "examSlug": exam_slug, "notes": notes})

    # Pre-seed canonical UPSC exams
    upsc_cse_slug = upsert_exam(
        "UPSC Civil Services Examination (CSE)",
        "UPSC",
        short_name="UPSC CSE",
        min_entry_stage="UNDERGRADUATE",
        posts_summary="IAS, IPS, IFS, IRS, and Group A/B Central Civil Services",
        indicative_basic_pay_inr=56100,
        pay_display_text="₹56,100",
        sort_order=1,
    )
    upsc_ifos_slug = upsert_exam(
        "UPSC Indian Forest Service Examination (IFoS)",
        "UPSC",
        short_name="UPSC IFoS",
        min_entry_stage="UNDERGRADUATE",
        posts_summary="Indian Forest Service",
        sort_order=2,
    )

    # 1. Parse UPSE Jobs.docx -> administrative-service-central-government-through-upsc
    upsc_node = "administrative-service-central-government-through-upsc"
    upsc_paras = read_docx_paragraphs(upsc_path)
    section = "All India Services"
    upsc_order = 0
    for p in upsc_paras:
        t = p["text"]
        if t in ("Future Plan", "Administrative Service", "Central Government (Through UPSC)"):
            continue
        if t.startswith("Group A Central Civil Services"):
            section = "Group A Central Civil Services (via CSE)"
            continue
        if t.startswith("Group B Services"):
            section = "Group B Services (via CSE)"
            continue
        if t.startswith("Other Major UPSC Exam Streams"):
            section = "Other Major UPSC Exam Streams"
            continue
        if t.startswith("Direct Recruitment"):
            section = "Direct Recruitment & Specialized Posts"
            continue

        if " – " in t:
            title_part, desc_part = [x.strip() for x in t.split(" – ", 1)]
            # Avoid splitting inside parentheses like "(CAPF – AC)"
            if title_part.count("(") > title_part.count(")"):
                rest_parts = desc_part.split(" – ", 1)
                if len(rest_parts) == 2:
                    title_part = f"{title_part} – {rest_parts[0].strip()}"
                    desc_part = rest_parts[1].strip()
        elif "–" in t:
            title_part, desc_part = [x.strip() for x in t.split("–", 1)]
        else:
            title_part, desc_part = t.strip(), None
        upsc_order += 1
        sc_match = re.search(r"\(([^)]{2,12})\)\s*$", title_part)
        short_code = sc_match.group(1) if sc_match else None
        is_exam_stream = section == "Other Major UPSC Exam Streams"
        rslug = upsert_role(
            title_part,
            "DEFENCE" if ("NDA" in title_part or "CDS" in title_part or "CAPF" in title_part) else "GOVERNMENT",
            short_code=short_code,
            service_group=section,
            min_qual_stage="CLASS_12" if "NDA/NA" in title_part else "UNDERGRADUATE",
            summary=desc_part,
            recruiting_org="UPSC",
        )
        link_node_role(upsc_node, rslug, section, upsc_order)
        if "Indian Forest Service" in title_part:
            link_role_exam(rslug, upsc_ifos_slug)
        elif section in ("All India Services", "Group A Central Civil Services (via CSE)", "Group B Services (via CSE)"):
            link_role_exam(rslug, upsc_cse_slug)
        elif is_exam_stream:
            if "Engineering Services Examination" in title_part:
                link_role_exam(rslug, upsert_exam("Engineering Services Examination (ESE / IES)", "UPSC", short_name="UPSC ESE", min_entry_stage="UNDERGRADUATE", posts_summary=desc_part, indicative_basic_pay_inr=56100, pay_display_text="₹56,100", sort_order=3))
            else:
                exam_slug = upsert_exam(
                    title_part,
                    "UPSC",
                    min_entry_stage="CLASS_12" if "NDA/NA" in title_part else "UNDERGRADUATE",
                    posts_summary=desc_part,
                    sort_order=20 + upsc_order,
                )
                link_role_exam(rslug, exam_slug)

    # 2. Parse Research Jobs.docx
    med_res_node = "research-medical-field"
    eng_res_node = "research-engineering-field"
    res_paras = read_docx_paragraphs(research_path)
    mode = ""
    order = 0
    for p in res_paras:
        t = p["text"]
        if t in ("Future Plan", "Research"):
            continue
        if t == "Medical Field":
            mode = "med_res"
            order = 0
            continue
        if t == "Engineering Field":
            mode = "eng_res"
            order = 0
            continue
        if t.startswith("Engineering-related medical research jobs"):
            mode = "eng_med_res"
            order = 0
            continue
        if t.startswith("No.") or t.startswith("Position") or t.startswith("These positions are particularly"):
            continue
        cols = split_tab_cols(p["raw"])
        if mode == "med_res" and len(cols) >= 3 and cols[0].isdigit():
            order += 1
            rslug = upsert_role(cols[1], "RESEARCH", summary=cols[2])
            link_node_role(med_res_node, rslug, "Medical Research Roles", order)
        elif mode == "eng_res" and len(cols) >= 2:
            order += 1
            rslug = upsert_role(cols[0], "RESEARCH", typical_qualification=cols[1])
            link_node_role(eng_res_node, rslug, "Engineering Research Roles", order)
        elif mode == "eng_med_res" and len(cols) >= 2:
            order += 1
            rslug = upsert_role(
                cols[0],
                "RESEARCH",
                research_domain=cols[1],
                engineering_branches=["CSE", "IT", "ECE", "Electrical", "Mechanical", "Biomedical"],
            )
            link_node_role(med_res_node, rslug, "Engineering-Related Medical Research", order)
            link_node_role(eng_res_node, rslug, "Engineering-Related Medical Research", 100 + order)
            link_node_role("engineering", rslug, "Engineering-Related Medical Research", 200 + order)

    # 3. Parse Engg and Medical Jobs.docx (deduplicating against Research Jobs automatically!)
    em_paras = read_docx_paragraphs(engg_med_path)
    mode = ""
    order = 0
    for p in em_paras:
        t = p["text"]
        if t == "Future Plan":
            continue
        if t == "Engineering Field":
            mode = "eng_res_dup"
            order = 0
            continue
        if t.startswith("Engineering-related medical research jobs"):
            mode = "eng_med_res_dup"
            order = 0
            continue
        if t == "Engineering":
            mode = "eng_header"
            order = 0
            continue
        if t.startswith("Major government jobs after engineering"):
            mode = "eng_govt"
            order = 0
            continue
        if t.startswith("Government jobs through competitive examinations"):
            mode = "eng_exams"
            order = 0
            continue
        if t.startswith("Government jobs according to engineering branch"):
            mode = "eng_branch_govt"
            order = 0
            continue
        if t.startswith("Engineering branch") and "Major job positions" in t:
            mode = "eng_branch_roles"
            order = 0
            continue
        if t == "Architecture Jobs":
            mode = "arch"
            order = 0
            continue
        if t == "Medical Jobs":
            mode = "med_header"
            order = 0
            continue
        if t.startswith("Clinical jobs after MBBS"):
            mode = "med_clinical"
            order = 0
            continue
        if t.startswith("Government jobs after MBBS"):
            mode = "med_govt"
            order = 0
            continue
        if (
            t.startswith("Position")
            or t.startswith("No.")
            or t.startswith("Examination")
            or t.startswith("Branch")
            or t.startswith("Job position")
            or t.startswith("Organisation")
            or t.startswith("These positions")
            or t.startswith("This is important")
            or t.startswith("These involve direct")
        ):
            continue

        cols = split_tab_cols(p["raw"])
        if mode == "eng_res_dup" and len(cols) >= 2:
            order += 1
            rslug = upsert_role(cols[0], "RESEARCH", typical_qualification=cols[1])
            link_node_role(eng_res_node, rslug, "Engineering Research Roles", order)
        elif mode == "eng_med_res_dup" and len(cols) >= 2:
            order += 1
            rslug = upsert_role(cols[0], "RESEARCH", research_domain=cols[1])
            link_node_role("engineering", rslug, "Engineering-Related Medical Research", 200 + order)
        elif mode == "eng_govt" and len(cols) >= 3 and cols[0].isdigit():
            order += 1
            rslug = upsert_role(
                cols[1],
                "GOVERNMENT",
                min_qual_stage="UNDERGRADUATE",
                recruiting_org=cols[2],
            )
            link_node_role("engineering", rslug, "Major Government Jobs After Engineering", order)
        elif mode == "eng_exams" and len(cols) >= 3:
            order += 1
            pay_inr = parse_pay_inr(cols[2])
            ex_slug = upsert_exam(
                cols[0],
                cols[0].split()[0],
                short_name=cols[0],
                min_entry_stage="UNDERGRADUATE",
                posts_summary=cols[1],
                indicative_basic_pay_inr=pay_inr,
                pay_display_text=cols[2],
                sort_order=order + 2,
            )
            # Also attach to matching government job if present
            if "UPSC ESE" in cols[0]:
                link_role_exam(slugify("Indian Engineering Services Officer"), ex_slug)
            elif "BARC" in cols[0]:
                link_role_exam(slugify("Scientific Officer"), ex_slug)
            elif "DRDO" in cols[0]:
                link_role_exam(slugify("Scientist B"), ex_slug)
            elif "ISRO" in cols[0]:
                link_role_exam(slugify("Scientist / Engineer SC"), ex_slug)
        elif mode == "eng_branch_govt" and len(cols) >= 2:
            branch_guides.append({"type": "government_orgs", "branch": cols[0], "items": cols[1]})
        elif mode == "eng_branch_roles" and len(cols) >= 2:
            branch_guides.append({"type": "major_roles", "branch": cols[0], "items": cols[1]})
        elif mode == "arch" and len(cols) >= 2:
            order += 1
            rslug = upsert_role(cols[0], "PRIVATE", summary=cols[1])
            link_node_role("architecture-jobs", rslug, "Architecture Jobs", order)
        elif mode == "med_clinical" and len(cols) >= 2:
            order += 1
            rslug = upsert_role(
                cols[0],
                "CLINICAL",
                min_qual_stage="UNDERGRADUATE",
                typical_qualification="MBBS",
                summary=cols[1],
            )
            link_node_role("medical-jobs", rslug, "Clinical Jobs After MBBS", order)
        elif mode == "med_govt" and len(cols) >= 2:
            order += 1
            org = " / ".join(cols[:-1])
            pos = cols[-1]
            title = f"{pos} ({org})"
            rslug = upsert_role(
                title,
                "GOVERNMENT",
                min_qual_stage="UNDERGRADUATE",
                typical_qualification="MBBS",
                recruiting_org=org,
            )
            link_node_role("medical-jobs", rslug, "Government Jobs After MBBS", order)
            if "UPSC" in org and "CMS" in org:
                cms_slug = upsert_exam(
                    "UPSC Combined Medical Services (CMS)",
                    "UPSC",
                    short_name="UPSC CMS",
                    min_entry_stage="UNDERGRADUATE",
                    posts_summary="Medical Officer",
                    sort_order=15,
                )
                link_role_exam(rslug, cms_slug)

    # Sort lists deterministically
    roles = sorted(roles_by_slug.values(), key=lambda x: x["slug"])
    exams = sorted(exams_by_slug.values(), key=lambda x: (x["sortOrder"], x["slug"]))
    return roles, node_roles, exams, role_exams, branch_guides


def parse_cbse_paired_xlsx(
    xlsx_path: Path,
    state_lookup: dict[str, str],
    district_lookup: dict[str, dict[str, str]],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    records: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = []
    unmatched_districts: Counter[str] = Counter()
    malformed_websites = 0
    missing_school_code = 0
    missing_website = 0
    missing_principal = 0

    with zipfile.ZipFile(xlsx_path) as z:
        names = set(z.namelist())
        shared: list[str] = []
        if "xl/sharedStrings.xml" in names:
            ss_root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in ss_root.findall(f"{{{S_NS}}}si"):
                shared.append("".join(t.text or "" for t in si.iter(f"{{{S_NS}}}t")))

        wb_root = ET.fromstring(z.read("xl/workbook.xml"))
        wb_rels = {
            rel.attrib.get("Id"): rel.attrib.get("Target")
            for rel in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        }

        for sh in wb_root.findall(f".//{{{S_NS}}}sheet"):
            sname = sh.attrib.get("name", "")
            rid = sh.attrib.get(f"{{{R_NS}}}id")
            target = (wb_rels.get(rid) or "").lstrip("/")
            if not target.startswith("xl/"):
                target = "xl/" + target

            # Read hyperlinks mapped by cell ref if present
            cell_hyperlinks: dict[str, str] = {}
            rels_target = target.replace("xl/worksheets/", "xl/worksheets/_rels/") + ".rels"
            hl_id_to_url: dict[str, str] = {}
            if rels_target in names:
                for rel in ET.fromstring(z.read(rels_target)):
                    if "hyperlink" in rel.attrib.get("Type", ""):
                        hl_id_to_url[rel.attrib.get("Id", "")] = rel.attrib.get("Target", "")

            rows: list[tuple[int, dict[int, str], dict[int, str]]] = []
            for _ev, elem in ET.iterparse(z.open(target), events=("end",)):
                if elem.tag == f"{{{S_NS}}}hyperlink":
                    ref = elem.attrib.get("ref", "")
                    hrid = elem.attrib.get(f"{{{R_NS}}}id", "")
                    if ref and hrid in hl_id_to_url:
                        cell_hyperlinks[ref] = hl_id_to_url[hrid]
                elif elem.tag == f"{{{S_NS}}}row":
                    rnum = int(elem.attrib.get("r", "0"))
                    row_vals: dict[int, str] = {}
                    row_refs: dict[int, str] = {}
                    for c in elem.findall(f"{{{S_NS}}}c"):
                        ref = c.attrib.get("r", "A1")
                        ci = col_to_idx(ref)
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
                        val = str(val).strip()
                        if val:
                            row_vals[ci] = val
                            row_refs[ci] = ref
                    if row_vals:
                        rows.append((rnum, row_vals, row_refs))
                    elem.clear()

            i = 0
            while i < len(rows):
                _rnum, rv, refs = rows[i]
                vals = list(rv.values())
                if not any(v.startswith("Aff. No.") for v in vals):
                    warnings.append({"file": xlsx_path.name, "sheet": sname, "row": _rnum, "issue": "skipped_unpaired_row"})
                    i += 1
                    continue

                aff_no = ""
                raw_state = ""
                school_name = ""
                address = ""
                level_raw = ""
                source_url = None
                for ci, v in rv.items():
                    if v.startswith("Aff. No."):
                        aff_no = v.split(":", 1)[1].strip() if ":" in v else v
                    elif v.startswith("State"):
                        raw_state = v.split(":", 1)[1].strip() if ":" in v else v
                    elif v.startswith("Name"):
                        school_name = v.split(":", 1)[1].strip() if ":" in v else v
                    elif v.startswith("Address"):
                        address = v.split(":", 1)[1].strip() if ":" in v else v
                    elif "Level" in v or v == "Middle Class":
                        level_raw = v
                    elif v.lower() == "view":
                        source_url = cell_hyperlinks.get(refs[ci])

                school_code = None
                raw_district = None
                principal = None
                raw_website = ""
                if i + 1 < len(rows) and any(v.startswith("Sch. Code") for v in rows[i + 1][1].values()):
                    for v in rows[i + 1][1].values():
                        if v.startswith("Sch. Code"):
                            sc = v.split(":", 1)[1].strip() if ":" in v else v
                            school_code = sc or None
                        elif v.startswith("District"):
                            rd = v.split(":", 1)[1].strip() if ":" in v else v
                            raw_district = rd or None
                        elif v.startswith("Head/Principal Name"):
                            pr = v.split(":", 1)[1].strip() if ":" in v else v
                            principal = pr or None
                        elif v.startswith("Website"):
                            raw_website = v.split(":", 1)[1].strip() if ":" in v else v
                    i += 2
                else:
                    warnings.append({"file": xlsx_path.name, "sheet": sname, "row": _rnum, "issue": "missing_detail_row"})
                    i += 1

                if not school_code:
                    missing_school_code += 1
                if not principal:
                    missing_principal += 1
                if not raw_website:
                    missing_website += 1
                website_url, ws_warn = sanitize_website(raw_website)
                if ws_warn:
                    malformed_websites += 1

                region_slug = state_lookup.get(raw_state.lower()) or state_lookup.get(sname.lower())
                if not region_slug:
                    warnings.append({"file": xlsx_path.name, "sheet": sname, "affNo": aff_no, "issue": f"unmatched_state:{raw_state}"})
                    continue

                district_slug = None
                if raw_district:
                    district_slug = district_lookup.get(region_slug, {}).get(raw_district.lower())
                    if not district_slug:
                        unmatched_districts[f"{region_slug}::{raw_district}"] += 1

                level_map = {
                    "Senior Secondary Level": "SENIOR_SECONDARY",
                    "Secondary Level": "SECONDARY",
                    "Middle Class": "MIDDLE",
                }
                edu_level = level_map.get(level_raw, "UNKNOWN")

                meta: dict[str, Any] = {"sourceFile": xlsx_path.name, "sheetName": sname}
                if ws_warn:
                    meta["rawWebsite"] = raw_website
                    meta["websiteWarning"] = ws_warn

                records.append(
                    {
                        "boardCode": "CBSE",
                        "institutionType": "SCHOOL",
                        "externalId": aff_no,
                        "schoolCode": school_code,
                        "name": school_name,
                        "educationLevel": edu_level,
                        "genderType": "UNKNOWN",
                        "streamDataStatus": "UNKNOWN",
                        "regionSlug": region_slug,
                        "districtSlug": district_slug,
                        "rawStateName": raw_state or None,
                        "rawDistrictName": raw_district,
                        "address": address or None,
                        "principalName": principal,
                        "websiteUrl": website_url,
                        "sourceUrl": source_url,
                        "metadata": meta,
                    }
                )

    stats = {
        "file": xlsx_path.name,
        "sha256": sha256_file(xlsx_path),
        "totalRecords": len(records),
        "missingSchoolCode": missing_school_code,
        "missingWebsite": missing_website,
        "missingPrincipal": missing_principal,
        "malformedWebsites": malformed_websites,
        "unmatchedDistricts": dict(unmatched_districts.most_common()),
        "warningsCount": len(warnings),
        "warningsSample": warnings[:20],
    }
    return records, stats


def extract_flat_institutions_csv(
    csv_path: Path,
    state_lookup: dict[str, str],
    district_lookup: dict[str, dict[str, str]],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Future-ready adapter for flat CSV institution lists (ICSE, State Boards, Polytechnics, ITIs)."""
    records: list[dict[str, Any]] = []
    unmatched_districts: Counter[str] = Counter()
    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            raw_state = (row.get("state") or "").strip()
            raw_dist = (row.get("district") or "").strip() or None
            region_slug = state_lookup.get(raw_state.lower())
            if not region_slug:
                continue
            district_slug = district_lookup.get(region_slug, {}).get(raw_dist.lower()) if raw_dist else None
            if raw_dist and not district_slug:
                unmatched_districts[f"{region_slug}::{raw_dist}"] += 1
            ws_url, _ = sanitize_website((row.get("website") or "").strip())
            records.append(
                {
                    "boardCode": (row.get("board_code") or "STATE_BOARD").strip().upper(),
                    "institutionType": (row.get("institution_type") or "SCHOOL").strip().upper(),
                    "externalId": (row.get("external_id") or "").strip(),
                    "schoolCode": (row.get("school_code") or "").strip() or None,
                    "name": (row.get("name") or "").strip(),
                    "educationLevel": (row.get("education_level") or "UNKNOWN").strip().upper(),
                    "genderType": (row.get("gender_type") or "UNKNOWN").strip().upper(),
                    "streamDataStatus": "CONFIRMED" if (row.get("streams") or "").strip() else "UNKNOWN",
                    "regionSlug": region_slug,
                    "districtSlug": district_slug,
                    "rawStateName": raw_state or None,
                    "rawDistrictName": raw_dist,
                    "address": (row.get("address") or "").strip() or None,
                    "principalName": (row.get("principal_name") or "").strip() or None,
                    "websiteUrl": ws_url,
                    "sourceUrl": (row.get("source_url") or "").strip() or None,
                    "metadata": {"sourceFile": csv_path.name},
                }
            )
    return records, {"file": csv_path.name, "totalRecords": len(records), "unmatchedDistricts": dict(unmatched_districts)}


def build_pillars() -> list[dict[str, Any]]:
    return [
        {
            "code": "HIGHER_EDUCATION",
            "title": "Higher Education",
            "subtitle": "Explore courses, streams, and institutions step by step.",
            "visibleStageCodes": [],
            "isPaid": False,
            "minPlanTier": None,
            "sortOrder": 1,
            "isActive": True,
            "metadata": {"flowType": "STEPWISE_HIGHER_ED"},
        },
        {
            "code": "CAREER_OPTIONS",
            "title": "Career Options",
            "subtitle": "Discover career paths, roles, and competitive exams across sectors.",
            "visibleStageCodes": [],
            "isPaid": False,
            "minPlanTier": None,
            "sortOrder": 2,
            "isActive": True,
            "metadata": {"flowType": "STEPWISE_CAREER_TREE"},
        },
        {
            "code": "PERSONAL_ROADMAP",
            "title": "Personal Road Map",
            "subtitle": "Get a personalized, stage-by-stage action plan tailored to your goals.",
            "visibleStageCodes": [],
            "isPaid": True,
            "minPlanTier": "SILVER",
            "sortOrder": 3,
            "isActive": True,
            "metadata": {"flowType": "PAID_ROADMAP_GATE"},
        },
    ]


def build_membership_plans() -> list[dict[str, Any]]:
    """Editable draft placeholder plans — update INR prices/features directly in DB or seed JSON later."""
    return [
        {
            "tier": "FREE",
            "name": "Free",
            "tagline": "Start exploring higher education and career paths at no cost.",
            "priceInrPaise": 0,
            "currency": "INR",
            "billingInterval": "NONE",
            "applicableStageCodes": [],
            "unlocksPersonalRoadmap": False,
            "isRecommended": False,
            "sortOrder": 1,
            "isActive": True,
            "metadata": {"pricingFinalized": True},
            "features": [
                {"featureKey": "higher_ed_explorer", "label": "Higher Education stepwise explorer", "isIncluded": True, "limitValue": None, "sortOrder": 1},
                {"featureKey": "career_explorer", "label": "Career Options tree & exam explorer", "isIncluded": True, "limitValue": None, "sortOrder": 2},
                {"featureKey": "bookmarks", "label": "Save courses, schools, and careers", "isIncluded": True, "limitValue": 20, "sortOrder": 3},
                {"featureKey": "personal_roadmap", "label": "Personalized Road Map", "isIncluded": False, "limitValue": None, "sortOrder": 4},
            ],
        },
        {
            "tier": "SILVER",
            "name": "Silver Membership",
            "tagline": "Unlock your core Personal Road Map and extended shortlisting.",
            "priceInrPaise": 49900,
            "currency": "INR",
            "billingInterval": "YEARLY",
            "applicableStageCodes": [],
            "unlocksPersonalRoadmap": True,
            "isRecommended": False,
            "sortOrder": 2,
            "isActive": True,
            "metadata": {"pricingFinalized": False, "note": "Draft placeholder pricing; update before enabling checkout"},
            "features": [
                {"featureKey": "higher_ed_explorer", "label": "Higher Education stepwise explorer", "isIncluded": True, "limitValue": None, "sortOrder": 1},
                {"featureKey": "career_explorer", "label": "Career Options tree & exam explorer", "isIncluded": True, "limitValue": None, "sortOrder": 2},
                {"featureKey": "bookmarks", "label": "Unlimited bookmarks & shortlists", "isIncluded": True, "limitValue": None, "sortOrder": 3},
                {"featureKey": "personal_roadmap", "label": "Personalized Road Map", "isIncluded": True, "limitValue": 1, "sortOrder": 4},
            ],
        },
        {
            "tier": "GOLD",
            "name": "Gold Membership",
            "tagline": "Deep comparison tools, exam timelines, and multiple roadmaps.",
            "priceInrPaise": 99900,
            "currency": "INR",
            "billingInterval": "YEARLY",
            "applicableStageCodes": [],
            "unlocksPersonalRoadmap": True,
            "isRecommended": True,
            "sortOrder": 3,
            "isActive": True,
            "metadata": {"pricingFinalized": False, "note": "Draft placeholder pricing; update before enabling checkout"},
            "features": [
                {"featureKey": "higher_ed_explorer", "label": "Higher Education stepwise explorer", "isIncluded": True, "limitValue": None, "sortOrder": 1},
                {"featureKey": "career_explorer", "label": "Career Options tree & exam explorer", "isIncluded": True, "limitValue": None, "sortOrder": 2},
                {"featureKey": "bookmarks", "label": "Unlimited bookmarks & shortlists", "isIncluded": True, "limitValue": None, "sortOrder": 3},
                {"featureKey": "personal_roadmap", "label": "Multiple Personalized Road Maps", "isIncluded": True, "limitValue": 3, "sortOrder": 4},
                {"featureKey": "exam_reminders", "label": "Exam & admission timeline alerts", "isIncluded": True, "limitValue": None, "sortOrder": 5},
            ],
        },
        {
            "tier": "DIAMOND",
            "name": "Diamond Membership",
            "tagline": "Complete guidance suite with priority mentorship support.",
            "priceInrPaise": 199900,
            "currency": "INR",
            "billingInterval": "YEARLY",
            "applicableStageCodes": [],
            "unlocksPersonalRoadmap": True,
            "isRecommended": False,
            "sortOrder": 4,
            "isActive": True,
            "metadata": {"pricingFinalized": False, "note": "Draft placeholder pricing; update before enabling checkout"},
            "features": [
                {"featureKey": "higher_ed_explorer", "label": "Higher Education stepwise explorer", "isIncluded": True, "limitValue": None, "sortOrder": 1},
                {"featureKey": "career_explorer", "label": "Career Options tree & exam explorer", "isIncluded": True, "limitValue": None, "sortOrder": 2},
                {"featureKey": "bookmarks", "label": "Unlimited bookmarks & shortlists", "isIncluded": True, "limitValue": None, "sortOrder": 3},
                {"featureKey": "personal_roadmap", "label": "Unlimited Personalized Road Maps", "isIncluded": True, "limitValue": None, "sortOrder": 4},
                {"featureKey": "exam_reminders", "label": "Exam & admission timeline alerts", "isIncluded": True, "limitValue": None, "sortOrder": 5},
                {"featureKey": "mentorship", "label": "Priority 1:1 guidance sessions", "isIncluded": True, "limitValue": None, "sortOrder": 6},
            ],
        },
    ]


def write_json(path: Path, data: Any) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract CareerSync local datasets into normalized seed JSON.")
    parser.add_argument("--input", type=Path, default=Path(r"d:\CarrerSync\backend\local"))
    parser.add_argument("--output", type=Path, default=Path(r"d:\CarrerSync\backend\prisma\seed\data"))
    args = parser.parse_args()

    inp: Path = args.input
    out: Path = args.output
    out.mkdir(parents=True, exist_ok=True)

    regions, state_lookup, district_lookup = extract_regions_and_districts(
        inp / "List of search options with list of states  union territories and list of districts.docx"
    )
    programs = extract_programs(inp / "Courses after 10.docx")
    career_nodes = extract_career_tree(inp / "Carrier Options.docx")
    career_roles, career_node_roles, competitive_exams, career_role_exams, branch_guides = extract_roles_and_exams(
        inp / "UPSE Jobs.docx",
        inp / "Research Jobs.docx",
        inp / "Engg and Medical Jobs.docx",
    )

    # Attach branch guides cleanly to the Engineering node metadata
    for node in career_nodes:
        if node["slug"] == "engineering":
            node["metadata"]["branchGuides"] = branch_guides

    # Parse all CBSE paired Excel workbooks present recursively under the input folder
    all_institutions: list[dict[str, Any]] = []
    file_reports: list[dict[str, Any]] = []
    for xlsx_path in sorted(inp.rglob("*.xlsx")):
        if "cbse" in xlsx_path.name.lower() and not xlsx_path.name.startswith("~$"):
            recs, st = parse_cbse_paired_xlsx(xlsx_path, state_lookup, district_lookup)
            all_institutions.extend(recs)
            file_reports.append(st)

    # Deduplicate by (boardCode, externalId) just in case overlapping files are ever added
    dedup_institutions: dict[tuple[str, str], dict[str, Any]] = {}
    dup_count = 0
    for rec in all_institutions:
        key = (rec["boardCode"], rec["externalId"])
        if key in dedup_institutions:
            dup_count += 1
        dedup_institutions[key] = rec
    institutions = list(dedup_institutions.values())

    write_json(out / "education_stages.json", extract_education_stages())
    write_json(out / "boards.json", extract_boards())
    write_json(out / "regions.json", regions)
    write_json(out / "education_programs.json", programs)
    write_json(out / "careers.json", {
        "nodes": career_nodes,
        "roles": career_roles,
        "nodeRoles": career_node_roles,
        "exams": competitive_exams,
        "roleExams": career_role_exams,
    })
    write_json(out / "exploration_pillars.json", build_pillars())
    write_json(out / "membership_plans.json", build_membership_plans())
    # Compact single-line-safe JSON for large institutions list
    (out / "institutions_cbse.json").write_text(
        json.dumps(institutions, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )

    level_counts = Counter(r["educationLevel"] for r in institutions)
    resolved_districts = sum(1 for r in institutions if r["districtSlug"] is not None)
    report = {
        "regionsCount": len(regions),
        "districtsCount": sum(len(r["districts"]) for r in regions),
        "programsCount": len(programs),
        "careerNodesCount": len(career_nodes),
        "careerRolesCount": len(career_roles),
        "careerNodeRoleLinksCount": len(career_node_roles),
        "competitiveExamsCount": len(competitive_exams),
        "careerRoleExamLinksCount": len(career_role_exams),
        "institutionsTotal": len(institutions),
        "institutionsDuplicateExternalIdsDropped": dup_count,
        "institutionsDistrictMatched": resolved_districts,
        "institutionsDistrictUnmatched": len(institutions) - resolved_districts,
        "institutionsByLevel": dict(level_counts),
        "sourceFiles": file_reports,
    }
    write_json(out / "import_report.json", report)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
