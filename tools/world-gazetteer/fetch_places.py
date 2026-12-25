#!/usr/bin/env python3
"""Mechanical GeoNames + Wikidata + Wikipedia candidate fetcher for SkellySpeak overland spots.

Matches nameless dots in `content/world/places-by-chance.yaml` to:
  - Real nearby towns/cities (via GeoNames `cities5000`, CC-BY 4.0) for village dots (`icon: null`).
  - Real notable landmarks, national parks, monuments, volcanoes, caves, castles, and natural
    wonders (via bulk Wikidata bounding-box queries, CC0 1.0) for wilderness sight dots (`icon != null`)
    and remote village dots.
  - Real English Wikipedia summaries (CC BY-SA 4.0) fetched in 20-title batches with coordinate
    verification so homonyms (e.g., wrong Springfield or Valencia) are mechanically rejected.

Usage:
  python tools/world-gazetteer/fetch_places.py --pilot --out pilot-raw.json
  python tools/world-gazetteer/fetch_places.py --regions open --out open-raw.json
"""
from __future__ import annotations

import argparse
import concurrent.futures
import json
import math
import re
import sys
import time
import urllib.parse
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path

USER_AGENT = "SkellySpeak-Gazetteer/1.0 (https://github.com/freemocap/skellyspeak; offline-build-tool)"
GEONAMES_CITIES_URL = "https://download.geonames.org/export/dump/cities5000.zip"
GEONAMES_ADMIN1_URL = "https://download.geonames.org/export/dump/admin1CodesASCII.txt"
GEONAMES_COUNTRIES_URL = "https://download.geonames.org/export/dump/countryInfo.txt"
WIKI_API = "https://en.wikipedia.org/w/api.php"
WIKIDATA_SPARQL = "https://query.wikidata.org/sparql"

EARTH_KM = 6371.0
RAD = math.pi / 180.0

# Fast class-indexed Wikidata POI queries (no slow spatial box scan and no label service;
# the English Wikipedia article title IS the label, so each global class query finishes in ~1-4s!).
POI_CLASS_QUERIES = [
    ("national-parks", "wd:Q46169", 3),
    ("national-monuments", "wd:Q893775", 2),
    ("unesco-whs", "wd:Q9259", 5),
    ("volcanoes", "wd:Q8072", 4),
    ("caves", "wd:Q35509", 4),
    ("lighthouses", "wd:Q39715", 4),
    ("waterfalls", "wd:Q34038", 4),
    ("canyons", "wd:Q150784", 3),
    ("hot-springs", "wd:Q177380", 3),
    ("natural-arches", "wd:Q580200", 2),
    ("archaeological-sites", "wd:Q839954", 6),
    ("ruins", "wd:Q109607", 5),
    ("castles", "wd:Q23413", 10),
    ("monasteries", "wd:Q44613", 8),
    ("glaciers", "wd:Q35666", 4),
    ("crater-lakes", "wd:Q204324", 2),
    ("mountains", "wd:Q8502", 12),
    ("lakes", "wd:Q23397", 12),
    ("nature-reserves", "wd:Q179049", 5),
    ("state-parks", "wd:Q624232", 3),
]


def km(a: tuple[float, float], b: tuple[float, float]) -> float:
    dlat = (a[0] - b[0]) * RAD * 0.5
    dlon = (a[1] - b[1]) * RAD * 0.5
    s = math.sin(dlat) ** 2 + math.cos(a[0] * RAD) * math.cos(b[0] * RAD) * math.sin(dlon) ** 2
    return 2.0 * EARTH_KM * math.asin(min(1.0, math.sqrt(s)))


def fetch_bytes(url: str, accept: str | None = None, timeout: int = 35, retries: int = 3) -> bytes:
    headers = {"User-Agent": USER_AGENT}
    if accept:
        headers["Accept"] = accept
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception:
            if attempt + 1 >= retries:
                raise
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError("unreachable")


def ensure_cached(cache_dir: Path, filename: str, url: str) -> Path:
    cache_dir.mkdir(parents=True, exist_ok=True)
    target = cache_dir / filename
    if not target.exists():
        print(f"Downloading {url} -> {target}", file=sys.stderr)
        target.write_bytes(fetch_bytes(url, timeout=60))
    return target


