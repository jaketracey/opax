"""Source-backed remuneration corrections shared by ingestion and public export.

Only the documented cells in the registry may override a source value. Exact raw
cell guards hold only a changed correction for review; other rows still export.
The registry is reviewed with the PR; it is not a heuristic for other people.
"""
from functools import lru_cache
import json
import re
import warnings
from html import unescape
from pathlib import Path
from os.path import commonprefix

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


def nil_cell(value):
    return re.sub(r"\s+", " ", unescape(str(value or ""))).strip() in ("-", "–", "—", "−", "0-", "0 -")


def supplier_number(value):
    """A supplier placeholder/withheld dash does not state expenditure of zero."""
    return None if nil_cell(value) else number(value)


def source_reference(row, table=None, record_id=None):
    table = table or row
    url = table.get("source_url") or (
        "https://previewapi.transparency.gov.au/delivery/items?system.codename=" + table["codename"] + "&depth=1"
        if table.get("codename") else "https://www.transparency.gov.au/data-sets")
    location = (f"{table['source_file']}, row {row.get('source_row', row.get('order'))}"
                if table.get("source_file") else f"record {record_id or row.get('record_id', row.get('id'))}")
    return url, location


def add_check(row, text):
    if text not in row.setdefault("checks", []):
        row["checks"].append(text)


FIELD_LABELS = dict(zip(MONEY_FIELDS, ("Base salary", "Bonuses", "Other benefits", "Superannuation",
    "Long service leave", "Other long-term benefits", "Termination", "Total")))
FIELD_LABELS.update(band="Pay band", count="People", position="Position")


def note_fields(note):
    """Identify readable field labels without exposing internal field names."""
    if " Source: https://" not in str(note):
        return []
    labels = str(note).split(": ", 1)[0].split(" / ")
    reverse = {label: field for field, label in FIELD_LABELS.items()}
    return [reverse[label] for label in labels] if labels and all(label in reverse for label in labels) else []


def correction_note(notes, field, reason, url, location, blank=False):
    group = notes.setdefault((reason, url), {"fields": [], "locations": [], "blank": []})
    for key, value in (("fields", field), ("locations", location)):
        if value not in group[key]:
            group[key].append(value)
    if blank and field not in group["blank"]:
        group["blank"].append(field)


def publish_notes(row, notes):
    for (reason, url), group in notes.items():
        locations = sorted(group["locations"])
        prefix = commonprefix(locations).rsplit(", ", 1)[0] if len(locations) > 1 else ""
        if prefix and all(location.startswith(prefix + ", ") for location in locations):
            location = prefix + ", " + " / ".join(location[len(prefix) + 2:] for location in locations)
        else:
            location = " / ".join(locations)
        fields = " / ".join(label for field, label in FIELD_LABELS.items() if field in group["fields"])
        blank = " Blank source cells: " + " / ".join(label for field, label in FIELD_LABELS.items() if field in group["blank"]) + "." if group["blank"] else ""
        add_check(row, f"{fields}: {reason}{blank} Source: {url} ({location}).")


def canonical_row(row):
    """Use identical metadata ordering for raw ingestion, full export and replay."""
    for holder in (row, row.get("averages", {})):
        if "as_published" in holder:
            holder["as_published"] = dict(sorted(holder["as_published"].items()))
    checks = row.pop("checks", [])
    if checks:
        row["checks"] = sorted(set(checks))
    return row


