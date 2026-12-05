#!/usr/bin/env python3
"""Offline audit of bill metadata and already-reviewed export cleanup.

No fetching or database writes. --apply materializes only existing exporter
rules after checking cached primary records; it preserves the published field
set, except for the exporter's documented duplicate redirects.
"""
import argparse
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
import hashlib
import json
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET
import zipfile

import export_bills as export

sys.path.insert(0, str(Path(__file__).resolve().parent / "bills_registry"))
import bills_fetch  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
ALRC = "https://www.alrc.gov.au/wp-content/uploads/2022/12/"
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def workbook_rows(path):
    """Read the held ALRC Data sheet with cell references, without pandas."""
    with zipfile.ZipFile(path) as archive:
        strings = ["".join(si.itertext()) for si in ET.fromstring(
            archive.read("xl/sharedStrings.xml")).findall("m:si", NS)]
        sheet = ET.fromstring(archive.read("xl/worksheets/sheet2.xml"))
        for row in sheet.findall("m:sheetData/m:row", NS)[1:]:
            cells = {}
            for cell in row:
                value = cell.find("m:v", NS)
                if value is not None:
                    cells[re.sub(r"\d", "", cell.attrib["r"])] = (
                        strings[int(value.text)] if cell.attrib.get("t") == "s" else value.text)
            yield int(row.attrib["r"]), cells


def excel_date(value):
    try:
        return (datetime(1899, 12, 30) + timedelta(days=float(value))).date().isoformat()
    except (TypeError, ValueError, OverflowError):
        return None