def load_written_places(repo_root: Path) -> list[dict]:
    txt = (repo_root / "content/world/places.yaml").read_text(encoding="utf-8")
    out = []
    for m in re.finditer(
        r"  - id: (\S+)\n    name: (.+?)\n    kind: (\S+)\n    lat: ([-\d.]+)\n    lon: ([-\d.]+)",
        txt,
    ):
        out.append(
            {
                "id": m.group(1),
                "name": m.group(2).strip().strip("'\""),
                "kind": m.group(3),
                "lat": float(m.group(4)),
                "lon": float(m.group(5)),
            }
        )
    return out


def load_chance_places(repo_root: Path) -> list[dict]:
    txt = (repo_root / "content/world/places-by-chance.yaml").read_text(encoding="utf-8")
    out = []
    for m in re.finditer(
        r"  - \{ id: (\S+), lat: ([-\d.]+), lon: ([-\d.]+), land: (\S+), icon: (\S+) \}",
        txt,
    ):
        icon = None if m.group(5) == "null" else m.group(5)
        out.append(
            {
                "id": m.group(1),
                "lat": float(m.group(2)),
                "lon": float(m.group(3)),
                "land": m.group(4),
                "icon": icon,
            }
        )
    return out


def load_geonames(cache_dir: Path):
    cities_zip = ensure_cached(cache_dir, "cities5000.zip", GEONAMES_CITIES_URL)
    admin1_file = ensure_cached(cache_dir, "admin1CodesASCII.txt", GEONAMES_ADMIN1_URL)
    countries_file = ensure_cached(cache_dir, "countryInfo.txt", GEONAMES_COUNTRIES_URL)

    countries: dict[str, str] = {}
    for line in countries_file.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        parts = line.split("\t")
        if len(parts) >= 5:
            countries[parts[0]] = parts[4]

    admin1: dict[str, str] = {}
    for line in admin1_file.read_text(encoding="utf-8").splitlines():
        parts = line.split("\t")
        if len(parts) >= 2:
            admin1[parts[0]] = parts[1]

    buckets: dict[tuple[int, int], list[dict]] = defaultdict(list)
    with zipfile.ZipFile(cities_zip) as zf:
        raw = zf.read("cities5000.txt").decode("utf-8")
    for line in raw.splitlines():
        p = line.split("\t")
        if len(p) < 15:
            continue
        lat = float(p[4])
        lon = float(p[5])
        pop = int(p[14]) if p[14].isdigit() else 0
        cc = p[8]
        adm = admin1.get(f"{cc}.{p[10]}", "")
        entry = {
            "geoname_id": p[0],
            "name": p[1],
            "ascii": p[2],
            "lat": lat,
            "lon": lon,
            "country_code": cc,
            "country": countries.get(cc, cc),
            "admin1": adm,
            "population": pop,
        }
        buckets[(int(math.floor(lat)), int(math.floor(lon)))].append(entry)
    return buckets


def load_bulk_pois(cache_dir: Path) -> dict[tuple[int, int], list[dict]]:
    """Harvests iconic global POIs via fast class-indexed Wikidata queries (cached per class)."""
    cache_dir.mkdir(parents=True, exist_ok=True)
    all_pois: dict[str, dict] = {}
    for tag, qid, min_links in POI_CLASS_QUERIES:
        cls_file = cache_dir / f"poi-cls-{tag}.json"
        if cls_file.exists():
            rows = json.loads(cls_file.read_text(encoding="utf-8"))
        else:
            t_cls = time.time()
            query = f"""
            SELECT ?coord ?article ?sitelinks WHERE {{
              ?item wdt:P31 {qid} ;
                    wdt:P625 ?coord ;
                    wikibase:sitelinks ?sitelinks .
              FILTER(?sitelinks >= {min_links})
              ?article schema:about ?item ;
                       schema:isPartOf <https://en.wikipedia.org/> .
            }}
            """
            url = f"{WIKIDATA_SPARQL}?{urllib.parse.urlencode({'query': query})}"
            try:
                raw = fetch_bytes(url, accept="application/sparql-results+json", timeout=45, retries=2)
                bindings = json.loads(raw.decode("utf-8")).get("results", {}).get("bindings", [])
            except Exception as exc:
                print(f"  [wikidata cls warn] {tag}: {exc}", file=sys.stderr)
                bindings = []
            rows = []
            seen_cls: set[str] = set()
            for row in bindings:
                article_url = row["article"]["value"]
                title = urllib.parse.unquote(article_url.rsplit("/wiki/", 1)[-1]).replace("_", " ")
                if title in seen_cls:
                    continue
                seen_cls.add(title)
                m = re.match(r"Point\(([-\d.]+) ([-\d.]+)\)", row["coord"]["value"])
                if not m:
                    continue
                plon, plat = float(m.group(1)), float(m.group(2))
                rows.append(
                    {
                        "name": re.sub(r"\s*\([^)]*\)$", "", title).strip(),
                        "title": title,
                        "url": article_url,
                        "lat": plat,
                        "lon": plon,
                        "sitelinks": int(row.get("sitelinks", {}).get("value", "0")),
                        "poi_class": tag,
                    }
                )
            if rows:
                cls_file.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
            print(f"  {tag}: {len(rows)} POIs in {time.time() - t_cls:.1f}s", file=sys.stderr)
            time.sleep(0.4)
        for p in rows:
            prev = all_pois.get(p["title"])
            if prev is None or p["sitelinks"] > prev["sitelinks"]:
                all_pois[p["title"]] = p

    buckets: dict[tuple[int, int], list[dict]] = defaultdict(list)
    for p in all_pois.values():
        buckets[(int(math.floor(p["lat"])), int(math.floor(p["lon"])))].append(p)
    print(f"Loaded {len(all_pois)} unique cached global Wikidata POIs", file=sys.stderr)
    return buckets


