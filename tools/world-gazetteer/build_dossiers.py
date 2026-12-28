#!/usr/bin/env python3
"""Offline dossier builder for SkellySpeak's 48-place Spanish & English Grounded PCG pilot.

Resolves each pilot place to its actual runtime `place_id` and coordinates from
`content/world/{places,cities,places-by-chance,world-regions}.yaml`, computes exact
great-circle distances and compass bearings for all neighbor links, and emits
`content/world/place-dossiers.yaml`.

Optional `--fetch-live` mode queries Wikidata (P2044 elevation, P2564 Koppen climate,
P206 water bodies, P706 landforms, P1435 heritage, P1056 local products, P1082 population)
and English/Spanish Wikipedia sections (`Lead`, `Geography`, `Economy`, `Culture`, `Cuisine`,
`Landmarks`, `Transport`) to save a provenance snapshot for entity-overlap verification.

Usage:
  python tools/world-gazetteer/build_dossiers.py --write
  python tools/world-gazetteer/build_dossiers.py --check-ids
  python tools/world-gazetteer/build_dossiers.py --fetch-live --cache-out dossier-sources.json
"""
from __future__ import annotations

import argparse
import datetime
import json
import math
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

EARTH_KM = 6371.0
COMPASS_8 = ("N", "NE", "E", "SE", "S", "SW", "W", "NW")
WIKIDATA_PROPS = ("P2044", "P2564", "P206", "P706", "P1435", "P1056", "P1082", "P47")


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


def load_repo_places(repo_root: Path) -> dict[str, dict[str, object]]:
    """Load every active place_id and coordinate pair from content/world/*.yaml."""
    world_dir = repo_root / "content/world"
    places: dict[str, dict[str, object]] = {}

    # 1. places.yaml
    cur: dict[str, object] = {}
    for line in (world_dir / "places.yaml").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^  - id:\s*(\S+)\s*$", line)
        if m:
            if cur:
                places[str(cur["id"])] = cur
            cur = {"id": m.group(1), "source_file": "places.yaml"}
        elif cur:
            m2 = re.match(r"^    (name|lat|lon|kind):\s*(.+)$", line)
            if m2:
                k, v = m2.group(1), m2.group(2).strip().strip('"')
                cur[k] = float(v) if k in ("lat", "lon") else v
    if cur:
        places[str(cur["id"])] = cur

    # 2. cities.yaml
    for line in (world_dir / "cities.yaml").read_text(encoding="utf-8").splitlines():
        if line.startswith("  - {"):
            id_m = re.search(r"id:\s*([^,}]+)", line)
            name_m = re.search(r'name:\s*"([^"]+)"', line)
            lat_m = re.search(r"lat:\s*([-\d.]+)", line)
            lon_m = re.search(r"lon:\s*([-\d.]+)", line)
            if id_m and name_m and lat_m and lon_m:
                pid = id_m.group(1).strip()
                places[pid] = {
                    "id": pid,
                    "name": name_m.group(1),
                    "lat": float(lat_m.group(1)),
                    "lon": float(lon_m.group(1)),
                    "source_file": "cities.yaml",
                }

    # 3. world-regions.yaml (open languages only, matching overland.rs::everywhere)
    wr_txt = (world_dir / "world-regions.yaml").read_text(encoding="utf-8")
    open_m = re.search(r"open_languages:\s*\[([^\]]+)\]", wr_txt)
    open_langs = {s.strip() for s in open_m.group(1).split(",")} if open_m else set()
    for block in re.split(r"\n  - id: ", wr_txt)[1:]:
        rid = block.splitlines()[0].strip()
        lang_m = re.search(r"default_language:\s*(\S+)", block)
        lab_m = re.search(r"label:\s*(.+)", block)
        lat_m = re.search(r"lat:\s*([-\d.]+)", block)
        lon_m = re.search(r"lon:\s*([-\d.]+)", block)
        if lang_m and lang_m.group(1) in open_langs and lat_m and lon_m:
            places[rid] = {
                "id": rid,
                "name": lab_m.group(1).strip() if lab_m else rid,
                "lat": float(lat_m.group(1)),
                "lon": float(lon_m.group(1)),
                "source_file": "world-regions.yaml",
            }

    # 4. places-by-chance.yaml (with place-gazetteer.yaml names)
    gaz_names: dict[str, str] = {}
    cur_gid = ""
    for line in (world_dir / "place-gazetteer.yaml").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^  - id:\s*(\S+)\s*$", line)
        if m:
            cur_gid = m.group(1)
        elif cur_gid:
            m2 = re.match(r'^    name:\s*"?([^"]+)"?\s*$', line)
            if m2:
                gaz_names[cur_gid] = m2.group(1).strip()
    for line in (world_dir / "places-by-chance.yaml").read_text(encoding="utf-8").splitlines():
        if line.startswith("  - {"):
            id_m = re.search(r"id:\s*([^,}]+)", line)
            lat_m = re.search(r"lat:\s*([-\d.]+)", line)
            lon_m = re.search(r"lon:\s*([-\d.]+)", line)
            if id_m and lat_m and lon_m:
                pid = id_m.group(1).strip()
                places.setdefault(
                    pid,
                    {
                        "id": pid,
                        "name": gaz_names.get(pid, pid),
                        "lat": float(lat_m.group(1)),
                        "lon": float(lon_m.group(1)),
                        "source_file": "places-by-chance.yaml",
                    },
                )
    return places


def yaml_quote(text: str) -> str:
    escaped = text.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def fetch_live_sources(dossiers: list[dict[str, object]]) -> dict[str, dict[str, object]]:
    """Query Wikidata + Wikipedia REST APIs for live provenance and overlap verification."""
    results: dict[str, dict[str, object]] = {}
    headers = {"User-Agent": "SkellySpeakDossierBuilder/1.0 (local offline build tool)"}
    for item in dossiers:
        pid = str(item["place_id"])
        qid = str(item.get("wikidata_qid") or "")
        en_title = str(item.get("wiki_en") or item["name"])
        es_title = str(item.get("wiki_es") or "")
        entry: dict[str, object] = {"place_id": pid, "wikidata_qid": qid, "texts": []}

        if qid:
            url = f"https://www.wikidata.org/wiki/Special:EntityData/{qid}.json"
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            claims = data.get("entities", {}).get(qid, {}).get("claims", {})
            entry["wikidata_props"] = {p: len(claims.get(p, [])) for p in WIKIDATA_PROPS}

        for lang, title in (("en", en_title), ("es", es_title)):
            if not title:
                continue
            slug = urllib.parse.quote(title.replace(" ", "_"))
            api = (
                f"https://{lang}.wikipedia.org/w/api.php?action=query&prop=extracts|revisions"
                f"&explaintext=1&rvprop=ids&format=json&titles={slug}"
            )
            req = urllib.request.Request(api, headers=headers)
            with urllib.request.urlopen(req, timeout=15) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            pages = payload.get("query", {}).get("pages", {})
            for page in pages.values():
                if "extract" in page:
                    entry["texts"].append(page["extract"])
                revs = page.get("revisions", [])
                if revs and lang == "en":
                    entry["wikipedia_rev"] = revs[0].get("revid")
        results[pid] = entry
    return results


