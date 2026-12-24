"""Build a deterministic state contract snapshot from locally acquired publisher records."""
import argparse
import csv
from datetime import date, datetime
from decimal import Decimal
import gzip
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
QLD_URL = "https://www.data.qld.gov.au/dataset/?q=contract+disclosure"
ACT_URL = "https://www.data.act.gov.au/Government-and-Transparency/Contracts-Register/pfs5-8d64"
TAS_ROOT = "https://www.tenders.tas.gov.au"


def parse_date(text, fmt):
    return datetime.strptime(text, fmt).date().isoformat() if text else None


def financial_year(day):
    if day is None:
        return None
    year = int(day[:4]) - (int(day[5:7]) < 7)
    return f"{year}-{(year + 1) % 100:02d}"


def amount(value):
    return None if value is None or value == "" else float(Decimal(str(value)))


def qld_rows(path):
    with path.open() as stream:
        for line in stream:
            entry = json.loads(line)
            day = date.fromisoformat(entry["award_date"]).isoformat()
            url = entry["source_url"]
            parts = urlsplit(url)
            if (
                entry["jurisdiction"] != "qld"
                or not re.fullmatch(r"[a-f0-9]{40}", entry["row_key"])
                or entry["financial_year"] != "2025-26"
                or financial_year(day) != entry["financial_year"]
                or parts.scheme != "https"
                or not (parts.hostname or "").endswith(".qld.gov.au")
                or not entry["agency"]
                or not entry["supplier_name"]
            ):
                raise ValueError(f"Invalid Queensland disclosure {entry['row_key']}")
            yield {
                "id": "qld:" + entry["row_key"], "jurisdiction": "QLD",
                "title": entry["description"] or entry["reference"] or "Queensland contract disclosure",
                "start_date": entry.get("start_date"), "end_date": entry.get("end_date"),
                "supplier": entry["supplier_name"], "supplier_abn": entry["supplier_abn"],
                "agency": entry["agency"], "award_date": day, "financial_year": entry["financial_year"],
                "amount": amount(entry["amount"]), "reference": entry["reference"] or None,
                "procurement_method": entry["procurement_method"] or None, "description": None,
                "value_basis": "Disclosed value", "url": url,
            }