def nearest_in_buckets(
    buckets: dict[tuple[int, int], list[dict]],
    lat: float,
    lon: float,
    max_km: float,
) -> list[tuple[float, dict]]:
    clat = int(math.floor(lat))
    clon = int(math.floor(lon))
    dlat = max(1, int(math.ceil(max_km / 111.0)))
    dlon = max(1, int(math.ceil(max_km / max(15.0, 111.0 * math.cos(lat * RAD)))))
    hits: list[tuple[float, dict]] = []
    for a in range(clat - dlat, clat + dlat + 1):
        for o in range(clon - dlon, clon + dlon + 1):
            wrapped_o = ((o + 180) % 360) - 180
            for entry in buckets.get((a, wrapped_o), ()):
                d = km((lat, lon), (entry["lat"], entry["lon"]))
                if d <= max_km:
                    hits.append((d, entry))
    return hits


def pick_town(
    buckets: dict[tuple[int, int], list[dict]],
    spot: dict,
    used_names: set[str],
    max_km: float = 65.0,
) -> tuple[dict, float] | None:
    hits = nearest_in_buckets(buckets, spot["lat"], spot["lon"], max_km=max_km)
    scored = []
    for dist, city in hits:
        if city["name"].lower() in used_names:
            continue
        pop_score = math.log10(max(city["population"], 1000)) * 16.0
        score = pop_score - dist * 0.9
        scored.append((score, dist, city))
    if not scored:
        return None
    scored.sort(key=lambda item: item[0], reverse=True)
    _, dist, best = scored[0]
    return best, dist


def pick_poi(
    poi_buckets: dict[tuple[int, int], list[dict]],
    spot: dict,
    used_names: set[str],
    max_km: float = 65.0,
) -> tuple[dict, float] | None:
    hits = nearest_in_buckets(poi_buckets, spot["lat"], spot["lon"], max_km=max_km)
    scored = []
    for dist, poi in hits:
        clean = re.sub(r"\s*\([^)]*\)$", "", poi["name"]).strip()
        if clean.lower() in used_names:
            continue
        # Favor iconic landmarks (higher sitelinks) close to the dot.
        score = math.log2(max(poi["sitelinks"], 1)) * 18.0 - dist * 0.65
        scored.append((score, dist, poi, clean))
    if not scored:
        return None
    scored.sort(key=lambda item: item[0], reverse=True)
    _, dist, best, _ = scored[0]
    return best, dist


def wiki_query(params: dict[str, str]) -> dict:
    params = {"format": "json", "formatversion": "2", **params}
    url = f"{WIKI_API}?{urllib.parse.urlencode(params)}"
    return json.loads(fetch_bytes(url, timeout=25).decode("utf-8"))


