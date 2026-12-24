"""Backfill the verified register from saved public disclosures. No network access.

Never join on a supplier's name, a title alone, or a contract reference alone.
Preserve original award, amount, source and date basis. A panel remains one row.
"""
import argparse
from collections import defaultdict
import csv
from datetime import date, datetime
import gzip
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import parse_qs, urlsplit

from bs4 import BeautifulSoup

from export_state_contracts import (
    DETAIL_FIELDS, MANIFEST, ROOT, SNAPSHOT, digest, submissions, tas_period,
    tas_suppliers, with_details, write_snapshot,
)
from prepare_bulk_state_contracts import NT, WA_LIST, WAYBACK, local_date, nt_detail_rows, read_page, text, victoria_rows, wa_rows
from prepare_state_contracts import clean, nsw_rows

REVIEWED = SNAPSHOT.with_name("reviewed-details.json")
VIC_EXTRACT = "https://deangelis.com.au/wp-content/uploads/2026/10/victorian-contracts-public-1.csv"
ACT_EXTRACT = "https://www.data.act.gov.au/resource/pfs5-8d64.csv?$limit=5000"


def supplier_fields(parties):
    # Only take the supplier name and a labelled, single-party ABN. Never
    # copy the address, phone numbers, contacts or email links in the table.
    parties = list(dict.fromkeys((name, abn) for name, abn in parties if name))
    names = list(dict.fromkeys(name for name, _ in parties))
    return {"supplier": " · ".join(names) or None,
            "supplier_abn": parties[0][1] if len(parties) == 1 else None}


def victoria_detail(page):
    fields = {text(label): text(label.parent.find_next_sibling("div")) for label in page.select(".LIST_TITLE")}
    parties = []
    for cell in page.select("tr.contractor td.contractor-details"):
        name = text(cell.select_one(":scope > span.strong, :scope > b, :scope > strong"))
        icon = cell.select_one("td .fa-hashtag")
        value = text(icon.find_parent("td").find_next_sibling("td")) if icon else None
        abn = re.fullmatch(r"(\d{11})\(ABN\)", re.sub(r"\s+", "", value or ""), re.I)
        parties.append((name, abn[1] if abn else None))
    pricing = re.search(r"\((Fixed|Estimate)\)$", fields.get("Total Value of the Contract") or "")
    return dict(reference=fields.get("Contract Number"), title=fields.get("Title"),
                contract_type=fields.get("Type"), unspsc=fields.get("UNSPSC"),
                price_type=pricing[1] if pricing else None,
                agency=fields.get("Public Body"),
                start_date=local_date(fields.get("Starting Date"), "%d %b %Y", "%d %B %Y"),
                end_date=local_date(fields.get("Expiry Date"), "%d %b %Y", "%d %B %Y"),
                **supplier_fields(parties))


def wa_detail(page):
    fields = {text(label): text(label.find_next_sibling("td")) for label in page.select("td.label")}
    parties = []
    for heading in page.select("h2.thtitle"):
        if text(heading) != "Contractors":
            continue
        for label in heading.find_parent("table").select("td.label"):
            if re.fullmatch(r"\d+\)", text(label) or ""):
                cell = label.find_next_sibling("td")
                parties.append((text(cell.find("div", recursive=False)), None))
    categories = [value for key, value in fields.items() if re.fullmatch(r"UNSPSC \d+", key or "") and value]
    return dict(reference=fields.get("Reference Number"), title=fields.get("Title"),
                procurement_method=fields.get("Procurement Method"), contract_type=fields.get("Type of Work"),
                unspsc=" · ".join(categories) or None, submissions=submissions(fields.get("Number of Submissions")),
                start_date=local_date(fields.get("Commencement Date"), "%d %b, %Y", "%d/%m/%Y"),
                end_date=local_date(fields.get("Final Expiry Date"), "%d %b, %Y", "%d/%m/%Y"),
                **supplier_fields(parties))


def tas_detail(page):
    labels = {text(cell): text(cell.find_next_sibling()) for cell in page.select("#content .editor-label")}
    start, end = tas_period(labels)
    parties = ((name, None) for name in tas_suppliers(page.select_one("#content")))
    return dict(reference=labels.get("Unique Tender ID"), title=labels.get("Procurement Title"),
                start_date=start, end_date=end, unspsc=labels.get("UNSPSC Category"),
                submissions=submissions(labels.get("Total Number of Bids Received")), **supplier_fields(parties))


