#!/usr/bin/env python3
"""Offline Commonwealth remuneration audit; optionally reconcile retained CSVs.

python3 scripts/audit_remuneration.py --baseline retained-source-directory --verify-legacy-source --out audit.json
Flags are review candidates, not proof of an error. Never annualise partial-year
pay or combine withheld identities. Does not fetch or mutate published data.
"""
import argparse
from collections import Counter, defaultdict
import json
from html import unescape
from pathlib import Path
import re
import statistics
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from parli.ingest.remuneration_values import MONEY_FIELDS, corrections, component_checks
from parli.ingest.transparency_portal import clean, number, MONEY_FOOTNOTE


def cell_class(raw):
    if (clean(unescape(raw)) or "").replace("−", "-").replace("–", "-") in ("-", "—", "0-", "0 -"):
        return "nil_marker"
    if "&" in raw and re.search(r"&(?:nbsp|#\d+|#x[0-9a-f]+);", raw, re.I):
        return "html_space_entity"
    marker = MONEY_FOOTNOTE.search(raw)
    if marker and re.search(r"[0-9]", raw[:marker.start()]) and number(raw) is not None:
        return "explicit_footnote"
    if "\ufeff" in raw or re.search(r"\d\s+[a-z]$", raw):
        return "ambiguous_footnote"
    if re.search(r"[0-9]\s+[0-9]", raw):
        return "grouped_thousands" if number(raw) is not None else "irregular_digit_spacing"
    if re.search(r"[−–]|\(\$|\$\(", raw):
        return "accounting_negative"
    return "unparsed_numeric_text" if number(raw) is None and re.search(r"[0-9]", raw) else "ordinary"


def documents(directory):
    return [json.loads(p.read_text()) for p in sorted(Path(directory).glob("remuneration-*.json"))]


def audit(directory, baseline=None, verify_legacy_source=False):
    docs = documents(directory)
    prior = documents(baseline) if baseline else docs
    old = {r["record_id"]: r for d in prior for r in d["rows"]}
    old_docs = {d["year"]: d for d in prior}
    source_files = {}
    if verify_legacy_source:
        from parli.ingest.transparency_legacy import ASSETS, year_files
        for year in ASSETS:
            for family, file, url, rows in year_files(year):
                source_files[(year, file)] = rows
    kinds, lexical = Counter(), Counter()
    malformed, changes, mismatches, source_disagreements = [], [], [], []
    identities, person_years = defaultdict(list), defaultdict(list)
    numeric_cells = reconciled = 0
    for doc in docs:
        year = doc["year"]
        for row in doc["rows"]:
            kinds[row["kind"]] += 1
            previous = old[row["record_id"]]
            table = doc["tables"][row["table_id"]]
            old_table = old_docs[year]["tables"][previous["table_id"]]
            values, before = row.get("averages", row), previous.get("averages", previous)
            raw_cells = before.get("as_published", previous.get("as_published", {}))
            context = {"record_id": row["record_id"], "year": year, "body": table["body"],
                       "name": row.get("name", row.get("band"))}
            for field in MONEY_FIELDS:
                numeric_cells += 1
                raw = raw_cells.get(field, str(before[field]) if before.get(field) is not None else None)
                source_url = old_table.get("source_url") or (
                    "https://previewapi.transparency.gov.au/delivery/items?system.codename=" + old_table["codename"] + "&depth=1")
                location = {"source_file": old_table.get("source_file"), "source_row": previous.get("source_row"), "field": field}
                if "source_column" in previous:
                    location["source_column"] = previous["source_column"] + 1 + MONEY_FIELDS.index(field)
                elif "source_row" in previous:
                    location["source_column"] = 4 + MONEY_FIELDS.index(field)
                source_rows = source_files.get((year, old_table.get("source_file")))
                if source_rows and previous.get("source_row"):
                    source_line = source_rows[previous["source_row"] - 1]
                    column = location["source_column"] - 1
                    source_raw = clean(source_line[column]) if column < len(source_line) else None
                    same_number = number(raw) is not None and number(raw) == number(source_raw)
                    if clean(raw) != source_raw and not same_number:
                        source_disagreements.append({**context, **location, "retained": raw, "source": source_raw})
                    reconciled += 1
                if raw is not None:
                    cls = cell_class(raw)
                    lexical[cls] += 1
                    if cls != "ordinary":
                        malformed.append({**context, **location, "class": cls, "raw": raw,
                                          "before": before.get(field), "after": values.get(field), "source_url": source_url})
                if values.get(field) != before.get(field):
                    override = next((e for e in corrections().get(row["record_id"], []) if e["field"] == field), None)
                    changes.append({**context, **location, "raw": raw, "before": before.get(field), "after": values.get(field),
                                    "class": "source_correction" if override else cell_class(raw or ""),
                                    "source_url": override["source_url"] if override else source_url,
                                    "source_location": override["source_location"] if override else location,
                                    "reason": override["reason"] if override else "Strict parsing of the retained primary-source cell; original text preserved."})
            for field in ("position", "band", "count"):
                if row.get(field) != previous.get(field):
                    entry = next(e for e in corrections()[row["record_id"]] if e["field"] == field)
                    changes.append({**entry, "class": {"position": "role_typo", "band": "band_label", "count": "band_count"}[field]})
            checked = dict(row)
            component_checks(checked)
            if "components_do_not_sum_to_total" in (checked.get("checks") or []):
                mismatches.append({**context, "total": row["total"], "parts_sum": sum(row[k] for k in MONEY_FIELDS[:-1]),
                                   "difference": sum(row[k] for k in MONEY_FIELDS[:-1]) - row["total"]})
            if row["kind"] == "kmp":
                name = re.sub(r"[^a-z0-9]+", " ", (row.get("name") or "").lower()).strip()
                role = re.sub(r"[^a-z0-9]+", " ", (row.get("position") or "").lower()).strip()
                identities[(table["body_id"], year, name, role)].append(context)
                if row.get("total") is not None:
                    person_years[(table["body_id"], name)].append({**context, "total": row["total"]})
    duplicates = [v for v in identities.values() if len(v) > 1]
    outliers = []
    for series in person_years.values():
        positives = [r["total"] for r in series if r["total"] > 0]
        if len(positives) >= 3:
            med = statistics.median(positives)
            outliers.extend({**r, "median": med} for r in series if r["total"] > max(2_000_000, med * 5))
    return {"counts": {"rows": sum(kinds.values()), "by_kind": dict(kinds), "numeric_cells": numeric_cells,
                       "lexical_cells": dict(lexical), "changed_cells": len(changes),
                       "changed_rows": len({r["record_id"] for r in changes}), "component_mismatches": len(mismatches),
                       "duplicate_candidate_groups": len(duplicates), "annual_outliers": len(outliers),
                       "legacy_csv_cells_reconciled": reconciled, "legacy_csv_disagreements": len(source_disagreements)},
            "changes": changes, "lexical_cells": malformed, "component_mismatches": mismatches,
            "duplicate_candidates": duplicates, "annual_outliers": outliers, "source_disagreements": source_disagreements}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", default=str(ROOT / "portal/public/annual-reports"))
    parser.add_argument("--baseline")
    parser.add_argument("--verify-legacy-source", action="store_true")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    result = audit(args.directory, args.baseline, args.verify_legacy_source)
    if args.out:
        args.out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(result["counts"]))


if __name__ == "__main__":
    main()