def is_state_or_admin_article(extract: str) -> bool:
    head = extract[:260].lower()
    return any(
        phrase in head
        for phrase in (
            "is one of the 31 states",
            "is one of the 32 federal entities",
            "is a state in ",
            "is a state of ",
            "is a province of ",
            "is an autonomous community of ",
            "may refer to:",
        )
    )


def batch_fetch_wiki_titles(
    titles: list[str],
    intro_only: bool = True,
    exchars: int = 900,
) -> dict[str, dict]:
    """Fetches Wikipedia pages in polite 20-title batches (max_workers=2 with pacing to avoid 429)."""
    unique = list(dict.fromkeys(t for t in titles if t))
    batches = [unique[i : i + 20] for i in range(0, len(unique), 20)]

    def fetch_batch(batch: list[str]) -> dict[str, dict]:
        params = {
            "action": "query",
            "redirects": "1",
            "titles": "|".join(batch),
            "prop": "extracts|coordinates|info",
            "explaintext": "1",
            "exchars": str(exchars),
            "inprop": "url",
        }
        if intro_only:
            params["exintro"] = "1"
        time.sleep(0.3)
        try:
            data = wiki_query(params)
        except Exception as exc:
            print(f"  [wiki batch warn] ({len(batch)} titles): {exc}", file=sys.stderr)
            return {}
        q = data.get("query", {})
        norm = {n["from"]: n["to"] for n in q.get("normalized", [])}
        redir = {r["from"]: r["to"] for r in q.get("redirects", [])}
        pages = {p["title"]: p for p in q.get("pages", []) if not p.get("missing") and p.get("extract")}

        resolved: dict[str, dict] = {}
        for orig in batch:
            t = norm.get(orig, orig)
            t = redir.get(t, t)
            if t in pages:
                resolved[orig] = pages[t]
        return resolved

    out: dict[str, dict] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
        for chunk in ex.map(fetch_batch, batches):
            out.update(chunk)
    return out


def candidate_titles_for_town(city: dict) -> list[str]:
    out = []
    if city["admin1"] and city["admin1"].lower() == city["name"].lower():
        out.append(f"{city['name']} City")
    if city["admin1"]:
        out.append(f"{city['name']}, {city['admin1']}")
    if city["country"]:
        out.append(f"{city['name']}, {city['country']}")
    out.append(city["name"])
    return out


def page_matches_city(page: dict, city: dict) -> bool:
    extract = (page.get("extract") or "").strip()
    if not extract or is_state_or_admin_article(extract):
        return False
    coords = page.get("coordinates") or []
    if coords:
        return km((city["lat"], city["lon"]), (coords[0]["lat"], coords[0]["lon"])) <= 85.0
    lower = extract.lower()
    return city["country"].lower() in lower or (bool(city["admin1"]) and city["admin1"].lower() in lower)


def in_open_regions(lat: float, lon: float) -> str | None:
    if 14.0 <= lat <= 60.0 and -130.0 <= lon <= -52.0:
        return "north-america"
    if -56.0 <= lat < 14.0 and -95.0 <= lon <= -34.0:
        return "latin-america"
    if 35.5 <= lat <= 59.0 and -10.5 <= lon <= 8.5:
        return "western-europe"
    if 12.0 <= lat <= 37.5 and -17.0 <= lon <= 60.0:
        return "mena"
    return None


