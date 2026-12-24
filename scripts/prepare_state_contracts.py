"""Prepare reviewed contract snapshots from acquired NSW and SA publisher files."""
import argparse
from collections import Counter
import csv
from datetime import datetime, timedelta, timezone
import gzip
import json
from pathlib import Path
import re
from zoneinfo import ZoneInfo

from export_state_contracts import amount, digest, financial_year


NSW_ARCHIVE = "https://data.open-contracting.org/en/publication/11"
SA_CATALOGUE = "https://data.sa.gov.au/data/dataset/external-contractors-engaged-by-the-department-of-planning-transport-and-infrastructure"
SA_YEARS = (2017, 2019, 2020, 2021, 2022, 2023, 2024, 2025)
CURATED = Path(__file__).resolve().parents[1] / "data/promoted/state-contracts/curated-awards.json"


def clean(value):
    if value is None:
        return None
    return " ".join(str(value).split()) or None


def contract(jurisdiction, key, title, supplier, agency, basis, url, **fields):
    return {
        "id": f"{jurisdiction.lower()}:{key}", "jurisdiction": jurisdiction, "title": title,
        "supplier": supplier, "supplier_abn": None, "agency": agency, "award_date": None,
        "financial_year": None, "amount": None, "reference": None, "procurement_method": None,
        "description": None, "value_basis": basis, "url": url, **fields,
    }


def nsw_period_date(value):
    """The historical eTendering export encoded date-only fields at fixed UTC+11,
    including winter (e.g. the 30 June 2025 waste disposal contracts use 29 June
    13:00Z). This rule only applies to its contractPeriod, never publication times.
    """
    if not value:
        return None
    dt = datetime.fromisoformat(value)
    # Quarantine impossible centuries and placeholders. Some land leases
    # genuinely run into the 2110s, so a 2099 cut-off would lose real terms.
    if not 1901 <= dt.year <= 2150:
        return None
    if dt.tzinfo is None:
        return dt.date().isoformat()
    if value.endswith("T13:00:00Z"):
        return dt.astimezone(timezone(timedelta(hours=11))).date().isoformat()
    return dt.astimezone(ZoneInfo("Australia/Sydney")).date().isoformat()


def nsw_rows(path):
    sydney = ZoneInfo("Australia/Sydney")
    with gzip.open(path, "rt", encoding="utf-8") as stream:
        for line in stream:
            for award in json.loads(line).get("awards", []):
                if award.get("status") != "active" or award.get("isRevenueContract") == "Y":
                    continue
                day = datetime.fromisoformat(award["date"]).astimezone(sydney).date().isoformat()
                period = award.get("contractPeriod") or {}
                categories = [(item.get("classification") or {}) for item in award.get("items") or []]
                unspsc = dict.fromkeys(clean(c.get("description")) for c in categories if c.get("scheme") == "UNSPSC")
                vendors = award["suppliers"]
                supplier = " / ".join(dict.fromkeys(clean(vendor["name"]) for vendor in vendors))
                abn = (vendors[0].get("identifier") or {}).get("id") if len(vendors) == 1 else None
                abn = re.sub(r"\s", "", str(abn or ""))
                value = award.get("value") or {}
                if value.get("amount") is not None and value.get("currency") != "AUD":
                    raise ValueError(f"Unexpected currency in NSW notice {award['id']}")
                yield contract(
                    "NSW", "etendering:" + award["CNUUID"].lower(), clean(award["title"]), supplier,
                    clean(award["buyer"]["name"]), "Disclosed award notice value", NSW_ARCHIVE,
                    supplier_abn=abn if re.fullmatch(r"\d{11}", abn) else None, award_date=day,
                    unspsc=" · ".join(filter(None, unspsc)) or None,
                    start_date=nsw_period_date(period.get("startDate")), end_date=nsw_period_date(period.get("endDate")),
                    financial_year=financial_year(day), amount=amount(value.get("amount")),
                    reference=clean(award["id"]), procurement_method=clean(award.get("eTenderProcurementMethod")),
                )


def publisher_rows(path, year):
    if path.suffix == ".csv":
        try:
            text = path.read_text(encoding="utf-8-sig")
        except UnicodeDecodeError:
            text = path.read_text(encoding="cp1252")
        yield from csv.reader(text.splitlines(keepends=True))
        return
    from openpyxl import load_workbook

    with path.open("rb") as stream:
        book = load_workbook(stream, data_only=True, read_only=True)
        try:
            # The 2020–21 workbook also has overlapping sheets and internal workflow fields.
            sheet = book["Final Annual Report 2021"] if year == 2020 else book.worksheets[0]
            yield from sheet.values
        finally:
            book.close()


