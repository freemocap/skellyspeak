#!/usr/bin/env python3
"""Writes `ui/src/domain/world/constellations.json`: how the stars of each constellation are joined, and its names.

The lines are those of d3-celestial (Olaf Frohn, BSD-3-Clause; its notice lies beside the data in
`ui/src/domain/world/CONSTELLATIONS-LICENSE.txt`). Every end of a line is a star of `stars.json`, so only their
numbers are kept and each line meets the stars that are drawn. The names come from `constellations.txt`.

Usage:
  python tools/world-gazetteer/build_constellations.py --lines constellations.lines.json
  (https://github.com/ofrohn/d3-celestial/blob/master/data/constellations.lines.json)
"""
from __future__ import annotations

import argparse
import base64
import json
import math
import struct
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORLD = HERE.parents[1] / "ui/src/domain/world"
LOCALES = ("english", "spanish", "french", "german", "portuguese", "arabic", "mandarin", "cantonese")
# In degrees. Further away than this it would be another star.
FURTHEST = 0.05


def toward(right: float, up: float) -> tuple[float, float, float]:
    return math.cos(up) * math.cos(right), math.cos(up) * math.sin(right), math.sin(up)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--lines", type=Path, required=True, help="constellations.lines.json of d3-celestial")
    args = parser.parse_args()
    packed = base64.b64decode(json.loads((WORLD / "stars.json").read_text(encoding="utf-8"))["stars"])
    stars = [toward(right / 65536 * 2 * math.pi, up / 32767 * math.pi / 2) for right, up, _, _ in struct.iter_unpack("<HhBB", packed)]

    def star(right: float, up: float) -> int:
        way = toward(math.radians(right), math.radians(up))
        near = max(range(len(stars)), key=lambda nth: sum(a * b for a, b in zip(stars[nth], way)))
        off = math.degrees(math.acos(min(1.0, sum(a * b for a, b in zip(stars[near], way)))))
        if off > FURTHEST:
            raise SystemExit(f"No star at {right}, {up}: the nearest is {off:.2f} degrees away.")
        return near

    lines: dict[str, list[list[int]]] = {}
    for figure in json.loads(args.lines.read_text(encoding="utf-8"))["features"]:
        lines.setdefault(figure["id"], []).extend([star(*end) for end in part] for part in figure["geometry"]["coordinates"])
    rows = [[cell.strip() for cell in line.split("|")] for line in (HERE / "constellations.txt").read_text(encoding="utf-8").splitlines() if line and not line.startswith("#")]
    figures = [{"id": sign, "names": dict(zip(LOCALES, names, strict=True)), "lines": lines.pop(sign)} for sign, *names in rows]
    if lines or len(figures) != 88:
        raise SystemExit(f"{len(figures)} constellations; without a name: {sorted(lines)}")
    out = {"source": "Lines: d3-celestial by Olaf Frohn (BSD-3-Clause, see CONSTELLATIONS-LICENSE.txt)", "figures": figures}
    body = json.dumps(out, ensure_ascii=False, separators=(",", ":")).replace('{"id"', '\n{"id"')
    (WORLD / "constellations.json").write_text(body + "\n", encoding="utf-8", newline="\n")
    print(f"{len(figures)} constellations, {sum(len(part) - 1 for figure in figures for part in figure['lines'])} lines, {len(body.encode())} bytes")


if __name__ == "__main__":
    main()
