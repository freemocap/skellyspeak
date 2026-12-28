#!/usr/bin/env python3
"""Writes `content/world/cities.yaml`: every large city, every capital and the research stations of
Antarctica, seen from space on the globe.

What each one is known for and who lives there is written by hand in `cities-*.txt` and `stations.txt`.
Where a city lies, how many people live there and which ones are capitals comes from GeoNames
`cities15000` (CC BY 4.0), so that nobody here has to decide what a country is. The order is by how many
people live in and around it, so that the names people look for first are the ones for which there is
always room. `ui/tools/survey-earth.ts` makes sure that the globe has land under each of them.

Usage:
  python tools/world-gazetteer/build_cities.py --geonames cities15000.zip
"""
from __future__ import annotations

import argparse
import math
import re
import sys
import unicodedata
import zipfile
import zlib
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
KINDS = ["ice", "tundra", "taiga", "temperate", "steppe", "desert", "savanna", "jungle", "rock", "snowcap"]
GW, GH = 2400, 1200
EARTH_KM = 6371.0
RAD = math.pi / 180
# Two cities closer than this would stand on top of each other on the map. Capitals are there in any case: some
# look at each other across a river, and one lies in the middle of another.
APART_KM = 13.0

# Millions of people in and around a city, where the city's own number says little about it.
AROUND = {
    "Tokyo": 37, "Delhi": 32, "Shanghai": 29, "Dhaka": 23, "São Paulo": 22, "Mexico City": 22, "Cairo": 22, "Beijing": 21, "Mumbai": 21,
    "Osaka": 19, "New York": 19, "Jakarta": 33, "Manila": 24, "Seoul": 25, "Bangkok": 17, "Karachi": 17, "Moscow": 17, "Kinshasa": 16,
    "Istanbul": 16, "Lagos": 16, "Buenos Aires": 15, "Kolkata": 15, "London": 14, "Rio de Janeiro": 13, "Los Angeles": 13, "Paris": 12,
    "Chennai": 11, "Bogotá": 11, "Lima": 11, "Bengaluru": 13, "Hyderabad": 10, "Johannesburg": 10, "Tehran": 9.5, "Chicago": 9.4,
    "Luanda": 9, "Kuala Lumpur": 8.4, "Hong Kong": 7.6, "Riyadh": 7.7, "Dallas": 7.9, "Houston": 7.3, "Santiago": 7, "Madrid": 6.7,
    "Khartoum": 6.3, "Toronto": 6.4, "Washington": 6.3, "Miami": 6.1, "Atlanta": 6.2, "Philadelphia": 6.2, "Barcelona": 5.6, "Milan": 5,
    "Nairobi": 5.5, "Addis Ababa": 5.4, "Phoenix": 5, "Boston": 4.9, "Berlin": 4.7, "San Francisco": 4.7, "Rome": 4.3, "Montréal": 4.3,
    "Detroit": 4.3, "Guadalajara": 5.3, "Monterrey": 5.3, "Belo Horizonte": 6.1, "Tel Aviv": 4.2, "Seattle": 4, "Medellín": 4.1,
    "Algiers": 3.9, "Minneapolis": 3.7, "Athens": 3.6, "San Diego": 3.3, "Kuwait City": 3.3, "Tampa": 3.2, "Naples": 3.1, "Warsaw": 3.1,
    "Lisbon": 2.9, "Vienna": 2.9, "Denver": 3, "Accra": 5, "Dakar": 4, "Tunis": 2.7, "Beirut": 2.4, "Guatemala City": 3.1, "Colombo": 5.6,
    "Vancouver": 2.6, "Manchester": 2.8, "Stockholm": 2.4, "Kyiv": 3.5, "Amsterdam": 2.5, "Budapest": 3, "Munich": 3, "Hamburg": 3.3,
    "Portland": 2.5, "Las Vegas": 2.3, "Austin": 2.4, "Orlando": 2.7, "San Juan": 2.1, "Panama City": 2, "Brussels": 2.1, "Lyon": 2.3,
    "Marseille": 1.9, "Copenhagen": 2.1, "Prague": 2.2, "Zürich": 1.5, "Dublin": 2, "Glasgow": 1.9, "Doha": 2.4, "Muscat": 1.7,
    "Helsinki": 1.6, "Oslo": 1.6, "Porto": 1.7, "Honolulu": 1, "New Orleans": 1.3, "Reykjavík": 0.9, "Tashkent": 3, "Kabul": 4.6,
    "Kathmandu": 3, "Yangon": 5.6, "Phnom Penh": 2.3, "Vientiane": 1, "Denpasar": 2.2, "Yogyakarta": 4, "Cebu City": 3, "George Town": 2.6,
    "Taipei": 7, "Auckland": 1.7, "Tbilisi": 1.5, "Jerusalem": 1.3, "Bishkek": 1.3, "Ulaanbaatar": 1.6, "Managua": 1.5, "San Salvador": 1.8,
    "Tegucigalpa": 1.4, "San José": 1.4, "Kingston": 1.2, "Suva": 0.5, "Port Moresby": 0.5, "Macau": 0.7,
}
# Others that only go by the same name as one of these.
NAMESAKES = {("DO", "Santiago"), ("PK", "Hyderabad"), ("VE", "Barcelona"), ("CO", "Barcelona"), ("AR", "San José"), ("PH", "San José")}
# Seats of government that GeoNames does not count as the capital, because another city is.
SEATS = {("ZA", "Cape Town"), ("ZA", "Bloemfontein"), ("BO", "La Paz")}
# A capital that is a part of a city on the list.
WITHIN = {"IN|New Delhi": ("IN", "Delhi")}
ANTARCTICA = "  # Antarctica."
# GeoNames gives Chinese cities the people of the whole land that is run from them.
WELL_KNOWN = {"Guangzhou", "Shenzhen", "Chengdu", "Chongqing", "Wuhan", "Xi’an", "Hangzhou", "Nanjing", "Tianjin", "Harbin", "Suzhou", "Kunming", "Dalian", "Qingdao", "Shenyang", "Changsha", "Guilin", "Ürümqi", "Xiamen", "Lanzhou"}