def act_rows(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        for line, entry in enumerate(csv.DictReader(stream), 1):
            day = parse_date(entry["Execution Date"], "%d %B %Y")
            basis = entry["Contract Type"].replace("_", " ").capitalize()
            if entry["Gst"]:
                basis += " · GST " + entry["Gst"].lower()
            yield {
                "id": f"act:pfs5-8d64:{line}", "jurisdiction": "ACT", "title": entry["Contract Title"],
                "end_date": parse_date(entry.get("Expiry Date"), "%d %B %Y"),
                "contract_type": entry["Contract Type"].replace("_", " ").capitalize() or None,
                "unspsc": entry.get("UNSPSC Classification") or None,
                "supplier": entry["Contractor Name"] or None, "supplier_abn": entry["Abn"] or None,
                "agency": entry["Directorate"], "award_date": day, "financial_year": financial_year(day),
                "amount": amount(entry["Contract Amount"]), "reference": entry["Contract Number"],
                "procurement_method": entry["Procurement Methodology"] or None,
                "description": entry["Brief Description Of Contract"] or None,
                "value_basis": basis, "url": ACT_URL,
            }


def published_end(start, end):
    # Some historical notices have inverted terms or a stray millennium.
    # Never repair by swapping fields or guessing the intended year.
    if not end or not 1901 <= date.fromisoformat(end).year <= 2150 or (start and start > end):
        return None
    return end


def submissions(value):
    value = str(value).strip()
    return int(value) if re.fullmatch(r"[0-9]{1,8}", value) else None


def tas_period(labels):
    # Options to extend are separate from the published term.
    period = re.match(r"From (\d{2}/\d{2}/\d{4}) to (\d{2}/\d{2}/\d{4})\b",
                      labels.get("Period of the Contract", ""))
    if not period:
        return None, None
    return tuple(parse_date(day, "%d/%m/%Y") for day in period.groups())


def tas_suppliers(section):
    # Other tables include invited businesses and the contract superintendent.
    for table in section.select("table"):
        label = table.find_previous("label")
        if label and label.get_text(" ", strip=True).rstrip("*").strip() == "Successful Supplier(s)":
            for row in table.select("tr"):
                cells = row.find_all("td", recursive=False)
                if cells:
                    yield cells[0].get_text(" ", strip=True)


def tas_rows(directory):
    expected = json.loads((directory / "tas-notice-ids.json").read_text())
    for notice_id in expected:
        if not re.fullmatch(r"\d+", notice_id):
            raise ValueError("Invalid Tasmanian notice identity")
        file = directory / f"tas-detail-{notice_id}"
        html = BeautifulSoup(file.read_bytes(), "html.parser")
        section = html.select_one("#content")
        labels = {}
        for cell in section.select(".editor-label"):
            sibling = cell.find_next_sibling()
            if sibling and "editor-field" in sibling.get("class", []):
                labels[cell.get_text(" ", strip=True)] = sibling.get_text(" ", strip=True)
        if labels["Status"] != "Awarded":
            raise ValueError(f"Expected awarded notice {notice_id}")
        day = parse_date(labels["Awarded Date"], "%d/%m/%Y")
        start, end = tas_period(labels)
        suppliers = tas_suppliers(section)
        total = labels.get("Total Contract Value", "")
        matched = re.fullmatch(
            r"\$\s*([\d,.]+)(\s+This is an estimated value\.)?(\s+\(This does not include the value of the option to extend\.\))?",
            total,
        )
        if total and not matched:
            raise ValueError(f"Unrecognised published total for notice {notice_id}")
        basis = "Estimated total" if matched and matched[2] else "Total contract value"
        if matched and matched[3]:
            basis += " excluding the extension option"
        yield {
            "id": f"tas:{notice_id}", "jurisdiction": "TAS", "title": labels["Procurement Title"],
            "supplier": " · ".join(dict.fromkeys(suppliers)) or None, "supplier_abn": None,
            "start_date": start, "end_date": end,
            "unspsc": labels.get("UNSPSC Category") or None,
            "submissions": submissions(labels.get("Total Number of Bids Received")),
            "agency": section.select_one('ul[name="Agency"] li').get_text(" ", strip=True),
            "award_date": day, "financial_year": financial_year(day),
            "amount": amount(matched[1].replace(",", "")) if matched else None,
            "reference": labels["Unique Tender ID"], "procurement_method": labels.get("Type/Procurement Method"),
            "description": labels.get("Description"),
            "value_basis": basis,
            "url": f"{TAS_ROOT}/ContractAwarded/Details/{notice_id}",
        }


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


SNAPSHOT = Path("data/promoted/state-contracts/contracts.ndjson.gz")
MANIFEST = Path("portal/public/state-contracts/manifest.json")


DETAIL_FIELDS = ("start_date", "end_date", "detail_url", "detail_captured", "contract_type", "unspsc",
                 "price_type", "published_status", "status_date", "submissions")


def with_details(row):
    """Normalise pre-detail extracts without conflating award and commencement."""
    if row["id"].startswith(("vic:buying-for-victoria:", "nsw:homes:")):
        row["start_date"] = row["award_date"]
    for field in DETAIL_FIELDS:
        row.setdefault(field, None)
    if row["submissions"] is not None and (type(row["submissions"]) is not int or row["submissions"] < 0):
        raise ValueError(f"Invalid submissions for {row['id']}")
    if bool(row["published_status"]) != bool(row["status_date"]):
        raise ValueError(f"Undated status for {row['id']}")
    for field in ("start_date", "end_date", "detail_captured", "status_date"):
        day = row[field]
        if day is not None and (date.fromisoformat(day).isoformat() != day or not 1901 <= int(day[:4]) <= 2150):
            raise ValueError(f"Invalid {field} for {row['id']}")
    if row["start_date"] and row["end_date"] and row["end_date"] < row["start_date"]:
        raise ValueError(f"Reversed contract term for {row['id']}")
    if row["detail_url"] and not row["detail_url"].startswith("https://"):
        raise ValueError(f"Invalid detail source for {row['id']}")
    return row


def retain_details(row, previous):
    """A sparse re-export of an unchanged listing must not erase reviewed facts."""
    if not previous or any(row.get(key) != previous.get(key) for key in (
            "id", "url", "agency", "title", "reference", "award_date", "amount", "value_basis")):
        return row
    for key in ("supplier", "supplier_abn", "start_date", "end_date"):
        if row.get(key) and previous.get(key) and row[key] != previous[key]:
            return row
    for key in ("supplier", "supplier_abn", "procurement_method", *DETAIL_FIELDS):
        if row.get(key) is None and previous.get(key) is not None:
            row[key] = previous[key]
    if row["id"].startswith("vic:buying-for-victoria:") and not row.get("description"):
        row["description"] = previous.get("description")
    return with_details(row)


def reviewed_additions(root, base_root, append=False):
    """Replace or supplement jurisdictions in a verified snapshot using reviewed local extracts."""
    compressed = (base_root / SNAPSHOT).read_bytes()
    receipt = json.loads((base_root / MANIFEST).read_text())
    if (
        receipt["schema"] != 1
        or receipt["bytes"] != len(compressed)
        or receipt["sha256"] != hashlib.sha256(compressed).hexdigest()
    ):
        raise ValueError("The base snapshot differs from its receipt")
    base = [json.loads(line) for line in gzip.decompress(compressed).splitlines()]
    if len(base) != receipt["count"]:
        raise ValueError("The base snapshot count differs from its receipt")

    sources = json.loads((root / "reviewed-sources.json").read_text())
    groups = {jur: [] for jur in sources}
    fields = with_details(base[0].copy()).keys()
    with (root / "reviewed-awards.ndjson").open() as stream:
        for line in stream:
            row = with_details(json.loads(line))
            jurisdiction = row["jurisdiction"]
            day = row["award_date"]
            if (
                row.keys() != fields
                or jurisdiction not in groups
                or not row["id"].startswith(jurisdiction.lower() + ":")
                or not all(row[key] for key in ("title", "agency", "value_basis"))
                or (row["supplier"] is not None and not row["supplier"])
                or urlsplit(row["url"]).scheme != "https"
                or not urlsplit(row["url"]).hostname
                or (day and (date.fromisoformat(day).isoformat() != day
                             or financial_year(day) != row["financial_year"]))
                or (row["financial_year"] and not re.fullmatch(r"\d{4}-\d{2}", row["financial_year"]))
                or (row["amount"] is not None and type(row["amount"]) not in (float, int))
            ):
                raise ValueError(f"Invalid reviewed award {row['id']}")
            groups[jurisdiction].append(row)

    if not groups or not all(groups.values()):
        raise ValueError("Every reviewed jurisdiction needs at least one award")
    base_by_id = {row["id"]: row for row in base}
    retained = base if append else [row for row in base if row["jurisdiction"] not in sources]
    additions = []
    for jurisdiction, rows in groups.items():
        source = sources[jurisdiction]
        for row in rows:
            retain_details(row, base_by_id.get(row["id"]))
        inputs = source["inputs"]
        if not inputs or any(
            urlsplit(item["url"]).scheme != "https" or not re.fullmatch(r"[0-9a-f]{64}", item["sha256"])
            for item in inputs
        ):
            raise ValueError(f"Invalid input receipts for {jurisdiction}")
        if append:
            old = receipt["sources"].get(jurisdiction, {})
            receipts = {item["url"]: item for item in [*old.get("inputs", []), *inputs]}
            sources[jurisdiction] = source = {**old, **source, "inputs": list(receipts.values())}
            for row in rows:
                previous = base_by_id.get(row["id"])
                if previous is None:
                    additions.append(row)
                elif with_details(previous.copy()) != row:
                    raise ValueError(f"Append would change existing award {row['id']}")
            rows = [row for row in retained if row["jurisdiction"] == jurisdiction] + [
                row for row in rows if row["id"] not in base_by_id
            ]
        else:
            additions.extend(rows)
        dates = [row["award_date"] for row in rows if row["award_date"]]
        source.update(
            count=len(rows), earliest=min(dates, default=None), latest=max(dates, default=None),
            amounts_missing=sum(row["amount"] is None for row in rows),
        )
    # Append a gzip member when the prior rows can be retained byte for byte.
    prefix = compressed if len(retained) == len(base) else b""
    return retained, additions, {**receipt["sources"], **sources}, prefix


def write_snapshot(root, as_of, rows, sources, retained=(), prefix=b""):
    ids = {row["id"] for batch in (retained, rows) for row in batch}
    count = len(retained) + len(rows)
    if len(ids) != count:
        raise ValueError("Duplicate contract row identities")
    encoded = rows if prefix else [*retained, *rows]
    compressed = prefix
    if encoded:
        compressed += gzip.compress(
            "".join(json.dumps(with_details(r), ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n"
                    for r in encoded).encode(), mtime=0,
        )
    receipt = {
        "schema": 1, "as_of": as_of.isoformat(), "count": count, "bytes": len(compressed),
        "sha256": hashlib.sha256(compressed).hexdigest(), "sources": sources,
    }
    details = root / SNAPSHOT.with_name("detail-inputs.ndjson")
    if details.exists():
        receipt["detail_inputs_sha256"] = digest(details)
    (root / SNAPSHOT).write_bytes(compressed)
    (root / MANIFEST).write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({jur: source["count"] for jur, source in sources.items()}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True, help="Directory holding verified acquisition files")
    parser.add_argument("--as-of", type=date.fromisoformat, required=True)
    parser.add_argument("--output-root", type=Path, default=ROOT)
    parser.add_argument("--extend-from", type=Path, help="Root of an existing snapshot to extend with reviewed inputs")
    parser.add_argument("--append-reviewed", action="store_true", help="Add additional source records to existing jurisdictions")
    args = parser.parse_args()
    root = args.input
    if args.extend_from:
        retained, additions, sources, prefix = reviewed_additions(root, args.extend_from, append=args.append_reviewed)
        write_snapshot(args.output_root, args.as_of, additions, sources, retained, prefix)
        return
    if args.append_reviewed:
        parser.error("--append-reviewed requires --extend-from")
    qld_file, act_file = root / "qld-2025-26.ndjson", root / "act-raw"
    qld, act, tas = list(qld_rows(qld_file)), list(act_rows(act_file)), list(tas_rows(root))
    if not all((qld, act, tas)):
        raise ValueError("Every source needs at least one verified contract record")
    rows = qld + act + tas
    sources = {
        "QLD": {"name": "Queensland Open Data Portal", "url": QLD_URL, "count": len(qld),
                "coverage": "Queensland covers award dates in 2025–26 from the files OPAX collected on 7 September 2026. The retained version uses the largest disclosed value across matched variations. Some disclosures are negative.",
                "input_sha256": digest(qld_file), "resources": len({r["url"] for r in qld}),
                "source_snapshot": "2026-09-07"},
        "ACT": {"name": "ACT Government Contracts Register (CC BY 4.0)", "url": ACT_URL, "count": len(act),
                "coverage": "The historical ACT Open Data snapshot has execution dates from 2003 to 2017 and includes contracts and panel records.",
                "input_sha256": digest(act_file), "licence": "https://creativecommons.org/licenses/by/4.0/"},
        "TAS": {"name": "Tasmanian Government Tenders", "url": TAS_ROOT + "/ContractAwarded/List/DateAwarded",
                "count": len(tas), "coverage": "Tasmania covers the recent award notices listed by the official 30-day register at intake. Estimated amounts retain that label.",
                "input_sha256": digest(root / "tas-recent"),
                "notices_sha256": {row["id"]: digest(root / f"tas-detail-{row['id'].split(':')[1]}") for row in tas}},
    }
    for jur, group in (("QLD", qld), ("ACT", act), ("TAS", tas)):
        dates = [r["award_date"] for r in group if r["award_date"]]
        sources[jur].update(earliest=min(dates), latest=max(dates),
                            amounts_missing=sum(r["amount"] is None for r in group))
    write_snapshot(args.output_root, args.as_of, rows, sources)


if __name__ == "__main__":
    main()
