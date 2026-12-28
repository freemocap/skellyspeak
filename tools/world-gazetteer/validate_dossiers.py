#!/usr/bin/env python3
"""Hard mechanical QA validator for SkellySpeak's Track 2 Grounded PCG declarative files.

Validates:
  - content/world/architectural-profiles.yaml (against world_look.rs enums)
  - content/world/storylets.yaml (5 required visit-scoped frames, anti-slop checks)
  - content/world/place-dossiers.yaml (all 48 pilot places, repo ID/coord reconciliation,
    banned-word blocklist, summary <=160 chars, valid Wikipedia URLs, valid prop/landmark/profile
    references, exact haversine distance/bearing, 0 isolated places, cluster connectivity)

Runs with pure Python 3 stdlib (uses PyYAML if available, otherwise built-in parser).

Usage:
  python tools/world-gazetteer/validate_dossiers.py
  python tools/world-gazetteer/validate_dossiers.py --source-cache dossier-sources.json
"""
from __future__ import annotations

import argparse
import collections
import json
import math
import re
import sys
from pathlib import Path
from typing import Any

EARTH_KM = 6371.0
COMPASS_8 = ("N", "NE", "E", "SE", "S", "SW", "W", "NW")

REQUIRED_PROFILES = {
    "iberian-whitewash",
    "mesoamerican-colonial",
    "adobe-southwest",
    "granite-atlantic",
    "half-timber-europe",
    "brick-harbor",
    "andean-stone",
    "caribbean-pastel",
    "alpine-chalet",
    "coastal-clapboard",
    "red-center-outback",
    "pacific-timber",
}

REQUIRED_STORYLETS = {
    "local_craft_demo",
    "regional_dish_recommend",
    "landmark_story",
    "traveler_jigsaw_lead",
    "visitor_comparison",
}

VALID_SETTINGS = {
    "crossroads",
    "harbor",
    "hillside",
    "river-crossing",
    "plaza-cathedral",
    "desert-oasis",
    "mountain-pass",
    "island-ferry",
}

VALID_PROP_KINDS = {
    "kiln_pottery",
    "dye_vat",
    "spice_stall",
    "fish_rack",
    "olive_press",
    "vine_trellis",
    "coffee_rack",
    "stone_plaque",
    "aqueduct_arch",
    "ferry_sign",
    "milestone",
    "music_stage",
}

VALID_SLOTS = {"plaza", "workshop", "cafe", "shore", "bridge", "landmark"}
VALID_FACT_CATEGORIES = {"craft", "cuisine", "landmark", "geography", "history", "music", "nature", "culture", "trade"}
VALID_RELATIONS = {"road", "rail", "ferry", "coastal_route", "mountain_pass", "river_route", "trade_route", "pilgrimage_route", "air_link"}
VALID_VARIETIES = {
    "spanish": {"spanish-spain", "spanish-mexico"},
    "english": {"english-united-kingdom", "english-united-states"},
}
VALID_NPC_ROLES = {"guide", "shopkeeper", "greeter-neighbor", "home-neighbor", "barista", "artisan", "gardener"}

# Expanded safety/sensitivity/boilerplate blocklist (from validate_and_export.py + spec 2.1).
BANNED_FACT_TERMS = (
    "municipality",
    "county seat",
    "census",
    "population",
    "administrative",
    "regional airport",
    "paved airport",
    "local airport",
    "airport",
    "murder",
    "massacre",
    "homicide",
    "bodies",
    "killings",
    "death of",
    "executed",
    "execution",
    "conflict sites",
    "genocide",
    "cartel",
    "terrorist",
    "sovereignty",
    "disputed territory",
    "annexed",
)

BANNED_STORYLET_PHRASES = (
    "i'm not sure",
    "not in my notes",
    "as an ai",
    "recite trivia",
    "every turn",
)