def normalize_values(row, record_id=None, table=None):
    """Reparse retained source cells, then apply guarded source corrections in place.

    Legacy band rows keep their raw cells on the row, modern rows in averages.
    Both layouts remain unchanged. Published raw text is never rewritten.
    """
    managed = {"source_value_corrected", "numeric_cell_normalized", "source_correction_held",
               "total_dash_not_stated", "combined_population_average_not_published",
               "band_average_is_named_sum", "source_population_count_corrected"}
    remaining = [c for c in row.get("checks", []) if c not in managed and not c.startswith(("Correction [", "Correction held [")) and not note_fields(c)]
    if remaining:
        row["checks"] = remaining
    else:
        row.pop("checks", None)
    notes = {}
    values = row.get("averages", row)
    raw = values.get("as_published", row.get("as_published", {}))
    rid = record_id or row.get("record_id")
    source_url, source_location = source_reference(row, table, rid)
    for field, text in raw.items():
        if field in MONEY_FIELDS and field not in row.get("repaired", []):
            values[field] = number(text)
            if values[field] is not None and not nil_cell(text) and re.search(r"&(?:nbsp|#\w+);|[*†‡¹²³⁴⁵⁶⁷⁸⁹]|[−–]|\(\$|\$\(", text):
                add_check(row, "numeric_cell_normalized")
                correction_note(notes, field, "Normalised published number spacing, sign or explicit footnote syntax; original text is retained.", source_url, source_location)
        elif field == "count" and "averages" in row:
            row["count"] = number(text)
    if "count_as_published" in row:
        row["count"] = number(row["count_as_published"])
    applied = set()
    for entry in corrections().get(rid, []):
        field, after = entry["field"], entry["after"]
        target = row if field in ("position", "band", "count") else values
        value = target.get(field)
        field_raw = row.get("as_published", {}) if field in ("band", "count", "position") else raw
        actual = field_raw.get(field, str(value) if value is not None else None)
        if actual == "":
            actual = None  # Exact empty text retains a formerly blank source cell.
        if actual != entry["raw"]:
            if target.get(field) == after and field not in field_raw:
                continue  # The source itself now supplies the reviewed value.
            message = f"Source changed for {rid}.{field}; this correction is held, and the current source value is retained. Review reference: {entry['source_url']} ({entry['source_location']})."
            warnings.warn(message, RuntimeWarning, stacklevel=2)
            add_check(row, "source_correction_held")
            correction_note(notes, field, "The Portal cell changed after review. Its correction is held; the current source value is retained pending review.", source_url, source_location)
            continue
        # This optional, existing schema field retains the original source cell.
        if field in ("band", "count", "position"):
            holder = row
        elif "as_published" in values:
            holder = values
        elif "averages" in row and any(k in row.get("as_published", {}) for k in MONEY_FIELDS):
            holder = row  # retain the legacy monetary raw-cell layout
        else:
            holder = values
        holder.setdefault("as_published", {})[field] = entry["raw"] if entry["raw"] is not None else ""
        target[field] = after
        applied.add(field)
        add_check(row, "source_value_corrected")
        for check in entry.get("checks", []):
            add_check(row, check)
        correction_note(notes, field, entry["reason"], entry["source_url"], entry["source_location"], entry["raw"] is None)
    if row.get("repaired"):
        add_check(row, "reference_mark_removed")
    for field in row.get("repaired", []):
        reason = ("Removed a fused reference prefix; the corrected total matches the key management personnel total in the body's financial statements. Other components remain incomplete."
                  if rid == "tp-2020-21-96177e4ed16aa634bedd1a89e7d3d1a2" else
                  "Removed a fused footnote digit using the inherited row reconciliation; the corrected components sum to the stated total.")
        correction_note(notes, field, reason, source_url, source_location)
    # A total dash is not a zero declaration when other monetary cells contain
    # amounts. In the affected source tables, the real total is column-shifted.
    total_raw = values.get("as_published", {}).get("total", row.get("as_published", {}).get("total"))
    other_money = any(values.get(k) not in (None, 0) or (
        values.get(k) is None and raw.get(k) and not nil_cell(raw[k]) and re.search(r"[0-9]", raw[k])
    ) for k in MONEY_FIELDS[:-1])
    if "total" not in applied and nil_cell(total_raw) and other_money:
        values["total"] = None
        add_check(row, "total_dash_not_stated")
        correction_note(notes, "total", "The source total is a dash while other monetary columns contain amounts. A column shift may be present; the total remains unknown rather than being stated as zero.", source_url, source_location)
    publish_notes(row, notes)
    return canonical_row(row)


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
