"""Refresh the public registry from saved ParlInfo listing and billhome HTML.

No network, permanent DB writes or model calls. See docs/BILLS-CONTRACT.md.
"""
from __future__ import annotations

import argparse
from datetime import date, datetime, timezone
import json
from pathlib import Path
import re
import sys
from urllib.parse import unquote

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]
import bills_common as bc
import bills_fetch as fetch
import export_bills as export
from vm.bills_guard import regressions
from vm.validate_data import bill_doc_errors


def inventory(folder, parliament):
    listings, totals = {}, set()
    for path in folder.glob("listing*.html"):
        html = path.read_text()
        count = re.search(r'of ([\d,]+)(?:&nbsp;|\s)+matches', html)
        if not count or f'ParliamentNumber:"{parliament}"' not in unquote(html):
            raise ValueError(f"Unexpected results page {path.name}")
        totals.add(int(count[1].replace(",", "")))
        for row in fetch.parse_listing(html):
            code = row["code"]
            if not re.fullmatch(r"[rs]\d+", code) or code in listings:
                raise ValueError(f"Invalid or duplicate bill code {code}")
            listings[code] = row
    if not listings or totals != {len(listings)}:
        raise ValueError(f"Incomplete listing: {len(listings)} of {totals}")
    return listings


def project(html, row, parliament, old):
    code = row["code"]
    # A saved browser DOM expands relative EM links. Take only document IDs,
    # never request parameters, cookies or source HTML into the public files.
    html = re.sub(r'href="https://parlinfo\.aph\.gov\.au/[^"]*?display\.w3p;query=Id%3A%22(?=legislation%2Fems%2F)',
                  'href="display.w3p;query=Id%3A%22', html)
    rec = fetch.parse_billhome(html, code)
    key = bc.bill_key(code)
    title = rec["short_title"]
    if (not title or bc.norm(title) != bc.norm(row["title"])
            or f'legislation/billhome/{code}"' not in unquote(html)
            or old and (old["key"] != key or bc.norm(old["title"]) != bc.norm(title))):
        raise ValueError(f"{code}: inconsistent bill identity")
    house = export.house_code(rec["chamber"])
    url = bc.display_url(row["parlinfo_id"])
    events = export.key_dates([{**e, "house": export.house_code(e["house"]), "url": url}
                               for e in rec["events"]])
    intro = min((e["date"] for e in events if e["stage"] == "introduced" and e["house"] == house), default=None)
    if (not house or not intro or intro != row["record_date"] or old and old["introduced"] != intro
            or any(date.fromisoformat(e["date"]) > date.today() or e["date"] < intro for e in events)):
        raise ValueError(f"{code}: inconsistent introduction or progress")
    status = export.final_status(bc.map_status(rec["status"]), events)
    if status == "unknown":
        raise ValueError(f"{code}: unknown status {rec['status']}")
    latest = max(e["date"] for e in events)
    if old and (latest, status) == (old["status_as_of"], old["status"]):
        return None
    sponsors = export.registry_sponsors(rec, rec, None)
    first = sponsors[0] if sponsors else {}
    doc = old.copy() if old else dict(
        key=key, title=title, short_title=title, aliases=[], jurisdiction="federal",
        parliament=parliament, introduced=intro, originating_house=house,
        sponsor=first.get("name"), sponsor_party=first.get("party"), sponsor_person_id=None,
        sponsors=sponsors, portfolio=rec["portfolio"], summary=None, divisions=[], speeches=[], acts=[], sources=[])
    doc.update(status=status, status_as_of=latest, key_dates=events, **export.lifecycle_fields(events))
    doc = export.with_ended(doc, export.bill_ended(status, rec["status"], events))
    sources = {s["url"]: s for s in doc["sources"]}
    for em in rec["em_docs"]:
        if re.fullmatch(rf'legislation/ems/{code}_[\w-]+', em["doc_id"]):
            link = bc.display_url(em["doc_id"])
            sources.setdefault(link, dict(kind=fetch.em_kind(em["label"]), url=link, document_date=None, licence=bc.LICENCE))
    sources[url] = dict(kind="billhome", url=url, document_date=intro, licence=bc.LICENCE)
    doc["sources"] = list(sources.values())
    reasons = regressions(old or {}, doc)
    if reasons:
        raise ValueError(f"{code}: {reasons}")
    return doc