WIKIPEDIA_URL_RE = re.compile(r"^https://(?:en|es)\.wikipedia\.org/wiki/[^\s]+$")
KOPPEN_RE = re.compile(r"^(?:Af|Am|Aw|As|BWh|BWk|BSh|BSk|Csa|Csb|Csc|Cwa|Cwb|Cwc|Cfa|Cfb|Cfc|Dsa|Dsb|Dsc|Dsd|Dwa|Dwb|Dwc|Dwd|Dfa|Dfb|Dfc|Dfd|ET|EF)$")


# ---------------------------------------------------------------------------
# Pure-stdlib YAML loader (supports mappings, lists, flow lists, folded >-, quotes)
# ---------------------------------------------------------------------------
def _parse_scalar(raw: str) -> Any:
    s = raw.strip()
    if not s:
        return ""
    if s.startswith("[") and s.endswith("]"):
        inner = s[1:-1].strip()
        if not inner:
            return []
        return [_parse_scalar(part) for part in inner.split(",")]
    if (s.startswith('"') and s.endswith('"')) or (s.startswith("'") and s.endswith("'")):
        if s.startswith('"'):
            return json.loads(s)
        return s[1:-1].replace("''", "'")
    if s == "true":
        return True
    if s == "false":
        return False
    if s in ("null", "~"):
        return None
    if re.fullmatch(r"-?\d+", s):
        return int(s)
    if re.fullmatch(r"-?\d+\.\d+", s):
        return float(s)
    return s


def _strip_comment(line: str) -> str:
    in_dq = False
    in_sq = False
    esc = False
    for idx, ch in enumerate(line):
        if esc:
            esc = False
            continue
        if ch == "\\" and in_dq:
            esc = True
            continue
        if ch == '"' and not in_sq:
            in_dq = not in_dq
        elif ch == "'" and not in_dq:
            in_sq = not in_sq
        elif ch == "#" and not in_dq and not in_sq:
            if idx == 0 or line[idx - 1].isspace():
                return line[:idx].rstrip()
    return line.rstrip()


def load_yaml(path: Path) -> Any:
    text = path.read_text(encoding="utf-8")
    try:
        import yaml  # type: ignore[import-not-found]

        return yaml.safe_load(text)
    except ModuleNotFoundError:
        pass

    raw_lines = []
    for line in text.splitlines():
        cleaned = _strip_comment(line)
        if cleaned.strip():
            indent = len(cleaned) - len(cleaned.lstrip(" "))
            raw_lines.append((indent, cleaned.lstrip(" ")))

    def parse_block(i: int, min_indent: int) -> tuple[Any, int]:
        if i >= len(raw_lines):
            return None, i
        indent, content = raw_lines[i]
        if content.startswith("- ") or content == "-":
            items: list[Any] = []
            while i < len(raw_lines) and raw_lines[i][0] == indent and (
                raw_lines[i][1].startswith("- ") or raw_lines[i][1] == "-"
            ):
                rest = raw_lines[i][1][1:].strip()
                i += 1
                if not rest:
                    val, i = parse_block(i, indent + 1)
                    items.append(val)
                elif ":" in rest and not rest.startswith('"') and not rest.startswith("'"):
                    k, _, v = rest.partition(":")
                    k = k.strip()
                    v = v.strip()
                    obj: dict[str, Any] = {}
                    if v in (">-", ">", "|-", "|"):
                        val, i = parse_folded(i, indent + 2)
                        obj[k] = val
                    elif v == "":
                        val, i = parse_block(i, indent + 2)
                        obj[k] = val
                    else:
                        obj[k] = _parse_scalar(v)
                    if i < len(raw_lines) and raw_lines[i][0] > indent:
                        extra, i = parse_mapping(i, raw_lines[i][0])
                        obj.update(extra)
                    items.append(obj)
                else:
                    items.append(_parse_scalar(rest))
            return items, i
        return parse_mapping(i, indent)

    def parse_folded(i: int, min_indent: int) -> tuple[str, int]:
        parts: list[str] = []
        while i < len(raw_lines) and raw_lines[i][0] >= min_indent:
            parts.append(raw_lines[i][1].strip())
            i += 1
        return " ".join(parts), i

    def parse_mapping(i: int, map_indent: int) -> tuple[dict[str, Any], int]:
        mapping: dict[str, Any] = {}
        while i < len(raw_lines) and raw_lines[i][0] == map_indent and not raw_lines[i][1].startswith("- "):
            line_txt = raw_lines[i][1]
            k, sep, v = line_txt.partition(":")
            if not sep:
                raise ValueError(f"{path}: expected 'key: value', got {line_txt!r}")
            k = k.strip()
            v = v.strip()
            i += 1
            if v in (">-", ">", "|-", "|"):
                val, i = parse_folded(i, map_indent + 1)
                mapping[k] = val
            elif v == "":
                if i < len(raw_lines) and raw_lines[i][0] > map_indent:
                    val, i = parse_block(i, raw_lines[i][0])
                    mapping[k] = val
                else:
                    mapping[k] = None
            else:
                mapping[k] = _parse_scalar(v)
        return mapping, i

    result, _ = parse_block(0, 0)
    return result