def km(a: tuple[float, float], b: tuple[float, float]) -> float:
    s = math.sin((a[0] - b[0]) * RAD / 2) ** 2 + math.cos(a[0] * RAD) * math.cos(b[0] * RAD) * math.sin((a[1] - b[1]) * RAD / 2) ** 2
    return 2 * EARTH_KM * math.asin(min(1.0, math.sqrt(s)))


def read_ground(path: Path) -> bytes:
    """The kind of land in every cell of the globe: 0 is water."""
    data, pos, packed, width, height = path.read_bytes(), 8, b"", 0, 0
    while pos < len(data):
        size = int.from_bytes(data[pos:pos + 4], "big")
        kind = data[pos + 4:pos + 8]
        body = data[pos + 8:pos + 8 + size]
        if kind == b"IHDR":
            width, height = int.from_bytes(body[:4], "big"), int.from_bytes(body[4:8], "big")
            if (width, height, body[8], body[9]) != (GW, GH, 8, 2):
                sys.exit(f"{path} is not the {GW} x {GH} picture this expects.")
        elif kind == b"IDAT":
            packed += body
        pos += 12 + size
    raw, line, out = zlib.decompress(packed), GW * 3, bytearray(GW * GH)
    before = bytearray(line)
    for y in range(GH):
        start = y * (line + 1)
        how, row = raw[start], bytearray(raw[start + 1:start + 1 + line])
        for i in range(line):
            left = row[i - 3] if i >= 3 else 0
            up = before[i]
            if how == 1:
                row[i] = (row[i] + left) & 255
            elif how == 2:
                row[i] = (row[i] + up) & 255
            elif how == 3:
                row[i] = (row[i] + ((left + up) >> 1)) & 255
            elif how == 4:
                corner = before[i - 3] if i >= 3 else 0
                guess = left + up - corner
                a, b, c = abs(guess - left), abs(guess - up), abs(guess - corner)
                row[i] = (row[i] + (left if a <= b and a <= c else up if b <= c else corner)) & 255
        out[y * GW:(y + 1) * GW] = bytes(v & 15 for v in row[0::3])
        before = row
    return bytes(out)


