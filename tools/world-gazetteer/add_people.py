#!/usr/bin/env python3
"""Notes in `content/world/place-gazetteer.yaml` how many thousand people live in each town.

The map draws a town by how many people it has, and shows the small ones only from close by. The numbers
come from GeoNames `cities15000` (CC BY 4.0): the town of that name nearest to the spot. A place that has
none is smaller than fifteen thousand, or no town at all. Run it again after `validate_and_export.py`.

Usage:
  python tools/world-gazetteer/add_people.py --geonames cities15000.zip
"""
from __future__ import annotations

import argparse
import math
import re
import unicodedata
import zipfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
NEAR_KM = 25.0


def plain(text: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", text).lower() if c.isalnum())


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--geonames", type=Path, required=True, help="cities15000.zip from GeoNames")
    args = parser.parse_args()
    cells: dict[tuple[int, int], list[tuple[float, float, int, set[str]]]] = {}
    for line in zipfile.ZipFile(args.geonames).read("cities15000.txt").decode("utf-8").splitlines():
        r = line.split("\t")
        lat, lon = float(r[4]), float(r[5])
        cells.setdefault((round(lat), round(lon)), []).append((lat, lon, int(r[14] or 0), {plain(r[1]), plain(r[2])}))
    spots = {m[1]: (float(m[2]), float(m[3])) for m in re.finditer(r"id: (\S+), lat: ([-\d.]+), lon: ([-\d.]+),", (REPO / "content/world/places-by-chance.yaml").read_text(encoding="utf-8"))}

    path = REPO / "content/world/place-gazetteer.yaml"
    head, *entries = re.split(r"(?m)^(?=  - id: )", path.read_text(encoding="utf-8"))
    known = 0
    for n, entry in enumerate(entries):
        entry = re.sub(r"(?m)^    people: \d+\n", "", entry)
        spot, name = spots.get(re.match(r"  - id: (\S+)", entry)[1]), re.search(r'(?m)^    name: "(.*)"$', entry)
        if spot and name:
            lat, lon = spot
            near = [
                people
                for a in (-1, 0, 1)
                for b in (-1, 0, 1)
                for (at, along, people, names) in cells.get((round(lat) + a, round(lon) + b), [])
                if plain(name[1]) in names and math.hypot(at - lat, (along - lon) * math.cos(math.radians(lat))) * 111 < NEAR_KM
            ]
            if near and max(near) >= 1000:
                entry = re.sub(r'(?m)^(    name: ".*"\n)', lambda m: f"{m[1]}    people: {round(max(near) / 1000)}\n", entry, count=1)
                known += 1
        entries[n] = entry
    path.write_text(head + "".join(entries), encoding="utf-8", newline="\n")
    print(f"{known} of {len(entries)} places are towns with a number")


if __name__ == "__main__":
    main()