def qld_period(value):
    if isinstance(value, datetime):
        return value.date().isoformat()
    for fmt in ("%d/%m/%Y", "%d-%m-%Y", "%Y-%m-%d", "%d-%b-%y", "%d-%b-%Y",
                "%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%d/%m/%Y %H:%M", "%d %b %Y"):
        try:
            return datetime.strptime(str(value).strip(), fmt).date().isoformat()
        except ValueError:
            continue
    return None


def qld_terms(path, rows):
    """Replay the exact disclosure key used by parli.ingest.qld_contracts."""
    from parli.ingest.qld_contracts import map_columns, parse_amount, parse_date, read_rows

    header, entries = read_rows(path, path.suffix[1:].upper())
    cols = map_columns(header)
    for i, label in enumerate(header):
        if label.strip().lower() in ("commence date", "contract commencement"):
            cols["start"] = i
        if label.strip().lower() == "finish date":
            cols["end"] = i
    if not {"start", "end"}.intersection(cols):
        return
    terms = defaultdict(set)
    for entry in entries:
        def cell(key):
            index = cols.get(key, len(entry))
            return entry[index] if index < len(entry) else None

        def string(key):
            return str(cell(key) or "").strip()

        amount = parse_amount(cell("amount"))
        if amount is None or not string("supplier_name"):
            continue
        key = "|".join([string("agency").lower(), string("supplier_name").lower(),
                        parse_date(cell("award_date")) or "", f"{amount:.2f}", string("description").lower()[:80]])
        rid = "qld:" + hashlib.sha1(key.encode()).hexdigest()
        row = rows.get(rid)
        if row and (row["reference"] or "") == string("reference") and (
                not string("description") or row["title"] == string("description")):
            terms[rid].add((qld_period(cell("start")), qld_period(cell("end"))))
    for rid, pairs in terms.items():
        if len(pairs) == 1:
            start, end = pairs.pop()
            yield rid, dict(start_date=start, end_date=end)


def fill(row, detail, url=None):
    """Add missing fields only. Reject a mismatched notice or contradictory period."""
    for key in ("reference", "title", "agency", "url", "supplier", "start_date", "end_date"):
        if key in detail and (key in ("reference", "title", "agency", "url") or (row.get(key) and detail[key])):
            if clean(row.get(key)) != clean(detail[key]):
                return False
    start = row.get("start_date") or detail.get("start_date")
    end = row.get("end_date") or detail.get("end_date")
    if start and end and start > end:
        return False
    additions = {k: detail[k] for k in ("supplier", "supplier_abn", "description", "procurement_method", *DETAIL_FIELDS)
                 if row.get(k) is None and detail.get(k) not in (None, "")}
    if not additions:
        return False
    if additions.get("supplier_abn") and not detail.get("supplier"):
        raise ValueError(f"ABN without supplier for {row['id']}")
    if url and url != row["url"]:
        additions["detail_url"] = url
    row.update(additions)
    return True


