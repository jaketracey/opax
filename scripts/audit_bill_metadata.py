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
from roster_source_profiles import reference

sys.path.insert(0, str(Path(__file__).resolve().parent / "bills_registry"))
import bills_fetch  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
ALRC = "https://www.alrc.gov.au/wp-content/uploads/2022/12/"
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def sponsor_identity(bill, bundle, roster):
    """Reuse the exporter's join, bounded by held service and an accepted profile."""
    if not bundle or not bill.get("introduced"):
        return None
    people = {p["person_id"]: p for p in bundle["people"]}
    seats = {s["electorate_id"]: s for s in bundle["electorates"]}
    terms = [t for t in bundle["terms"] if seats[t["electorate_id"]]["chamber"] == bill.get("originating_house")
             and t["start"] <= bill["introduced"] and (not t.get("end") or bill["introduced"] <= t["end"])]
    members = {}
    for term in terms:
        person = people[term["person_id"]]
        pid = person.get("legacy_person_id", "")
        if person.get("jurisdiction") == "federal" and pid.isdigit():
            members[pid] = export.roster_identity.member(pid, [person["name"], *person.get("aliases", [])],
                bill["originating_house"], int(term["start"][:4]), int(term["end"][:4]) if term.get("end") else None)
    candidate = {k: bill.get(k) for k in ("sponsor", "introduced", "originating_house", "sponsor_person_id")}
    if not export.fill_sponsor_ids([candidate], members):
        return None
    pid = candidate["sponsor_person_id"]
    # Recover exact full-name profiles only. Name variants such as Rob/Robert
    # Oakeshott retain their existing unlinked state pending separate review.
    profiles = [p for p in roster if p.get("pid") == pid and len(p.get("name", "").split()) > 1 and
                any(export.roster_identity.parts(export.sponsor_print(bill)) == export.roster_identity.parts(n)
                    for n in (p.get("name"), p.get("full")) if n)]
    if len(profiles) != 1:
        return None
    term = next(t for t in terms if people[t["person_id"]].get("legacy_person_id") == pid)
    person = people[term["person_id"]]
    sources = {s["source_id"]: s for s in bundle["sources"]}
    source = sources[term["sources"][0]]
    identity_sources = [{k: sources[s][k] for k in ("url", "sha256")}
                        for s in person["sources"] if s in sources and sources[s].get("sha256")]
    return pid, {"source_url": source["url"], "sha256": source["sha256"],
                 "location": f"{person['name']}; {term['representation_id']}; {term['start']} to {term.get('end') or 'ongoing'}",
                 "identity_sources": identity_sources}


def write_published(path, value):
    compact = "\n" not in path.read_text().rstrip("\n")
    path.write_text(json.dumps(value, ensure_ascii=False, indent=None if compact else 1,
                               separators=(",", ":") if compact else None) + "\n")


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
                          "sha256": digest}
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
                "location": "bills-progress table, final dated event",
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
    public = root / "portal/public"
    bundle = reference(root) if (public / "electorates/manifest.json").exists() else None
    roster = json.loads((public / "parliamentarians.json").read_text())["people"] if bundle else []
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
        if bill["key"].startswith("au-federal-alrc-") and bill.get("sponsor") and not bill.get("sponsor_person_id"):
            # The ALRC source's explicit sponsor print must agree as well as
            # the dated member and the accepted full-name profile.
            printed = sources.cell(bill, "D", "(s) " + bill["sponsor"])
            identity = sponsor_identity(bill, bundle, roster) if printed else None
            if identity:
                pid, evidence = identity
                evidence["printed_sponsor_source"] = printed
                if change(bill, "sponsor_person_id", bill.get("sponsor_person_id"), pid, evidence, "recovered-sponsor-identity"):
                    bill["sponsor_person_id"] = pid
                    item["sponsor_person_id"] = pid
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
            write_published(directory / (key + ".json"), docs[key])
        if removed:
            index["bills"] = [b for b in index["bills"] if b["key"] not in removed]
            index["count"] = len(index["bills"])
            index["redirects"] = {**index.get("redirects", {}), **removed}
            for key in removed:
                (directory / (key + ".json")).unlink()
        write_published(directory / "index.json", index)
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