def select_pilot(chance: list[dict]) -> list[dict]:
    by_id = {c["id"]: c for c in chance}
    picked: list[dict] = []
    seen: set[str] = set()

    def add(item: dict):
        if item["id"] not in seen:
            seen.add(item["id"])
            picked.append(item)

    for pid in ["w58-63", "w58-64", "w58-65"]:
        if pid in by_id:
            add(by_id[pid])

    boxes = [
        ("us-southwest", 33.0, 41.0, -116.0, -104.0, 2, 2),
        ("us-pacific-nw", 43.0, 50.0, -125.0, -115.0, 1, 1),
        ("us-northeast-quebec", 41.5, 48.5, -78.0, -68.0, 2, 1),
        ("mexico-central", 16.0, 22.0, -102.0, -92.0, 2, 2),
        ("spain", 36.5, 43.0, -7.0, 1.0, 2, 1),
        ("france", 43.0, 49.0, -2.0, 6.5, 2, 2),
        ("uk", 50.5, 56.5, -5.0, 1.0, 2, 1),
        ("mena-morocco", 30.0, 35.5, -9.5, -2.0, 2, 1),
        ("mena-levant-egypt", 26.0, 34.5, 30.0, 37.0, 2, 1),
    ]
    for _tag, la0, la1, lo0, lo1, n_towns, n_sights in boxes:
        in_box = [c for c in chance if la0 <= c["lat"] <= la1 and lo0 <= c["lon"] <= lo1 and c["id"] not in seen]
        towns = [c for c in in_box if c["icon"] is None]
        sights = [c for c in in_box if c["icon"] is not None]
        for pool, count in [(towns, n_towns), (sights, n_sights)]:
            if not pool or count <= 0:
                continue
            step = max(1, len(pool) // count)
            added = 0
            for idx in range(0, len(pool), step):
                if added >= count:
                    break
                add(pool[idx])
                added += 1
    return picked


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--cache-dir", type=Path, default=Path(".cache/world-gazetteer"))
    parser.add_argument("--pilot", action="store_true")
    parser.add_argument("--regions", choices=["open", "all"], default=None)
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()

    t0 = time.time()
    written = load_written_places(args.repo)
    chance = load_chance_places(args.repo)
    used_names: set[str] = {p["name"].lower() for p in written}

    if args.pilot:
        targets = select_pilot(chance)
    elif args.regions == "open":
        targets = [c for c in chance if in_open_regions(c["lat"], c["lon"]) is not None]
    elif args.regions == "all":
        targets = list(chance)
    else:
        parser.error("Specify --pilot or --regions {open,all}")

    if args.limit > 0:
        targets = targets[: args.limit]

    print(
        f"Selected {len(targets)} target spots ({sum(1 for t in targets if t['icon'] is None)} towns, "
        f"{sum(1 for t in targets if t['icon'] is not None)} sights)",
        file=sys.stderr,
    )
    city_buckets = load_geonames(args.cache_dir)
    poi_buckets = load_bulk_pois(args.cache_dir)

    # Phase 1: Match every dot locally in memory against GeoNames (towns) and cached Wikidata POIs (sights).
    matched: list[dict] = []
    poi_titles: list[str] = []
    town_primary_titles: list[str] = []

    for spot in targets:
        if spot["icon"] is None:
            town_hit = pick_town(city_buckets, spot, used_names, max_km=65.0)
            if town_hit:
                city, dist = town_hit
                used_names.add(city["name"].lower())
                cands = candidate_titles_for_town(city)
                town_primary_titles.extend(cands[:2])
                matched.append({"spot": spot, "mode": "town", "city": city, "dist": dist, "cands": cands})
                continue
            # Remote village dot with no cities5000 town within 65 km -> try real POI.
            poi_hit = pick_poi(poi_buckets, spot, used_names, max_km=75.0)
            if poi_hit:
                poi, dist = poi_hit
                clean = re.sub(r"\s*\([^)]*\)$", "", poi["name"]).strip()
                used_names.add(clean.lower())
                poi_titles.append(poi["title"])
                matched.append({"spot": spot, "mode": "poi", "poi": poi, "dist": dist})
                continue
            matched.append({"spot": spot, "mode": "unmatched"})
        else:
            poi_hit = pick_poi(poi_buckets, spot, used_names, max_km=65.0)
            if poi_hit:
                poi, dist = poi_hit
                clean = re.sub(r"\s*\([^)]*\)$", "", poi["name"]).strip()
                used_names.add(clean.lower())
                poi_titles.append(poi["title"])
                matched.append({"spot": spot, "mode": "poi", "poi": poi, "dist": dist})
                continue
            # Fallback sight -> nearest town within 75 km.
            town_hit = pick_town(city_buckets, spot, used_names, max_km=75.0)
            if town_hit:
                city, dist = town_hit
                used_names.add(city["name"].lower())
                cands = candidate_titles_for_town(city)
                town_primary_titles.extend(cands[:2])
                matched.append({"spot": spot, "mode": "town-fallback", "city": city, "dist": dist, "cands": cands})
                continue
            matched.append({"spot": spot, "mode": "unmatched"})

    # Phase 2: Bulk 20-title batch Wikipedia intro fetch!
    print(f"Batch-fetching Wikipedia intros ({len(poi_titles)} POIs + {len(town_primary_titles)} town candidates)...", file=sys.stderr)
    wiki_map = batch_fetch_wiki_titles(poi_titles + town_primary_titles, intro_only=True, exchars=900)

    # Phase 3: Retry remaining candidate titles for towns that missed pass 1.
    retry_titles: list[str] = []
    for item in matched:
        if item["mode"] in ("town", "town-fallback"):
            city = item["city"]
            hit = next((wiki_map[t] for t in item["cands"][:2] if t in wiki_map and page_matches_city(wiki_map[t], city)), None)
            if hit is None:
                retry_titles.extend(item["cands"][2:])
    if retry_titles:
        print(f"Batch-fetching {len(retry_titles)} secondary town title candidates...", file=sys.stderr)
        wiki_map.update(batch_fetch_wiki_titles(retry_titles, intro_only=True, exchars=900))

    # Phase 4: Enrich short stubs (< 280 chars) in batch using full-article lead excerpt.
    short_titles: list[str] = []
    records: list[dict] = []
    for item in matched:
        spot = item["spot"]
        kind = "sight" if spot["icon"] is not None else "village"
        if item["mode"] == "poi":
            poi = item["poi"]
            page = wiki_map.get(poi["title"])
            extract = (page.get("extract") or "").strip() if page else ""
            if page and 0 < len(extract) < 280:
                short_titles.append(page["title"])
            records.append(
                {
                    "id": spot["id"],
                    "kind": kind,
                    "icon": spot["icon"],
                    "land": spot["land"],
                    "dot_lat": spot["lat"],
                    "dot_lon": spot["lon"],
                    "matched_name": re.sub(r"\s*\([^)]*\)$", "", poi["name"]).strip(),
                    "country": "",
                    "admin1": "",
                    "population": 0,
                    "matched_lat": poi["lat"],
                    "matched_lon": poi["lon"],
                    "distance_km": round(item["dist"], 1),
                    "source": "wikidata+wikipedia" if extract else "wikidata",
                    "wikipedia_title": page["title"] if page else poi["title"],
                    "wikipedia_url": page.get("fullurl", poi["url"]) if page else poi["url"],
                    "extract": extract,
                }
            )
        elif item["mode"] in ("town", "town-fallback"):
            city = item["city"]
            page = next((wiki_map[t] for t in item["cands"] if t in wiki_map and page_matches_city(wiki_map[t], city)), None)
            extract = (page.get("extract") or "").strip() if page else ""
            if page and 0 < len(extract) < 280:
                short_titles.append(page["title"])
            src_prefix = "geonames" if item["mode"] == "town" else "geonames-fallback"
            records.append(
                {
                    "id": spot["id"],
                    "kind": kind,
                    "icon": spot["icon"],
                    "land": spot["land"],
                    "dot_lat": spot["lat"],
                    "dot_lon": spot["lon"],
                    "matched_name": city["name"],
                    "country": city["country"],
                    "admin1": city["admin1"],
                    "population": city["population"],
                    "matched_lat": city["lat"],
                    "matched_lon": city["lon"],
                    "distance_km": round(item["dist"], 1),
                    "source": f"{src_prefix}+wikipedia" if extract else src_prefix,
                    "wikipedia_title": page["title"] if page else None,
                    "wikipedia_url": page.get("fullurl", "") if page else None,
                    "extract": extract,
                }
            )
        else:
            records.append(
                {
                    "id": spot["id"],
                    "kind": kind,
                    "icon": spot["icon"],
                    "land": spot["land"],
                    "dot_lat": spot["lat"],
                    "dot_lon": spot["lon"],
                    "matched_name": None,
                    "source": "unmatched",
                    "extract": "",
                }
            )

    if short_titles:
        print(f"Batch-enriching {len(short_titles)} short Wikipedia stubs...", file=sys.stderr)
        full_map = batch_fetch_wiki_titles(short_titles, intro_only=False, exchars=1400)
        for rec in records:
            wt = rec.get("wikipedia_title")
            if wt and wt in full_map and len(full_map[wt].get("extract", "")) > len(rec.get("extract", "")):
                rec["extract"] = full_map[wt]["extract"].strip()

    elapsed = time.time() - t0
    with_name = sum(1 for r in records if r.get("matched_name"))
    with_wiki = sum(1 for r in records if r.get("extract"))
    print(
        f"Done: {len(records)} spots ({with_name} named, {with_wiki} with Wikipedia extracts) in {elapsed:.1f}s",
        file=sys.stderr,
    )
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
