"""Verify the reviewed company donations against an offline AEC AllAnnualData.zip.

Run python3 scripts/verify_social_donations.py /path/to/AllAnnualData.zip
Use the exact snapshot identified by the catalogue. AEC amendments may reorder
rows. Review changed files before updating the row references or digest.
"""
import argparse
import csv
import hashlib
import io
import json
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path
from urllib.parse import quote
from zipfile import ZipFile

PUBLIC = Path(__file__).resolve().parents[1] / "portal" / "public"
CATALOGUE = PUBLIC / "social" / "donations.json"
GRAPH = PUBLIC / "graph" / "money-receipts.json"
# Keep branches distinct in both AEC files. OPAX only groups them for its graph.
PARTIES = {
    "Australian Labor Party (ALP)": "Labor",
    "Australian Labor Party (N.S.W. Branch)": "Labor",
    "Liberal Party of Australia": "Liberal",
    "Liberal Party of Australia, NSW Division": "Liberal",
    "Liberal National Party of Queensland": "LNP",
    "National Party of Australia - N.S.W.": "Nationals",
}
# The Liberal return omits this suffix. The donor return supplies the full
# company name, the same recipient and the same gift. Require the OPAX alias too.
SHORT_NAME = {"Fox Group Holdings": "Fox Group Holdings Pty Ltd"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def annual_rows(archive, filename, period):
    with archive.open(filename) as stream:
        reader = csv.DictReader(io.TextIOWrapper(stream, encoding="utf-8-sig", newline=""))
        return {i: row for i, row in enumerate(reader, 1) if row["Financial Year"] == period}


def verify(data, archive_path):
    blob = Path(archive_path).read_bytes()
    require(hashlib.sha256(blob).hexdigest() == data["sha256"], "AEC snapshot digest differs")
    require(data["sourceUrl"] == "https://transparency.aec.gov.au/Download/AllAnnualData", "Unexpected source")
    # https://www.aec.gov.au/media/2026/02-02.htm
    period = data["period"]
    require((period, data["published"]) == ("2024-25", "2026-02-02"), "Unreviewed reporting period")
    with ZipFile(io.BytesIO(blob)) as archive:
        receipts = annual_rows(archive, "Detailed Receipts.csv", period)
        declarations = annual_rows(archive, "Donations Made.csv", period)

    # A single dated match is essential. Repeated equal amounts can be distinct
    # gifts, and the party return has no date to disambiguate them.
    inbound, outbound = defaultdict(list), defaultdict(list)
    for i, row in receipts.items():
        if row["Return Type"] == "Political Party Return" and row["Receipt Type"] == "Donation Received":
            name = row["Received From"]
            inbound[SHORT_NAME.get(name, name).casefold(), row["Recipient Name"], row["Value"]].append(i)
    for i, row in declarations.items():
        outbound[row["Donor Name"].casefold(), row["Donation Made To"], row["Value"]].append(i)

    graph = json.loads(GRAPH.read_text(encoding="utf-8"))
    require(graph["meta"]["uncapped"] and graph["meta"]["receipt_types"]["available"], "Missing typed receipts")
    require(period in graph["meta"]["receipt_types"]["annual_financial_years"], "Absent annual period")
    donors, receipt_ids, declaration_ids = set(), set(), set()
    total = 0
    require(data["donations"], "Empty catalogue")
    for item in data["donations"]:
        name = item["donor"]
        require(name.endswith((" Pty Ltd", " Ltd", " Limited")) and item["gifts"], f"Expected company gifts: {name}")
        require(item["url"] == "https://opax.com.au/subject/donor/" + quote(name, safe=""), f"Bad profile: {name}")
        matches = [n for n in graph["nodes"] if n["kind"] == "donor" and n["label"] == name]
        require(len(matches) == 1 and name.casefold() not in donors, f"Ambiguous or repeated donor: {name}")
        node = matches[0]
        donors.add(name.casefold())
        amounts, counts = Counter(), Counter()
        for gift in item["gifts"]:
            rid, did = gift["receiptRow"], gift["donorRow"]
            where = f"{name}, receipt {rid}, declaration {did}"
            require(type(rid) is int and type(did) is int and rid in receipts and did in declarations, where)
            require(rid not in receipt_ids and did not in declaration_ids, f"Repeated evidence: {where}")
            receipt_ids.add(rid)
            declaration_ids.add(did)
            sender, recipient, amount = gift["receivedFrom"], gift["recipient"], gift["amount"]
            require(type(amount) is int and amount > 0, f"Invalid AUD amount: {where}")
            require(gift["party"] == PARTIES[recipient], f"Wrong party: {where}")
            require(receipts[rid]["Received From"] == sender and declarations[did]["Donor Name"] == name, where)
            require(sender.casefold() == name.casefold() or
                    (SHORT_NAME.get(sender) == name and sender in node["aliases"]), f"Unreviewed name: {where}")
            key = name.casefold(), recipient, str(amount)
            require(inbound[key] == [rid] and outbound[key] == [did], f"Missing or ambiguous match: {where}")
            date = datetime.strptime(declarations[did]["Date"], "%d/%m/%Y").date().isoformat()
            require(date == gift["date"] and "2024-07-01" <= date <= "2025-06-30", f"Invalid gift date: {where}")
            # Add only the party receipt. The declaration supplies the date.
            amounts[gift["party"]] += amount
            counts[gift["party"]] += 1
            total += amount

        # Ensure every selected company's period is fully represented. Ignore
        # Other Receipt and all legacy totals, even when the payer is identical.
        expected = {}
        for edge in graph["edges"]:
            if edge["source"] != node["id"]:
                continue
            cell = edge["by_type_year"].get(period, {}).get("donation_received")
            if cell:
                require(edge["target"] not in expected, f"Duplicate party edge: {name}")
                expected[edge["target"]] = cell
        actual = {"party:" + party: [amount, counts[party]] for party, amount in amounts.items()}
        require(actual == expected, f"AEC donation rows differ from OPAX: {name}")
    return len(donors), len(receipt_ids), total


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="Reviewed AEC AllAnnualData.zip")
    args = parser.parse_args()
    catalogue = json.loads(CATALOGUE.read_text(encoding="utf-8"))
    companies, gifts, dollars = verify(catalogue, args.archive)
    print(f"Verified {companies} companies, {gifts} donations and AUD {dollars:,} in {catalogue['period']}")