def link_votes(docs, directory):
    """Only exact bill headings, bounded by the bill's recorded dates."""
    if not docs:
        return
    since = min(d["introduced"] for d in docs)
    candidates = [export.division_record(directory, r["key"])
                  for r in json.loads((directory / "index.json").read_text())["divisions"]
                  if r["key"].startswith("federal-") and r["date"] >= since]
    for doc in docs:
        heading = re.compile(r"(?:^|, |\s[–—-]\s)" + re.escape(doc["title"]) + r"(?=,|;|$)")
        known = {v["key"] for v in doc["divisions"]}
        for record in candidates:
            if (record["key"] in known or not doc["introduced"] <= record["date"] <= doc["status_as_of"]
                    or not heading.search(record.get("name") or "")):
                continue
            stage = export.division_stage(record["name"])
            title = export.division_title(stage)
            splits = {}
            paired = 0
            for voter in record["members"]:
                paired += voter["vote"] == "paired"
                if voter["vote"] in ("aye", "no"):
                    party = voter.get("party") or "Unknown"
                    splits.setdefault(party, {"ayes": 0, "noes": 0})["ayes" if voter["vote"] == "aye" else "noes"] += 1
            if any(sum(s[k] for s in splits.values()) != record[k] for k in ("ayes", "noes")):
                raise ValueError(f"Incomplete division {record['key']}")
            unknown = sum(splits.get("Unknown", {}).values())
            doc["divisions"].append({
                **{k: record[k] for k in ("key", "date", "house", "ayes", "noes")},
                "question": export.division_question(record.get("question"), record["name"]),
                "stage": stage, **({"title": title} if title else {}), "outcome": record["result"],
                "party_splits": splits, "paired": paired, "url": record.get("source_url"),
                "party_coverage": {"dated": record["ayes"] + record["noes"] - unknown, "unknown": unknown}})
        doc["divisions"].sort(key=lambda d: (d["date"], d["key"]))


def refresh(folder, out, parliament, apply=False, plan=False):
    listing = inventory(folder, parliament)
    index = json.loads((out / "index.json").read_text())
    rows = {row["key"]: row for row in index["bills"]}
    expected = {key for key, row in rows.items() if row["parliament"] == parliament and row["status"] != "exposure_draft"}
    if missing := expected - {bc.bill_key(code) for code in listing}:
        raise ValueError(f"Missing published bills: {sorted(missing)}")
    docs, new = [], []
    for code, row in listing.items():
        key = bc.bill_key(code)
        old = json.loads((out / f"{key}.json").read_text()) if key in rows else None
        if old and old["status"] != "before_parliament" and not (
                old["status"] == "passed" and not any(e["stage"] == "royal_assent" for e in old["key_dates"])):
            continue
        if plan:
            print(f"{code}.html\t{bc.display_url(row['parlinfo_id'])}")
            continue
        doc = project((folder / f"{code}.html").read_text(), row, parliament, old)
        if doc:
            docs.append(doc)
            if not old:
                new.append(doc)
    if plan:
        return
    if new:
        export.fill_sponsor_ids(new, export.roster_identity.pinned_members())
        export.fill_sponsor_parties(new)
        for doc in new:
            doc["sponsors"] = export.published_sponsors(doc)
    link_votes(docs, out.parent / "divisions")
    for doc in docs:
        if errors := bill_doc_errors(doc):
            raise ValueError(errors)
        rows[doc["key"]] = export.index_row(doc)
    print(f"{len(listing)} listed, {len(new)} new, {len(docs)-len(new)} updated")
    if apply and docs:
        index.update(count=len(rows), generated_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
                     bills=sorted(rows.values(), key=export.index_sort_key, reverse=True))
        for doc in docs:
            (out / (doc["key"] + ".json")).write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
        export.write_index(out / "index.json", index)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--parliament", type=int, default=48)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--plan", action="store_true", help="list the bill pages to save for this refresh")
    mode.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    refresh(args.folder, HERE.parents[1] / "portal/public/bills", args.parliament, args.apply, args.plan)