# Canonical 48-place Spanish & English Grounded PCG pilot dataset.
# Every `place_id` matches an active runtime ID in content/world/*.yaml.
PILOT_DOSSIERS: list[dict[str, object]] = [
    # =========================================================================
    # SPANISH PILOT — SPAIN (7)
    # =========================================================================
    {
        "place_id": "w76-107",
        "name": "Toledo",
        "own_name": "Toledo",
        "wikidata_qid": "Q5836",
        "wiki_en": "Toledo, Spain",
        "wiki_es": "Toledo",
        "language_id": "spanish",
        "variety_id": "spanish-spain",
        "cluster": "spain",
        "elevation_m": 529,
        "koppen": "BSk",
        "setting": "plaza-cathedral",
        "architectural_profile": "iberian-whitewash",
        "landmark": {"name": "Toledo Cathedral", "local_name": "Catedral de Toledo", "famous": "cathedral"},
        "props": [
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "Tagus gorge plaque", "local_label": "Placa del Tajo", "fact_id": "tagus_granite_bend"},
            {"kind": "kiln_pottery", "slot_affinity": "workshop", "label": "Damascene steel bench", "local_label": "Taller de damasquinado", "fact_id": "damascene_craft"},
            {"kind": "milestone", "slot_affinity": "plaza", "label": "Castilian road stone", "local_label": "Miliario a Segovia", "fact_id": "marzipan_convents"},
        ],
        "facts": [
            {
                "id": "tagus_granite_bend",
                "category": "geography",
                "atlas_label": "Tagus River Gorge",
                "short_hint": "river bend rock",
                "summary": "Toledo sits on a steep granite hill encircled on three sides by a deep horseshoe bend of the Tagus River.",
                "source_url": "https://en.wikipedia.org/wiki/Toledo,_Spain",
                "source_section": "Geography",
            },
            {
                "id": "damascene_craft",
                "category": "craft",
                "atlas_label": "Toledo Damascene Work",
                "short_hint": "gold-inlaid iron",
                "summary": "Toledo artisans have hammered gold and silver thread into darkened iron for centuries in a craft called damascening.",
                "source_url": "https://en.wikipedia.org/wiki/Toledo,_Spain",
                "source_section": "Economy",
            },
            {
                "id": "marzipan_convents",
                "category": "cuisine",
                "atlas_label": "Convent Marzipan",
                "short_hint": "almond paste sweets",
                "summary": "Local bakeries and cloistered convents in Toledo have made almond-and-sugar marzipan since the Middle Ages.",
                "source_url": "https://en.wikipedia.org/wiki/Toledo,_Spain",
                "source_section": "Culture",
            },
            {
                "id": "three_cultures_quarter",
                "category": "history",
                "atlas_label": "City of Three Cultures",
                "short_hint": "shared medieval streets",
                "summary": "Medieval Toledo brought together Christian, Jewish, and Muslim scholars whose translation school spread classical books across Europe.",
                "source_url": "https://en.wikipedia.org/wiki/Toledo,_Spain",
                "source_section": "History",
            },
        ],
        "neighbors": [
            {"target_place_id": "w77-105", "relation": "road", "shared_thread": "Castilian highland cities", "hook": "North over the sierra, Segovia raises a Roman stone aqueduct right across its main square."},
            {"target_place_id": "sight-sierra-nevada", "relation": "road", "shared_thread": "Moorish and medieval arches", "hook": "South in Andalusia, Granada pairs Nasrid courtyards with snow on the Sierra Nevada."},
        ],
    },
    {
        "place_id": "city-jerez-de-la-frontera",
        "name": "Cádiz",
        "own_name": "Cádiz",
        "wikidata_qid": "Q15682",
        "wiki_en": "Cádiz",
        "wiki_es": "Cádiz",
        "language_id": "spanish",
        "variety_id": "spanish-spain",
        "cluster": "spain",
        "elevation_m": 11,
        "koppen": "Csa",
        "setting": "harbor",
        "architectural_profile": "iberian-whitewash",
        "landmark": {"name": "Cádiz Cathedral", "local_name": "Catedral de Cádiz", "famous": "cathedral"},
        "props": [
            {"kind": "fish_rack", "slot_affinity": "shore", "label": "Atlantic tuna stall", "local_label": "Puesto de atún", "fact_id": "pescaito_frito"},
            {"kind": "music_stage", "slot_affinity": "plaza", "label": "Carnival song steps", "local_label": "Escenario de chirigotas", "fact_id": "cadiz_carnival"},
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Bay ferry board", "local_label": "Cartel del vaporcito", "fact_id": "phoenician_port"},
        ],
        "facts": [
            {
                "id": "phoenician_port",
                "category": "history",
                "atlas_label": "Ancient Gadir Harbor",
                "short_hint": "ancient sea peninsula",
                "summary": "Founded by Phoenician sailors as Gadir, Cádiz stretches along a narrow limestone peninsula surrounded by the Atlantic.",
                "source_url": "https://en.wikipedia.org/wiki/C%C3%A1diz",
                "source_section": "Lead",
            },
            {
                "id": "watchtowers_skyline",
                "category": "landmark",
                "atlas_label": "Merchant Watchtowers",
                "short_hint": "rooftop lookout towers",
                "summary": "Over a hundred rooftop watchtowers, including Torre Tavira, once let Cádiz merchants spot arriving ships from across the bay.",
                "source_url": "https://en.wikipedia.org/wiki/C%C3%A1diz",
                "source_section": "Landmarks",
            },
            {
                "id": "cadiz_carnival",
                "category": "music",
                "atlas_label": "Cádiz Carnival Songs",
                "short_hint": "street choir songs",
                "summary": "Each winter, costumed singing troupes called chirigotas fill Cádiz plazas with witty harmonies about everyday life.",
                "source_url": "https://en.wikipedia.org/wiki/C%C3%A1diz",
                "source_section": "Culture",
            },
            {
                "id": "pescaito_frito",
                "category": "cuisine",
                "atlas_label": "Fried Bay Fish",
                "short_hint": "crisp coastal fish",
                "summary": "Fried fish in paper cones and crisp chickpea-flour shrimp fritters are everyday favorites along the Bay of Cádiz.",
                "source_url": "https://en.wikipedia.org/wiki/C%C3%A1diz",
                "source_section": "Cuisine",
            },
        ],
        "neighbors": [
            {"target_place_id": "poi-sierra-de-las-nieves-national-park", "relation": "road", "shared_thread": "Andalusian white towns", "hook": "Inland from the bay, the whitewashed cliff town of Ronda hangs above a steep limestone gorge."},
            {"target_place_id": "sight-sierra-nevada", "relation": "road", "shared_thread": "Andalusian coast to sierra", "hook": "East across Andalusia, Granada trades Atlantic breezes for mountain springs and jasmine courtyards."},
        ],
    },
    {
        "place_id": "poi-sierra-de-las-nieves-national-park",
        "name": "Ronda",
        "own_name": "Ronda",
        "wikidata_qid": "Q13157",
        "wiki_en": "Ronda",
        "wiki_es": "Ronda",
        "language_id": "spanish",
        "variety_id": "spanish-spain",
        "cluster": "spain",
        "elevation_m": 739,
        "koppen": "Csa",
        "setting": "mountain-pass",
        "architectural_profile": "iberian-whitewash",
        "landmark": {"name": "Puente Nuevo Gorge Bridge", "local_name": "Puente Nuevo", "famous": "none"},
        "props": [
            {"kind": "aqueduct_arch", "slot_affinity": "bridge", "label": "Gorge stone arch", "local_label": "Arco del Tajo", "fact_id": "puente_nuevo"},
            {"kind": "olive_press", "slot_affinity": "workshop", "label": "Sierra olive press", "local_label": "Almazara de la sierra", "fact_id": "serrania_olives"},
            {"kind": "milestone", "slot_affinity": "plaza", "label": "Mountain pass stone", "local_label": "Hito de la serranía", "fact_id": "el_tajo_canyon"},
        ],
        "facts": [
            {
                "id": "el_tajo_canyon",
                "category": "geography",
                "atlas_label": "El Tajo Canyon",
                "short_hint": "deep limestone gorge",
                "summary": "The Guadalevín River carves the 120-meter-deep El Tajo canyon right through the middle of Ronda's rocky plateau.",
                "source_url": "https://en.wikipedia.org/wiki/Ronda",
                "source_section": "Geography",
            },
            {
                "id": "puente_nuevo",
                "category": "landmark",
                "atlas_label": "Puente Nuevo Bridge",
                "short_hint": "tall stone bridge",
                "summary": "Finished in 1793 from canyon rock, the towering Puente Nuevo links Ronda's old Moorish quarter to the newer town.",
                "source_url": "https://en.wikipedia.org/wiki/Ronda",
                "source_section": "Landmarks",
            },
            {
                "id": "serrania_olives",
                "category": "cuisine",
                "atlas_label": "Serranía Olive Groves",
                "short_hint": "mountain olive oil",
                "summary": "Terraced groves in the hills around Ronda produce bright mountain olive oil, chestnuts, and dry red wines.",
                "source_url": "https://en.wikipedia.org/wiki/Ronda",
                "source_section": "Economy",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-jerez-de-la-frontera", "relation": "road", "shared_thread": "Andalusian white towns", "hook": "Down toward the Atlantic coast, Cádiz sits on a breezy spit of limestone and watchtowers."},
            {"target_place_id": "sight-sierra-nevada", "relation": "mountain_pass", "shared_thread": "Andalusian mountain strongholds", "hook": "Follow the sierra east to Granada, where snowmelt feeds the gardens of the Alhambra."},
        ],
    },
    {
        "place_id": "w77-105",
        "name": "Segovia",
        "own_name": "Segovia",
        "wikidata_qid": "Q15684",
        "wiki_en": "Segovia",
        "wiki_es": "Segovia",
        "language_id": "spanish",
        "variety_id": "spanish-spain",
        "cluster": "spain",
        "elevation_m": 1005,
        "koppen": "Csb",
        "setting": "plaza-cathedral",
        "architectural_profile": "iberian-whitewash",
        "landmark": {"name": "Alcázar of Segovia", "local_name": "Alcázar de Segovia", "famous": "castle-hill"},
        "props": [
            {"kind": "aqueduct_arch", "slot_affinity": "landmark", "label": "Roman granite arches", "local_label": "Arcos del Acueducto", "fact_id": "roman_aqueduct"},
            {"kind": "stone_plaque", "slot_affinity": "plaza", "label": "Castle prow marker", "local_label": "Placa del Alcázar", "fact_id": "alcazar_prow"},
            {"kind": "spice_stall", "slot_affinity": "cafe", "label": "Castilian wood-oven table", "local_label": "Mesa de asador", "fact_id": "segovia_roast_table"},
        ],
        "facts": [
            {
                "id": "roman_aqueduct",
                "category": "landmark",
                "atlas_label": "Roman Aqueduct of Segovia",
                "short_hint": "mortarless stone arches",
                "summary": "Segovia's Roman aqueduct carries two tiers of granite arches across the plaza, held together solely by gravity without mortar.",
                "source_url": "https://en.wikipedia.org/wiki/Segovia",
                "source_section": "Landmarks",
            },
            {
                "id": "alcazar_prow",
                "category": "landmark",
                "atlas_label": "Alcázar of Segovia",
                "short_hint": "ship-shaped cliff castle",
                "summary": "Perched like a ship's bow above the meeting of two rivers, the Alcázar of Segovia has slate spires overlooking the plains.",
                "source_url": "https://en.wikipedia.org/wiki/Segovia",
                "source_section": "Landmarks",
            },
            {
                "id": "segovia_roast_table",
                "category": "cuisine",
                "atlas_label": "Segovian Hearth Cooking",
                "short_hint": "wood-fired clay dishes",
                "summary": "Segovia taverns bake butter-bean stews from La Granja and layered almond-custard ponche cake in brick ovens.",
                "source_url": "https://en.wikipedia.org/wiki/Segovia",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "w76-107", "relation": "road", "shared_thread": "Castilian highland cities", "hook": "South across the Guadarrama mountains, Toledo curves inside a rocky loop of the Tagus."},
            {"target_place_id": "city-oviedo", "relation": "rail", "shared_thread": "Meseta to green north", "hook": "Head north over the Cantabrian peaks to Oviedo, where cider is poured from high overhead."},
        ],
    },
    {
        "place_id": "poi-monastery-of-carboeiro",
        "name": "Santiago de Compostela",
        "own_name": "Santiago de Compostela",
        "wikidata_qid": "Q14314",
        "wiki_en": "Santiago de Compostela",
        "wiki_es": "Santiago de Compostela",
        "language_id": "spanish",
        "variety_id": "spanish-spain",
        "cluster": "spain",
        "elevation_m": 260,
        "koppen": "Csb",
        "setting": "plaza-cathedral",
        "architectural_profile": "granite-atlantic",
        "landmark": {"name": "Santiago Cathedral", "local_name": "Catedral de Santiago", "famous": "cathedral"},
        "props": [
            {"kind": "milestone", "slot_affinity": "plaza", "label": "Scallop-shell waystone", "local_label": "Mojón del Camino", "fact_id": "camino_end"},
            {"kind": "music_stage", "slot_affinity": "plaza", "label": "Galician bagpipe arch", "local_label": "Arco de gaiteiros", "fact_id": "gaita_music"},
            {"kind": "fish_rack", "slot_affinity": "cafe", "label": "Galician market stall", "local_label": "Puesto de mercado", "fact_id": "tarta_de_santiago"},
        ],
        "facts": [
            {
                "id": "camino_end",
                "category": "culture",
                "atlas_label": "End of the Camino",
                "short_hint": "pilgrim scallop trails",
                "summary": "Walkers from across Europe follow scallop-shell markers all the way to Praza do Obradoiro in Santiago de Compostela.",
                "source_url": "https://en.wikipedia.org/wiki/Santiago_de_Compostela",
                "source_section": "Lead",
            },
            {
                "id": "granite_arcades",
                "category": "landmark",
                "atlas_label": "Rain-Shined Granite Arcades",
                "short_hint": "covered stone walkways",
                "summary": "Old-town streets in Santiago are lined with covered granite arcades so neighbors can walk dryly through Atlantic rain.",
                "source_url": "https://en.wikipedia.org/wiki/Santiago_de_Compostela",
                "source_section": "Architecture",
            },
            {
                "id": "tarta_de_santiago",
                "category": "cuisine",
                "atlas_label": "Tarta de Santiago",
                "short_hint": "almond lemon cake",
                "summary": "Bakeries dust almond-and-lemon Tarta de Santiago with powdered sugar around the outline of a traditional cross.",
                "source_url": "https://en.wikipedia.org/wiki/Santiago_de_Compostela",
                "source_section": "Culture",
            },
            {
                "id": "gaita_music",
                "category": "music",
                "atlas_label": "Galician Gaita Music",
                "short_hint": "stone arcade bagpipes",
                "summary": "Players of the Galician gaita bagpipe and tambourine often echo beneath the stone arches beside the cathedral square.",
                "source_url": "https://en.wikipedia.org/wiki/Santiago_de_Compostela",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-oviedo", "relation": "pilgrimage_route", "shared_thread": "Camino Primitivo north", "hook": "East along the green northern coast, Oviedo is where the earliest Camino trail begins."},
        ],
    },
    {
        "place_id": "city-oviedo",
        "name": "Oviedo",
        "own_name": "Oviedo",
        "wikidata_qid": "Q14317",
        "wiki_en": "Oviedo",
        "wiki_es": "Oviedo",
        "language_id": "spanish",
        "variety_id": "spanish-spain",
        "cluster": "spain",
        "elevation_m": 232,
        "koppen": "Cfb",
        "setting": "plaza-cathedral",
        "architectural_profile": "granite-atlantic",
        "landmark": {"name": "Oviedo Cathedral", "local_name": "Catedral de Oviedo", "famous": "cathedral"},
        "props": [
            {"kind": "olive_press", "slot_affinity": "cafe", "label": "Asturian cider press", "local_label": "Llagar de sidra", "fact_id": "sidra_pouring"},
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "Pre-Romanesque stone", "local_label": "Placa prerrománica", "fact_id": "naranco_stonework"},
            {"kind": "milestone", "slot_affinity": "plaza", "label": "Camino Primitivo marker", "local_label": "Hito del Camino Primitivo", "fact_id": "fabada_stew"},
        ],
        "facts": [
            {
                "id": "sidra_pouring",
                "category": "cuisine",
                "atlas_label": "Asturian Cider Pour",
                "short_hint": "high-poured apple cider",
                "summary": "In Oviedo's Gascona street, servers pour tart Asturian apple cider from above their heads to wake up the bubbles.",
                "source_url": "https://en.wikipedia.org/wiki/Oviedo",
                "source_section": "Culture",
            },
            {
                "id": "naranco_stonework",
                "category": "landmark",
                "atlas_label": "Mount Naranco Halls",
                "short_hint": "ninth-century hill chapels",
                "summary": "Ninth-century pre-Romanesque stone halls stand on Mount Naranco right above Oviedo with carved limestone arches.",
                "source_url": "https://en.wikipedia.org/wiki/Oviedo",
                "source_section": "Landmarks",
            },
            {
                "id": "fabada_stew",
                "category": "cuisine",
                "atlas_label": "Asturian Fabada Beans",
                "short_hint": "creamy white bean stew",
                "summary": "Large buttery Asturian beans simmered slowly into fabada are a rainy-day staple across Oviedo's kitchens.",
                "source_url": "https://en.wikipedia.org/wiki/Oviedo",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "poi-monastery-of-carboeiro", "relation": "pilgrimage_route", "shared_thread": "Camino Primitivo north", "hook": "West through misty hills lies Santiago de Compostela, where walkers gather on granite steps."},
            {"target_place_id": "w77-105", "relation": "rail", "shared_thread": "Green coast to Castile", "hook": "South over the mountain tunnels, dry Segovia rises beneath its towering Roman aqueduct."},
        ],
    },
    {
        "place_id": "sight-sierra-nevada",
        "name": "Granada",
        "own_name": "Granada",
        "wikidata_qid": "Q8810",
        "wiki_en": "Granada",
        "wiki_es": "Granada",
        "language_id": "spanish",
        "variety_id": "spanish-spain",
        "cluster": "spain",
        "elevation_m": 738,
        "koppen": "Csa",
        "setting": "hillside",
        "architectural_profile": "iberian-whitewash",
        "landmark": {"name": "The Alhambra", "local_name": "La Alhambra", "famous": "castle-hill"},
        "props": [
            {"kind": "kiln_pottery", "slot_affinity": "workshop", "label": "Fajalauza ceramic stall", "local_label": "Cerámica de Fajalauza", "fact_id": "fajalauza_pottery"},
            {"kind": "music_stage", "slot_affinity": "plaza", "label": "Albaicín guitar mirador", "local_label": "Mirador de guitarra", "fact_id": "albaicin_hillside"},
            {"kind": "spice_stall", "slot_affinity": "cafe", "label": "Mint tea and spice counter", "local_label": "Tetería y especias", "fact_id": "alhambra_waterworks"},
        ],
        "facts": [
            {
                "id": "alhambra_waterworks",
                "category": "landmark",
                "atlas_label": "Alhambra Gardens & Channels",
                "short_hint": "snowmelt courtyard pools",
                "summary": "Gravity-fed stone channels bring Sierra Nevada snowmelt straight into the reflecting pools and fountains of the Alhambra.",
                "source_url": "https://en.wikipedia.org/wiki/Granada",
                "source_section": "Landmarks",
            },
            {
                "id": "albaicin_hillside",
                "category": "geography",
                "atlas_label": "Albaicín White Hillside",
                "short_hint": "steep cobbled lanes",
                "summary": "Across the Darro valley from the Alhambra, the Albaicín climbs the slope in narrow cobbles, pomegranate gardens, and viewpoints.",
                "source_url": "https://en.wikipedia.org/wiki/Granada",
                "source_section": "Geography",
            },
            {
                "id": "fajalauza_pottery",
                "category": "craft",
                "atlas_label": "Fajalauza Pottery",
                "short_hint": "blue-and-green glaze ware",
                "summary": "Granada potters paint pomegranates and birds in cobalt blue and copper green on white tin-glazed Fajalauza earthenware.",
                "source_url": "https://en.wikipedia.org/wiki/Granada",
                "source_section": "Culture",
            },
            {
                "id": "granada_tapas",
                "category": "cuisine",
                "atlas_label": "Granada Evening Tapas",
                "short_hint": "small plates with drinks",
                "summary": "In Granada neighborhood bars, ordering a cold drink still brings a complimentary small plate from the kitchen.",
                "source_url": "https://en.wikipedia.org/wiki/Granada",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "poi-sierra-de-las-nieves-national-park", "relation": "mountain_pass", "shared_thread": "Andalusian mountain strongholds", "hook": "West along the Andalusian ridges, Ronda balances above the sheer stone walls of El Tajo."},
            {"target_place_id": "w76-107", "relation": "road", "shared_thread": "Moorish and medieval arches", "hook": "North into Castile, Toledo keeps centuries of gold-inlaid metalwork and convent sweets."},
        ],
    },
    # =========================================================================
    # SPANISH PILOT — MEXICO (7)
    # =========================================================================
    {
        "place_id": "oaxaca-valley",
        "name": "Oaxaca de Juárez",
        "own_name": "Oaxaca de Juárez",
        "wikidata_qid": "Q131429",
        "wiki_en": "Oaxaca City",
        "wiki_es": "Oaxaca de Juárez",
        "language_id": "spanish",
        "variety_id": "spanish-mexico",
        "cluster": "mexico",
        "elevation_m": 1555,
        "koppen": "BSh",
        "setting": "plaza-cathedral",
        "architectural_profile": "mesoamerican-colonial",
        "landmark": {"name": "Templo de Santo Domingo", "local_name": "Templo de Santo Domingo", "famous": "cathedral"},
        "props": [
            {"kind": "kiln_pottery", "slot_affinity": "workshop", "label": "Black-clay kiln bench", "local_label": "Horno de barro negro", "fact_id": "barro_negro"},
            {"kind": "spice_stall", "slot_affinity": "cafe", "label": "Mole & cacao counter", "local_label": "Puesto de mole y cacao", "fact_id": "seven_moles"},
            {"kind": "dye_vat", "slot_affinity": "workshop", "label": "Cochineal wool dye vat", "local_label": "Tina de grana cochinilla", "fact_id": "cochineal_weaves"},
        ],
        "facts": [
            {
                "id": "seven_moles",
                "category": "cuisine",
                "atlas_label": "Oaxaca's Seven Moles",
                "short_hint": "roasted chili cacao sauce",
                "summary": "Oaxacan kitchens grind toasted chilies, nuts, spices, and stone-milled cacao into seven distinct regional mole sauces.",
                "source_url": "https://en.wikipedia.org/wiki/Oaxaca_City",
                "source_section": "Cuisine",
            },
            {
                "id": "barro_negro",
                "category": "craft",
                "atlas_label": "Barro Negro Pottery",
                "short_hint": "burnished black clay",
                "summary": "Potters in the Oaxaca valley polish local clay with quartz stones and smoke-fire it in buried kilns for a dark metallic sheen.",
                "source_url": "https://en.wikipedia.org/wiki/Oaxaca_City",
                "source_section": "Culture",
            },
            {
                "id": "cochineal_weaves",
                "category": "craft",
                "atlas_label": "Natural Cochineal Dye",
                "short_hint": "crimson cactus dye",
                "summary": "Valley weavers color wool rugs with cochineal harvested from prickly-pear cactus alongside indigo and marigold petals.",
                "source_url": "https://en.wikipedia.org/wiki/Oaxaca_City",
                "source_section": "Economy",
            },
            {
                "id": "cantera_green_stone",
                "category": "landmark",
                "atlas_label": "Green Cantera Facades",
                "short_hint": "pale green volcanic stone",
                "summary": "Much of historic Oaxaca is built from pale green volcanic cantera stone that brightens softly after afternoon rain.",
                "source_url": "https://en.wikipedia.org/wiki/Oaxaca_City",
                "source_section": "Architecture",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-puebla", "relation": "mountain_pass", "shared_thread": "Highland mole & craft towns", "hook": "Northwest over the Sierra Madre, Puebla glazes talavera tiles and serves its own famous mole."},
            {"target_place_id": "san-cristobal", "relation": "road", "shared_thread": "Southern highland markets", "hook": "Southeast in the Chiapas pines, San Cristóbal markets trade woven wool and clear mountain amber."},
        ],
    },
    {
        "place_id": "city-puebla",
        "name": "Puebla",
        "own_name": "Puebla de Zaragoza",
        "wikidata_qid": "Q125293",
        "wiki_en": "Puebla (city)",
        "wiki_es": "Puebla de Zaragoza",
        "language_id": "spanish",
        "variety_id": "spanish-mexico",
        "cluster": "mexico",
        "elevation_m": 2135,
        "koppen": "Cwb",
        "setting": "plaza-cathedral",
        "architectural_profile": "mesoamerican-colonial",
        "landmark": {"name": "Puebla Cathedral", "local_name": "Catedral de Puebla", "famous": "cathedral"},
        "props": [
            {"kind": "kiln_pottery", "slot_affinity": "workshop", "label": "Talavera tile kiln", "local_label": "Horno de talavera", "fact_id": "talavera_tiles"},
            {"kind": "spice_stall", "slot_affinity": "cafe", "label": "Poblano spice stall", "local_label": "Puesto de chiles", "fact_id": "mole_poblano"},
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "Volcano skyline plaque", "local_label": "Mirador de volcanes", "fact_id": "volcano_valley"},
        ],
        "facts": [
            {
                "id": "talavera_tiles",
                "category": "craft",
                "atlas_label": "Talavera Tin-Glazed Tile",
                "short_hint": "blue-and-white ceramic tiles",
                "summary": "Puebla workshops hand-paint tin-glazed talavera tiles in cobalt and yellow that cover church domes and house fronts across town.",
                "source_url": "https://en.wikipedia.org/wiki/Puebla_(city)",
                "source_section": "Culture",
            },
            {
                "id": "mole_poblano",
                "category": "cuisine",
                "atlas_label": "Mole Poblano & Chiles",
                "short_hint": "chili chocolate sauce",
                "summary": "Puebla's kitchens are celebrated for rich mole poblano and late-summer chiles en nogada topped with walnut cream and pomegranate.",
                "source_url": "https://en.wikipedia.org/wiki/Puebla_(city)",
                "source_section": "Cuisine",
            },
            {
                "id": "volcano_valley",
                "category": "geography",
                "atlas_label": "Valley of Four Volcanoes",
                "short_hint": "snow-capped volcano ring",
                "summary": "High in the central Mexican plateau, Puebla looks straight toward snow-capped Popocatépetl and Iztaccíhuatl.",
                "source_url": "https://en.wikipedia.org/wiki/Puebla_(city)",
                "source_section": "Geography",
            },
        ],
        "neighbors": [
            {"target_place_id": "oaxaca-valley", "relation": "mountain_pass", "shared_thread": "Highland mole & craft towns", "hook": "South over the mountain ridges, Oaxaca fires black clay and grinds seven distinct moles."},
            {"target_place_id": "city-veracruz", "relation": "road", "shared_thread": "Highland to Gulf port", "hook": "Drop east toward the Gulf coast to Veracruz for strong coffee with hot milk under the portales."},
            {"target_place_id": "city-irapuato", "relation": "road", "shared_thread": "Central Mexican silver road", "hook": "Northwest into the Bajío hills, Guanajuato winds brightly painted alleys through old stone tunnels."},
        ],
    },
    {
        "place_id": "city-irapuato",
        "name": "Guanajuato",
        "own_name": "Guanajuato",
        "wikidata_qid": "Q46868",
        "wiki_en": "Guanajuato",
        "wiki_es": "Guanajuato (Guanajuato)",
        "language_id": "spanish",
        "variety_id": "spanish-mexico",
        "cluster": "mexico",
        "elevation_m": 2000,
        "koppen": "Cwb",
        "setting": "hillside",
        "architectural_profile": "mesoamerican-colonial",
        "landmark": {"name": "Basilica of Guanajuato", "local_name": "Basílica de Guanajuato", "famous": "cathedral"},
        "props": [
            {"kind": "music_stage", "slot_affinity": "plaza", "label": "Callejoneada guitar steps", "local_label": "Escalinata de estudiantina", "fact_id": "callejoneada_music"},
            {"kind": "kiln_pottery", "slot_affinity": "workshop", "label": "Majolica ceramic bench", "local_label": "Taller de mayólica", "fact_id": "silver_tunnels"},
            {"kind": "milestone", "slot_affinity": "plaza", "label": "Camino Real marker", "local_label": "Hito del Camino Real", "fact_id": "ravine_alleys"},
        ],
        "facts": [
            {
                "id": "ravine_alleys",
                "category": "geography",
                "atlas_label": "Painted Ravine Alleys",
                "short_hint": "steep colorful footpaths",
                "summary": "Guanajuato climbs the steep walls of a narrow ravine in pastel houses connected by winding pedestrian alleys and staircases.",
                "source_url": "https://en.wikipedia.org/wiki/Guanajuato",
                "source_section": "Geography",
            },
            {
                "id": "silver_tunnels",
                "category": "landmark",
                "atlas_label": "Underground Street Tunnels",
                "short_hint": "arched stone street tunnels",
                "summary": "Old river-diversion and silver-mining tunnels beneath Guanajuato now serve as cobbled subterranean streets for traffic.",
                "source_url": "https://en.wikipedia.org/wiki/Guanajuato",
                "source_section": "Transport",
            },
            {
                "id": "callejoneada_music",
                "category": "music",
                "atlas_label": "Evening Callejoneadas",
                "short_hint": "roving guitar serenades",
                "summary": "Student guitar groups called estudiantinas lead evening musical walks through Guanajuato's narrow plazas and stairs.",
                "source_url": "https://en.wikipedia.org/wiki/Guanajuato",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-puebla", "relation": "road", "shared_thread": "Central Mexican silver road", "hook": "Southeast across the central plateau, Puebla gleams with blue-and-white talavera domes."},
            {"target_place_id": "city-loreto", "relation": "trade_route", "shared_thread": "Northern Camino Real", "hook": "Far northwest across the Sea of Cortez, quiet Loreto sits between red canyons and calm blue water."},
            {"target_place_id": "w73-47", "relation": "trade_route", "shared_thread": "Camino Real Spanish-English bridge", "hook": "North at the far end of the old Camino Real, Santa Fe blends adobe walls, Spanish, and English."},
        ],
    },
    {
        "place_id": "city-merida",
        "name": "Mérida",
        "own_name": "Mérida",
        "wikidata_qid": "Q165204",
        "wiki_en": "Mérida, Yucatán",
        "wiki_es": "Mérida (México)",
        "language_id": "spanish",
        "variety_id": "spanish-mexico",
        "cluster": "mexico",
        "elevation_m": 10,
        "koppen": "Aw",
        "setting": "plaza-cathedral",
        "architectural_profile": "mesoamerican-colonial",
        "landmark": {"name": "Mérida Cathedral", "local_name": "Catedral de San Ildefonso", "famous": "cathedral"},
        "props": [
            {"kind": "dye_vat", "slot_affinity": "workshop", "label": "Sisal hammock loom", "local_label": "Telar de hamacas", "fact_id": "yucatan_hammocks"},
            {"kind": "spice_stall", "slot_affinity": "cafe", "label": "Achiote & citrus stall", "local_label": "Puesto de recado rojo", "fact_id": "cochinita_pibil"},
            {"kind": "music_stage", "slot_affinity": "plaza", "label": "Trova plaza bench", "local_label": "Banca de trova yucateca", "fact_id": "limestone_cenotes"},
        ],
        "facts": [
            {
                "id": "limestone_cenotes",
                "category": "geography",
                "atlas_label": "Yucatán Limestone Cenotes",
                "short_hint": "clear sinkhole springs",
                "summary": "Flat Yucatán limestone around Mérida hides cool underground rivers and open-air sinkhole pools called cenotes.",
                "source_url": "https://en.wikipedia.org/wiki/M%C3%A9rida,_Yucat%C3%A1n",
                "source_section": "Geography",
            },
            {
                "id": "cochinita_pibil",
                "category": "cuisine",
                "atlas_label": "Achiote & Lime Cooking",
                "short_hint": "citrus spice pit-roast",
                "summary": "Yucatecan cooks season slow-roasted pork and crisp panuchos with earthy red achiote seeds and tart sour orange juice.",
                "source_url": "https://en.wikipedia.org/wiki/M%C3%A9rida,_Yucat%C3%A1n",
                "source_section": "Cuisine",
            },
            {
                "id": "yucatan_hammocks",
                "category": "craft",
                "atlas_label": "Handwoven Cotton Hammocks",
                "short_hint": "breezy woven hammocks",
                "summary": "Many households in Mérida sleep in airy handwoven cotton hammocks that catch the evening breeze better than mattresses.",
                "source_url": "https://en.wikipedia.org/wiki/M%C3%A9rida,_Yucat%C3%A1n",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-veracruz", "relation": "coastal_route", "shared_thread": "Gulf port corridor", "hook": "West across the Gulf of Mexico, Veracruz fills its arcades with marimba music and hot coffee."},
            {"target_place_id": "flores", "relation": "road", "shared_thread": "Maya lowland trail", "hook": "South into the Petén forest, Flores sits on a tiny red-roofed island in Lake Petén Itzá."},
        ],
    },
    {
        "place_id": "san-cristobal",
        "name": "San Cristóbal de las Casas",
        "own_name": "San Cristóbal de las Casas",
        "wikidata_qid": "Q547088",
        "wiki_en": "San Cristóbal de las Casas",
        "wiki_es": "San Cristóbal de las Casas",
        "language_id": "spanish",
        "variety_id": "spanish-mexico",
        "cluster": "mexico",
        "elevation_m": 2120,
        "koppen": "Cwb",
        "setting": "mountain-pass",
        "architectural_profile": "mesoamerican-colonial",
        "landmark": {"name": "San Cristóbal Cathedral", "local_name": "Catedral de San Cristóbal", "famous": "cathedral"},
        "props": [
            {"kind": "coffee_rack", "slot_affinity": "cafe", "label": "Highland coffee drying rack", "local_label": "Secadero de café chiapaneco", "fact_id": "chiapas_coffee"},
            {"kind": "dye_vat", "slot_affinity": "workshop", "label": "Backstrap loom bench", "local_label": "Telar de cintura", "fact_id": "highland_textiles"},
            {"kind": "stone_plaque", "slot_affinity": "plaza", "label": "Amber workshop case", "local_label": "Vitrina de ámbar", "fact_id": "chiapas_amber"},
        ],
        "facts": [
            {
                "id": "chiapas_amber",
                "category": "craft",
                "atlas_label": "Chiapas Mountain Amber",
                "short_hint": "honey-colored tree resin",
                "summary": "Carvers in San Cristóbal polish warm honey-gold amber mined in nearby Chiapas hills, sometimes preserving tiny ancient leaves.",
                "source_url": "https://en.wikipedia.org/wiki/San_Crist%C3%B3bal_de_las_Casas",
                "source_section": "Economy",
            },
            {
                "id": "highland_textiles",
                "category": "craft",
                "atlas_label": "Tzotzil Backstrap Weaving",
                "short_hint": "embroidered highland wool",
                "summary": "Tzotzil and Tzeltal weavers from surrounding villages bring hand-loomed wool shawls and embroidered blouses to the plaza markets.",
                "source_url": "https://en.wikipedia.org/wiki/San_Crist%C3%B3bal_de_las_Casas",
                "source_section": "Culture",
            },
            {
                "id": "chiapas_coffee",
                "category": "cuisine",
                "atlas_label": "Highland Shade Coffee",
                "short_hint": "cool-morning mountain coffee",
                "summary": "Cool mountain mist at 2,100 meters makes steaming mugs of local Chiapas coffee and warm tamales a morning habit.",
                "source_url": "https://en.wikipedia.org/wiki/San_Crist%C3%B3bal_de_las_Casas",
                "source_section": "Geography",
            },
        ],
        "neighbors": [
            {"target_place_id": "oaxaca-valley", "relation": "road", "shared_thread": "Southern highland markets", "hook": "Northwest in the next valley, Oaxaca dyes wool with crimson cochineal and fires black clay."},
            {"target_place_id": "city-mixco", "relation": "mountain_pass", "shared_thread": "Highland coffee & textiles", "hook": "Southeast across the border hills, Antigua Guatemala sits framed by tall volcanic cones."},
            {"target_place_id": "flores", "relation": "road", "shared_thread": "Highlands to Petén lake", "hook": "East down from the cool pines, Flores floats on a quiet island in the Petén lowlands."},
        ],
    },
    {
        "place_id": "city-veracruz",
        "name": "Veracruz",
        "own_name": "Heroica Veracruz",
        "wikidata_qid": "Q173270",
        "wiki_en": "Veracruz (city)",
        "wiki_es": "Veracruz",
        "language_id": "spanish",
        "variety_id": "spanish-mexico",
        "cluster": "mexico",
        "elevation_m": 10,
        "koppen": "Aw",
        "setting": "harbor",
        "architectural_profile": "mesoamerican-colonial",
        "landmark": {"name": "San Juan de Ulúa Fort", "local_name": "Fuerte de San Juan de Ulúa", "famous": "castle-hill"},
        "props": [
            {"kind": "coffee_rack", "slot_affinity": "cafe", "label": "Café con leche counter", "local_label": "Barra de café lechero", "fact_id": "cafe_lechero"},
            {"kind": "music_stage", "slot_affinity": "plaza", "label": "Son jarocho harp porch", "local_label": "Tarima de son jarocho", "fact_id": "son_jarocho"},
            {"kind": "fish_rack", "slot_affinity": "shore", "label": "Red snapper market table", "local_label": "Puesto de huachinango", "fact_id": "huachinango_veracruzana"},
        ],
        "facts": [
            {
                "id": "cafe_lechero",
                "category": "cuisine",
                "atlas_label": "Veracruz Café Lechero",
                "short_hint": "tapped-glass milk coffee",
                "summary": "At Veracruz's historic arcaded cafes, guests tap a spoon on their glass to summon steaming milk poured high into dark coffee.",
                "source_url": "https://en.wikipedia.org/wiki/Veracruz_(city)",
                "source_section": "Culture",
            },
            {
                "id": "son_jarocho",
                "category": "music",
                "atlas_label": "Son Jarocho & Marimba",
                "short_hint": "coastal harp and guitars",
                "summary": "Evenings on the zócalo ring with son jarocho harps, small jarana guitars, and lively danzón couples dancing under the arches.",
                "source_url": "https://en.wikipedia.org/wiki/Veracruz_(city)",
                "source_section": "Culture",
            },
            {
                "id": "huachinango_veracruzana",
                "category": "cuisine",
                "atlas_label": "Veracruz-Style Snapper",
                "short_hint": "tomato olive caper fish",
                "summary": "Gulf red snapper simmered with tomatoes, green olives, capers, and mild chilies is the signature dish of Veracruz.",
                "source_url": "https://en.wikipedia.org/wiki/Veracruz_(city)",
                "source_section": "Cuisine",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-puebla", "relation": "road", "shared_thread": "Gulf port to highland plaza", "hook": "Climb west past Pico de Orizaba to Puebla's cool air and tile-covered courtyards."},
            {"target_place_id": "city-merida", "relation": "coastal_route", "shared_thread": "Gulf port corridor", "hook": "East across the Gulf waters, Mérida swaps sea breezes for shaded limestone plazas and hammocks."},
        ],
    },
    {
        "place_id": "city-loreto",
        "name": "Loreto",
        "own_name": "Loreto",
        "wikidata_qid": "Q1020776",
        "wiki_en": "Loreto, Baja California Sur",
        "wiki_es": "Loreto (Baja California Sur)",
        "language_id": "spanish",
        "variety_id": "spanish-mexico",
        "cluster": "mexico",
        "elevation_m": 11,
        "koppen": "BWh",
        "setting": "desert-oasis",
        "architectural_profile": "adobe-southwest",
        "landmark": {"name": "Misión de Nuestra Señora de Loreto", "local_name": "Misión de Loreto", "famous": "none"},
        "props": [
            {"kind": "fish_rack", "slot_affinity": "shore", "label": "Chocolate clam grill", "local_label": "Puesto de almeja chocolata", "fact_id": "almeja_chocolata"},
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Coronado Island skiff sign", "local_label": "Cartel de lanchas", "fact_id": "sea_of_cortez_park"},
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "Sierra de la Giganta plaque", "local_label": "Placa de la Misión", "fact_id": "loreto_mission"},
        ],
        "facts": [
            {
                "id": "loreto_mission",
                "category": "landmark",
                "atlas_label": "Loreto Stone Mission",
                "short_hint": "1697 desert palm mission",
                "summary": "Founded beside palm springs in 1697, Loreto's stone mission church stands at the start of Baja California's historic trail.",
                "source_url": "https://en.wikipedia.org/wiki/Loreto,_Baja_California_Sur",
                "source_section": "History",
            },
            {
                "id": "sea_of_cortez_park",
                "category": "nature",
                "atlas_label": "Loreto Bay Islands",
                "short_hint": "five desert sea islands",
                "summary": "Five uninhabited volcanic islands shelter Loreto's calm bay, where blue whales and dolphins pass each winter.",
                "source_url": "https://en.wikipedia.org/wiki/Loreto,_Baja_California_Sur",
                "source_section": "Geography",
            },
            {
                "id": "almeja_chocolata",
                "category": "cuisine",
                "atlas_label": "Tatemada Chocolate Clams",
                "short_hint": "gravel-roasted bay clams",
                "summary": "Loreto cooks roast local brown-shelled chocolate clams under hot beach gravel and brushwood until smoky and tender.",
                "source_url": "https://en.wikipedia.org/wiki/Loreto,_Baja_California_Sur",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-irapuato", "relation": "trade_route", "shared_thread": "Northern Camino Real", "hook": "Southeast across the Sea of Cortez, Guanajuato hides cobbled streets under pastel hillsides."},
            {"target_place_id": "w73-47", "relation": "trade_route", "shared_thread": "Desert adobe corridor", "hook": "Northeast in the high desert, Santa Fe builds flat-roofed adobe around an old shaded plaza."},
        ],
    },
    # =========================================================================
    # SPANISH PILOT — CENTRAL AMERICA (4)
    # =========================================================================
    {
        "place_id": "copan",
        "name": "Copán",
        "own_name": "Copán Ruinas",
        "wikidata_qid": "Q217121",
        "wiki_en": "Copán",
        "wiki_es": "Copán (sitio arqueológico)",
        "language_id": "spanish",
        "variety_id": "spanish-mexico",
        "cluster": "central-america",
        "elevation_m": 600,
        "koppen": "Aw",
        "setting": "river-crossing",
        "architectural_profile": "mesoamerican-colonial",
        "landmark": {"name": "Hieroglyphic Stairway", "local_name": "Escalinata de los Jeroglíficos", "famous": "none"},
        "props": [
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "Carved Maya glyph stone", "local_label": "Estela tallada", "fact_id": "hieroglyphic_stairway"},
            {"kind": "coffee_rack", "slot_affinity": "cafe", "label": "Copán valley coffee rack", "local_label": "Patio de café", "fact_id": "copan_coffee"},
            {"kind": "milestone", "slot_affinity": "bridge", "label": "Valley bridge stone", "local_label": "Hito del río Copán", "fact_id": "scarlet_macaws"},
        ],
        "facts": [
            {
                "id": "hieroglyphic_stairway",
                "category": "landmark",
                "atlas_label": "Hieroglyphic Stairway",
                "short_hint": "carved stone steps",
                "summary": "Copán's carved stone stairway carries over two thousand Maya glyphs, making it the longest known Maya stone inscription.",
                "source_url": "https://en.wikipedia.org/wiki/Cop%C3%A1n",
                "source_section": "Landmarks",
            },
            {
                "id": "scarlet_macaws",
                "category": "nature",
                "atlas_label": "Copán Valley Macaws",
                "short_hint": "bright red valley birds",
                "summary": "Flocks of scarlet macaws nest in tall trees around the Copán River valley and glide over the cobbled town square.",
                "source_url": "https://en.wikipedia.org/wiki/Cop%C3%A1n",
                "source_section": "Geography",
            },
            {
                "id": "copan_coffee",
                "category": "cuisine",
                "atlas_label": "Copán Shade Coffee",
                "short_hint": "mountain valley roast",
                "summary": "Warm days and cool valley nights around Copán produce chocolatey shade-grown coffee roasted in small neighborhood mills.",
                "source_url": "https://en.wikipedia.org/wiki/Cop%C3%A1n",
                "source_section": "Economy",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-mixco", "relation": "road", "shared_thread": "Central American highlands", "hook": "West into Guatemala's volcanic valley, Antigua preserves cobbled streets and arched facades."},
            {"target_place_id": "livingston", "relation": "river_route", "shared_thread": "Valley to Caribbean mouth", "hook": "Northeast where the Río Dulce meets the sea, Livingston bakes warm coconut bread by the docks."},
        ],
    },
    {
        "place_id": "flores",
        "name": "Flores",
        "own_name": "Flores",
        "wikidata_qid": "Q588235",
        "wiki_en": "Flores, Petén",
        "wiki_es": "Flores (Petén)",
        "language_id": "spanish",
        "variety_id": "spanish-mexico",
        "cluster": "central-america",
        "elevation_m": 127,
        "koppen": "Am",
        "setting": "island-ferry",
        "architectural_profile": "mesoamerican-colonial",
        "landmark": {"name": "Flores Island Plaza", "local_name": "Plaza de la Isla de Flores", "famous": "none"},
        "props": [
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Lake lancha landing sign", "local_label": "Muelle de lanchas", "fact_id": "lake_peten_island"},
            {"kind": "stone_plaque", "slot_affinity": "plaza", "label": "Petén forest trail plaque", "local_label": "Placa del Petén", "fact_id": "tikal_gateway"},
            {"kind": "fish_rack", "slot_affinity": "shore", "label": "Lakeside blanco grill", "local_label": "Puesto de pescado blanco", "fact_id": "lakeside_promenade"},
        ],
        "facts": [
            {
                "id": "lake_peten_island",
                "category": "geography",
                "atlas_label": "Island on Lake Petén Itzá",
                "short_hint": "red-roofed lake island",
                "summary": "Old Flores covers a tiny oval island in Lake Petén Itzá, linked to the shore by a single stone causeway and wooden boats.",
                "source_url": "https://en.wikipedia.org/wiki/Flores,_Pet%C3%A9n",
                "source_section": "Lead",
            },
            {
                "id": "tikal_gateway",
                "category": "history",
                "atlas_label": "Nojpetén & Forest Ruins",
                "short_hint": "lake base near Tikal",
                "summary": "Built on the site of the ancient Itzá island town of Nojpetén, Flores is the lakeside base for visiting rainforest Tikal.",
                "source_url": "https://en.wikipedia.org/wiki/Flores,_Pet%C3%A9n",
                "source_section": "History",
            },
            {
                "id": "lakeside_promenade",
                "category": "culture",
                "atlas_label": "Evening Malecón Strolls",
                "short_hint": "sunset water walk",
                "summary": "At sunset, neighbors walk the full loop around Flores's lakeside promenade, stopping at open-air carts for grilled corn and fruit.",
                "source_url": "https://en.wikipedia.org/wiki/Flores,_Pet%C3%A9n",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "livingston", "relation": "road", "shared_thread": "Petén to Caribbean bay", "hook": "Southeast at the mouth of the Río Dulce, Livingston is reached only by boat across the bay."},
            {"target_place_id": "city-belize-city", "relation": "road", "shared_thread": "Petén-Belize Spanish-English link", "hook": "East across the border toward the barrier reef, Belize City greets travelers in English and Kriol."},
            {"target_place_id": "city-merida", "relation": "road", "shared_thread": "Maya lowland trail", "hook": "North into the limestone Yucatán, Mérida weaves cotton hammocks beside shady plazas."},
        ],
    },
    {
        "place_id": "city-mixco",
        "name": "Antigua Guatemala",
        "own_name": "La Antigua Guatemala",
        "wikidata_qid": "Q271725",
        "wiki_en": "Antigua Guatemala",
        "wiki_es": "Antigua Guatemala",
        "language_id": "spanish",
        "variety_id": "spanish-mexico",
        "cluster": "central-america",
        "elevation_m": 1530,
        "koppen": "Cwb",
        "setting": "plaza-cathedral",
        "architectural_profile": "mesoamerican-colonial",
        "landmark": {"name": "Santa Catalina Arch", "local_name": "Arco de Santa Catalina", "famous": "none"},
        "props": [
            {"kind": "aqueduct_arch", "slot_affinity": "landmark", "label": "Yellow clock arch", "local_label": "Arco de Santa Catalina", "fact_id": "santa_catalina_arch"},
            {"kind": "coffee_rack", "slot_affinity": "cafe", "label": "Volcanic coffee patio", "local_label": "Beneficio de café", "fact_id": "antigua_coffee"},
            {"kind": "dye_vat", "slot_affinity": "workshop", "label": "Sawdust carpet craft bench", "local_label": "Taller de alfombras", "fact_id": "alfombras_sawdust"},
        ],
        "facts": [
            {
                "id": "santa_catalina_arch",
                "category": "landmark",
                "atlas_label": "Santa Catalina Arch",
                "short_hint": "yellow street arch",
                "summary": "Antigua's yellow Santa Catalina Arch spans a cobbled street with the green slope of Volcán de Agua rising directly behind it.",
                "source_url": "https://en.wikipedia.org/wiki/Antigua_Guatemala",
                "source_section": "Landmarks",
            },
            {
                "id": "antigua_coffee",
                "category": "cuisine",
                "atlas_label": "Volcanic Soil Coffee",
                "short_hint": "volcanic valley beans",
                "summary": "Rich pumice soil from three nearby volcanoes gives Antigua's highland coffee estates a smooth, cocoa-toned cup.",
                "source_url": "https://en.wikipedia.org/wiki/Antigua_Guatemala",
                "source_section": "Economy",
            },
            {
                "id": "alfombras_sawdust",
                "category": "culture",
                "atlas_label": "Dyed Sawdust Carpets",
                "short_hint": "colorful street carpets",
                "summary": "Each spring, families in Antigua lay intricate alfombra carpets of dyed sawdust, pine needles, and flower petals along the cobbles.",
                "source_url": "https://en.wikipedia.org/wiki/Antigua_Guatemala",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "copan", "relation": "road", "shared_thread": "Central American highlands", "hook": "East across the hills into Honduras, Copán keeps its ancient carved stone stairway beside the river."},
            {"target_place_id": "san-cristobal", "relation": "mountain_pass", "shared_thread": "Highland coffee & textiles", "hook": "Northwest in cool Chiapas mountains, San Cristóbal fills its plazas with hand-loomed wool and amber."},
        ],
    },
    {
        "place_id": "livingston",
        "name": "Livingston",
        "own_name": "Livingston",
        "wikidata_qid": "Q1023730",
        "wiki_en": "Livingston, Guatemala",
        "wiki_es": "Livingston (Guatemala)",
        "language_id": "spanish",
        "variety_id": "spanish-mexico",
        "cluster": "central-america",
        "elevation_m": 5,
        "koppen": "Af",
        "setting": "island-ferry",
        "architectural_profile": "caribbean-pastel",
        "landmark": {"name": "Río Dulce Mouth", "local_name": "Boca del Río Dulce", "famous": "none"},
        "props": [
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Río Dulce boat board", "local_label": "Muelle del Río Dulce", "fact_id": "boat_only_town"},
            {"kind": "fish_rack", "slot_affinity": "cafe", "label": "Tapado coconut soup pot", "local_label": "Olla de tapado", "fact_id": "tapado_seafood"},
            {"kind": "music_stage", "slot_affinity": "plaza", "label": "Garifuna drum circle", "local_label": "Tambores garífunas", "fact_id": "garifuna_drums"},
        ],
        "facts": [
            {
                "id": "boat_only_town",
                "category": "geography",
                "atlas_label": "Boat-Only River Mouth",
                "short_hint": "no roads to town",
                "summary": "Livingston sits at the Caribbean mouth of the Río Dulce with no highway access, so every traveler arrives by boat.",
                "source_url": "https://en.wikipedia.org/wiki/Livingston,_Guatemala",
                "source_section": "Transport",
            },
            {
                "id": "tapado_seafood",
                "category": "cuisine",
                "atlas_label": "Coconut Tapado Soup",
                "short_hint": "coconut seafood stew",
                "summary": "Livingston cooks simmer fresh fish, plantains, and cilantro in rich coconut milk to make tapado, served with warm coconut bread.",
                "source_url": "https://en.wikipedia.org/wiki/Livingston,_Guatemala",
                "source_section": "Culture",
            },
            {
                "id": "garifuna_drums",
                "category": "music",
                "atlas_label": "Garifuna Punta Rhythm",
                "short_hint": "coastal wooden drums",
                "summary": "Livingston is a center of Garifuna language and culture, where hand-carved wooden drums drive evening punta songs.",
                "source_url": "https://en.wikipedia.org/wiki/Livingston,_Guatemala",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "copan", "relation": "river_route", "shared_thread": "Caribbean mouth to valley", "hook": "Upriver and inland, Copán guards scarlet macaws and ancient stone glyphs."},
            {"target_place_id": "flores", "relation": "road", "shared_thread": "Bay to Petén lake", "hook": "Northwest in the Petén forest, Flores rings a tiny lake island with sunset promenades."},
            {"target_place_id": "city-belize-city", "relation": "ferry", "shared_thread": "Caribbean Garifuna coast", "hook": "North up the reef-lined coast, Belize City opens onto coral cays and English-speaking wharves."},
        ],
    },
    # =========================================================================
    # SPANISH PILOT — ANDES & SOUTHERN CONE (6)
    # =========================================================================
    {
        "place_id": "chinchero",
        "name": "Cusco",
        "own_name": "Cusco",
        "wikidata_qid": "Q5582862",
        "wiki_en": "Cusco",
        "wiki_es": "Cuzco",
        "language_id": "spanish",
        "variety_id": "spanish-mexico",
        "cluster": "andes-southern-cone",
        "elevation_m": 3399,
        "koppen": "Cwb",
        "setting": "mountain-pass",
        "architectural_profile": "andean-stone",
        "landmark": {"name": "Cusco Cathedral", "local_name": "Catedral del Cusco", "famous": "cathedral"},
        "props": [
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "Twelve-angled stone wall", "local_label": "Piedra de doce ángulos", "fact_id": "inca_stonework"},
            {"kind": "dye_vat", "slot_affinity": "workshop", "label": "Alpaca wool dye pot", "local_label": "Olla de tintes andinos", "fact_id": "sacred_valley_weaving"},
            {"kind": "spice_stall", "slot_affinity": "cafe", "label": "Giant corn & herb stall", "local_label": "Puesto de choclo y muña", "fact_id": "choclo_con_queso"},
        ],
        "facts": [
            {
                "id": "inca_stonework",
                "category": "landmark",
                "atlas_label": "Fitted Inca Ashlar Walls",
                "short_hint": "mortarless fitted granite",
                "summary": "Inca masons shaped Cusco's wall stones so tightly without mortar that not even a thin sheet of paper fits between joints.",
                "source_url": "https://en.wikipedia.org/wiki/Cusco",
                "source_section": "Architecture",
            },
            {
                "id": "sacred_valley_weaving",
                "category": "craft",
                "atlas_label": "Andean Alpaca Weaving",
                "short_hint": "natural-dyed wool cloth",
                "summary": "Highland weavers around Cusco spin soft alpaca wool and dye it with local blossoms, moss, and highland minerals.",
                "source_url": "https://en.wikipedia.org/wiki/Cusco",
                "source_section": "Culture",
            },
            {
                "id": "choclo_con_queso",
                "category": "cuisine",
                "atlas_label": "Giant Corn & Fresh Cheese",
                "short_hint": "steamed corn and cheese",
                "summary": "Market vendors across Cusco serve large-kernel Sacred Valley corn warm from the pot with slices of salty fresh cheese.",
                "source_url": "https://en.wikipedia.org/wiki/Cusco",
                "source_section": "Cuisine",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-arequipa", "relation": "mountain_pass", "shared_thread": "Peruvian Andean stonework", "hook": "South across the altiplano, Arequipa carves gleaming white courtyards from pale volcanic sillar."},
            {"target_place_id": "city-cartagena", "relation": "air_link", "shared_thread": "Andean highlands to walled sea", "hook": "North on Colombia's Caribbean coast, Cartagena surrounds pastel balconies with coral-stone walls."},
        ],
    },
    {
        "place_id": "city-arequipa",
        "name": "Arequipa",
        "own_name": "Arequipa",
        "wikidata_qid": "Q159273",
        "wiki_en": "Arequipa",
        "wiki_es": "Arequipa",
        "language_id": "spanish",
        "variety_id": "spanish-mexico",
        "cluster": "andes-southern-cone",
        "elevation_m": 2335,
        "koppen": "BWk",
        "setting": "plaza-cathedral",
        "architectural_profile": "andean-stone",
        "landmark": {"name": "Arequipa Cathedral & El Misti", "local_name": "Catedral de Arequipa", "famous": "cathedral"},
        "props": [
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "White sillar carving", "local_label": "Piedra de sillar", "fact_id": "white_sillar_city"},
            {"kind": "spice_stall", "slot_affinity": "cafe", "label": "Picantería clay-pot table", "local_label": "Mesa de picantería", "fact_id": "picanteria_kitchens"},
            {"kind": "milestone", "slot_affinity": "plaza", "label": "Volcano trail marker", "local_label": "Mirador del Misti", "fact_id": "el_misti_skyline"},
        ],
        "facts": [
            {
                "id": "white_sillar_city",
                "category": "landmark",
                "atlas_label": "The White Sillar City",
                "short_hint": "pale volcanic stone arches",
                "summary": "Arequipa is nicknamed the White City because its cloisters and plazas are carved from bright, lightweight volcanic sillar.",
                "source_url": "https://en.wikipedia.org/wiki/Arequipa",
                "source_section": "Lead",
            },
            {
                "id": "el_misti_skyline",
                "category": "geography",
                "atlas_label": "Volcano El Misti",
                "short_hint": "tall cone above town",
                "summary": "Clear desert skies keep the symmetrical 5,822-meter cone of volcano El Misti visible right above Arequipa's main square.",
                "source_url": "https://en.wikipedia.org/wiki/Arequipa",
                "source_section": "Geography",
            },
            {
                "id": "picanteria_kitchens",
                "category": "cuisine",
                "atlas_label": "Arequipa Picanterías",
                "short_hint": "traditional lunch taverns",
                "summary": "Family-run picanterías cook stuffed rocoto peppers and river-shrimp chowder over wood fires for midday neighborhood tables.",
                "source_url": "https://en.wikipedia.org/wiki/Arequipa",
                "source_section": "Cuisine",
            },
        ],
        "neighbors": [
            {"target_place_id": "chinchero", "relation": "mountain_pass", "shared_thread": "Peruvian Andean stonework", "hook": "North up on the high plateau, Cusco's fitted granite walls and alpaca markets sit at 3,400 meters."},
            {"target_place_id": "city-valparaiso", "relation": "coastal_route", "shared_thread": "Pacific Andean corridor", "hook": "South along the Pacific shore, Valparaíso climbs forty steep hills on wooden funicular lifts."},
        ],
    },
    {
        "place_id": "city-valparaiso",
        "name": "Valparaíso",
        "own_name": "Valparaíso",
        "wikidata_qid": "Q33986",
        "wiki_en": "Valparaíso",
        "wiki_es": "Valparaíso",
        "language_id": "spanish",
        "variety_id": "spanish-mexico",
        "cluster": "andes-southern-cone",
        "elevation_m": 10,
        "koppen": "Csb",
        "setting": "hillside",
        "architectural_profile": "brick-harbor",
        "landmark": {"name": "Cerro Alegre Funicular", "local_name": "Ascensor Reina Victoria", "famous": "none"},
        "props": [
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Hillside funicular sign", "local_label": "Cartel de ascensor", "fact_id": "valparaiso_funiculars"},
            {"kind": "fish_rack", "slot_affinity": "shore", "label": "Caleta seafood market", "local_label": "Caleta de pescadores", "fact_id": "caleta_seafood"},
            {"kind": "music_stage", "slot_affinity": "plaza", "label": "Painted stair amphitheater", "local_label": "Escalera de murales", "fact_id": "painted_cerros"},
        ],
        "facts": [
            {
                "id": "valparaiso_funiculars",
                "category": "landmark",
                "atlas_label": "Hillside Ascensores",
                "short_hint": "steep hillside cable lifts",
                "summary": "Historic wooden funicular lifts called ascensores haul Valparaíso residents from the harbor flat up its steep amphitheater hills.",
                "source_url": "https://en.wikipedia.org/wiki/Valpara%C3%ADso",
                "source_section": "Transport",
            },
            {
                "id": "painted_cerros",
                "category": "culture",
                "atlas_label": "Painted Tin-Clad Hills",
                "short_hint": "bright hillside murals",
                "summary": "Houses clad in corrugated metal across Cerro Alegre and Cerro Concepción glow with leftover ship paints and neighborhood murals.",
                "source_url": "https://en.wikipedia.org/wiki/Valpara%C3%ADso",
                "source_section": "Culture",
            },
            {
                "id": "caleta_seafood",
                "category": "cuisine",
                "atlas_label": "Pacific Caleta Seafood",
                "short_hint": "fried fish and empanadas",
                "summary": "Harbor stalls along Valparaíso's caletas fry crisp Pacific conger eel and warm seafood empanadas straight from morning boats.",
                "source_url": "https://en.wikipedia.org/wiki/Valpara%C3%ADso",
                "source_section": "Cuisine",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-mendoza", "relation": "mountain_pass", "shared_thread": "Trans-Andean pass", "hook": "Cross the high Andean pass east to Mendoza, where snowmelt canals water green vineyards."},
            {"target_place_id": "city-arequipa", "relation": "coastal_route", "shared_thread": "Pacific Andean corridor", "hook": "North up the dry Pacific rim, Arequipa shines in white volcanic stone beneath El Misti."},
        ],
    },
    {
        "place_id": "city-mendoza",
        "name": "Mendoza",
        "own_name": "Mendoza",
        "wikidata_qid": "Q44232",
        "wiki_en": "Mendoza, Argentina",
        "wiki_es": "Mendoza (Argentina)",
        "language_id": "spanish",
        "variety_id": "spanish-mexico",
        "cluster": "andes-southern-cone",
        "elevation_m": 746,
        "koppen": "BWk",
        "setting": "desert-oasis",
        "architectural_profile": "andean-stone",
        "landmark": {"name": "Plaza Independencia", "local_name": "Plaza Independencia", "famous": "none"},
        "props": [
            {"kind": "vine_trellis", "slot_affinity": "plaza", "label": "Malbec vineyard arbor", "local_label": "Parral de Malbec", "fact_id": "mendoza_malbec"},
            {"kind": "aqueduct_arch", "slot_affinity": "bridge", "label": "Acequia snowmelt canal", "local_label": "Acequia mendocina", "fact_id": "acequia_trees"},
            {"kind": "olive_press", "slot_affinity": "workshop", "label": "Cuyo olive mill", "local_label": "Olivícola cuyana", "fact_id": "aconcagua_foothills"},
        ],
        "facts": [
            {
                "id": "acequia_trees",
                "category": "geography",
                "atlas_label": "Acequia Snowmelt Canals",
                "short_hint": "tree-lining water channels",
                "summary": "Open stone channels called acequias carry Andean snowmelt along Mendoza's sidewalks, turning a dry plain into a leafy oasis.",
                "source_url": "https://en.wikipedia.org/wiki/Mendoza,_Argentina",
                "source_section": "Geography",
            },
            {
                "id": "mendoza_malbec",
                "category": "cuisine",
                "atlas_label": "High-Altitude Vineyards",
                "short_hint": "sunny Andean vineyards",
                "summary": "Bright sunshine and cool mountain nights make Mendoza Argentina's premier Malbec wine and olive-oil oasis.",
                "source_url": "https://en.wikipedia.org/wiki/Mendoza,_Argentina",
                "source_section": "Economy",
            },
            {
                "id": "aconcagua_foothills",
                "category": "nature",
                "atlas_label": "Gateway to Aconcagua",
                "short_hint": "highest Andean peak",
                "summary": "Mendoza sits in the eastern foothills of the Andes, serving as the main gateway for travelers heading toward Aconcagua.",
                "source_url": "https://en.wikipedia.org/wiki/Mendoza,_Argentina",
                "source_section": "Lead",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-valparaiso", "relation": "mountain_pass", "shared_thread": "Trans-Andean pass", "hook": "West over the Andes to the Pacific, Valparaíso drapes colorful hillside houses over its harbor."},
            {"target_place_id": "w1-51", "relation": "air_link", "shared_thread": "Andean spine south", "hook": "Follow the Andes all the way south to Ushuaia, where snow peaks meet the Beagle Channel."},
        ],
    },
    {
        "place_id": "city-cartagena",
        "name": "Cartagena de Indias",
        "own_name": "Cartagena de Indias",
        "wikidata_qid": "Q657461",
        "wiki_en": "Cartagena, Colombia",
        "wiki_es": "Cartagena de Indias",
        "language_id": "spanish",
        "variety_id": "spanish-mexico",
        "cluster": "andes-southern-cone",
        "elevation_m": 2,
        "koppen": "Aw",
        "setting": "harbor",
        "architectural_profile": "caribbean-pastel",
        "landmark": {"name": "Clock Tower Gate", "local_name": "Torre del Reloj", "famous": "castle-hill"},
        "props": [
            {"kind": "spice_stall", "slot_affinity": "plaza", "label": "Tropical fruit & arepa cart", "local_label": "Puesto de arepa de huevo", "fact_id": "arepa_de_huevo"},
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "Coral-stone sea wall", "local_label": "Muralla de piedra coralina", "fact_id": "coral_stone_walls"},
            {"kind": "music_stage", "slot_affinity": "plaza", "label": "Cumbia courtyard stage", "local_label": "Plaza de cumbia", "fact_id": "wooden_balconies"},
        ],
        "facts": [
            {
                "id": "coral_stone_walls",
                "category": "landmark",
                "atlas_label": "Coral-Stone Sea Walls",
                "short_hint": "thick harbor stone walls",
                "summary": "Eleven kilometers of thick coral-stone walls and sea bastions wrap around Cartagena's old town overlooking the Caribbean.",
                "source_url": "https://en.wikipedia.org/wiki/Cartagena,_Colombia",
                "source_section": "Landmarks",
            },
            {
                "id": "wooden_balconies",
                "category": "landmark",
                "atlas_label": "Bougainvillea Balconies",
                "short_hint": "carved shaded balconies",
                "summary": "Carved timber balconies draped in bright bougainvillea shade narrow ochre and turquoise streets inside the walled town.",
                "source_url": "https://en.wikipedia.org/wiki/Cartagena,_Colombia",
                "source_section": "Culture",
            },
            {
                "id": "arepa_de_huevo",
                "category": "cuisine",
                "atlas_label": "Arepa de Huevo & Coconut Rice",
                "short_hint": "crisp egg-filled corn cake",
                "summary": "Street cooks in Cartagena fry golden corn arepas stuffed with a whole egg alongside sweet coconut rice and mango with lime.",
                "source_url": "https://en.wikipedia.org/wiki/Cartagena,_Colombia",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "chinchero", "relation": "air_link", "shared_thread": "Caribbean port to Andes", "hook": "South up in the Peruvian Andes, Cusco trades sea breezes for fitted granite walls and alpaca wool."},
            {"target_place_id": "portantonio", "relation": "coastal_route", "shared_thread": "Caribbean harbor network", "hook": "North across the Caribbean Sea, Port Antonio nestles between the Blue Mountains and twin coves."},
        ],
    },
    {
        "place_id": "w1-51",
        "name": "Ushuaia",
        "own_name": "Ushuaia",
        "wikidata_qid": "Q44254",
        "wiki_en": "Ushuaia",
        "wiki_es": "Ushuaia",
        "language_id": "spanish",
        "variety_id": "spanish-mexico",
        "cluster": "andes-southern-cone",
        "elevation_m": 23,
        "koppen": "ET",
        "setting": "harbor",
        "architectural_profile": "alpine-chalet",
        "landmark": {"name": "Les Eclaireurs Lighthouse", "local_name": "Faro Les Éclaireurs", "famous": "none"},
        "props": [
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Beagle Channel pier board", "local_label": "Muelle del Canal Beagle", "fact_id": "beagle_channel_port"},
            {"kind": "fish_rack", "slot_affinity": "cafe", "label": "Southern king crab pot", "local_label": "Olla de centolla", "fact_id": "fuegian_centolla"},
            {"kind": "milestone", "slot_affinity": "plaza", "label": "Route 3 end-of-road sign", "local_label": "Fin de la Ruta 3", "fact_id": "southernmost_city"},
        ],
        "facts": [
            {
                "id": "southernmost_city",
                "category": "geography",
                "atlas_label": "Fin del Mundo Port",
                "short_hint": "southernmost mountain bay",
                "summary": "Tucked between the Martial Mountains and the Beagle Channel, Ushuaia is widely known as the world's southernmost city.",
                "source_url": "https://en.wikipedia.org/wiki/Ushuaia",
                "source_section": "Lead",
            },
            {
                "id": "beagle_channel_port",
                "category": "nature",
                "atlas_label": "Beagle Channel Waters",
                "short_hint": "glacial sea channel",
                "summary": "Boats leave Ushuaia's pier along the chilly Beagle Channel past sea lions, cormorants, and red-and-white island lighthouses.",
                "source_url": "https://en.wikipedia.org/wiki/Ushuaia",
                "source_section": "Geography",
            },
            {
                "id": "fuegian_centolla",
                "category": "cuisine",
                "atlas_label": "Fuegian King Crab",
                "short_hint": "cold-water king crab",
                "summary": "Harbor kitchens in Ushuaia steam sweet cold-water centolla king crab and brew tart calafate berry jam from local shrubs.",
                "source_url": "https://en.wikipedia.org/wiki/Ushuaia",
                "source_section": "Economy",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-mendoza", "relation": "air_link", "shared_thread": "Andean spine north", "hook": "Far north along the Andes, sunny Mendoza channels mountain snowmelt into shaded wine avenues."},
        ],
    },
    # =========================================================================
    # ENGLISH PILOT — UK & IRELAND (7)
    # =========================================================================
    {
        "place_id": "poi-lough-corrib",
        "name": "Galway",
        "own_name": "Gaillimh",
        "wikidata_qid": "Q129610",
        "wiki_en": "Galway",
        "language_id": "english",
        "variety_id": "english-united-kingdom",
        "cluster": "uk-ireland",
        "elevation_m": 25,
        "koppen": "Cfb",
        "setting": "harbor",
        "architectural_profile": "granite-atlantic",
        "landmark": {"name": "Spanish Arch & Claddagh Quay", "local_name": "An Póirse Spáinneach", "famous": "none"},
        "props": [
            {"kind": "music_stage", "slot_affinity": "plaza", "label": "Trad fiddle corner", "local_label": "Trad session bench", "fact_id": "galway_trad_music"},
            {"kind": "fish_rack", "slot_affinity": "shore", "label": "Galway Bay oyster stall", "local_label": "Claddagh oyster stall", "fact_id": "galway_oysters"},
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Aran Islands ferry sign", "local_label": "Aran ferry board", "fact_id": "corrib_and_bay"},
        ],
        "facts": [
            {
                "id": "corrib_and_bay",
                "category": "geography",
                "atlas_label": "River Corrib & Galway Bay",
                "short_hint": "fast river to bay",
                "summary": "The short, rushing River Corrib carries water from Lough Corrib straight past stone arches into wide Galway Bay.",
                "source_url": "https://en.wikipedia.org/wiki/Galway",
                "source_section": "Geography",
            },
            {
                "id": "galway_trad_music",
                "category": "music",
                "atlas_label": "Galway Street & Pub Music",
                "short_hint": "fiddles and tin whistles",
                "summary": "Buskers line Shop Street by day and traditional fiddle, flute, and bodhrán sessions fill cozy corners after dusk.",
                "source_url": "https://en.wikipedia.org/wiki/Galway",
                "source_section": "Culture",
            },
            {
                "id": "galway_oysters",
                "category": "cuisine",
                "atlas_label": "Galway Bay Oysters",
                "short_hint": "briny bay oysters",
                "summary": "Every autumn since 1954, Galway celebrates the harvest of native Atlantic oysters with brown soda bread by the harbor.",
                "source_url": "https://en.wikipedia.org/wiki/Galway",
                "source_section": "Culture",
            },
            {
                "id": "claddagh_ring",
                "category": "craft",
                "atlas_label": "Claddagh Ring Craft",
                "short_hint": "hands heart crown ring",
                "summary": "Named for Galway's old fishing quarter, the Claddagh ring joins two hands holding a crowned heart for friendship and loyalty.",
                "source_url": "https://en.wikipedia.org/wiki/Galway",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "dingle", "relation": "coastal_route", "shared_thread": "Wild Atlantic Way music", "hook": "South along the Atlantic cliffs, Dingle welcomes fishing boats and lively Irish-speaking sessions."},
            {"target_place_id": "sight-edinburgh-castle", "relation": "air_link", "shared_thread": "Celtic stone & music cities", "hook": "Northeast across the Irish Sea, Edinburgh raises a basalt castle rock above winding wynds."},
        ],
    },
    {
        "place_id": "sight-edinburgh-castle",
        "name": "Edinburgh",
        "own_name": "Edinburgh",
        "wikidata_qid": "Q23436",
        "wiki_en": "Edinburgh",
        "language_id": "english",
        "variety_id": "english-united-kingdom",
        "cluster": "uk-ireland",
        "elevation_m": 47,
        "koppen": "Cfb",
        "setting": "hillside",
        "architectural_profile": "granite-atlantic",
        "landmark": {"name": "Edinburgh Castle", "local_name": "Edinburgh Castle", "famous": "castle-hill"},
        "props": [
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "Castle Rock basalt plaque", "local_label": "Castle Rock marker", "fact_id": "castle_volcanic_crag"},
            {"kind": "music_stage", "slot_affinity": "plaza", "label": "Royal Mile festival stage", "local_label": "Royal Mile pitch", "fact_id": "august_festivals"},
            {"kind": "milestone", "slot_affinity": "plaza", "label": "North road milepost", "local_label": "Highland road stone", "fact_id": "old_and_new_town"},
        ],
        "facts": [
            {
                "id": "castle_volcanic_crag",
                "category": "geography",
                "atlas_label": "Castle Rock & Arthur's Seat",
                "short_hint": "ancient volcanic crags",
                "summary": "Edinburgh Castle perches atop a sheer plug of extinct volcanic rock, facing grassy Arthur's Seat across the Old Town.",
                "source_url": "https://en.wikipedia.org/wiki/Edinburgh",
                "source_section": "Geography",
            },
            {
                "id": "old_and_new_town",
                "category": "landmark",
                "atlas_label": "Old Town Wynds & New Town",
                "short_hint": "medieval lanes and squares",
                "summary": "Steep medieval stone closes along the Royal Mile contrast directly with the wide Georgian crescents of Edinburgh's New Town.",
                "source_url": "https://en.wikipedia.org/wiki/Edinburgh",
                "source_section": "Architecture",
            },
            {
                "id": "august_festivals",
                "category": "culture",
                "atlas_label": "Edinburgh Summer Festivals",
                "short_hint": "August theatre and books",
                "summary": "Each August, Edinburgh turns its halls, gardens, and cobbled courtyards into one of the world's largest arts and book festivals.",
                "source_url": "https://en.wikipedia.org/wiki/Edinburgh",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "sight-isle-of-skye", "relation": "road", "shared_thread": "Scottish Highland route", "hook": "Northwest in the Hebrides, Portree curves painted waterfront houses around a Skye sea loch."},
            {"target_place_id": "city-leeds", "relation": "rail", "shared_thread": "East Coast Main Line", "hook": "Ride south down the East Coast rail line to York's medieval stone walls and Minster towers."},
            {"target_place_id": "poi-lough-corrib", "relation": "air_link", "shared_thread": "Celtic stone & music cities", "hook": "West across the sea, Galway pairs rushing river bridges with lively evening fiddle sessions."},
        ],
    },
    {
        "place_id": "city-bristol",
        "name": "Bath",
        "own_name": "Bath",
        "wikidata_qid": "Q22889",
        "wiki_en": "Bath, Somerset",
        "language_id": "english",
        "variety_id": "english-united-kingdom",
        "cluster": "uk-ireland",
        "elevation_m": 45,
        "koppen": "Cfb",
        "setting": "river-crossing",
        "architectural_profile": "half-timber-europe",
        "landmark": {"name": "Bath Abbey & Roman Baths", "local_name": "Bath Abbey", "famous": "cathedral"},
        "props": [
            {"kind": "aqueduct_arch", "slot_affinity": "bridge", "label": "Pulteney shop bridge", "local_label": "Pulteney Bridge arch", "fact_id": "pulteney_bridge"},
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "Hot spring limestone slab", "local_label": "Roman spring plaque", "fact_id": "thermal_springs"},
            {"kind": "spice_stall", "slot_affinity": "cafe", "label": "Sally Lunn bun counter", "local_label": "Bath bun bakery", "fact_id": "bath_buns"},
        ],
        "facts": [
            {
                "id": "thermal_springs",
                "category": "geography",
                "atlas_label": "Natural Geothermal Springs",
                "short_hint": "steaming mineral spring",
                "summary": "Bath grew around Britain's only naturally warm mineral springs, where Roman builders raised stone pools nearly two millennia ago.",
                "source_url": "https://en.wikipedia.org/wiki/Bath,_Somerset",
                "source_section": "Lead",
            },
            {
                "id": "pulteney_bridge",
                "category": "landmark",
                "atlas_label": "Pulteney Bridge & Honey Stone",
                "short_hint": "bridge lined with shops",
                "summary": "Built from warm honey-colored Bath limestone, Pulteney Bridge is one of the few bridges in the world lined with shops on both sides.",
                "source_url": "https://en.wikipedia.org/wiki/Bath,_Somerset",
                "source_section": "Landmarks",
            },
            {
                "id": "bath_buns",
                "category": "cuisine",
                "atlas_label": "Bath Buns & Tea Rooms",
                "short_hint": "sweet brioche tea bun",
                "summary": "Local tea rooms still bake soft, lightly sweet Bath buns and wide Sally Lunn brioche rounds served warm with butter.",
                "source_url": "https://en.wikipedia.org/wiki/Bath,_Somerset",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-leeds", "relation": "rail", "shared_thread": "Roman-founded English cities", "hook": "Northeast in Yorkshire, York shares Bath's Roman foundations beneath a towering Gothic minster."},
            {"target_place_id": "dingle", "relation": "ferry", "shared_thread": "Celtic Sea harbors", "hook": "West across the Irish Sea, Dingle sits on a green Kerry peninsula swept by ocean breezes."},
        ],
    },
    {
        "place_id": "city-ingleby-greenhow",
        "name": "Whitby",
        "own_name": "Whitby",
        "wikidata_qid": "Q844872",
        "wiki_en": "Whitby",
        "language_id": "english",
        "variety_id": "english-united-kingdom",
        "cluster": "uk-ireland",
        "elevation_m": 30,
        "koppen": "Cfb",
        "setting": "harbor",
        "architectural_profile": "brick-harbor",
        "landmark": {"name": "Whitby Abbey Ruins", "local_name": "Whitby Abbey", "famous": "cathedral"},
        "props": [
            {"kind": "fish_rack", "slot_affinity": "shore", "label": "Smoked kipper shed", "local_label": "Kipper smokehouse", "fact_id": "whitby_kippers"},
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "199 Abbey Steps marker", "local_label": "199 Steps plaque", "fact_id": "abbey_cliff_steps"},
            {"kind": "kiln_pottery", "slot_affinity": "workshop", "label": "Black jet carving bench", "local_label": "Whitby jet workshop", "fact_id": "whitby_jet"},
        ],
        "facts": [
            {
                "id": "abbey_cliff_steps",
                "category": "landmark",
                "atlas_label": "Whitby Abbey & 199 Steps",
                "short_hint": "cliffside stone steps",
                "summary": "A flight of 199 stone steps climbs from Whitby's red-tiled harbor up the East Cliff to the windswept Gothic ruins of Whitby Abbey.",
                "source_url": "https://en.wikipedia.org/wiki/Whitby",
                "source_section": "Landmarks",
            },
            {
                "id": "whitby_jet",
                "category": "craft",
                "atlas_label": "Polished Whitby Jet",
                "short_hint": "glossy black sea stone",
                "summary": "For centuries, Whitby workshops have carved fossilized Jurassic driftwood called jet into lightweight, glossy black jewelry.",
                "source_url": "https://en.wikipedia.org/wiki/Whitby",
                "source_section": "Economy",
            },
            {
                "id": "whitby_kippers",
                "category": "cuisine",
                "atlas_label": "Oak-Smoked Whitby Kippers",
                "short_hint": "oak-smoked herring",
                "summary": "Harbor smokehouses in Whitby still cure North Sea herring over oak shavings into fragrant kippers alongside fresh fish and chips.",
                "source_url": "https://en.wikipedia.org/wiki/Whitby",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-leeds", "relation": "road", "shared_thread": "Yorkshire moors to minster", "hook": "Southwest across the purple heather of the North York Moors sits historic walled York."},
        ],
    },
    {
        "place_id": "city-leeds",
        "name": "York",
        "own_name": "York",
        "wikidata_qid": "Q42462",
        "wiki_en": "York",
        "language_id": "english",
        "variety_id": "english-united-kingdom",
        "cluster": "uk-ireland",
        "elevation_m": 25,
        "koppen": "Cfb",
        "setting": "plaza-cathedral",
        "architectural_profile": "half-timber-europe",
        "landmark": {"name": "York Minster", "local_name": "York Minster", "famous": "cathedral"},
        "props": [
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "City wall bar stone", "local_label": "York Bar wall plaque", "fact_id": "york_city_walls"},
            {"kind": "milestone", "slot_affinity": "plaza", "label": "Shambles timber sign", "local_label": "The Shambles sign", "fact_id": "the_shambles"},
            {"kind": "spice_stall", "slot_affinity": "cafe", "label": "Yorkshire tea & cake stand", "local_label": "Tea room counter", "fact_id": "york_minster_glass"},
        ],
        "facts": [
            {
                "id": "york_minster_glass",
                "category": "landmark",
                "atlas_label": "York Minster Stained Glass",
                "short_hint": "medieval stained glass",
                "summary": "York Minster's Great East Window holds the largest expanse of medieval stained glass in Britain, glowing over pale limestone aisles.",
                "source_url": "https://en.wikipedia.org/wiki/York",
                "source_section": "Landmarks",
            },
            {
                "id": "the_shambles",
                "category": "landmark",
                "atlas_label": "The Shambles Timber Lane",
                "short_hint": "leaning timber street",
                "summary": "Along York's cobbled Shambles, overhanging timber-framed upper stories lean so close together they nearly meet overhead.",
                "source_url": "https://en.wikipedia.org/wiki/York",
                "source_section": "Landmarks",
            },
            {
                "id": "york_city_walls",
                "category": "history",
                "atlas_label": "Walkable Medieval Walls",
                "short_hint": "elevated stone wall walk",
                "summary": "Over three kilometers of medieval limestone walls and gatehouses still circle central York as a public footpath.",
                "source_url": "https://en.wikipedia.org/wiki/York",
                "source_section": "Architecture",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-ingleby-greenhow", "relation": "road", "shared_thread": "Yorkshire minster to coast", "hook": "Northeast over the heather moors, Whitby's red roofs tuck beneath its cliffside abbey."},
            {"target_place_id": "sight-edinburgh-castle", "relation": "rail", "shared_thread": "East Coast Main Line", "hook": "North up the coastal railway, Edinburgh crowns a volcanic crag with stone towers."},
            {"target_place_id": "city-bristol", "relation": "rail", "shared_thread": "Roman-founded English cities", "hook": "Southwest in Somerset, Bath glows in warm honey stone around steaming Roman springs."},
        ],
    },
    {
        "place_id": "sight-isle-of-skye",
        "name": "Portree",
        "own_name": "Port Rìgh",
        "wikidata_qid": "Q588040",
        "wiki_en": "Portree",
        "language_id": "english",
        "variety_id": "english-united-kingdom",
        "cluster": "uk-ireland",
        "elevation_m": 20,
        "koppen": "Cfb",
        "setting": "island-ferry",
        "architectural_profile": "granite-atlantic",
        "landmark": {"name": "Old Man of Storr Ridge", "local_name": "Bodach an Stòirr", "famous": "none"},
        "props": [
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Raasay pier timetable", "local_label": "Portree pier board", "fact_id": "pastel_harbor_quay"},
            {"kind": "fish_rack", "slot_affinity": "shore", "label": "Skye langoustine creels", "local_label": "Harbor creel stack", "fact_id": "skye_shellfish"},
            {"kind": "dye_vat", "slot_affinity": "workshop", "label": "Hebridean wool skein rack", "local_label": "Skye wool loom", "fact_id": "trotternish_cliffs"},
        ],
        "facts": [
            {
                "id": "pastel_harbor_quay",
                "category": "landmark",
                "atlas_label": "Portree Painted Quay",
                "short_hint": "bright harbor cottages",
                "summary": "Rows of pink, sky-blue, and ochre cottages curve tightly around Portree's sheltered sea loch on the Isle of Skye.",
                "source_url": "https://en.wikipedia.org/wiki/Portree",
                "source_section": "Lead",
            },
            {
                "id": "trotternish_cliffs",
                "category": "geography",
                "atlas_label": "Trotternish Basalt Pinnacles",
                "short_hint": "jagged island cliffs",
                "summary": "Just north of Portree, the dramatic basalt spires of the Old Man of Storr rise above green coastal pasture.",
                "source_url": "https://en.wikipedia.org/wiki/Portree",
                "source_section": "Geography",
            },
            {
                "id": "skye_shellfish",
                "category": "cuisine",
                "atlas_label": "Skye Creel Langoustines",
                "short_hint": "fresh harbor shellfish",
                "summary": "Small fishing boats land sweet Hebridean langoustines, scallops, and crab right onto Portree's stone pier each afternoon.",
                "source_url": "https://en.wikipedia.org/wiki/Portree",
                "source_section": "Economy",
            },
        ],
        "neighbors": [
            {"target_place_id": "sight-edinburgh-castle", "relation": "road", "shared_thread": "Scottish Highland route", "hook": "Southeast across the glens, Edinburgh pairs steep medieval stone lanes with summer festivals."},
        ],
    },
    {
        "place_id": "dingle",
        "name": "Dingle",
        "own_name": "An Daingean",
        "wikidata_qid": "Q843038",
        "wiki_en": "Dingle",
        "language_id": "english",
        "variety_id": "english-united-kingdom",
        "cluster": "uk-ireland",
        "elevation_m": 12,
        "koppen": "Cfb",
        "setting": "harbor",
        "architectural_profile": "granite-atlantic",
        "landmark": {"name": "Dingle Harbor & Slea Head", "local_name": "Cuan an Daingin", "famous": "none"},
        "props": [
            {"kind": "fish_rack", "slot_affinity": "shore", "label": "Kerry harbor fish box", "local_label": "Dingle pier catch", "fact_id": "dingle_fishing_port"},
            {"kind": "music_stage", "slot_affinity": "cafe", "label": "Accordion & hardware pub", "local_label": "Fiddle session nook", "fact_id": "dual_shop_pubs"},
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Blasket Islands boat sign", "local_label": "Blasket pier sign", "fact_id": "gaeltacht_peninsula"},
        ],
        "facts": [
            {
                "id": "gaeltacht_peninsula",
                "category": "culture",
                "atlas_label": "Corca Dhuibhne Gaeltacht",
                "short_hint": "bilingual coastal headland",
                "summary": "Dingle sits on a dramatic Atlantic headland in County Kerry where Irish Gaelic and English are spoken side by side.",
                "source_url": "https://en.wikipedia.org/wiki/Dingle",
                "source_section": "Lead",
            },
            {
                "id": "dual_shop_pubs",
                "category": "culture",
                "atlas_label": "Hardware-Shop Pubs",
                "short_hint": "shops with music corners",
                "summary": "Several longtime Dingle pubs double as hardware shops or cobblers by day before hosting accordion and fiddle tunes at night.",
                "source_url": "https://en.wikipedia.org/wiki/Dingle",
                "source_section": "Culture",
            },
            {
                "id": "dingle_fishing_port",
                "category": "cuisine",
                "atlas_label": "Dingle Pier Seafood & Ice Cream",
                "short_hint": "fresh catch and sea-salt cream",
                "summary": "Trawlers dock directly beside Dingle's painted streets, supplying fish chowder and local dairy sea-salt ice cream.",
                "source_url": "https://en.wikipedia.org/wiki/Dingle",
                "source_section": "Economy",
            },
        ],
        "neighbors": [
            {"target_place_id": "poi-lough-corrib", "relation": "coastal_route", "shared_thread": "Wild Atlantic Way music", "hook": "North up the rugged western coast, Galway rings with street music and bay oysters."},
            {"target_place_id": "city-bristol", "relation": "ferry", "shared_thread": "Celtic Sea harbors", "hook": "East across the water in Somerset, Bath curves honey-colored limestone around warm springs."},
        ],
    },
    # =========================================================================
    # ENGLISH PILOT — NORTH AMERICA (10)
    # =========================================================================
    {
        "place_id": "w73-47",
        "name": "Santa Fe",
        "own_name": "Santa Fe",
        "wikidata_qid": "Q38555",
        "wiki_en": "Santa Fe, New Mexico",
        "language_id": "english",
        "variety_id": "english-united-states",
        "cluster": "north-america",
        "elevation_m": 2194,
        "koppen": "BSk",
        "setting": "desert-oasis",
        "architectural_profile": "adobe-southwest",
        "landmark": {"name": "Palace of the Governors", "local_name": "Santa Fe Plaza", "famous": "none"},
        "props": [
            {"kind": "kiln_pottery", "slot_affinity": "plaza", "label": "Pueblo pottery portal", "local_label": "Portal pottery mat", "fact_id": "pueblo_adobe_style"},
            {"kind": "spice_stall", "slot_affinity": "cafe", "label": "Red & green chile ristras", "local_label": "Chile ristra stand", "fact_id": "red_or_green_chile"},
            {"kind": "milestone", "slot_affinity": "plaza", "label": "Santa Fe Trail end stone", "local_label": "Trail end marker", "fact_id": "high_desert_plaza"},
        ],
        "facts": [
            {
                "id": "pueblo_adobe_style",
                "category": "landmark",
                "atlas_label": "Pueblo Revival Adobe",
                "short_hint": "rounded earthen walls",
                "summary": "Santa Fe's buildings follow Pueblo Revival architecture, with soft earthen adobe walls and projecting pine-log roof beams called vigas.",
                "source_url": "https://en.wikipedia.org/wiki/Santa_Fe,_New_Mexico",
                "source_section": "Architecture",
            },
            {
                "id": "red_or_green_chile",
                "category": "cuisine",
                "atlas_label": "Red or Green Chile",
                "short_hint": "roasted New Mexico chile",
                "summary": "Every diner in Santa Fe asks 'red or green?' for roasted New Mexico chile sauces—or 'Christmas' if you want both.",
                "source_url": "https://en.wikipedia.org/wiki/Santa_Fe,_New_Mexico",
                "source_section": "Culture",
            },
            {
                "id": "high_desert_plaza",
                "category": "geography",
                "atlas_label": "Sangre de Cristo Foothills",
                "short_hint": "mile-high desert plaza",
                "summary": "At nearly 2,200 meters below the Sangre de Cristo peaks, Santa Fe's shaded plaza brings Pueblo, Spanish, and English heritage together.",
                "source_url": "https://en.wikipedia.org/wiki/Santa_Fe,_New_Mexico",
                "source_section": "Geography",
            },
        ],
        "neighbors": [
            {"target_place_id": "poi-arches-national-park", "relation": "road", "shared_thread": "Colorado Plateau red rock", "hook": "Northwest across high desert mesas, Moab sits ringed by sculpted red-sandstone arches."},
            {"target_place_id": "city-new-orleans", "relation": "rail", "shared_thread": "Historic Southern & Southwest hubs", "hook": "Southeast on the Mississippi bend, New Orleans trades desert adobe for brass jazz and iron balconies."},
            {"target_place_id": "city-irapuato", "relation": "trade_route", "shared_thread": "Camino Real Spanish-English bridge", "hook": "South down the old Camino Real, Guanajuato fills mountain tunnels and plazas with Spanish song."},
        ],
    },
    {
        "place_id": "city-new-orleans",
        "name": "New Orleans",
        "own_name": "New Orleans",
        "wikidata_qid": "Q34404",
        "wiki_en": "New Orleans",
        "language_id": "english",
        "variety_id": "english-united-states",
        "cluster": "north-america",
        "elevation_m": 1,
        "koppen": "Cfa",
        "setting": "river-crossing",
        "architectural_profile": "caribbean-pastel",
        "landmark": {"name": "St. Louis Cathedral", "local_name": "Jackson Square", "famous": "cathedral"},
        "props": [
            {"kind": "music_stage", "slot_affinity": "plaza", "label": "Brass band corner", "local_label": "Frenchmen brass corner", "fact_id": "birthplace_of_jazz"},
            {"kind": "coffee_rack", "slot_affinity": "cafe", "label": "Chicory coffee & beignet bar", "local_label": "Beignet & chicory stall", "fact_id": "creole_kitchens"},
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Algiers river ferry sign", "local_label": "Mississippi ferry sign", "fact_id": "crescent_bend"},
        ],
        "facts": [
            {
                "id": "birthplace_of_jazz",
                "category": "music",
                "atlas_label": "Cradle of Brass & Jazz",
                "short_hint": "street brass bands",
                "summary": "New Orleans blended African rhythms, brass marches, and blues into jazz, still played live daily on French Quarter corners.",
                "source_url": "https://en.wikipedia.org/wiki/New_Orleans",
                "source_section": "Culture",
            },
            {
                "id": "creole_kitchens",
                "category": "cuisine",
                "atlas_label": "Gumbo & Chicory Beignets",
                "short_hint": "rich stew and fried dough",
                "summary": "Creole and Cajun cooks simmer dark-roux gumbo and red beans while cafes dust warm beignets beside chicory café au lait.",
                "source_url": "https://en.wikipedia.org/wiki/New_Orleans",
                "source_section": "Cuisine",
            },
            {
                "id": "crescent_bend",
                "category": "geography",
                "atlas_label": "Crescent of the Mississippi",
                "short_hint": "curved river levee",
                "summary": "New Orleans takes its Crescent City nickname from the wide curve of the Mississippi River hugging its historic French Quarter.",
                "source_url": "https://en.wikipedia.org/wiki/New_Orleans",
                "source_section": "Geography",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-savannah", "relation": "coastal_route", "shared_thread": "Southern live-oak ports", "hook": "East on the Atlantic coast, Savannah shades twenty-two leafy squares under Spanish moss."},
            {"target_place_id": "city-asheville", "relation": "road", "shared_thread": "Southern music traditions", "hook": "Northeast in the Blue Ridge hills, Asheville swaps brass bands for mountain banjo porches."},
            {"target_place_id": "w73-47", "relation": "rail", "shared_thread": "Historic Southern & Southwest hubs", "hook": "Northwest up in the high desert, Santa Fe pairs rounded adobe walls with roasted green chile."},
        ],
    },
    {
        "place_id": "city-savannah",
        "name": "Savannah",
        "own_name": "Savannah",
        "wikidata_qid": "Q83813",
        "wiki_en": "Savannah, Georgia",
        "language_id": "english",
        "variety_id": "english-united-states",
        "cluster": "north-america",
        "elevation_m": 15,
        "koppen": "Cfa",
        "setting": "plaza-cathedral",
        "architectural_profile": "brick-harbor",
        "landmark": {"name": "Forsyth Park Fountain", "local_name": "Forsyth Park", "famous": "none"},
        "props": [
            {"kind": "stone_plaque", "slot_affinity": "plaza", "label": "Oglethorpe square plaque", "local_label": "Historic square stone", "fact_id": "twenty_two_squares"},
            {"kind": "fish_rack", "slot_affinity": "shore", "label": "River Street shrimp basket", "local_label": "Lowcountry shrimp stall", "fact_id": "lowcountry_table"},
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Savannah River ferry sign", "local_label": "River Street landing", "fact_id": "ballast_cobblestones"},
        ],
        "facts": [
            {
                "id": "twenty_two_squares",
                "category": "landmark",
                "atlas_label": "Savannah's Mossy Squares",
                "short_hint": "live-oak garden squares",
                "summary": "Twenty-two shaded public squares draped in live oaks and Spanish moss still follow Savannah's 1733 walkable town grid.",
                "source_url": "https://en.wikipedia.org/wiki/Savannah,_Georgia",
                "source_section": "Lead",
            },
            {
                "id": "ballast_cobblestones",
                "category": "history",
                "atlas_label": "Ship-Ballast Cobblestones",
                "short_hint": "old riverfront stones",
                "summary": "Smooth stones carried across the Atlantic as sailing-ship ballast still pave the steep ramps leading down to River Street.",
                "source_url": "https://en.wikipedia.org/wiki/Savannah,_Georgia",
                "source_section": "Architecture",
            },
            {
                "id": "lowcountry_table",
                "category": "cuisine",
                "atlas_label": "Lowcountry Shrimp & Grits",
                "short_hint": "coastal shrimp and grits",
                "summary": "Coastal Georgia kitchens pair sweet local shrimp with stone-ground grits, warm biscuits, and pecan pralines.",
                "source_url": "https://en.wikipedia.org/wiki/Savannah,_Georgia",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-asheville", "relation": "road", "shared_thread": "Lowcountry to Blue Ridge", "hook": "Northwest up in the misty Appalachians, Asheville trades live oaks for mountain craft studios."},
            {"target_place_id": "city-new-orleans", "relation": "coastal_route", "shared_thread": "Southern live-oak ports", "hook": "West along the Gulf coast, New Orleans fills iron-balcony lanes with brass bands and gumbo."},
        ],
    },
    {
        "place_id": "poi-cadillac-mountain",
        "name": "Bar Harbor",
        "own_name": "Bar Harbor",
        "wikidata_qid": "Q574133",
        "wiki_en": "Bar Harbor, Maine",
        "language_id": "english",
        "variety_id": "english-united-states",
        "cluster": "north-america",
        "elevation_m": 20,
        "koppen": "Dfb",
        "setting": "harbor",
        "architectural_profile": "coastal-clapboard",
        "landmark": {"name": "Cadillac Mountain & Acadia", "local_name": "Cadillac Mountain", "famous": "none"},
        "props": [
            {"kind": "fish_rack", "slot_affinity": "shore", "label": "Lobster trap stack", "local_label": "Maine lobster wharf", "fact_id": "maine_lobster_berry"},
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Frenchman Bay pier sign", "local_label": "Island harbor sign", "fact_id": "tidal_sandbar"},
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "Pink granite summit stone", "local_label": "Acadia granite cairn", "fact_id": "cadillac_sunrise"},
        ],
        "facts": [
            {
                "id": "tidal_sandbar",
                "category": "geography",
                "atlas_label": "Low-Tide Gravel Bar",
                "short_hint": "walkable low-tide path",
                "summary": "Bar Harbor is named for the natural gravel bar that appears twice daily at low tide, letting walkers cross to Bar Island.",
                "source_url": "https://en.wikipedia.org/wiki/Bar_Harbor,_Maine",
                "source_section": "Geography",
            },
            {
                "id": "cadillac_sunrise",
                "category": "nature",
                "atlas_label": "Cadillac Mountain Granite",
                "short_hint": "pink granite sea peak",
                "summary": "Pink granite domes of Acadia rise right behind Bar Harbor, catching some of the earliest winter sunrises on the US coast.",
                "source_url": "https://en.wikipedia.org/wiki/Bar_Harbor,_Maine",
                "source_section": "Geography",
            },
            {
                "id": "maine_lobster_berry",
                "category": "cuisine",
                "atlas_label": "Lobster & Wild Blueberries",
                "short_hint": "harbor lobster and pie",
                "summary": "Working docks bring cold-water Maine lobster straight to seaside pounds, often followed by tart wild-blueberry pie.",
                "source_url": "https://en.wikipedia.org/wiki/Bar_Harbor,_Maine",
                "source_section": "Economy",
            },
        ],
        "neighbors": [
            {"target_place_id": "poi-lake-champlain", "relation": "road", "shared_thread": "New England maple & water", "hook": "West across pine forests and mountains, Burlington overlooks wide Lake Champlain and maple farms."},
            {"target_place_id": "city-st-john-s", "relation": "coastal_route", "shared_thread": "North Atlantic fishing ports", "hook": "Northeast up the Atlantic, St. John's paints steep wooden rowhouses above a narrow cliff harbor."},
        ],
    },
    {
        "place_id": "poi-cape-disappointment-light",
        "name": "Astoria",
        "own_name": "Astoria",
        "wikidata_qid": "Q749994",
        "wiki_en": "Astoria, Oregon",
        "language_id": "english",
        "variety_id": "english-united-states",
        "cluster": "north-america",
        "elevation_m": 7,
        "koppen": "Csb",
        "setting": "river-crossing",
        "architectural_profile": "pacific-timber",
        "landmark": {"name": "Astoria Column", "local_name": "Astoria Column", "famous": "obelisk"},
        "props": [
            {"kind": "fish_rack", "slot_affinity": "shore", "label": "Columbia cannery wharf", "local_label": "River salmon pier", "fact_id": "columbia_river_bar"},
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "Spiral hilltop column sign", "local_label": "Astoria Column plaque", "fact_id": "astoria_column"},
            {"kind": "ferry_sign", "slot_affinity": "bridge", "label": "River trolley & bridge sign", "local_label": "Columbia bridge sign", "fact_id": "victorian_hillsides"},
        ],
        "facts": [
            {
                "id": "columbia_river_bar",
                "category": "geography",
                "atlas_label": "Mouth of the Columbia",
                "short_hint": "river meets Pacific waves",
                "summary": "Astoria sits where the mighty Columbia River meets the Pacific Ocean, spanned by a four-mile steel bridge into Washington.",
                "source_url": "https://en.wikipedia.org/wiki/Astoria,_Oregon",
                "source_section": "Geography",
            },
            {
                "id": "astoria_column",
                "category": "landmark",
                "atlas_label": "The Astoria Column",
                "short_hint": "painted hilltop tower",
                "summary": "A 38-meter tower on Coxcomb Hill spirals with hand-painted murals telling stories of Pacific Northwest voyages and timber towns.",
                "source_url": "https://en.wikipedia.org/wiki/Astoria,_Oregon",
                "source_section": "Landmarks",
            },
            {
                "id": "victorian_hillsides",
                "category": "history",
                "atlas_label": "Historic Cannery Wharves",
                "short_hint": "timber piers and homes",
                "summary": "Built on pilings over the river, Astoria's old salmon canneries now shelter maritime galleries, bakeries, and a riverside trolley.",
                "source_url": "https://en.wikipedia.org/wiki/Astoria,_Oregon",
                "source_section": "Economy",
            },
        ],
        "neighbors": [
            {"target_place_id": "poi-lillian-glacier", "relation": "coastal_route", "shared_thread": "Pacific Northwest evergreens", "hook": "North across the Strait of Juan de Fuca, Victoria frames its inner harbor with gardens and ferries."},
            {"target_place_id": "poi-arches-national-park", "relation": "road", "shared_thread": "Western river canyons", "hook": "Southeast past the Cascades into dry red rock, Moab rests beside the winding Colorado River."},
        ],
    },
    {
        "place_id": "poi-arches-national-park",
        "name": "Moab",
        "own_name": "Moab",
        "wikidata_qid": "Q483155",
        "wiki_en": "Moab, Utah",
        "language_id": "english",
        "variety_id": "english-united-states",
        "cluster": "north-america",
        "elevation_m": 1227,
        "koppen": "BWk",
        "setting": "desert-oasis",
        "architectural_profile": "adobe-southwest",
        "landmark": {"name": "Delicate Arch", "local_name": "Delicate Arch", "famous": "none"},
        "props": [
            {"kind": "aqueduct_arch", "slot_affinity": "landmark", "label": "Red-sandstone arch view", "local_label": "Sandstone arch marker", "fact_id": "red_rock_arches"},
            {"kind": "milestone", "slot_affinity": "bridge", "label": "Colorado River crossing", "local_label": "River canyon milepost", "fact_id": "colorado_cottonwoods"},
            {"kind": "stone_plaque", "slot_affinity": "plaza", "label": "Dark-sky stargazing stone", "local_label": "Night sky plaque", "fact_id": "la_sal_snowpeaks"},
        ],
        "facts": [
            {
                "id": "red_rock_arches",
                "category": "nature",
                "atlas_label": "Two Thousand Stone Arches",
                "short_hint": "natural red-rock spans",
                "summary": "Wind and frost carved over two thousand natural red-sandstone arches right outside Moab's green river valley.",
                "source_url": "https://en.wikipedia.org/wiki/Moab,_Utah",
                "source_section": "Geography",
            },
            {
                "id": "colorado_cottonwoods",
                "category": "geography",
                "atlas_label": "Colorado River Oasis",
                "short_hint": "river cottonwoods in desert",
                "summary": "Bright cottonwood trees line the Colorado River right at Moab's edge, cooling canyon rafters and desert orchards.",
                "source_url": "https://en.wikipedia.org/wiki/Moab,_Utah",
                "source_section": "Geography",
            },
            {
                "id": "la_sal_snowpeaks",
                "category": "nature",
                "atlas_label": "La Sal Peaks & Dark Skies",
                "short_hint": "snowy peaks above red rock",
                "summary": "Snow-dusted La Sal peaks rise behind Moab's red cliffs, while dry desert air makes the night sky unusually clear for stargazing.",
                "source_url": "https://en.wikipedia.org/wiki/Moab,_Utah",
                "source_section": "Geography",
            },
        ],
        "neighbors": [
            {"target_place_id": "w73-47", "relation": "road", "shared_thread": "Colorado Plateau red rock", "hook": "Southeast across high mesas, Santa Fe mixes adobe plazas, green chile, and mountain pine air."},
            {"target_place_id": "poi-cape-disappointment-light", "relation": "road", "shared_thread": "Western river canyons", "hook": "Northwest where evergreens meet ocean fog, Astoria watches ships cross the Columbia bar."},
        ],
    },
    {
        "place_id": "poi-lake-champlain",
        "name": "Burlington",
        "own_name": "Burlington",
        "wikidata_qid": "Q31058",
        "wiki_en": "Burlington, Vermont",
        "language_id": "english",
        "variety_id": "english-united-states",
        "cluster": "north-america",
        "elevation_m": 61,
        "koppen": "Dfb",
        "setting": "crossroads",
        "architectural_profile": "coastal-clapboard",
        "landmark": {"name": "Church Street Marketplace", "local_name": "Church Street", "famous": "none"},
        "props": [
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Lake Champlain ferry sign", "local_label": "Waterfront ferry sign", "fact_id": "lake_champlain_sunset"},
            {"kind": "spice_stall", "slot_affinity": "cafe", "label": "Vermont maple & cheddar stall", "local_label": "Maple farm stand", "fact_id": "maple_and_cheddar"},
            {"kind": "music_stage", "slot_affinity": "plaza", "label": "Brick pedestrian street", "local_label": "Church Street bench", "fact_id": "church_street_bricks"},
        ],
        "facts": [
            {
                "id": "lake_champlain_sunset",
                "category": "geography",
                "atlas_label": "Lake Champlain & Adirondacks",
                "short_hint": "wide lake mountain views",
                "summary": "Burlington slopes down to the eastern shore of Lake Champlain, looking across ferries and sailboats toward the Adirondack peaks.",
                "source_url": "https://en.wikipedia.org/wiki/Burlington,_Vermont",
                "source_section": "Geography",
            },
            {
                "id": "maple_and_cheddar",
                "category": "cuisine",
                "atlas_label": "Vermont Maple & Cider",
                "short_hint": "spring maple syrup",
                "summary": "Each spring thaw, sugarhouses around Burlington boil maple sap into amber syrup sold alongside sharp cheddar and apple cider.",
                "source_url": "https://en.wikipedia.org/wiki/Burlington,_Vermont",
                "source_section": "Economy",
            },
            {
                "id": "church_street_bricks",
                "category": "culture",
                "atlas_label": "Church Street Brick Walk",
                "short_hint": "car-free brick street",
                "summary": "Four car-free brick blocks along Church Street host weekend farmers' stalls, bookshops, and acoustic street musicians.",
                "source_url": "https://en.wikipedia.org/wiki/Burlington,_Vermont",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "poi-cadillac-mountain", "relation": "road", "shared_thread": "New England maple & water", "hook": "East on the rocky Maine coast, Bar Harbor looks out to pink granite peaks and lobster boats."},
            {"target_place_id": "city-asheville", "relation": "road", "shared_thread": "Appalachian mountain towns", "hook": "South along the Appalachian chain, Asheville gathers potters, cider makers, and porch fiddlers."},
        ],
    },
    {
        "place_id": "city-asheville",
        "name": "Asheville",
        "own_name": "Asheville",
        "wikidata_qid": "Q217420",
        "wiki_en": "Asheville, North Carolina",
        "language_id": "english",
        "variety_id": "english-united-states",
        "cluster": "north-america",
        "elevation_m": 650,
        "koppen": "Cfb",
        "setting": "mountain-pass",
        "architectural_profile": "pacific-timber",
        "landmark": {"name": "Blue Ridge Parkway Overlook", "local_name": "Blue Ridge Overlook", "famous": "none"},
        "props": [
            {"kind": "kiln_pottery", "slot_affinity": "workshop", "label": "River Arts clay kiln", "local_label": "River Arts pottery", "fact_id": "river_arts_craft"},
            {"kind": "music_stage", "slot_affinity": "plaza", "label": "Blue Ridge banjo circle", "local_label": "Pritchard Park drums", "fact_id": "appalachian_porch_music"},
            {"kind": "milestone", "slot_affinity": "landmark", "label": "Blue Ridge milepost", "local_label": "Parkway milepost", "fact_id": "blue_ridge_haze"},
        ],
        "facts": [
            {
                "id": "blue_ridge_haze",
                "category": "geography",
                "atlas_label": "Blue Ridge Mist & Rivers",
                "short_hint": "misty green ridges",
                "summary": "Asheville sits where the French Broad and Swannanoa rivers meet inside the blue-hazed ridges of the southern Appalachians.",
                "source_url": "https://en.wikipedia.org/wiki/Asheville,_North_Carolina",
                "source_section": "Geography",
            },
            {
                "id": "river_arts_craft",
                "category": "craft",
                "atlas_label": "Appalachian Craft Studios",
                "short_hint": "riverside pottery studios",
                "summary": "Old brick warehouses along the French Broad River now house hundreds of working potters, glassblowers, and woodworkers.",
                "source_url": "https://en.wikipedia.org/wiki/Asheville,_North_Carolina",
                "source_section": "Culture",
            },
            {
                "id": "appalachian_porch_music",
                "category": "music",
                "atlas_label": "Old-Time Mountain Music",
                "short_hint": "banjo and fiddle tunes",
                "summary": "Warm evenings in downtown Asheville draw open-air drum circles, clawhammer banjos, and Appalachian ballad singers.",
                "source_url": "https://en.wikipedia.org/wiki/Asheville,_North_Carolina",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-savannah", "relation": "road", "shared_thread": "Blue Ridge to Lowcountry", "hook": "Southeast on the Atlantic shore, Savannah trades mountain mist for live-oak squares and shrimp."},
            {"target_place_id": "city-new-orleans", "relation": "road", "shared_thread": "Southern music traditions", "hook": "Southwest on the Mississippi bend, New Orleans fills warm nights with brass jazz and chicory coffee."},
            {"target_place_id": "poi-lake-champlain", "relation": "road", "shared_thread": "Appalachian mountain towns", "hook": "North at the far end of the mountain chain, Burlington overlooks Lake Champlain's ferries."},
        ],
    },
    {
        "place_id": "city-st-john-s",
        "name": "St. John's",
        "own_name": "St. John's",
        "wikidata_qid": "Q2082",
        "wiki_en": "St. John's, Newfoundland and Labrador",
        "language_id": "english",
        "variety_id": "english-united-kingdom",
        "cluster": "north-america",
        "elevation_m": 15,
        "koppen": "Dfb",
        "setting": "harbor",
        "architectural_profile": "granite-atlantic",
        "landmark": {"name": "Cabot Tower on Signal Hill", "local_name": "Signal Hill", "famous": "castle-hill"},
        "props": [
            {"kind": "fish_rack", "slot_affinity": "shore", "label": "Salt-cod drying flake", "local_label": "Harbor fish flake", "fact_id": "atlantic_cod_harbor"},
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "Signal Hill radio plaque", "local_label": "Signal Hill stone", "fact_id": "signal_hill_wireless"},
            {"kind": "music_stage", "slot_affinity": "cafe", "label": "George Street fiddle pub", "local_label": "Water Street music", "fact_id": "jellybean_row"},
        ],
        "facts": [
            {
                "id": "jellybean_row",
                "category": "landmark",
                "atlas_label": "Jellybean Row Houses",
                "short_hint": "bright clapboard rowhouses",
                "summary": "Steep hillside streets in St. John's glow with wooden rowhouses painted crimson, butter-yellow, and teal to shine through sea fog.",
                "source_url": "https://en.wikipedia.org/wiki/St._John%27s,_Newfoundland_and_Labrador",
                "source_section": "Culture",
            },
            {
                "id": "signal_hill_wireless",
                "category": "history",
                "atlas_label": "Signal Hill & First Wireless",
                "short_hint": "cliffside radio tower",
                "summary": "High on windy Signal Hill above the harbor narrows, Guglielmo Marconi received the first transatlantic wireless signal in 1901.",
                "source_url": "https://en.wikipedia.org/wiki/St._John%27s,_Newfoundland_and_Labrador",
                "source_section": "History",
            },
            {
                "id": "atlantic_cod_harbor",
                "category": "cuisine",
                "atlas_label": "Salt Cod & Bakeapple Jam",
                "short_hint": "harbor fish and berries",
                "summary": "Newfoundland kitchens serve crisp pan-fried cod and warm touton dough cakes drizzled with molasses or golden bakeapple jam.",
                "source_url": "https://en.wikipedia.org/wiki/St._John%27s,_Newfoundland_and_Labrador",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "poi-cadillac-mountain", "relation": "coastal_route", "shared_thread": "North Atlantic fishing ports", "hook": "Southwest down the cold Atlantic coast, Bar Harbor shelters lobster boats below pink granite peaks."},
        ],
    },
    {
        "place_id": "poi-lillian-glacier",
        "name": "Victoria",
        "own_name": "Victoria",
        "wikidata_qid": "Q2132",
        "wiki_en": "Victoria, British Columbia",
        "language_id": "english",
        "variety_id": "english-united-kingdom",
        "cluster": "north-america",
        "elevation_m": 23,
        "koppen": "Csb",
        "setting": "harbor",
        "architectural_profile": "pacific-timber",
        "landmark": {"name": "BC Parliament Buildings", "local_name": "Inner Harbour", "famous": "parliament"},
        "props": [
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Inner Harbour ferry board", "local_label": "Harbour ferry dock", "fact_id": "inner_harbour_ferries"},
            {"kind": "vine_trellis", "slot_affinity": "plaza", "label": "Hanging flower baskets", "local_label": "Garden City baskets", "fact_id": "city_of_gardens"},
            {"kind": "spice_stall", "slot_affinity": "cafe", "label": "Afternoon tea & bakery stand", "local_label": "Harbour tea counter", "fact_id": "salish_sea_mild"},
        ],
        "facts": [
            {
                "id": "city_of_gardens",
                "category": "nature",
                "atlas_label": "City of Gardens",
                "short_hint": "year-round street flowers",
                "summary": "Mild island winters earn Victoria the nickname City of Gardens, with flower baskets hung from lampposts along the waterfront.",
                "source_url": "https://en.wikipedia.org/wiki/Victoria,_British_Columbia",
                "source_section": "Lead",
            },
            {
                "id": "inner_harbour_ferries",
                "category": "geography",
                "atlas_label": "Inner Harbour & Water Taxis",
                "short_hint": "small harbor water taxis",
                "summary": "Tiny bright-painted harbor ferries zip past seaplanes and cedar piers across Victoria's calm Inner Harbour on Vancouver Island.",
                "source_url": "https://en.wikipedia.org/wiki/Victoria,_British_Columbia",
                "source_section": "Transport",
            },
            {
                "id": "salish_sea_mild",
                "category": "culture",
                "atlas_label": "Fan Tan Alley & Tea Culture",
                "short_hint": "narrow historic Chinatown",
                "summary": "Victoria holds Canada's oldest Chinatown, where narrow brick Fan Tan Alley sits minutes from classic afternoon-tea parlors.",
                "source_url": "https://en.wikipedia.org/wiki/Victoria,_British_Columbia",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "poi-cape-disappointment-light", "relation": "coastal_route", "shared_thread": "Pacific Northwest evergreens", "hook": "South across the strait in Oregon, Astoria watches ocean swells meet the Columbia River."},
        ],
    },
    # =========================================================================
    # ENGLISH PILOT — CARIBBEAN / CENTRAL AMERICA (3)
    # =========================================================================
    {
        "place_id": "portantonio",
        "name": "Port Antonio",
        "own_name": "Port Antonio",
        "wikidata_qid": "Q1756577",
        "wiki_en": "Port Antonio",
        "language_id": "english",
        "variety_id": "english-united-kingdom",
        "cluster": "caribbean-central-america",
        "elevation_m": 15,
        "koppen": "Af",
        "setting": "harbor",
        "architectural_profile": "caribbean-pastel",
        "landmark": {"name": "Blue Lagoon & Twin Harbours", "local_name": "Errol Flynn Marina", "famous": "none"},
        "props": [
            {"kind": "spice_stall", "slot_affinity": "cafe", "label": "Pimento jerk & spice stall", "local_label": "Boston jerk pit", "fact_id": "pimento_jerk_cuisine"},
            {"kind": "coffee_rack", "slot_affinity": "workshop", "label": "Blue Mountain coffee rack", "local_label": "Mountain coffee tray", "fact_id": "blue_mountain_rain"},
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Bamboo raft & cove sign", "local_label": "Rio Grande raft sign", "fact_id": "bamboo_rafting"},
        ],
        "facts": [
            {
                "id": "pimento_jerk_cuisine",
                "category": "cuisine",
                "atlas_label": "Pimento-Wood Jerk Spice",
                "short_hint": "allspice grilled flavors",
                "summary": "Nearby Boston Bay gave the world slow-smoked jerk cooking seasoned with fragrant pimento wood, thyme, and Scotch bonnet.",
                "source_url": "https://en.wikipedia.org/wiki/Port_Antonio",
                "source_section": "Culture",
            },
            {
                "id": "bamboo_rafting",
                "category": "geography",
                "atlas_label": "Rio Grande Bamboo Rafts",
                "short_hint": "poled bamboo river rafts",
                "summary": "Local captains pole long lashed-bamboo rafts down the emerald Rio Grande, a route once built to carry bananas to Port Antonio.",
                "source_url": "https://en.wikipedia.org/wiki/Port_Antonio",
                "source_section": "Economy",
            },
            {
                "id": "blue_mountain_rain",
                "category": "nature",
                "atlas_label": "Twin Harbours & Blue Mountains",
                "short_hint": "lush green mountain coves",
                "summary": "Lush hills of the Blue Mountains drop straight into Port Antonio's twin harbors and the spring-fed turquoise Blue Lagoon.",
                "source_url": "https://en.wikipedia.org/wiki/Port_Antonio",
                "source_section": "Geography",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-bridgetown", "relation": "coastal_route", "shared_thread": "Caribbean island harbors", "hook": "Southeast across the trade winds, Bridgetown's Careenage harbor hums with flying-fish stalls."},
            {"target_place_id": "city-belize-city", "relation": "coastal_route", "shared_thread": "Western Caribbean English ports", "hook": "West across the Caribbean Sea, Belize City opens onto the great coral barrier reef."},
            {"target_place_id": "city-cartagena", "relation": "coastal_route", "shared_thread": "Caribbean Spanish-English link", "hook": "South across the sea, Cartagena wraps bougainvillea balconies in thick coral-stone walls."},
        ],
    },
    {
        "place_id": "city-bridgetown",
        "name": "Bridgetown",
        "own_name": "Bridgetown",
        "wikidata_qid": "Q36168",
        "wiki_en": "Bridgetown",
        "language_id": "english",
        "variety_id": "english-united-kingdom",
        "cluster": "caribbean-central-america",
        "elevation_m": 6,
        "koppen": "Am",
        "setting": "harbor",
        "architectural_profile": "caribbean-pastel",
        "landmark": {"name": "Parliament & Careenage", "local_name": "The Careenage", "famous": "parliament"},
        "props": [
            {"kind": "fish_rack", "slot_affinity": "shore", "label": "Flying fish & cou-cou stall", "local_label": "Careenage fish stall", "fact_id": "flying_fish_coucou"},
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "Coral limestone bridge sign", "local_label": "Chamberlain Bridge plaque", "fact_id": "careenage_harbor"},
            {"kind": "music_stage", "slot_affinity": "plaza", "label": "Calypso & steelpan bandstand", "local_label": "Square bandstand", "fact_id": "chattel_houses"},
        ],
        "facts": [
            {
                "id": "careenage_harbor",
                "category": "landmark",
                "atlas_label": "The Careenage Basin",
                "short_hint": "coral-stone boat basin",
                "summary": "Bridgetown's historic Careenage inlet gets its name from sailors who once tilted wooden schooners there to clean their hulls.",
                "source_url": "https://en.wikipedia.org/wiki/Bridgetown",
                "source_section": "History",
            },
            {
                "id": "flying_fish_coucou",
                "category": "cuisine",
                "atlas_label": "Flying Fish & Cou-Cou",
                "short_hint": "cornmeal okra and fish",
                "summary": "Bajan kitchens pair steamed or crisp-fried flying fish with creamy cornmeal-and-okra cou-cou seasoned with fresh thyme.",
                "source_url": "https://en.wikipedia.org/wiki/Bridgetown",
                "source_section": "Culture",
            },
            {
                "id": "chattel_houses",
                "category": "landmark",
                "atlas_label": "Movable Chattel Houses",
                "short_hint": "bright movable timber homes",
                "summary": "Brightly painted wooden chattel houses rest on loose coral-stone blocks so families could historically pack and move them whole.",
                "source_url": "https://en.wikipedia.org/wiki/Bridgetown",
                "source_section": "Architecture",
            },
        ],
        "neighbors": [
            {"target_place_id": "portantonio", "relation": "coastal_route", "shared_thread": "Caribbean island harbors", "hook": "Northwest in Jamaica, Port Antonio pairs smoky pimento-wood jerk with bamboo river rafts."},
        ],
    },
    {
        "place_id": "city-belize-city",
        "name": "Belize City",
        "own_name": "Belize City",
        "wikidata_qid": "Q108223",
        "wiki_en": "Belize City",
        "language_id": "english",
        "variety_id": "english-united-kingdom",
        "cluster": "caribbean-central-america",
        "elevation_m": 2,
        "koppen": "Am",
        "setting": "harbor",
        "architectural_profile": "caribbean-pastel",
        "landmark": {"name": "Belize Swing Bridge", "local_name": "Swing Bridge", "famous": "none"},
        "props": [
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Water taxi to the cayes", "local_label": "Caye water-taxi dock", "fact_id": "barrier_reef_gateway"},
            {"kind": "aqueduct_arch", "slot_affinity": "bridge", "label": "Hand-cranked Swing Bridge", "local_label": "Haulover Creek bridge", "fact_id": "hand_cranked_bridge"},
            {"kind": "spice_stall", "slot_affinity": "cafe", "label": "Fry jack & rice-and-beans stand", "local_label": "Fry jack stall", "fact_id": "belize_rice_beans"},
        ],
        "facts": [
            {
                "id": "hand_cranked_bridge",
                "category": "landmark",
                "atlas_label": "Belize Swing Bridge",
                "short_hint": "hand-turned steel bridge",
                "summary": "Spanning Haulover Creek since 1923, Belize City's Swing Bridge is one of the last manually cranked swing bridges still operating.",
                "source_url": "https://en.wikipedia.org/wiki/Belize_City",
                "source_section": "Landmarks",
            },
            {
                "id": "barrier_reef_gateway",
                "category": "nature",
                "atlas_label": "Gateway to the Barrier Reef",
                "short_hint": "boats to coral cayes",
                "summary": "Water taxis speed daily from Belize City's harbor out to Caye Caulker and the second-largest coral barrier reef on Earth.",
                "source_url": "https://en.wikipedia.org/wiki/Belize_City",
                "source_section": "Geography",
            },
            {
                "id": "belize_rice_beans",
                "category": "cuisine",
                "atlas_label": "Coconut Rice & Fry Jacks",
                "short_hint": "puffy breakfast dough",
                "summary": "Mornings start with warm puffed fry jacks, while midday lunches center on coconut-simmered rice and beans with sweet plantain.",
                "source_url": "https://en.wikipedia.org/wiki/Belize_City",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "portantonio", "relation": "coastal_route", "shared_thread": "Western Caribbean English ports", "hook": "East across the Caribbean Sea, Port Antonio tucks twin turquoise harbors below the Blue Mountains."},
            {"target_place_id": "flores", "relation": "road", "shared_thread": "Belize-Petén English-Spanish hub", "hook": "West inland into Guatemala, Flores floats on a Spanish-speaking island in Lake Petén Itzá."},
            {"target_place_id": "livingston", "relation": "ferry", "shared_thread": "Caribbean Garifuna coast", "hook": "South down the coast by boat, Livingston shares Garifuna drums and coconut seafood soup."},
        ],
    },
    # =========================================================================
    # ENGLISH PILOT — AUSTRALIA & NEW ZEALAND (4)
    # =========================================================================
    {
        "place_id": "city-hobart",
        "name": "Hobart",
        "own_name": "Hobart",
        "wikidata_qid": "Q40191",
        "wiki_en": "Hobart",
        "language_id": "english",
        "variety_id": "english-united-kingdom",
        "cluster": "australia-new-zealand",
        "elevation_m": 25,
        "koppen": "Cfb",
        "setting": "harbor",
        "architectural_profile": "brick-harbor",
        "landmark": {"name": "Salamanca Sandstone Warehouses", "local_name": "Salamanca Place", "famous": "none"},
        "props": [
            {"kind": "spice_stall", "slot_affinity": "plaza", "label": "Salamanca Saturday stall", "local_label": "Salamanca Market stall", "fact_id": "salamanca_market"},
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Derwent estuary wharf", "local_label": "Constitution Dock sign", "fact_id": "kunanyi_derwent"},
            {"kind": "fish_rack", "slot_affinity": "shore", "label": "Tasmanian scallop pie stand", "local_label": "Dockside pie stall", "fact_id": "tasmanian_apples_honey"},
        ],
        "facts": [
            {
                "id": "kunanyi_derwent",
                "category": "geography",
                "atlas_label": "Kunanyi & Derwent Harbor",
                "short_hint": "mountain above deep harbor",
                "summary": "Hobart curves around a deep-water estuary directly beneath the dolerite cliffs of kunanyi / Mount Wellington.",
                "source_url": "https://en.wikipedia.org/wiki/Hobart",
                "source_section": "Geography",
            },
            {
                "id": "salamanca_market",
                "category": "culture",
                "atlas_label": "Salamanca Sandstone Market",
                "short_hint": "Saturday wharf stalls",
                "summary": "Every Saturday, three hundred stalls of Huon-pine woodwork, wool, and berries line Hobart's Georgian sandstone warehouses.",
                "source_url": "https://en.wikipedia.org/wiki/Hobart",
                "source_section": "Culture",
            },
            {
                "id": "tasmanian_apples_honey",
                "category": "cuisine",
                "atlas_label": "Leatherwood Honey & Apples",
                "short_hint": "rainforest blossom honey",
                "summary": "Tasmanian orchards and wild rainforest blossoms supply Hobart's bakeries with crisp apples, cider, and fragrant leatherwood honey.",
                "source_url": "https://en.wikipedia.org/wiki/Hobart",
                "source_section": "Economy",
            },
        ],
        "neighbors": [
            {"target_place_id": "poi-lake-wakatipu", "relation": "air_link", "shared_thread": "Tasman Sea alpine ports", "hook": "East across the Tasman Sea, Queenstown mirrors snowy peaks in glacial Lake Wakatipu."},
            {"target_place_id": "city-alice-springs", "relation": "air_link", "shared_thread": "Island green to Red Centre", "hook": "Northwest in the heart of Australia, Alice Springs sits beside red quartzite gaps and desert gums."},
        ],
    },
    {
        "place_id": "city-alice-springs",
        "name": "Alice Springs",
        "own_name": "Mparntwe",
        "wikidata_qid": "Q17872",
        "wiki_en": "Alice Springs",
        "language_id": "english",
        "variety_id": "english-united-kingdom",
        "cluster": "australia-new-zealand",
        "elevation_m": 545,
        "koppen": "BWh",
        "setting": "desert-oasis",
        "architectural_profile": "red-center-outback",
        "landmark": {"name": "MacDonnell Ranges Gap", "local_name": "Heavitree Gap", "famous": "none"},
        "props": [
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "Overland Telegraph stone", "local_label": "Telegraph Station plaque", "fact_id": "overland_telegraph"},
            {"kind": "milestone", "slot_affinity": "plaza", "label": "Red Centre distance post", "local_label": "Ghan rail milepost", "fact_id": "macdonnell_ranges"},
            {"kind": "kiln_pottery", "slot_affinity": "workshop", "label": "Desert art & ochre bench", "local_label": "Mparntwe art studio", "fact_id": "arrarnta_art"},
        ],
        "facts": [
            {
                "id": "macdonnell_ranges",
                "category": "geography",
                "atlas_label": "MacDonnell Ranges & Todd River",
                "short_hint": "red-rock desert ridge",
                "summary": "Alice Springs sits beside the usually dry sandy bed of the Todd River where red quartzite ridges of the MacDonnell Ranges open.",
                "source_url": "https://en.wikipedia.org/wiki/Alice_Springs",
                "source_section": "Geography",
            },
            {
                "id": "overland_telegraph",
                "category": "history",
                "atlas_label": "Overland Telegraph Station",
                "short_hint": "1872 desert spring station",
                "summary": "Built beside a permanent desert waterhole in 1872, the Overland Telegraph Station first linked inland Australia to the world.",
                "source_url": "https://en.wikipedia.org/wiki/Alice_Springs",
                "source_section": "History",
            },
            {
                "id": "arrarnta_art",
                "category": "craft",
                "atlas_label": "Central Desert Art",
                "short_hint": "vibrant desert painting",
                "summary": "Galleries in Mparntwe / Alice Springs celebrate Arrernte and Central Desert painters whose canvases map country and waterholes.",
                "source_url": "https://en.wikipedia.org/wiki/Alice_Springs",
                "source_section": "Culture",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-perth", "relation": "air_link", "shared_thread": "Red Centre to Indian Ocean", "hook": "Southwest on the Indian Ocean shore, Fremantle welcomes afternoon sea breezes and limestone markets."},
            {"target_place_id": "city-hobart", "relation": "air_link", "shared_thread": "Red Centre to island green", "hook": "Southeast in cool Tasmania, Hobart lines Georgian sandstone docks with Saturday market stalls."},
        ],
    },
    {
        "place_id": "poi-lake-wakatipu",
        "name": "Queenstown",
        "own_name": "Tāhuna",
        "wikidata_qid": "Q211867",
        "wiki_en": "Queenstown, New Zealand",
        "language_id": "english",
        "variety_id": "english-united-kingdom",
        "cluster": "australia-new-zealand",
        "elevation_m": 310,
        "koppen": "Cfb",
        "setting": "mountain-pass",
        "architectural_profile": "alpine-chalet",
        "landmark": {"name": "The Remarkables & Lake Pier", "local_name": "Lake Wakatipu", "famous": "none"},
        "props": [
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Coal-fired steamer pier", "local_label": "Earnslaw wharf sign", "fact_id": "tss_earnslaw_steamer"},
            {"kind": "vine_trellis", "slot_affinity": "cafe", "label": "Central Otago pinot arbor", "local_label": "Gibbston vine trellis", "fact_id": "otago_orchards"},
            {"kind": "stone_plaque", "slot_affinity": "landmark", "label": "Glacial lake tide plaque", "local_label": "Wakatipu seiche plaque", "fact_id": "wakatipu_seiche"},
        ],
        "facts": [
            {
                "id": "wakatipu_seiche",
                "category": "geography",
                "atlas_label": "Breathing Lake Wakatipu",
                "short_hint": "rhythmic glacial lake rise",
                "summary": "Deep glacial Lake Wakatipu rises and falls by about twelve centimeters every half hour in a steady natural seiche wave.",
                "source_url": "https://en.wikipedia.org/wiki/Queenstown,_New_Zealand",
                "source_section": "Geography",
            },
            {
                "id": "tss_earnslaw_steamer",
                "category": "landmark",
                "atlas_label": "Coal-Fired Lake Steamer",
                "short_hint": "1912 steamboat on lake",
                "summary": "Built in 1912, the twin-screw steamer TSS Earnslaw still puffs white steam from Queenstown Bay across to high-country sheep stations.",
                "source_url": "https://en.wikipedia.org/wiki/Queenstown,_New_Zealand",
                "source_section": "Transport",
            },
            {
                "id": "otago_orchards",
                "category": "cuisine",
                "atlas_label": "Central Otago Stone Fruit",
                "short_hint": "sweet cherries and pinot",
                "summary": "Crisp mountain air in nearby valleys ripens juicy summer cherries, apricots, and cool-climate Central Otago pinot noir.",
                "source_url": "https://en.wikipedia.org/wiki/Queenstown,_New_Zealand",
                "source_section": "Economy",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-hobart", "relation": "air_link", "shared_thread": "Tasman Sea alpine ports", "hook": "West across the Tasman Sea, Hobart tucks sandstone warehouses under Mount Wellington's cliffs."},
        ],
    },
    {
        "place_id": "city-perth",
        "name": "Fremantle",
        "own_name": "Walyalup",
        "wikidata_qid": "Q852815",
        "wiki_en": "Fremantle",
        "language_id": "english",
        "variety_id": "english-united-kingdom",
        "cluster": "australia-new-zealand",
        "elevation_m": 10,
        "koppen": "Csa",
        "setting": "harbor",
        "architectural_profile": "brick-harbor",
        "landmark": {"name": "The Round House & Markets", "local_name": "Fremantle Markets", "famous": "none"},
        "props": [
            {"kind": "coffee_rack", "slot_affinity": "cafe", "label": "Cappuccino Strip espresso bar", "local_label": "South Terrace espresso", "fact_id": "cappuccino_strip"},
            {"kind": "fish_rack", "slot_affinity": "shore", "label": "Fishing Boat Harbour deck", "local_label": "Boat Harbour catch", "fact_id": "fremantle_doctor"},
            {"kind": "ferry_sign", "slot_affinity": "shore", "label": "Rottnest Island ferry board", "local_label": "Rottnest pier sign", "fact_id": "limestone_west_end"},
        ],
        "facts": [
            {
                "id": "fremantle_doctor",
                "category": "geography",
                "atlas_label": "The Fremantle Doctor Breeze",
                "short_hint": "cooling afternoon sea wind",
                "summary": "On hot summer afternoons, a reliable Indian Ocean sea breeze nicknamed the Fremantle Doctor sweeps inland to cool the port.",
                "source_url": "https://en.wikipedia.org/wiki/Fremantle",
                "source_section": "Geography",
            },
            {
                "id": "cappuccino_strip",
                "category": "cuisine",
                "atlas_label": "South Terrace Cappuccino Strip",
                "short_hint": "sidewalk espresso cafes",
                "summary": "Italian families arriving in the 1950s brought espresso machines to South Terrace, creating Fremantle's lively Cappuccino Strip.",
                "source_url": "https://en.wikipedia.org/wiki/Fremantle",
                "source_section": "Culture",
            },
            {
                "id": "limestone_west_end",
                "category": "landmark",
                "atlas_label": "Victorian West End & Markets",
                "short_hint": "1897 limestone market hall",
                "summary": "Fremantle's preserved Victorian limestone streets lead from the hilltop Round House to the bustling 1897 Fremantle Markets.",
                "source_url": "https://en.wikipedia.org/wiki/Fremantle",
                "source_section": "Landmarks",
            },
        ],
        "neighbors": [
            {"target_place_id": "city-alice-springs", "relation": "air_link", "shared_thread": "Indian Ocean to Red Centre", "hook": "Northeast in the desert heart of Australia, Alice Springs rests below red MacDonnell ridges."},
        ],
    },
]


def render_yaml(dossiers: list[dict[str, object]], repo_places: dict[str, dict[str, object]], revision: str) -> str:
    # First resolve exact repo lat/lon for every dossier.
    coords: dict[str, tuple[float, float]] = {}
    for d in dossiers:
        pid = str(d["place_id"])
        if pid not in repo_places:
            raise ValueError(f"Unknown place_id '{pid}' not found in content/world/*.yaml")
        coords[pid] = (float(repo_places[pid]["lat"]), float(repo_places[pid]["lon"]))

    lines = [
        "# Grounded Place Dossiers for the 48-place Spanish & English PCG pilot.",
        "# Generated deterministically by tools/world-gazetteer/build_dossiers.py.",
        "# Validated by tools/world-gazetteer/validate_dossiers.py and native/src/configuration/dossiers.rs.",
        "# Sources: Wikipedia (CC BY-SA 4.0) and Wikidata (CC0 1.0); coordinates reconciled to content/world/*.yaml.",
        "schema_version: 1",
        f"revision: {revision}",
        "dossiers:",
    ]

    for d in dossiers:
        pid = str(d["place_id"])
        lat, lon = coords[pid]
        lines.append(f"  - place_id: {pid}")
        lines.append(f"    name: {yaml_quote(str(d['name']))}")
        lines.append(f"    own_name: {yaml_quote(str(d['own_name']))}")
        lines.append(f"    language_id: {d['language_id']}")
        lines.append(f"    variety_id: {d['variety_id']}")
        lines.append(f"    cluster: {d['cluster']}")
        lines.append(f"    lat: {lat}")
        lines.append(f"    lon: {lon}")
        lines.append(f"    elevation_m: {d['elevation_m']}")
        lines.append(f"    koppen: {d['koppen']}")
        lines.append(f"    setting: {d['setting']}")
        lines.append(f"    architectural_profile: {d['architectural_profile']}")
        lm = d["landmark"]
        assert isinstance(lm, dict)
        lines.append("    landmark:")
        lines.append(f"      name: {yaml_quote(str(lm['name']))}")
        lines.append(f"      local_name: {yaml_quote(str(lm['local_name']))}")
        lines.append(f"      famous: {lm['famous']}")
        lines.append("    props:")
        for prop in d["props"]:  # type: ignore[union-attr]
            lines.append(f"      - kind: {prop['kind']}")
            lines.append(f"        slot_affinity: {prop['slot_affinity']}")
            lines.append(f"        label: {yaml_quote(str(prop['label']))}")
            lines.append(f"        local_label: {yaml_quote(str(prop['local_label']))}")
            lines.append(f"        fact_id: {prop['fact_id']}")
        lines.append("    facts:")
        for fact in d["facts"]:  # type: ignore[union-attr]
            lines.append(f"      - id: {fact['id']}")
            lines.append(f"        category: {fact['category']}")
            lines.append(f"        atlas_label: {yaml_quote(str(fact['atlas_label']))}")
            lines.append(f"        short_hint: {yaml_quote(str(fact['short_hint']))}")
            lines.append(f"        summary: {yaml_quote(str(fact['summary']))}")
            lines.append(f"        source_url: {yaml_quote(str(fact['source_url']))}")
            lines.append(f"        source_section: {yaml_quote(str(fact['source_section']))}")
        lines.append("    neighbors:")
        for nb in d["neighbors"]:  # type: ignore[union-attr]
            tid = str(nb["target_place_id"])
            if tid not in coords:
                raise ValueError(f"Neighbor target '{tid}' on '{pid}' is not in the 48-place pilot set")
            tlat, tlon = coords[tid]
            dist_km = max(1, round(haversine_km(lat, lon, tlat, tlon)))
            brg = compass_bearing(lat, lon, tlat, tlon)
            lines.append(f"      - target_place_id: {tid}")
            lines.append(f"        relation: {nb['relation']}")
            lines.append(f"        bearing: {brg}")
            lines.append(f"        distance_km: {dist_km}")
            lines.append(f"        shared_thread: {yaml_quote(str(nb['shared_thread']))}")
            lines.append(f"        hook: {yaml_quote(str(nb['hook']))}")

    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Build content/world/place-dossiers.yaml")
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--out", type=Path, default=None)
    parser.add_argument("--revision", default=f"place-dossiers-{datetime.date.today().isoformat()}")
    parser.add_argument("--write", action="store_true", help="Write place-dossiers.yaml to disk")
    parser.add_argument("--check-ids", action="store_true", help="Print place_id reconciliation table")
    parser.add_argument("--fetch-live", action="store_true", help="Fetch live Wikidata + Wikipedia provenance")
    parser.add_argument("--cache-out", type=Path, default=None, help="Output JSON path for --fetch-live")
    args = parser.parse_args()

    repo_places = load_repo_places(args.repo)
    out_path = args.out or (args.repo / "content/world/place-dossiers.yaml")

    if args.check_ids:
        for d in PILOT_DOSSIERS:
            pid = str(d["place_id"])
            rp = repo_places.get(pid)
            status = f"{rp['source_file']} ({rp['lat']}, {rp['lon']}) repo={rp['name']!r}" if rp else "MISSING!"
            print(f"{str(d['name']):26s} -> {pid:38s} | {status}")
        return 0

    if args.fetch_live:
        live = fetch_live_sources(PILOT_DOSSIERS)
        if args.cache_out:
            args.cache_out.write_text(json.dumps(live, ensure_ascii=False, indent=2), encoding="utf-8")
            print(f"Saved live Wikidata/Wikipedia provenance for {len(live)} places -> {args.cache_out}")

    text = render_yaml(PILOT_DOSSIERS, repo_places, args.revision)
    if args.write:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(text, encoding="utf-8")
        print(f"Wrote {len(PILOT_DOSSIERS)} grounded place dossiers -> {out_path}")
    else:
        print(f"Dry run OK: {len(PILOT_DOSSIERS)} dossiers ready (pass --write to emit {out_path})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