# ---------------------------------------------------------------------------
# Repo introspection helpers (single source of truth from Rust/TS/YAML)
# ---------------------------------------------------------------------------
def parse_rust_enum_variants(rs_text: str, enum_name: str) -> set[str]:
    m = re.search(rf"pub enum {enum_name}\s*\{{([^}}]+)\}}", rs_text, re.S)
    if not m:
        raise ValueError(f"Could not find pub enum {enum_name} in world_look.rs")
    variants: set[str] = set()
    for line in m.group(1).splitlines():
        line = line.strip()
        if not line or line.startswith("//") or line.startswith("#"):
            continue
        ident = line.rstrip(",").strip()
        if ident:
            # CamelCase -> snake_case
            snake = re.sub(r"(?<!^)(?=[A-Z])", "_", ident).lower()
            variants.add(snake)
    return variants


def parse_famous_keys(ts_path: Path) -> set[str]:
    txt = ts_path.read_text(encoding="utf-8")
    m = re.search(r"const CITIES = \{(.*?)\} as const", txt, re.S)
    if not m:
        raise ValueError(f"Could not parse CITIES in {ts_path}")
    return set(re.findall(r":\s*'([a-z0-9-]+)'", m.group(1))) | {"none"}


def load_repo_places(repo_root: Path) -> dict[str, tuple[float, float]]:
    world_dir = repo_root / "content/world"
    places: dict[str, tuple[float, float]] = {}

    cur_id, cur_lat, cur_lon = "", None, None
    for line in (world_dir / "places.yaml").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^  - id:\s*(\S+)\s*$", line)
        if m:
            if cur_id and cur_lat is not None and cur_lon is not None:
                places[cur_id] = (cur_lat, cur_lon)
            cur_id, cur_lat, cur_lon = m.group(1), None, None
        elif cur_id:
            m2 = re.match(r"^    (lat|lon):\s*([-\d.]+)", line)
            if m2:
                if m2.group(1) == "lat":
                    cur_lat = float(m2.group(2))
                else:
                    cur_lon = float(m2.group(2))
    if cur_id and cur_lat is not None and cur_lon is not None:
        places[cur_id] = (cur_lat, cur_lon)

    for fname in ("cities.yaml", "places-by-chance.yaml"):
        for line in (world_dir / fname).read_text(encoding="utf-8").splitlines():
            if line.startswith("  - {"):
                id_m = re.search(r"id:\s*([^,}]+)", line)
                lat_m = re.search(r"lat:\s*([-\d.]+)", line)
                lon_m = re.search(r"lon:\s*([-\d.]+)", line)
                if id_m and lat_m and lon_m:
                    places.setdefault(id_m.group(1).strip(), (float(lat_m.group(1)), float(lon_m.group(1))))

    wr_txt = (world_dir / "world-regions.yaml").read_text(encoding="utf-8")
    open_m = re.search(r"open_languages:\s*\[([^\]]+)\]", wr_txt)
    open_langs = {s.strip() for s in open_m.group(1).split(",")} if open_m else set()
    for block in re.split(r"\n  - id: ", wr_txt)[1:]:
        rid = block.splitlines()[0].strip()
        lang_m = re.search(r"default_language:\s*(\S+)", block)
        lat_m = re.search(r"lat:\s*([-\d.]+)", block)
        lon_m = re.search(r"lon:\s*([-\d.]+)", block)
        if lang_m and lang_m.group(1) in open_langs and lat_m and lon_m:
            places[rid] = (float(lat_m.group(1)), float(lon_m.group(1)))

    return places


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2.0 * EARTH_KM * math.asin(min(1.0, math.sqrt(a)))