def sa_rows(path, year, url):
    fy = f"{year}-{(year + 1) % 100:02d}"
    agency = ("Department of Planning, Transport and Infrastructure" if year < 2020
              else "Department for Infrastructure and Transport")
    table_found = False
    for number, cells in enumerate(publisher_rows(path, year), 1):
        supplier, title, value = (clean(value) for value in cells[:3])
        if supplier and re.match(r"Contractors?(?: \(Name\))?$", supplier, re.I):
            if value and (re.search(r"award", value, re.I) or year == 2017 and value == "Value"):
                table_found = True
            continue
        if not table_found or not supplier or not title or not value:
            continue
        if supplier.lower().startswith("all contractors") or "total" in (supplier.lower(), title.lower()):
            continue
        value = re.sub(r"[$,\s]", "", value)
        if not re.fullmatch(r"-?\d+(?:\.\d+)?", value):
            raise ValueError(f"Unexpected award amount at {path.name}:{number}: {value}")
        yield contract(
            "SA", f"dit:{fy}:{number}", title, supplier, agency,
            "Awarded contract value" if year == 2017 else "Awarded contract sum including GST",
            url, financial_year=fy, amount=amount(value),
        )
    if not table_found:
        raise ValueError(f"No award value column found in {path}")


def source_receipt(path):
    acquisition = json.loads(path.with_name(path.name + "-receipt.json").read_text())["resource"]
    if acquisition["status"] != 200 or acquisition["sha256"] != digest(path):
        raise ValueError(f"Source bytes differ from the acquisition receipt for {path}")
    return {key: acquisition[key] for key in ("url", "sha256")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    args = parser.parse_args()
    root = args.input
    nsw = root / "nsw-awards.jsonl.gz"
    sources = {
        "NSW": {
            "name": "NSW Treasury eTendering, archived by Open Contracting Partnership (CC BY 3.0 AU)",
            "url": NSW_ARCHIVE, "licence": "https://creativecommons.org/licenses/by/3.0/au/",
            "coverage": "NSW covers historical eTendering award notices archived by Open Contracting Partnership through February 2025. OPAX uses the notice date and omits notices marked as revenue contracts.",
            "inputs": [source_receipt(nsw)],
        },
        "SA": {
            "name": "SA Infrastructure and Transport annual report disclosures (CC BY 4.0)", "url": SA_CATALOGUE,
            "licence": "https://creativecommons.org/licenses/by/4.0/",
            "coverage": "South Australia covers Infrastructure and Transport contractor awards in 2017–18 and 2019–20 to 2025–26. Individual award dates are unavailable in this projection. The 2018–19 file reports actual payments.",
            "inputs": [source_receipt(root / "sa-metadata.pdf")],
        },
    }
    rows = list(nsw_rows(nsw))
    for year in SA_YEARS:
        path, = (p for p in root.glob(f"sa-dit-{year}.*") if p.suffix in (".csv", ".xlsx"))
        source = source_receipt(path)
        sources["SA"]["inputs"].append(source)
        rows.extend(sa_rows(path, year, source["url"]))
    # Short batches reviewed directly from official announcements or audit reports.
    reviewed = json.loads(CURATED.read_text())
    for jurisdiction, source in reviewed["sources"].items():
        source["inputs"] = [source_receipt(root / filename) for filename in source["inputs"]]
        if jurisdiction in sources:
            sources[jurisdiction]["inputs"].extend(source["inputs"])
            sources[jurisdiction]["coverage"] += " " + source["coverage"]
        else:
            sources[jurisdiction] = source
    for item in reviewed["awards"]:
        day = item.get("award_date")
        if day:
            item.setdefault("financial_year", financial_year(day))
        rows.append(contract(**item))
    (root / "reviewed-sources.json").write_text(json.dumps(sources, ensure_ascii=False, indent=2) + "\n")
    with (root / "reviewed-awards.ndjson").open("w", encoding="utf-8") as stream:
        for row in rows:
            stream.write(json.dumps(row, ensure_ascii=False, allow_nan=False) + "\n")
    print(dict(Counter(row["jurisdiction"] for row in rows)))


if __name__ == "__main__":
    main()