def grows(ground: bytes, lat: float, lon: float) -> str:
    """What grows around a place: most of the land up to some 40 km from it, the nearest counting most."""
    row, col, wide = int((90 - lat) / 180 * GH), int((lon + 180) / 360 * GW) % GW, max(1, round(1 / max(0.05, math.cos(lat * RAD))))
    much: dict[int, float] = {}
    for reach in (3, 9):
        for dy in range(-reach, reach + 1):
            for dx in range(-reach * wide, reach * wide + 1):
                far = math.hypot(dy, dx / wide)
                y = row + dy
                kind = ground[y * GW + (col + dx) % GW] if far <= reach and 0 <= y < GH else 0
                if kind:
                    much[kind] = much.get(kind, 0) + 1 / (1 + far)
        if much:
            return KINDS[max(much, key=much.__getitem__) - 1]
    raise ValueError("no land near by")


def slug(text: str) -> str:
    plain = unicodedata.normalize("NFKD", text.replace("ı", "i").replace("ø", "o").replace("đ", "d").replace("Đ", "D")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", plain.lower()).strip("-")


def quoted(text: str) -> str:
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"') + '"'


def speak(spoken: dict[str, list[tuple[float, float, float]]]) -> None:
    """Writes into `tongues.yaml` where in Antarctica each language is spoken, after everything written by hand."""
    path = REPO / "content/world/tongues.yaml"
    text = path.read_text(encoding="utf-8").split(ANTARCTICA)[0].rstrip("\n") + "\n"
    called = {m[1]: (m[2], m[3]) for m in re.finditer(r'    code: "([^"]+)"\n    name: ("[^"]+")\n    own: ("[^"]+")', text)}
    out = [ANTARCTICA + " Nobody is at home there: at every station people speak what they brought along.", "  # Written by tools/world-gazetteer/build_cities.py from stations.txt."]
    for code, centers in spoken.items():
        if code not in called:
            sys.exit(f"stations.txt: no language {code} in tongues.yaml")
        name, own = called[code]
        out += [f'  - id: "{code}-antarctica"', f'    code: "{code}"', f"    name: {name}", f"    own: {own}", f"    from: [{', '.join(f'{{ lat: {lat:g}, lon: {lon:g}, reach: 45, strength: {much:g} }}' for lat, lon, much in centers)}]"]
    path.write_text(text + "\n".join(out) + "\n", encoding="utf-8", newline="\n")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--geonames", type=Path, required=True, help="cities15000.zip from GeoNames")
    args = parser.parse_args()
    rows = [r.split("\t") for r in zipfile.ZipFile(args.geonames).read("cities15000.txt").decode("utf-8").splitlines()]
    known: dict[tuple[str, str], list[list[str]]] = {}
    for r in rows:
        for name in {r[1], r[2]}:
            known.setdefault((r[8], name.replace("’", "'").lower()), []).append(r)
    ground = read_ground(REPO / "ui/public/world/land.png")
    chance = {m[1]: (float(m[2]), float(m[3])) for m in re.finditer(r"  - \{ id: (\S+), lat: ([-\d.]+), lon: ([-\d.]+),", (REPO / "content/world/places-by-chance.yaml").read_text(encoding="utf-8"))}

    cities, problems = [], []
    for path in sorted(HERE.glob("cities-*.txt")):
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if not line.strip() or line.startswith("#"):
                continue
            parts = [p.strip() for p in line.split("|")]
            if len(parts) != 6:
                problems.append(f"{path.name}:{number}: {len(parts)} parts")
                continue
            code, listed, shown, own, known_for, who = parts
            listed, _, nth = listed.partition("#")
            hits = sorted(known.get((code, listed.replace("’", "'").lower()), []), key=lambda r: -int(r[14] or 0))
            if not hits:
                problems.append(f"{path.name}:{number}: GeoNames has no {listed}")
                continue
            hit = hits[int(nth) - 1 if nth else 0]
            name = shown or listed
            lat, lon = float(hit[4]), float(hit[5])
            try:
                land = grows(ground, lat, lon)
            except ValueError as error:
                problems.append(f"{path.name}:{number}: {name}: {error}")
                continue
            people = (AROUND.get(name) if (code, name) not in NAMESAKES else None) or int(hit[14]) / 1e6
            if code == "CN" and name not in AROUND and listed not in WELL_KNOWN:
                people = min(people, 6) * 0.35
            cities.append({"code": code, "listed": hit[1], "id": f"city-{slug(name)}", "name": name, "own": own if own != name else "", "lat": lat, "lon": lon, "land": land, "known_for": known_for, "who": who, "people": people, "capital": hit[7] == "PPLC" or (code, name) in SEATS or (code, name) in WITHIN.values(), "icon": ""})

    capitals = {r[0]: f"{r[8]}|{r[1]}" for r in rows if r[7] == "PPLC"}
    missing = set(capitals.values()) - {f"{c['code']}|{c['listed']}" for c in cities if c["capital"]} - set(WITHIN)
    problems += [f"no line for the capital {one}" for one in sorted(missing)]

    voices: dict[str, list[tuple[float, float, float]]] = {}
    for number, line in enumerate((HERE / "stations.txt").read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip() or line.startswith("#"):
            continue
        parts = [p.strip() for p in line.split("|")]
        if len(parts) != 6:
            problems.append(f"stations.txt:{number}: {len(parts)} parts")
            continue
        name, lat, lon, spoken, known_for, who = parts
        cities.append({"id": f"station-{slug(name)}", "name": name, "own": "", "lat": float(lat), "lon": float(lon), "land": "ice", "known_for": known_for, "who": who, "people": 0, "capital": False, "icon": "pole" if spoken == "*" else "station"})
        for nth, tongue in enumerate(spoken.split(",") if spoken != "*" else []):
            voices.setdefault(tongue, []).append((float(lat), float(lon), 1 - nth / 10))

    cities.sort(key=lambda c: -c["people"])
    taken: set[str] = set()
    for n, city in enumerate(cities):
        # Two that go by the same name, or a smaller place elsewhere that has it already.
        base, nth = city["id"], 1
        while city["id"] in taken or (city["id"] in chance and km(chance[city["id"]], (city["lat"], city["lon"])) > 40):
            nth += 1
            city["id"] = f"{base}-{nth}"
        taken.add(city["id"])
        for other in cities[:n]:
            away = km((city["lat"], city["lon"]), (other["lat"], other["lon"]))
            if away < APART_KM and not city["capital"] and not other["capital"]:
                problems.append(f"{city['name']} is {away:.0f} km from {other['name']}")
        if len(city["known_for"]) > 110 or len(city["who"]) > 110:
            problems.append(f"{city['name']}: too long")
    if problems:
        sys.exit("\n".join(problems))
    speak(voices)
    out = [
        "# yaml-language-server: $schema=../rust-schemas/cities.yaml",
        "# Every large city, every capital and the research stations of Antarctica. The largest come first, and so do their names where there is no room for all.",
        "# Generated by tools/world-gazetteer/build_cities.py from the texts beside it. Change those, and run it again.",
        "# Where they lie, and how many thousand people live in and around them: GeoNames (CC BY 4.0) and Wikidata (CC0); see WORLD_README.md.",
        "schema_version: 1",
        "revision: cities-2026-12-26",
        "cities:",
    ]
    for c in cities:
        own = f", own: {quoted(c['own'])}" if c["own"] else ""
        out.append(f"  - {{ id: {c['id']}, name: {quoted(c['name'])}{own}, lat: {round(c['lat'], 2)}, lon: {round(c['lon'], 2)}, people: {max(1, round(c['people'] * 1000)) if not c['icon'] else 0}, {'capital: true, ' if c['capital'] else ''}land: {c['land']},{f" icon: {c['icon']}," if c['icon'] else ''} known_for: {quoted(c['known_for'])}, who: {quoted(c['who'])} }}")
    (REPO / "content/world/cities.yaml").write_text("\n".join(out) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(cities)} places: {sum(c['capital'] for c in cities)} capitals, {sum(bool(c['icon']) for c in cities)} stations; {sum(c['id'] in chance for c in cities)} were among the smaller places, which `node ui/tools/survey-places.ts` takes out there")


if __name__ == "__main__":
    main()