def compass_bearing(lat1: float, lon1: float, lat2: float, lon2: float) -> str:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    deg = (math.degrees(math.atan2(y, x)) + 360.0) % 360.0
    return COMPASS_8[int((deg + 22.5) // 45.0) % 8]


def word_count(text: str) -> int:
    return len(text.strip().split())


# ---------------------------------------------------------------------------
# Validation passes
# ---------------------------------------------------------------------------
def validate_profiles(repo: Path, errors: list[str]) -> set[str]:
    look_rs = (repo / "native/src/configuration/world_look.rs").read_text(encoding="utf-8")
    valid_paints = parse_rust_enum_variants(look_rs, "WorldPaint")
    valid_paving = parse_rust_enum_variants(look_rs, "PavingStyle")
    valid_wall = parse_rust_enum_variants(look_rs, "WallStyle")
    valid_roof = parse_rust_enum_variants(look_rs, "RoofStyle")
    valid_lamp = parse_rust_enum_variants(look_rs, "LampStyle")
    valid_landmark = parse_rust_enum_variants(look_rs, "VillageLandmark")

    doc = load_yaml(repo / "content/world/architectural-profiles.yaml")
    if doc.get("schema_version") != 1:
        errors.append("architectural-profiles.yaml: expected schema_version 1")
    if not str(doc.get("revision") or "").strip():
        errors.append("architectural-profiles.yaml: missing revision")

    seen: set[str] = set()
    for p in doc.get("profiles") or []:
        pid = str(p.get("id") or "")
        if not pid:
            errors.append("architectural-profiles.yaml: empty profile id")
            continue
        if pid in seen:
            errors.append(f"architectural-profiles.yaml#{pid}: duplicate id")
        seen.add(pid)
        if not str(p.get("label") or "").strip():
            errors.append(f"architectural-profiles.yaml#{pid}: empty label")
        if p.get("paving") not in valid_paving:
            errors.append(f"architectural-profiles.yaml#{pid}: invalid paving {p.get('paving')!r}")
        for field in ("stone", "cliff", "roof_paint", "frame"):
            if p.get(field) not in valid_paints:
                errors.append(f"architectural-profiles.yaml#{pid}: invalid {field} {p.get(field)!r}")
        if p.get("wall") not in valid_wall:
            errors.append(f"architectural-profiles.yaml#{pid}: invalid wall {p.get('wall')!r}")
        if p.get("roof") not in valid_roof:
            errors.append(f"architectural-profiles.yaml#{pid}: invalid roof {p.get('roof')!r}")
        if p.get("lamp") not in valid_lamp:
            errors.append(f"architectural-profiles.yaml#{pid}: invalid lamp {p.get('lamp')!r}")
        if p.get("default_landmark") not in valid_landmark:
            errors.append(f"architectural-profiles.yaml#{pid}: invalid default_landmark {p.get('default_landmark')!r}")
        for list_field in ("paints", "accents"):
            vals = p.get(list_field) or []
            if not vals:
                errors.append(f"architectural-profiles.yaml#{pid}: {list_field} must be non-empty")
            for v in vals:
                if v not in valid_paints:
                    errors.append(f"architectural-profiles.yaml#{pid}: invalid paint {v!r} in {list_field}")
        for bfield in ("arched", "chimneys"):
            if not isinstance(p.get(bfield), bool):
                errors.append(f"architectural-profiles.yaml#{pid}: {bfield} must be boolean")

    missing = REQUIRED_PROFILES - seen
    if missing:
        errors.append(f"architectural-profiles.yaml: missing required profiles {sorted(missing)}")
    return seen


def validate_storylets(repo: Path, errors: list[str]) -> set[str]:
    doc = load_yaml(repo / "content/world/storylets.yaml")
    if doc.get("schema_version") != 1:
        errors.append("storylets.yaml: expected schema_version 1")
    if not str(doc.get("revision") or "").strip():
        errors.append("storylets.yaml: missing revision")

    seen: set[str] = set()
    for s in doc.get("storylets") or []:
        sid = str(s.get("id") or "")
        if not sid:
            errors.append("storylets.yaml: empty storylet id")
            continue
        if sid in seen:
            errors.append(f"storylets.yaml#{sid}: duplicate id")
        seen.add(sid)
        for cat in s.get("fact_categories") or []:
            if cat not in VALID_FACT_CATEGORIES:
                errors.append(f"storylets.yaml#{sid}: invalid fact_category {cat!r}")
        for role in s.get("npc_roles") or []:
            if role not in VALID_NPC_ROLES:
                errors.append(f"storylets.yaml#{sid}: invalid npc_role {role!r}")
        for pk in s.get("prop_kinds") or []:
            if pk not in VALID_PROP_KINDS:
                errors.append(f"storylets.yaml#{sid}: invalid prop_kind {pk!r}")
        if not isinstance(s.get("requires_neighbor"), bool):
            errors.append(f"storylets.yaml#{sid}: requires_neighbor must be boolean")

        open_s = s.get("open") or {}
        dev_s = s.get("develop") or {}
        close_s = s.get("close") or {}
        for label, txt in (
            ("open.guidance", open_s.get("guidance")),
            ("open.short_template", open_s.get("short_template")),
            ("develop.guidance", dev_s.get("guidance")),
            ("close.guidance", close_s.get("guidance")),
            ("close.atlas_check_prompt", close_s.get("atlas_check_prompt")),
            ("close.lead_pivot", close_s.get("lead_pivot")),
        ):
            val = str(txt or "").strip()
            if not val:
                errors.append(f"storylets.yaml#{sid}: missing {label}")
            low = val.lower()
            for phrase in BANNED_STORYLET_PHRASES:
                if phrase in low:
                    errors.append(f"storylets.yaml#{sid}.{label}: banned anti-slop phrase {phrase!r}")
        if not isinstance(dev_s.get("stay_on_followup"), bool):
            errors.append(f"storylets.yaml#{sid}.develop: stay_on_followup must be boolean")

    missing = REQUIRED_STORYLETS - seen
    if missing:
        errors.append(f"storylets.yaml: missing required storylets {sorted(missing)}")
    return seen


def validate_dossiers(
    repo: Path,
    valid_profiles: set[str],
    errors: list[str],
    source_cache: dict[str, Any] | None = None,
) -> dict[str, Any]:
    repo_places = load_repo_places(repo)
    famous_keys = parse_famous_keys(repo / "ui/src/features/world/art/famous.ts")

    doc = load_yaml(repo / "content/world/place-dossiers.yaml")
    if doc.get("schema_version") != 1:
        errors.append("place-dossiers.yaml: expected schema_version 1")
    if not str(doc.get("revision") or "").strip():
        errors.append("place-dossiers.yaml: missing revision")

    dossiers = doc.get("dossiers") or []
    if len(dossiers) != 48:
        errors.append(f"place-dossiers.yaml: expected 48 pilot dossiers, found {len(dossiers)}")

    by_id: dict[str, dict[str, Any]] = {}
    lang_counts: collections.Counter[str] = collections.Counter()
    cluster_members: dict[str, set[str]] = collections.defaultdict(set)
    used_settings: set[str] = set()
    used_profiles: set[str] = set()
    used_props: set[str] = set()
    total_facts = 0
    total_props = 0
    total_neighbors = 0

    for d in dossiers:
        pid = str(d.get("place_id") or "")
        if not pid:
            errors.append("place-dossiers.yaml: empty place_id")
            continue
        if pid in by_id:
            errors.append(f"place-dossiers.yaml#{pid}: duplicate place_id")
            continue
        by_id[pid] = d

        if pid not in repo_places:
            errors.append(f"place-dossiers.yaml#{pid}: place_id not found in content/world/*.yaml")
        else:
            rlat, rlon = repo_places[pid]
            lat = float(d.get("lat", 999))
            lon = float(d.get("lon", 999))
            dist = haversine_km(lat, lon, rlat, rlon)
            if dist > 2.5:
                errors.append(f"place-dossiers.yaml#{pid}: coordinates ({lat}, {lon}) diverge {dist:.1f} km from repo ({rlat}, {rlon})")

        for fld in ("name", "own_name", "cluster"):
            if not str(d.get(fld) or "").strip():
                errors.append(f"place-dossiers.yaml#{pid}: empty {fld}")

        lang = str(d.get("language_id") or "")
        var = str(d.get("variety_id") or "")
        if lang not in VALID_VARIETIES:
            errors.append(f"place-dossiers.yaml#{pid}: invalid language_id {lang!r}")
        else:
            lang_counts[lang] += 1
            if var not in VALID_VARIETIES[lang]:
                errors.append(f"place-dossiers.yaml#{pid}: variety_id {var!r} invalid for {lang!r}")

        cluster = str(d.get("cluster") or "")
        if cluster:
            cluster_members[cluster].add(pid)

        elev = d.get("elevation_m")
        if not isinstance(elev, int) or not (-500 <= elev <= 6000):
            errors.append(f"place-dossiers.yaml#{pid}: invalid elevation_m {elev!r}")

        koppen = str(d.get("koppen") or "")
        if not KOPPEN_RE.match(koppen):
            errors.append(f"place-dossiers.yaml#{pid}: invalid Koppen code {koppen!r}")

        setting = str(d.get("setting") or "")
        if setting not in VALID_SETTINGS:
            errors.append(f"place-dossiers.yaml#{pid}: invalid setting {setting!r}")
        else:
            used_settings.add(setting)

        prof = str(d.get("architectural_profile") or "")
        if prof not in valid_profiles:
            errors.append(f"place-dossiers.yaml#{pid}: unknown architectural_profile {prof!r}")
        else:
            used_profiles.add(prof)

        lm = d.get("landmark") or {}
        if not str(lm.get("name") or "").strip() or not str(lm.get("local_name") or "").strip():
            errors.append(f"place-dossiers.yaml#{pid}: landmark requires name and local_name")
        famous = str(lm.get("famous") or "")
        if famous not in famous_keys:
            errors.append(f"place-dossiers.yaml#{pid}: invalid landmark.famous {famous!r}")

        # Facts
        facts = d.get("facts") or []
        if not (3 <= len(facts) <= 4):
            errors.append(f"place-dossiers.yaml#{pid}: expected 3-4 facts, got {len(facts)}")
        fact_ids: set[str] = set()
        for f in facts:
            total_facts += 1
            fid = str(f.get("id") or "")
            if not fid:
                errors.append(f"place-dossiers.yaml#{pid}: empty fact id")
            elif fid in fact_ids:
                errors.append(f"place-dossiers.yaml#{pid}#{fid}: duplicate fact id")
            fact_ids.add(fid)

            if str(f.get("category") or "") not in VALID_FACT_CATEGORIES:
                errors.append(f"place-dossiers.yaml#{pid}#{fid}: invalid category {f.get('category')!r}")

            atlas_label = str(f.get("atlas_label") or "").strip()
            if not atlas_label or word_count(atlas_label) > 6:
                errors.append(f"place-dossiers.yaml#{pid}#{fid}: atlas_label must be 1-6 words ({atlas_label!r})")

            short_hint = str(f.get("short_hint") or "").strip()
            if not (2 <= word_count(short_hint) <= 5):
                errors.append(f"place-dossiers.yaml#{pid}#{fid}: short_hint must be 2-5 words ({short_hint!r})")

            summary = str(f.get("summary") or "").strip()
            if not summary:
                errors.append(f"place-dossiers.yaml#{pid}#{fid}: empty summary")
            elif len(summary) > 160:
                errors.append(f"place-dossiers.yaml#{pid}#{fid}: summary exceeds 160 chars ({len(summary)})")
            low_sum = summary.lower()
            for term in BANNED_FACT_TERMS:
                if re.search(rf"\b{re.escape(term)}\b", low_sum):
                    errors.append(f"place-dossiers.yaml#{pid}#{fid}: banned term {term!r} in summary")

            src_url = str(f.get("source_url") or "")
            if not WIKIPEDIA_URL_RE.match(src_url):
                errors.append(f"place-dossiers.yaml#{pid}#{fid}: invalid Wikipedia URL {src_url!r}")
            if not str(f.get("source_section") or "").strip():
                errors.append(f"place-dossiers.yaml#{pid}#{fid}: empty source_section")

            # Optional entity-overlap verification when live Wikipedia cache is supplied
            if source_cache and pid in source_cache:
                corpus = " ".join(source_cache[pid].get("texts", [])).lower()
                if corpus:
                    proper_nouns = re.findall(r"\b[A-Z][a-z]{3,}\b", summary)
                    matched = sum(1 for w in proper_nouns if w.lower() in corpus)
                    if proper_nouns and matched == 0:
                        errors.append(f"place-dossiers.yaml#{pid}#{fid}: 0 proper-noun overlap with fetched source text")

        # Props
        props = d.get("props") or []
        if not (2 <= len(props) <= 3):
            errors.append(f"place-dossiers.yaml#{pid}: expected 2-3 props, got {len(props)}")
        for prop in props:
            total_props += 1
            kind = str(prop.get("kind") or "")
            if kind not in VALID_PROP_KINDS:
                errors.append(f"place-dossiers.yaml#{pid}: invalid prop kind {kind!r}")
            else:
                used_props.add(kind)
            if str(prop.get("slot_affinity") or "") not in VALID_SLOTS:
                errors.append(f"place-dossiers.yaml#{pid}: invalid prop slot_affinity {prop.get('slot_affinity')!r}")
            for lf in ("label", "local_label"):
                lv = str(prop.get(lf) or "").strip()
                if not lv or word_count(lv) > 6:
                    errors.append(f"place-dossiers.yaml#{pid}: prop.{lf} must be 1-6 words ({lv!r})")
            pfid = str(prop.get("fact_id") or "")
            if pfid not in fact_ids:
                errors.append(f"place-dossiers.yaml#{pid}: prop fact_id {pfid!r} not in place facts")

    if lang_counts["spanish"] != 24 or lang_counts["english"] != 24:
        errors.append(f"place-dossiers.yaml: expected 24 spanish + 24 english, got {dict(lang_counts)}")

    # Neighbor link & graph connectivity pass
    undirected: dict[str, set[str]] = collections.defaultdict(set)
    for pid, d in by_id.items():
        lat, lon = float(d["lat"]), float(d["lon"])
        neighbors = d.get("neighbors") or []
        if not (1 <= len(neighbors) <= 3):
            errors.append(f"place-dossiers.yaml#{pid}: expected 1-3 neighbors, got {len(neighbors)}")
        seen_targets: set[str] = set()
        for nb in neighbors:
            total_neighbors += 1
            tid = str(nb.get("target_place_id") or "")
            if tid == pid:
                errors.append(f"place-dossiers.yaml#{pid}: self-referencing neighbor")
                continue
            if tid not in by_id:
                errors.append(f"place-dossiers.yaml#{pid}: unknown neighbor target_place_id {tid!r}")
                continue
            if tid in seen_targets:
                errors.append(f"place-dossiers.yaml#{pid}: duplicate neighbor {tid!r}")
            seen_targets.add(tid)
            undirected[pid].add(tid)
            undirected[tid].add(pid)

            if str(nb.get("relation") or "") not in VALID_RELATIONS:
                errors.append(f"place-dossiers.yaml#{pid}->{tid}: invalid relation {nb.get('relation')!r}")

            td = by_id[tid]
            expected_km = max(1, round(haversine_km(lat, lon, float(td["lat"]), float(td["lon"]))))
            actual_km = nb.get("distance_km")
            if not isinstance(actual_km, int) or abs(actual_km - expected_km) > max(5, round(expected_km * 0.05)):
                errors.append(f"place-dossiers.yaml#{pid}->{tid}: distance_km={actual_km} diverges from expected {expected_km}")

            expected_brg = compass_bearing(lat, lon, float(td["lat"]), float(td["lon"]))
            if str(nb.get("bearing") or "") != expected_brg:
                errors.append(f"place-dossiers.yaml#{pid}->{tid}: bearing={nb.get('bearing')!r}, expected {expected_brg!r}")

            if not str(nb.get("shared_thread") or "").strip():
                errors.append(f"place-dossiers.yaml#{pid}->{tid}: empty shared_thread")
            hook = str(nb.get("hook") or "").strip()
            if not hook or len(hook) > 140:
                errors.append(f"place-dossiers.yaml#{pid}->{tid}: hook must be 1-140 chars ({len(hook)})")

    # 0 isolated places
    isolated = [pid for pid in by_id if not undirected[pid]]
    if isolated:
        errors.append(f"place-dossiers.yaml: isolated pilot places {isolated}")

    # Every cluster must be a single connected component using intra-cluster edges
    for cluster, members in sorted(cluster_members.items()):
        start = next(iter(members))
        visited = {start}
        queue = collections.deque([start])
        while queue:
            cur = queue.popleft()
            for nxt in undirected[cur]:
                if nxt in members and nxt not in visited:
                    visited.add(nxt)
                    queue.append(nxt)
        unreached = sorted(members - visited)
        if unreached:
            errors.append(f"place-dossiers.yaml: cluster '{cluster}' is disconnected; unreached: {unreached}")

    return {
        "dossiers": len(by_id),
        "spanish": lang_counts["spanish"],
        "english": lang_counts["english"],
        "clusters": {k: len(v) for k, v in sorted(cluster_members.items())},
        "facts": total_facts,
        "props": total_props,
        "neighbors": total_neighbors,
        "settings_covered": len(used_settings),
        "profiles_covered": len(used_profiles),
        "prop_kinds_covered": len(used_props),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate Track 2 Grounded PCG YAML files")
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--source-cache", type=Path, default=None, help="Optional JSON from build_dossiers.py --fetch-live")
    args = parser.parse_args()

    source_cache = json.loads(args.source_cache.read_text(encoding="utf-8")) if args.source_cache else None
    errors: list[str] = []

    profiles = validate_profiles(args.repo, errors)
    storylets = validate_storylets(args.repo, errors)
    stats = validate_dossiers(args.repo, profiles, errors, source_cache)

    if errors:
        print(f"VALIDATION FAILED ({len(errors)} errors):", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print("VALIDATION PASSED: 0 errors")
    print(f"  Architectural profiles : {len(profiles)}/12 valid (all {stats['profiles_covered']}/12 used)")
    print(f"  Storylet frames        : {len(storylets)}/5 valid")
    print(f"  Place dossiers         : {stats['dossiers']} ({stats['spanish']} spanish, {stats['english']} english)")
    print(f"  Fact cards             : {stats['facts']} (all <=160 chars, 0 banned terms, 100% Wikipedia URLs)")
    print(f"  Indexical props        : {stats['props']} ({stats['prop_kinds_covered']}/12 prop kinds covered)")
    print(f"  Neighbor links         : {stats['neighbors']} (0 isolated, all {len(stats['clusters'])} clusters connected)")
    print(f"  Town settings covered  : {stats['settings_covered']}/8")
    print(f"  Clusters               : {stats['clusters']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
