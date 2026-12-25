#!/usr/bin/env python3
"""Mechanical QA validator and YAML exporter for `content/world/place-gazetteer.yaml`.

Takes distilled JSON from `distill_gazetteer.py`, applies deterministic cleanup and safety/quality
checks, rejects unknown IDs or duplicate names, and writes clean YAML validated by Rust.

Usage:
  python tools/world-gazetteer/validate_and_export.py \
    --in pilot-distilled-v2.json \
    --out content/world/place-gazetteer.yaml
"""
from __future__ import annotations

import argparse
import datetime
import json
import re
import sys
from pathlib import Path

BANNED_KNOWN_FOR = (
    "municipality",
    "county seat",
    "census",
    "population",
    "administrative",
    "regional airport",
    "paved airport",
    "local airport",
    "murder",
    "massacre",
    "homicide",
    "bodies",
    "killings",
    "death of",
    "executed",
    "execution",
    "conflict sites",
)

LEADING_FILLER = re.compile(
    r"^(?:its\s+|their\s+|the city['’]s\s+|the town['’]s\s+|being\s+a\s+|being\s+|location\s+(?:in|on|along|near)\s+)",
    re.IGNORECASE,
)


def yaml_quote(text: str) -> str:
    escaped = text.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def load_chance_ids(repo_root: Path) -> set[str]:
    txt = (repo_root / "content/world/places-by-chance.yaml").read_text(encoding="utf-8")
    return set(re.findall(r"  - \{ id: (\S+),", txt))


def clean_known_for(text: str) -> str:
    cleaned = " ".join(text.strip().split()).rstrip(".")
    # Strip repeated filler prefixes like "its location along ..." -> "the ..."
    for _ in range(2):
        next_cleaned = LEADING_FILLER.sub("", cleaned).strip()
        if next_cleaned == cleaned:
            break
        cleaned = next_cleaned
    if cleaned and cleaned[0].isupper():
        # Keep proper nouns capitalized (e.g. "Mogollon", "Christian"), lowercase generic starters.
        first_word = cleaned.split()[0]
        if first_word.lower() in {
            "a", "an", "the", "local", "historic", "historical", "ancient", "vast", "rugged",
            "early", "annual", "colonial", "sand", "canyon", "volcanic", "ponderosa", "olive",
            "cattle", "gigantic", "surrounding", "red", "hills", "rivers", "cider", "leatherwork",
        }:
            cleaned = cleaned[0].lower() + cleaned[1:]
    return cleaned


def clean_who(text: str) -> str:
    cleaned = " ".join(text.strip().split()).rstrip(".")
    return cleaned


def clean_name(text: str) -> str:
    cleaned = " ".join(text.strip().split())
    cleaned = re.sub(r"\s*\([^)]*\)$", "", cleaned).strip()
    return cleaned


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--in", dest="inp", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--revision", default=datetime.date.today().isoformat())
    args = parser.parse_args()

    valid_ids = load_chance_ids(args.repo)
    rows = json.loads(args.inp.read_text(encoding="utf-8"))

    exported = []
    seen_ids: set[str] = set()
    seen_names: set[str] = set()
    warnings: list[str] = []

    for row in rows:
        pid = row["id"]
        if pid not in valid_ids:
            warnings.append(f"SKIP {pid}: not in places-by-chance.yaml")
            continue
        if pid in seen_ids:
            warnings.append(f"SKIP {pid}: duplicate id")
            continue
        name = clean_name(row.get("name") or "")
        if not name:
            warnings.append(f"SKIP {pid}: empty name")
            continue
        if name.lower() in seen_names:
            warnings.append(f"SKIP {pid}: duplicate name '{name}'")
            continue

        quality = row.get("quality", "good")
        known_for = clean_known_for(row.get("known_for") or "")
        who = clean_who(row.get("who") or "")

        if quality == "thin":
            # Keep the real town name and Wikipedia link; let terrain fallback supply flavor.
            known_for = ""
            who = ""
        else:
            lower_kf = known_for.lower()
            bad = [w for w in BANNED_KNOWN_FOR if w in lower_kf]
            if bad:
                warnings.append(f"FLAG {pid} ({name}): banned terms {bad} in known_for={known_for!r} -> clearing flavor")
                known_for = ""
                who = ""
            if len(known_for) > 120:
                warnings.append(f"TRIM {pid} ({name}): known_for too long ({len(known_for)} chars)")
                known_for = known_for[:117].rsplit(" ", 1)[0]

        seen_ids.add(pid)
        seen_names.add(name.lower())
        exported.append(
            {
                "id": pid,
                "name": name,
                "known_for": known_for,
                "who": who,
                "source": row.get("source") or "",
                "wikipedia_url": row.get("wikipedia_url") or "",
            }
        )

    exported.sort(key=lambda item: item["id"])

    lines = [
        "# yaml-language-server: $schema=../rust-schemas/place-gazetteer.yaml",
        "# Real towns and natural/cultural points of interest matched to places-by-chance.yaml spots.",
        "# Generated by tools/world-gazetteer/fetch_places.py + validate_and_export.py.",
        "# Sources: GeoNames (CC-BY 4.0), Wikidata (CC0 1.0), Wikipedia (CC BY-SA 4.0); see WORLD_README.md.",
        "schema_version: 1",
        f"revision: place-gazetteer-{args.revision}",
        "places:",
    ]
    for item in exported:
        lines.append(f"  - id: {item['id']}")
        lines.append(f"    name: {yaml_quote(item['name'])}")
        if item["known_for"]:
            lines.append(f"    known_for: {yaml_quote(item['known_for'])}")
        if item["who"]:
            lines.append(f"    who: {yaml_quote(item['who'])}")
        if item["source"]:
            lines.append(f"    source: {yaml_quote(item['source'])}")
        if item["wikipedia_url"]:
            lines.append(f"    wikipedia_url: {yaml_quote(item['wikipedia_url'])}")

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text("\n".join(lines) + "\n", encoding="utf-8")

    with_flavor = sum(1 for e in exported if e["known_for"])
    print(f"Exported {len(exported)} gazetteer places ({with_flavor} with distilled facts) -> {args.out}")
    for w in warnings:
        print(" ", w, file=sys.stderr)


if __name__ == "__main__":
    main()
