#!/usr/bin/env python3
"""Writes `ui/src/domain/world/stars.json`: every star that can be seen without a telescope.

They come from the Yale Bright Star Catalogue, 5th revised edition (Hoffleit and Warren, 1991), which is in
the public domain: where each star stands in the sky (J2000), how bright it is, and its color. Six bytes for
each star, the brightest first: right ascension and declination as 16-bit numbers, how bright it is in tenths
of a magnitude from -2 on, and its color index in tenths from -0.4 on.

Usage:
  python tools/world-gazetteer/build_stars.py --catalog bsc5.dat.gz
  (http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz)
"""
from __future__ import annotations

import argparse
import base64
import gzip
import json
import struct
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
FAINTEST = 6.0

# By their numbers in the catalog. Most of them have been called so in Arabic for a thousand years.
NAMES = {
    2491: "Sirius", 2326: "Canopus", 5340: "Arcturus", 5459: "Rigil Kentaurus", 7001: "Vega", 1708: "Capella", 1713: "Rigel", 2943: "Procyon", 472: "Achernar",
    2061: "Betelgeuse", 5267: "Hadar", 7557: "Altair", 4730: "Acrux", 1457: "Aldebaran", 6134: "Antares", 5056: "Spica", 2990: "Pollux", 8728: "Fomalhaut",
    7924: "Deneb", 4853: "Mimosa", 3982: "Regulus", 2618: "Adhara", 2891: "Castor", 6527: "Shaula", 4763: "Gacrux", 1790: "Bellatrix", 1791: "Elnath",
    3685: "Miaplacidus", 1903: "Alnilam", 8425: "Alnair", 1948: "Alnitak", 4905: "Alioth", 4301: "Dubhe", 1017: "Mirfak", 2693: "Wezen", 6879: "Kaus Australis",
    6553: "Sargas", 3307: "Avior", 5191: "Alkaid", 2088: "Menkalinan", 6217: "Atria", 2421: "Alhena", 7790: "Peacock", 2294: "Mirzam", 3748: "Alphard",
    424: "Polaris", 617: "Hamal", 188: "Diphda", 5054: "Mizar", 7121: "Nunki", 5288: "Menkent", 337: "Mirach", 15: "Alpheratz", 6556: "Rasalhague",
    5563: "Kochab", 2004: "Saiph", 4534: "Denebola", 936: "Algol", 5793: "Alphecca", 1852: "Mintaka", 7796: "Sadr", 6705: "Eltanin", 168: "Schedar",
    603: "Almach", 21: "Caph", 5506: "Izar", 5953: "Dschubba", 4295: "Merak", 99: "Ankaa", 8308: "Enif", 8775: "Scheat", 6378: "Sabik", 4554: "Phecda",
    264: "Navi", 8781: "Markab", 5984: "Acrab", 1165: "Alcyone", 4660: "Megrez", 5291: "Thuban", 7417: "Albireo",
}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--catalog", type=Path, required=True, help="bsc5.dat.gz")
    args = parser.parse_args()
    stars = []
    for line in gzip.open(args.catalog, "rt", encoding="latin-1"):
        place, bright, tint = line[75:90], line[102:107].strip(), line[109:114].strip()
        if not place.strip() or not bright or float(bright) > FAINTEST:
            continue
        right = (int(place[0:2]) + int(place[2:4]) / 60 + float(place[4:8]) / 3600) * 15
        up = (int(place[9:11]) + int(place[11:13]) / 60 + int(place[13:15]) / 3600) * (-1 if place[8] == "-" else 1)
        stars.append((float(bright), int(line[0:4]), right, up, float(tint) if tint else 0.6))
    stars.sort()
    packed = b"".join(struct.pack("<HhBB", round(right / 360 * 65536) % 65536, round(up / 90 * 32767), max(0, round((bright + 2) * 10)), max(0, min(255, round((tint + 0.4) * 10)))) for bright, _, right, up, tint in stars)
    order = {number: nth for nth, (_, number, *_) in enumerate(stars)}
    missing = [name for number, name in NAMES.items() if number not in order]
    if missing:
        raise SystemExit(f"Not in the catalog, or too faint: {missing}")
    names = {str(order[number]): name for number, name in sorted(NAMES.items(), key=lambda item: order[item[0]])}
    out = {"source": "Yale Bright Star Catalogue, 5th revised edition (public domain)", "stars": base64.b64encode(packed).decode(), "names": names}
    (REPO / "ui/src/domain/world/stars.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(stars)} stars, {len(packed)} bytes, {len(names)} with a name; the brightest: {list(names.values())[:6]}")


if __name__ == "__main__":
    main()
