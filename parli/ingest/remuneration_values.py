"""Source-backed remuneration corrections shared by ingestion and public export.

Only the documented cells in the registry may override a source value. Exact raw
cell guards stop a subsequent source revision from silently inheriting a repair.
The registry is reviewed with the PR; it is not a heuristic for other people.
"""
from functools import lru_cache
import json
import re
from pathlib import Path

from parli.ingest.transparency_portal import number

REGISTRY = Path(__file__).resolve().parents[2] / "data/annual-report-value-corrections.json"
MONEY_FIELDS = ("base_salary", "bonuses", "other_benefits", "superannuation",
                "long_service_leave", "other_long_term", "termination", "total")


@lru_cache(maxsize=1)
def corrections():
    entries = json.loads(REGISTRY.read_text())["corrections"]
    by_record = {}
    seen = set()
    for entry in entries:
        key = (entry["record_id"], entry["field"])
        if key in seen or not entry["source_url"] or not entry["source_location"] or not entry["reason"]:
            raise ValueError(f"Invalid remuneration correction: {key}")
        seen.add(key)
        by_record.setdefault(entry["record_id"], []).append(entry)
    return by_record


def normalize_values(row, record_id=None):
    """Reparse retained source cells, then apply guarded source corrections in place.

    Legacy band rows keep their raw cells on the row, modern rows in averages.
    Both layouts remain unchanged. Published raw text is never rewritten.
    """
    values = row.get("averages", row)
    raw = values.get("as_published", row.get("as_published", {}))
    for field, text in raw.items():
        if field in MONEY_FIELDS and field not in row.get("repaired", []):
            values[field] = number(text)
            if values[field] is not None and re.search(r"&(?:nbsp|#\w+);|[*†‡¹²³⁴⁵⁶⁷⁸⁹]|[−–]|\(\$|\$\(", text):
                if "numeric_cell_normalized" not in row.setdefault("checks", []):
                    row["checks"].append("numeric_cell_normalized")
        elif field == "count" and "averages" in row:
            row["count"] = number(text)
    if "count_as_published" in row:
        row["count"] = number(row["count_as_published"])
    rid = record_id or row.get("record_id")
    for entry in corrections().get(rid, []):
        if "source_value_corrected" not in row.setdefault("checks", []):
            row["checks"].append("source_value_corrected")
        field, after = entry["field"], entry["after"]
        target = row if field in ("position", "band", "count") else values
        value = target.get(field)
        field_raw = row.get("as_published", {}) if field in ("band", "count") else raw
        actual = field_raw.get(field, str(value) if value is not None else None) if field != "position" else value
        for check in entry.get("checks", []):
            if check not in row.setdefault("checks", []):
                row["checks"].append(check)
        if actual != entry["raw"]:
            if target.get(field) == after and field not in field_raw:
                continue  # replay of an already corrected label
            raise ValueError(f"Source changed for {rid}.{field}: expected {entry['raw']!r}, got {actual!r}; review correction")
        if field != "position" and entry["raw"] is not None:
            # This optional, existing schema field retains the original source cell.
            if field in ("band", "count"):
                holder = row
            elif "as_published" in values:
                holder = values
            elif "averages" in row and any(k in row.get("as_published", {}) for k in MONEY_FIELDS):
                holder = row  # retain the legacy monetary raw-cell layout
            else:
                holder = values
            holder.setdefault("as_published", {})[field] = entry["raw"]
        target[field] = after
    return row


def table_relationship_checks(rows, tables):
    """Mark arithmetic relationships without inferring identities or deleting rows.

    A one-person band matching a named total is a possible overlap, not proof of
    identity. Likewise, a person's total equalling other rows can be coincidence.
    These observations must not silently reclassify a real person as a total.
    """
    from collections import defaultdict
    from decimal import Decimal
    by_table = defaultdict(list)
    for row in rows:
        by_table[row["table_id"]].append(row)
    # Band and KMP disclosures have different table IDs for the same body.
    by_body = defaultdict(set)
    for row in rows:
        if row.get("kind") == "kmp" and row.get("total") is not None:
            by_body[tables[row["table_id"]]["body_id"]].add(row["total"])
    for row in rows:
        if row.get("kind", "").endswith("_band"):
            flags = []
            if str(row.get("band") or "").strip().lower() in ("total", "totals", "grand total", "all"):
                flags.append("band_aggregate_row")
            elif row.get("count") == 1 and row.get("averages", {}).get("total") in by_body[tables[row["table_id"]]["body_id"]]:
                flags.append("band_matches_named_kmp_total")
            for flag in flags:
                if flag not in row.setdefault("checks", []):
                    row["checks"].append(flag)
    for held in by_table.values():
        if len(held) < 3:
            continue
        for row in held:
            if row.get("kind") != "kmp" or not row.get("total"):
                continue
            others = [r for r in held if r is not row and r.get("kind") in ("kmp", "kmp_total")]
            if len(others) >= 2 and all(r.get("total") is not None for r in others) and Decimal(str(row["total"])) == sum(Decimal(str(r["total"])) for r in others):
                flag = "total_matches_other_table_rows"
                if flag not in row.setdefault("checks", []):
                    row["checks"].append(flag)


def component_checks(row):
    """Recompute the existing check after parsing/corrections; blanks stay unknown."""
    if row.get("kind") not in ("kmp", "kmp_total", "kmp_other"):
        return
    checks = [c for c in row.get("checks", []) if c != "components_do_not_sum_to_total"]
    parts = [row.get(k) for k in MONEY_FIELDS[:-1]]
    total = row.get("total")
    if total is not None and all(p is not None for p in parts) and abs(sum(parts) - total) > max(2, .005 * abs(total)):
        checks.append("components_do_not_sum_to_total")
    if checks:
        row["checks"] = checks
    else:
        row.pop("checks", None)
