#!/usr/bin/env python3
"""Audit held interests exports without fetching the paused APH sources.

Print JSON to stdout. Optional --db measures the recent-ledger holder loss in
an existing, read-only DB; it never assumes that DB is current enough to publish.
Duplicate-looking preview rows are candidates only: separate bank accounts,
properties and QLD form subclauses may legitimately have identical descriptions.
"""
import argparse
from collections import defaultdict
from datetime import date
import json
from pathlib import Path
import re
import sqlite3
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scripts import export_interests as exporter


def audit(directory, db_path=None):
    directory = Path(directory)
    index = json.loads((directory / "index.json").read_text())
    recent = json.loads((directory / "recent.json").read_text())
    people = {pid: json.loads((directory / f"{pid}.json").read_text()) for pid in index["people"]}
    errors, duplicates, fragments, missing = [], [], [], []
    preview_rows = 0
    recent_by_declaration = defaultdict(list)
    for row in recent["items"]:
        marker = (row["person_id"], row["date"], row["kind"], row["bucket"], row["description"], row.get("page"))
        recent_by_declaration[marker].append(row)
        if row["person_id"] not in people:
            errors.append({"kind": "recent_unknown_person", "row": row["id"]})
        elif people[row["person_id"]]["name"] != row["name"]:
            errors.append({"kind": "recent_name_mismatch", "row": row["id"]})
    for name, pid in index["_by_name"].items():
        if pid not in people:
            errors.append({"kind": "unknown_name_target", "name": name, "person_id": pid})
    for pid, person in people.items():
        if person["total"] != sum(b["count"] for b in person["buckets"].values()):
            errors.append({"kind": "bucket_total", "person_id": pid})
        if any(index["people"][pid][field] != person[field] for field in ("name", "total")):
            errors.append({"kind": "index_mismatch", "person_id": pid})
        for category, bucket in person["buckets"].items():
            seen = set()
            for row in bucket["items"]:
                preview_rows += 1
                if row.get("date"):
                    try:
                        if date.fromisoformat(row["date"]).isoformat() != row["date"]:
                            raise ValueError()
                    except ValueError:
                        errors.append({"kind": "invalid_date", "person_id": pid, "row": row})
                    if person.get("as_at") and row["date"] > person["as_at"]:
                        errors.append({"kind": "date_after_as_at", "person_id": pid, "row": row})
                signature = json.dumps(row, sort_keys=True)
                if signature in seen:
                    duplicates.append({"person_id": pid, "name": person["name"], "category": category, "item": row})
                seen.add(signature)
                if re.fullmatch(r"\d+(?:\.\d+)?\s*%", row["description"]):
                    fragments.append({"person_id": pid, "name": person["name"], "category": category,
                                      "source_url": person["source_url"], "item": row})
                if not row.get("date") or row["description"].endswith("…"):
                    continue
                marker = (pid, row["date"], row["kind"], category, row["description"], row.get("page"))
                held = recent_by_declaration.get(marker, [])
                if held and not any(r["holder"] == row["holder"] for r in held):
                    missing.append({"person_id": pid, "name": person["name"], "category": category,
                                    "missing_holder": row["holder"], "recent_ids": [r["id"] for r in held],
                                    "source_url": held[0]["url"], "item": row})
    result = {
        "coverage": {"indexed_people": len(people), "declared_rows": index["_meta"]["rows"],
                     "preview_rows": preview_rows, "recent_rows": len(recent["items"]),
                     "generated": index["_meta"]["generated"], "sources": index["_meta"]["sources"]},
        "counts": {"consistency_errors": len(errors), "recent_missing_holders": len(missing),
                   "duplicate_looking_preview_rows": len(duplicates), "standalone_percentage_fragments": len(fragments)},
        "consistency_errors": errors, "recent_missing_holders": missing,
        "duplicate_looking_preview_rows": duplicates, "standalone_percentage_fragments": fragments,
        "limitations": ["APH interests sources are paused; no network requests made.",
                        "Preview rows and the 300-row ledger cannot reconstruct the uncapped source or original row IDs.",
                        "Identical preview descriptions and percentage fragments require primary-source review before repair."],
    }
    if db_path:
        con = sqlite3.connect(f"file:{Path(db_path).expanduser().resolve()}?mode=ro", uri=True)
        con.row_factory = sqlite3.Row
        grouped = defaultdict(set)
        for row in con.execute("SELECT r.*, d.member_name AS doc_name FROM ext_interests r JOIN ext_interests_documents d USING(doc_id) WHERE r.kind IN ('addition','deletion') AND r.date_declared IS NOT NULL"):
            if exporter.is_nil_row(row["fields_json"], row["description"]):
                continue
            marker = (row["person_id"] or row["doc_name"], row["date_declared"], row["kind"],
                      exporter.BUCKET_OF.get(row["category"], "other"),
                      exporter.description(row["fields_json"], row["description"], None), row["source_url"])
            grouped[marker].add(exporter.holder_value(row["holder"]))
        collisions = {k: v for k, v in grouped.items() if len(v) > 1}
        result["held_db"] = {"documents": con.execute("SELECT count(*) FROM ext_interests_documents").fetchone()[0],
                             "rows": con.execute("SELECT count(*) FROM ext_interests").fetchone()[0],
                             "cross_holder_collision_groups": len(collisions),
                             "rows_lost_by_old_dedup": sum(len(v) - 1 for v in collisions.values()),
                             "affected_people": len({k[0] for k in collisions})}
        con.close()
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", default="portal/public/interests")
    parser.add_argument("--db", help="optional existing SQLite DB, opened read only")
    args = parser.parse_args()
    print(json.dumps(audit(args.directory, args.db), indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
