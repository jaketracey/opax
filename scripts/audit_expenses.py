#!/usr/bin/env python3
"""Audit held IPEA CSVs and the expenses projection; never fetch or alter data.

python3 scripts/audit_expenses.py --csv-dir ~/.cache/autoresearch/ipea
Amounts/duplicate IDs/period mismatches are candidates for source review. Blank
amounts are retained as missing, never converted to zero. Rounding differences
are errors only when beyond the possible independently rounded subtotal error.
"""
import argparse
from collections import Counter
from datetime import date
import hashlib
import json
from pathlib import Path
import re


def audit(public, csv_dir=None):
    import csv
    public = Path(public)
    doc = json.loads((public / "expenses.json").read_text())
    people = doc["people"]
    errors = []
    for pid, person in people.items():
        if not re.fullmatch(r"[0-9]+", pid):
            errors.append({"class": "person_id", "person_id": pid})
        for field in ("by_year", "by_financial_year", "by_category"):
            rows = person.get(field, [])
            total = sum(v for _, v in rows)
            if field == "by_category":
                total += person.get("net_adjustments", 0)
            if abs(total - person["total"]) > (len(rows) + 2) / 2:
                errors.append({"class": "subtotal", "person_id": pid, "field": field,
                               "before": total, "total": person["total"]})
            if len({key for key, _ in rows}) != len(rows):
                errors.append({"class": "duplicate_subtotal", "person_id": pid, "field": field})
        for item in person["top"]:
            if item["amount"] <= 0:
                errors.append({"class": "nonpositive_top", "person_id": pid})
    for name, pid in doc["names"].items():
        if pid not in people:
            errors.append({"class": "unknown_name_target", "name": name, "person_id": pid})
    if doc["meta"]["people"] != len(people):
        errors.append({"class": "people_count"})
    periods = doc["meta"].get("reporting_periods", [])
    if len(set(periods)) != doc["meta"]["quarters"] or min(periods) != doc["meta"]["from"] or max(periods) != doc["meta"]["to"]:
        errors.append({"class": "period_inventory"})
    result = {"published": {"people": len(people), "rows": doc["meta"]["rows"], "quarters": len(periods),
                            "generated": doc["meta"]["generated"], "consistency_errors": errors,
                            "unlinked": doc["meta"]["unlinked"]}}
    if csv_dir is None:
        return result
    counts = Counter()
    issues, examples, files = [], {}, []
    categories = Counter()
    for path in sorted(Path(csv_dir).expanduser().glob("*.csv")):
        ids = set()
        count = 0
        legacy = Counter()
        quarter = path.name[:7].upper()
        with path.open(encoding="utf-8-sig", newline="") as stream:
            for n, row in enumerate(csv.DictReader(stream), 2):
                count += 1
                if not (row.get("FullNameWithTitle") or "").strip():
                    counts["rows_without_member"] += 1
                    continue
                counts["member_rows"] += 1
                categories[(row.get("HighLevelCategory", ""), row.get("MajorSubCategory", ""))] += 1
                for old, new in (("ReportDataID", "UniqueId"), ("RoleType", "Role"), ("PrincipalOffice", "Homebase")):
                    if row.get(old) and not row.get(new):
                        counts[f"legacy_{old}"] += 1
                        legacy[old] += 1
                        examples.setdefault(old, {"file": path.name, "csv_row": n, "before": None, "after": row[old]})
                if not row.get("PublishableNotes") and (row.get("Notes") or row.get("AnnotationText")):
                    counts["legacy_notes_rows"] += 1
                    legacy["notes"] += 1
                uid = row.get("UniqueId") or row.get("ReportDataID")
                if uid:
                    counts["rows_with_source_id"] += 1
                    if uid in ids:
                        issues.append({"class": "duplicate_source_id", "file": path.name, "csv_row": n, "id": uid})
                    ids.add(uid)
                for field in ("Amount", "NightlyRate"):
                    value = (row.get(field) or "").strip()
                    if field == "Amount" and not value:
                        counts["blank_amounts"] += 1
                    if value and not re.fullmatch(r"-?\d+(?:\.\d+)?", value):
                        issues.append({"class": "nonstandard_numeric_cell", "file": path.name, "csv_row": n,
                                       "field": field, "value": value})
                if row.get("ReportingPeriodId") and row["ReportingPeriodId"].upper() != quarter:
                    issues.append({"class": "period_id", "file": path.name, "csv_row": n})
                year, q = int(quarter[:4]), int(quarter[-1])
                expected = {"ReportingPeriodStartDate": date(year, q * 3 - 2, 1).isoformat(),
                            "ReportingPeriodEndDate": f"{year}-{['03-31', '06-30', '09-30', '12-31'][q - 1]}"}
                for field in ("ReportingPeriodStartDate", "ReportingPeriodEndDate", "FromDate", "ToDate"):
                    value = row.get(field)
                    if not value:
                        continue
                    try:
                        if date.fromisoformat(value).isoformat() != value or field in expected and value != expected[field]:
                            raise ValueError()
                    except ValueError:
                        issues.append({"class": "date_or_period", "file": path.name, "csv_row": n,
                                       "field": field, "value": value})
        start_month = ["january", "april", "july", "october"][q - 1]
        end_day_month = ["31-march", "30-june", "30-september", "31-december"][q - 1]
        # These two CKAN records use shorter historical slugs. The names
        # match source_url in the held ext_expenses records, not redirects.
        dataset = {"2018Q04": "current-and-former-parliamentarians-expenditure",
                   "2019Q01": "current-and-former-parliamentarians-expenditure-1-jan-to-31-mar-2019"}.get(
                       quarter, f"current-and-former-parliamentarians-expenditure-1-{start_month}-to-{end_day_month}-{year}")
        files.append({"file": path.name, "quarter": quarter, "rows": count,
                      "sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "legacy_fields": dict(legacy),
                      "dataset_url": f"https://data.gov.au/data/dataset/{dataset}"})
    result["csv"] = {"counts": dict(counts), "files": files, "candidates": issues,
                     "candidate_counts": dict(Counter(i["class"] for i in issues)), "legacy_examples": examples,
                     "category_pairs": [{"high": h, "major": m, "rows": n} for (h, m), n in categories.most_common()],
                     "missing_published_quarters": sorted(set(periods) - {f["quarter"] for f in files})}
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--public", default="portal/public")
    parser.add_argument("--csv-dir")
    args = parser.parse_args()
    print(json.dumps(audit(args.public, args.csv_dir), ensure_ascii=False, indent=2))