def backfill(root, rows, sources):
    """Read each original file once. Receipts never contain dynamic query strings."""
    receipts = []

    def record(url, sha, count, captured=None):
        if count:
            receipt = {"url": url, "sha256": sha, "records": count}
            if captured:
                receipt["archive_timestamp"] = captured
            receipts.append(receipt)

    for detail in json.loads((ROOT / REVIEWED).read_text()):
        row = rows.get(detail["id"])
        if row:
            if any(row[k] != detail[k] for k in ("reference", "agency", "title", "url", "start_date")):
                raise ValueError(f"Reviewed detail differs from notice {row['id']}")
            if fill(row, detail):
                record(detail["url"], digest(ROOT / REVIEWED), 1)

    path = root / "nsw-awards.jsonl.gz"
    if path.exists():
        sha = digest(path)
        source = next(item for item in sources["NSW"]["inputs"] if item["sha256"] == sha)
        count = sum(fill(rows[r["id"]], r) for r in nsw_rows(path) if r["id"] in rows)
        record(source["url"], sha, count)

    path = root / "act.csv"
    if path.exists():
        count = 0
        with path.open(encoding="utf-8-sig") as stream:
            for index, entry in enumerate(csv.DictReader(stream), 1):
                row = rows.get(f"act:pfs5-8d64:{index}")
                if not row or (entry["execution_date"][:10] or None) != row["award_date"]:
                    continue
                count += fill(row, dict(reference=entry["contract_number"], title=entry["contract_title"],
                                        supplier=entry["contractor_name"] or None, agency=entry["directorate"],
                                        contract_type=entry["contract_type"].replace("_", " ").capitalize() or None,
                                        unspsc=clean(entry.get("unspsc_classification")),
                                        end_date=entry["expiry_date"][:10] or None))
        record(ACT_EXTRACT, digest(path), count)

    for path in sorted((root / "tas").glob("*.html")):
        page, meta = read_page(path)
        row = rows.get("tas:" + path.stem)
        if row and row["url"] == meta["url"] and fill(row, tas_detail(page)):
            record(row["url"], meta["sha256"], 1)

    grouped = defaultdict(dict)
    for rid, row in rows.items():
        if row["jurisdiction"] == "QLD":
            grouped[row["url"]][rid] = row
    for url, group in grouped.items():
        key = hashlib.sha1(url.encode()).hexdigest()[:16]
        path = next((root / "qld").glob(key + ".*"), None)
        if path:
            count = sum(fill(group[rid], detail) for rid, detail in qld_terms(path, group))
            record(url, digest(path), count)

    # Public listings publish expiry dates, but omit suppliers. Only accept
    # pages of the exact buyer listings already represented in the snapshot.
    def listing_buyer(url):
        parts = urlsplit(url)
        if (parts.scheme, parts.netloc, parts.path) != ("https", "www.tenders.vic.gov.au", "/contract/search"):
            return None
        params = parse_qs(parts.query)
        ids = params.get("buyerId", [])
        if len(ids) == 1 and ids[0].isdecimal() and set(params) <= {
                "buyerId", "browse", "page", "desc", "orderBy", "startDateFrom", "startDateTo"}:
            return ids[0]
        return None

    # A contract can move to the next page as newer records are published.
    buyers = {listing_buyer(item["url"]) for item in sources["VIC"]["inputs"]} - {None}
    for path in sorted((root / "vic-register-pages").glob("*.html")):
        page, meta = read_page(path)
        if listing_buyer(meta["url"]) not in buyers:
            raise ValueError(f"Unexpected listing {path.name}")
        count = 0
        for entry in victoria_rows(page, {"agency": None, "captured": meta.get("captured")}):
            row = rows.get(entry["id"])
            if row and row["start_date"] == entry["start_date"]:
                count += fill(row, {k: entry.get(k) for k in (
                    "reference", "title", "url", "end_date", "published_status", "status_date")})
        record(meta["url"], meta["sha256"], count)

    # Publisher detail exports saved by a reviewer. Never fetch a restricted
    # detail URL here. Use the canonical publisher link and verify the notice.
    lookup = {r["url"]: r for r in rows.values() if r["id"].startswith(("vic:buying-for-victoria:", "wa:tenders-wa:"))}
    for path in sorted((root / "contract-details").glob("*.html")):
        page, meta = read_page(path)
        row = lookup.get(meta["url"])
        if not row:
            raise ValueError(f"Unknown contract detail {path.name}")
        parser = victoria_detail if row["jurisdiction"] == "VIC" else wa_detail
        detail = parser(page)
        if not detail["reference"] or not detail["title"]:
            raise ValueError(f"Missing contract identity {path.name}")
        if fill(row, detail):
            record(row["url"], meta["sha256"], 1)

    # Saved public captures. Rebuild links from identifiers, never from raw
    # archive query parameters (which may include historical session tokens).
    for path in sorted((root / "captures").glob("*.html")):
        page, meta = read_page(path)
        kind, number, stamp = meta["id"], meta["key"], meta["timestamp"]
        if not number.isdecimal() or not re.fullmatch(r"\d{14}", stamp):
            raise ValueError(f"Invalid archive identity {path.name}")
        base = f"{WAYBACK}/web/{stamp}/"
        if kind == "wa":
            url = base + WA_LIST + "?action=contract-view"
            count = 0
            for entry in wa_rows(page, url):
                row = rows.get(entry["id"])
                if row and row["description"] == entry["description"] and row["award_date"] == entry["award_date"]:
                    count += fill(row, entry)
            record(url, meta["sha256"], count)
            continue
        prefix = {"vic": "vic:buying-for-victoria:", "wadeets": "wa:tenders-wa:", "nt": "nt:qtol:"}[kind]
        row = rows.get(prefix + number)
        if not row:
            continue
        url = base + row["url"]
        if kind == "nt":
            url = base + NT + "/Tender/Details/" + number
            awards = list(nt_detail_rows(page, url))
            if not awards:
                continue
            detail = supplier_fields((r["supplier"], r["supplier_abn"]) for r in awards)
            detail.update(title=awards[0]["title"], agency=awards[0]["agency"])
            if re.sub(r"^(Quote |Select Tender )", "", row["reference"]) != awards[0]["reference"]:
                continue
        else:
            detail = victoria_detail(page) if kind == "vic" else wa_detail(page)
            if not detail["reference"] or not detail["title"]:
                continue
        # WA replay URLs contain transient parameters. Keep only the
        # government link, the capture timestamp and the hash for that source.
        if kind == "wadeets":
            url = row["url"]
        if fill(row, detail, url):
            row["detail_captured"] = datetime.strptime(stamp, "%Y%m%d%H%M%S").date().isoformat()
            record(url, meta["sha256"], 1, stamp)

    # Optional published third-party transcription. Keep it identifiable and
    # subordinate to the original register. Do not use its approximated values.
    path = root / "vic-review.csv"
    if path.exists():
        count = 0
        with path.open(encoding="utf-8-sig") as stream:
            for item in csv.DictReader(stream):
                row = rows.get("vic:buying-for-victoria:" + item["Register ID"])
                if not row or row["supplier"] or item["Supplier verification"] not in {
                    "Register supplier section checked 9 Oct 2026", "Original extract; supplier not rechecked in this pass"
                }:
                    continue
                if row["start_date"] != item["Start date"] or not clean(item["Supplier entry"]):
                    continue
                count += fill(row, dict(title=item["Contract / register title"], url=item["Official register URL"],
                                        supplier=clean(item["Supplier entry"])), VIC_EXTRACT)
        record(VIC_EXTRACT, digest(path), count)
    return receipts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("--base-root", type=Path, default=ROOT)
    parser.add_argument("--output-root", type=Path, default=ROOT)
    parser.add_argument("--as-of", required=True, type=date.fromisoformat)
    args = parser.parse_args()
    manifest = json.loads((args.base_root / MANIFEST).read_text())
    path = args.base_root / SNAPSHOT
    if digest(path) != manifest["sha256"] or path.stat().st_size != manifest["bytes"] or manifest["schema"] != 1:
        raise ValueError("Invalid base snapshot")
    with gzip.open(path) as stream:
        rows = {r["id"]: with_details(r) for r in map(json.loads, stream)}
    if len(rows) != manifest["count"]:
        raise ValueError("Invalid base count")
    sources = manifest["sources"]
    receipts = backfill(args.input, rows, sources)
    if not receipts:
        print("No new details")
        return
    groups = defaultdict(list)
    for row in rows.values():
        groups[row["jurisdiction"]].append(row)
    for code, group in groups.items():
        source = sources[code]
        if len(group) != source["count"]:
            raise ValueError(f"Invalid {code} count")
        print(code, {f: sum(bool(r[f]) for r in group) for f in ("supplier", "start_date", "end_date", "detail_url")})
        if code in ("VIC", "WA"):
            source["coverage"] = source["coverage"].replace(
                " Supplier fields are blank in the listing extract.",
                " Supplier names come from matched notices or the October 2026 Victorian contracts extract where indicated."
                if code == "VIC" else " Supplier names are available for some records from archived contract details."
            )
    out = args.output_root / SNAPSHOT.with_name("detail-inputs.ndjson")
    previous = args.base_root / SNAPSHOT.with_name(out.name)
    existing = previous.read_text().splitlines() if previous.exists() else []
    records = existing + [json.dumps(item, separators=(",", ":")) for item in receipts]
    out.write_text("\n".join(dict.fromkeys(records)) + "\n")
    write_snapshot(args.output_root, args.as_of, list(rows.values()), sources)


if __name__ == "__main__":
    main()
