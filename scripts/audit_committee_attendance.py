#!/usr/bin/env python3
"""Audit cached committee fragments for attendance lists attributed as speech.

Offline only: reads the original ParlInfo cache, never fetches or writes data.
Run before and after a parser change to measure the same source fragments.
"""
from __future__ import annotations

import argparse
from collections import Counter
import gzip
import hashlib
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from parli.ingest.committee_transcript import (  # noqa: E402
    HearingMetadata, fragment_url, parse_fragment, parse_listing_title,
)

FILE = re.compile(r"^committees-(estimate|commsen|commrep|commjnt)-(\d+)-(\d{4})\.html(?:\.gz)?$")


def audit(cache: Path) -> dict:
    counts = Counter(fragments=0, hearings=0, turns=0, attendance_fragments=0,
                     attendance_fragments_with_carry=0, misattributed_attendance_turns=0)
    evidence = []
    carry = None
    previous = None
    # Prefer the compressed copy when a cache has both forms, as the ingest does.
    files = {}
    for path in sorted(cache.glob("committees-*.html*")):
        match = FILE.fullmatch(path.name)
        if match and match[3] != "0000":
            files[match.groups()] = path
    for (dataset, number, fragment), path in sorted(files.items()):
        base = f"committees/{dataset}/{number}"
        if base != previous:
            carry = None
            counts["hearings"] += 1
        raw = path.read_bytes()
        page = (gzip.decompress(raw) if path.suffix == ".gz" else raw).decode("utf-8")
        title = re.search(r"<title>ParlInfo - (.*?)</title>", page)
        committee, day, inquiry = parse_listing_title(title[1] if title else "")
        hearing = HearingMetadata(base, dataset, committee_name=committee, date=day, inquiry_title=inquiry)
        attendance = bool(re.search(r">\s*In [Aa]ttendance\s*:?(?:\s|<)", page))
        counts["fragments"] += 1
        counts["attendance_fragments"] += int(attendance)
        counts["attendance_fragments_with_carry"] += int(attendance and carry is not None)
        turns = parse_fragment(page, hearing, fragment, carry=carry)
        counts["turns"] += len(turns)
        for turn in turns:
            if re.match(r"^In [Aa]ttendance\b", turn.text):
                counts["misattributed_attendance_turns"] += 1
                evidence.append({"source_url": fragment_url(base, fragment),
                                 "source_fragment": f"{base}/{fragment}",
                                 "source_sha256": hashlib.sha256(raw).hexdigest(),
                                 "speaker": turn.speaker_name, "date": day,
                                 "text_prefix": turn.text[:240], "characters": len(turn.text)})
        if turns:
            carry = turns[-1]
        previous = base
    return {"counts": dict(counts), "misattributed_attendance": evidence}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if not args.cache.is_dir():
        parser.error(f"cache directory does not exist: {args.cache}")
    report = audit(args.cache)
    args.out.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report["counts"], sort_keys=True))
    return int(bool(report["counts"]["misattributed_attendance_turns"]))


if __name__ == "__main__":
    raise SystemExit(main())
