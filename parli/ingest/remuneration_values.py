"""Source-backed remuneration corrections shared by ingestion and public export.

Only the documented cells in the registry may override a source value. Exact raw
cell guards stop a subsequent source revision from silently inheriting a repair.
The registry is reviewed with the PR; it is not a heuristic for other people.
"""
from functools import lru_cache
import json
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
        elif field == "count" and "averages" in row:
            row["count"] = number(text)
    if "count_as_published" in row:
        row["count"] = number(row["count_as_published"])
    rid = record_id or row.get("record_id")
    for entry in corrections().get(rid, []):
        field, after = entry["field"], entry["after"]
        target = row if field == "position" else values
        value = target.get(field)
        actual = raw.get(field, str(value) if value is not None else None) if field != "position" else value
        if actual != entry["raw"]:
            if target.get(field) == after and field not in raw:
                continue  # replay of an already corrected label
            raise ValueError(f"Source changed for {rid}.{field}: expected {entry['raw']!r}, got {actual!r}; review correction")
        if field != "position" and entry["raw"] is not None:
            # This optional, existing schema field retains the original source cell.
            holder = row if "averages" in row and "as_published" in row else values
            holder.setdefault("as_published", {})[field] = entry["raw"]
        target[field] = after
    return row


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