class Sources:
    def __init__(self, cache):
        self.cache = cache
        self.rows = defaultdict(list)
        for filename, url in (("status.xlsx", "Status-of-Commonwealth-Bills.xlsx"),
                              ("progress.xlsx", "Progress-of-Commonwealth-Bills-through-Parliament.xlsx")):
            path = cache / "bills" / filename
            if not path.exists():
                continue
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            for row_number, cells in workbook_rows(path):
                if not cells.get("H"):
                    continue
                source = {"source_url": ALRC + url, "location": f"Data!{{column}}{row_number}",
                          "sha256": digest, "cache_path": str(path)}
                record = (cells, source)
                self.rows[(export.norm(cells["H"]), excel_date(cells.get("B")),
                           export.house_code(cells.get("E")))].append(record)
                match = re.search(r"[?&]bId=([^&]+)", cells.get("L", ""))
                if match:
                    self.rows["au-federal-" + match[1]].append(record)

    def matching(self, bill):
        return self.rows.get(bill["key"], []) or self.rows.get((
            export.norm(bill["title"]), bill.get("introduced"), bill.get("originating_house")), [])

    def cell(self, bill, column, expected, event_date=None):
        for cells, provenance in self.matching(bill):
            if cells.get(column) == expected and (event_date is None or excel_date(cells.get("K")) == event_date):
                return {**provenance, "location": provenance["location"].format(column=column),
                        "source_value": expected}
        return None

    def events(self, bill):
        code = bill["key"].removeprefix("au-federal-")
        path = self.cache / "bills_v2/billhome" / (code + ".html")
        if path.exists():
            body = path.read_text()
            rec = bills_fetch.parse_billhome(body, code)
            return rec["events"], {"source_url": "https://parlinfo.aph.gov.au/parlInfo/search/display/display.w3p;query=Id%3A%22legislation/billhome/" + code + "%22",
                "location": "bills-progress table, final dated event", "cache_path": str(path),
                "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
        events = []
        for cells, provenance in self.matching(bill):
            when = excel_date(cells.get("K"))
            if when and cells.get("J"):
                events.append({"stage": "other", "date": when, "event_raw": cells["J"],
                               "_source": {**provenance, "location": provenance["location"].format(column="J")}})
        events.sort(key=lambda e: e["date"])
        source = events[-1]["_source"] if events else None
        return events, source


def audit(root=ROOT, cache=None, apply=False):
    directory = root / "portal/public/bills"
    index = json.loads((directory / "index.json").read_text())
    sources = Sources(cache or Path.home() / ".cache/autoresearch")
    fixes, open_items = [], []
    counts = Counter(published_bills=len(index["bills"]))
    docs = {}
    seen = defaultdict(list)

    def change(bill, field, before, after, provenance, reason):
        if provenance:
            fixes.append({"key": bill["key"], "field": field, "before": before, "after": after,
                          "reason": reason, **provenance})
            return True
        open_items.append({"key": bill["key"], "field": field, "before": before,
                           "proposed": after, "reason": "cached-primary-evidence-unavailable"})
        return False

    for item in index["bills"]:
        bill = json.loads((directory / (item["key"] + ".json")).read_text())
        docs[bill["key"]] = bill
        seen[(export.norm(bill["title"]), bill.get("introduced"), bill.get("originating_house"))].append(bill["key"])
        for field, value in item.items():
            if field not in bill:
                continue
            expected = len(bill[field]) if field in ("divisions", "speeches", "acts") else bill[field]
            if value != expected:
                open_items.append({"key": bill["key"], "field": field, "reason": "index-detail-mismatch",
                                   "index": value, "detail": expected})
        for event in bill.get("key_dates", []):
            if event.get("date"):
                try:
                    date.fromisoformat(event["date"])
                except ValueError:
                    open_items.append({"key": bill["key"], "reason": "invalid-date", "event": event})
        prints = export.portfolio_sponsors(bill.get("portfolio"))
        if prints is not None:
            evidence = sources.cell(bill, "D", bill["portfolio"])
            if change(bill, "portfolio", bill["portfolio"], None, evidence, "sponsor-print-in-portfolio"):
                bill["portfolio"] = None
                item["portfolio"] = None
            if not bill.get("sponsor") and prints:
                if change(bill, "sponsor", bill.get("sponsor"), prints[0], evidence, "sponsor-in-portfolio-column"):
                    bill["sponsor"] = prints[0]
                    item["sponsor"] = prints[0]
        for position, event in enumerate(bill.get("key_dates", [])):
            if event.get("house") == "Assent":
                evidence = sources.cell(bill, "I", "Assent", event.get("date"))
                if change(bill, f"key_dates[{position}].house", "Assent", None, evidence, "assent-is-not-a-chamber"):
                    event["house"] = None
        if bill.get("status") == "lapsed":
            events, evidence = sources.events(bill)
            after = export.final_status(bill["status"], events)
            if after != bill["status"]:
                if evidence:
                    last = max(e["date"] for e in events)
                    evidence = {**evidence, "source_value": [e["event_raw"] for e in events if e["date"] == last]}
                if change(bill, "status", bill["status"], after, evidence, "final-question-negatived"):
                    bill["status"] = after
                    item["status"] = after

    # The existing reviewed suppression file is the authority for identities;
    # never infer a duplicate merely from two titles (different chambers recur).
    suppressed = [s for s in export.load_suppressed() if s["key"] in docs]
    for row in suppressed:
        old, target = docs[row["key"]], docs.get(row["duplicate_of"])
        if target is None:
            open_items.append({"key": row["key"], "reason": "missing-duplicate-target"})
            continue
        events, evidence = sources.events(target)
        if evidence and old.get("introduced") == target.get("introduced") and old.get("originating_house") == target.get("originating_house"):
            fixes.append({"key": old["key"], "field": "published_record", "before": old["key"],
                          "after": row["duplicate_of"], "reason": "reviewed-duplicate",
                          "source_url": row["evidence_url"], "location": "bill title, originating chamber and introduction event",
                          "reviewed_evidence": row["evidence"], "cached_primary": evidence})
        else:
            open_items.append({"key": old["key"], "reason": "duplicate-primary-evidence-unavailable"})

    removed = {f["key"]: f["after"] for f in fixes if f["reason"] == "reviewed-duplicate"}
    for fix in fixes:
        fix["applied_surface"] = ("redirect_and_record_removed" if fix["reason"] == "reviewed-duplicate"
                                  else "record_removed" if fix["key"] in removed
                                  else "detail" if fix["field"].startswith("key_dates[")
                                  else "index_and_detail")
    counts.update(f["reason"] for f in fixes)
    counts["distinct_corrected_bills"] = len({f["key"] for f in fixes})
    counts["retained_field_corrections"] = sum(f["applied_surface"] in ("index_and_detail", "detail") for f in fixes)
    counts["open_items"] = len(open_items)
    report = {"counts": dict(counts), "fixes": fixes, "open_items": open_items,
              "shape_changes": ["index.redirects: existing exporter contract; removed legacy bills redirect to their canonical records"] if removed else []}
    if apply:
        for key in {f["key"] for f in fixes} - removed.keys():
            (directory / (key + ".json")).write_text(json.dumps(docs[key], ensure_ascii=False, indent=1) + "\n")
        if removed:
            index["bills"] = [b for b in index["bills"] if b["key"] not in removed]
            index["count"] = len(index["bills"])
            index["redirects"] = {**index.get("redirects", {}), **removed}
            for key in removed:
                (directory / (key + ".json")).unlink()
        (directory / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n")
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--cache", type=Path, default=Path.home() / ".cache/autoresearch")
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    result = json.dumps(audit(args.root, args.cache, args.apply), ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.write_text(result)
    else:
        print(result, end="")


if __name__ == "__main__":
    main()
