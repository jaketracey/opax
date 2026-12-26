"""Yearly political donations, read straight from the AEC's annual returns download.

    python3 scripts/export_political_donations.py path/to/AllAnnualData.zip

Reads the file itself, not the money graph, because the graph holds only the parties it maps:
in 2024-25 it had no Trumpet of Patriots (lodged as "Australian Federation Party"), whose
Mineralogy receipts were the year's largest. Every party return counts here.

Counts "Donation Received" lines on political party returns, as the party reported them. Donor
returns are never added. Left out of the donor and party totals, each with its own published sum:
money one party unit moved to another, and lines marked returned or refunded.

No network. Writes portal/public/graph/political-donations.json and one CSV per financial year.
"""
import csv
import html
import io
import json
import re
import sys
import zipfile
from collections import defaultdict
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "portal/public/graph"
FIRST_YEAR = "2006-07"  # earlier returns leave up to a third of receipts "Unspecified"
TOP = 100

# AEC "Party Group", under the names OPAX uses. The LNP and CLP are listed on their own.
GROUPS = {"Australian Labor Party": "Labor", "Liberal": "Liberal", "The Greens": "Greens",
          "The Nationals": "Nationals", "One Nation": "One Nation", "Democrats": "Australian Democrats"}
PARTIES = {
    "Liberal National Party of Queensland": "Liberal National Party (Qld)",
    "Australian Federation Party": "Trumpet of Patriots",
    "Katter's Australian Party (KAP)": "Katter's Australian Party",
    "Country Liberal Party (NT)": "Country Liberal Party (NT)",
    "Family First Party Australia": "Family First",
    "Affordable Housing Now - Sustainable Australia Party": "Sustainable Australia Party",
}
# Party page names, where they differ from the name shown here.
PAGES = {"Liberal National Party (Qld)": "LNP", "Country Liberal Party (NT)": "Country Liberal Party"}
# The name on the return, where a reader knows the party by another in that year.
LODGED_AS = {("2024-25", "Trumpet of Patriots"): "Australian Federation Party"}
SPELLINGS = {"sa porgressive business": "SA Progressive Business"}

PARTY_UNIT = re.compile(
    r"\balp\b|\baustralian labor party\b|\bcountry labor\b|\bliberal party\b|\bliberal national party\b|^lnp\b"
    r"|\bnational party of australia\b|\bthe nationals\b|\bnationals? (?:nsw|wa|sa|vic\w*)\b|\bgreens\b|\bone nation\b|\bcountry liberal party\b"
    r"|\bliberal democratic party\b|\bfamily first party\b", re.I)
NOT_A_UNIT = re.compile(r"\b(?:union|foundation|holdings?|trust|club|forum|pty|limited|ltd|business|estate|friends)\b", re.I)
PUBLIC = re.compile(r"electoral commission|electoral funding|election funding|taxation office|department of", re.I)
RETURNED = re.compile(r"\b(?:returned|refund(?:ed)?|reversed)\b", re.I)


def clean(text):
    return re.sub(r"\s+", " ", html.unescape(html.unescape(text or ""))).strip(" ,\t")


def key(name):
    s = clean(name).lower().replace("&", " and ").replace("’", "'")
    s = re.sub(r"\(?\bt/?as?\b .*$|\btrading as\b.*$", "", s)
    s = re.sub(r"\bproprietary\b|\bp/l\b|\bpty\b|\blimited\b|\bltd\b|\bincorporated\b|\binc\b", " ", s)
    s = re.sub(r"[^a-z0-9 ]", "", s)
    return re.sub(r"\s+", " ", re.sub(r"^the ", "", s.strip())).strip()


def year_label(text):
    a, b = clean(text).split("-")
    return f"{a}-{b[-2:]}"


def rows(archive, name):
    with archive.open(name) as f:
        yield from csv.DictReader(io.TextIOWrapper(f, "utf-8-sig"))


def known_donors(graph):
    """Reviewed names from the published receipts export: normalised spelling -> node, or None if two share it."""
    found = {}
    for node in graph["nodes"]:
        if node["kind"] != "donor":
            continue
        for name in {key(n) for n in [node["label"], *node.get("aliases", [])]} - {""}:
            found[name] = node if found.get(name, node) is node else None
    return found


def cell(value):
    """A CSV cell no spreadsheet will run as a formula."""
    return "'" + value if value[:1] in "=+-@" else value


def export(zip_path, graph):
    archive = zipfile.ZipFile(zip_path)
    group = {}
    for r in rows(archive, "Party Returns.csv"):
        group[clean(r["Name"])] = clean(r["Party Group"]) or group.get(clean(r["Name"]), "")
    associated = {}
    for r in rows(archive, "Associated Entity Returns.csv"):
        associated.setdefault(year_label(r["Financial Year"]), set()).add(key(r["Name"]))
    known = known_donors(graph)

    pages = {n["label"] for n in graph["nodes"] if n["kind"] == "party"}

    def party(name):
        return PARTIES.get(name) or GROUPS.get(group.get(name, "")) or name

    years, transfers = {}, defaultdict(list)
    for line, r in enumerate(rows(archive, "Detailed Receipts.csv"), 2):
        if r["Return Type"] != "Political Party Return" or r["Receipt Type"] != "Donation Received":
            continue
        year = year_label(r["Financial Year"])
        amount = round(float(r["Value"].replace(",", "") or 0))
        if year < FIRST_YEAR or amount <= 0:
            continue
        payer, lodged = clean(r["Received From"]), clean(r["Recipient Name"])
        y = years.setdefault(year, {"lines": [], "transfers": 0, "returned": 0, "public": 0})
        if PUBLIC.search(payer):
            y["public"] += amount
        elif RETURNED.search(payer):
            y["returned"] += amount
        elif PARTY_UNIT.search(payer) and not NOT_A_UNIT.search(payer):
            y["transfers"] += amount
            transfers[payer].append(year)
        else:
            y["lines"].append({"payer": payer, "lodged": lodged, "party": party(lodged), "amount": amount, "line": line})

    out, csvs = [], {}
    for year in sorted(years, reverse=True):
        y = years[year]
        donors, parties = {}, {}
        for x in y["lines"]:
            k = key(x["payer"])
            node = known.get(k)
            ident = node["id"] if node else k or x["payer"]
            d = donors.setdefault(ident, {"names": defaultdict(int), "node": node, "total": 0, "count": 0,
                                          "to": defaultdict(int), "associated": False})
            d["names"][x["payer"]] += x["amount"]
            d["total"] += x["amount"]
            d["count"] += 1
            d["to"][x["party"]] += x["amount"]
            d["associated"] |= k in associated.get(year, ())
            x["donor"] = d
            p = parties.setdefault(x["party"], {"total": 0, "count": 0, "donors": set()})
            p["total"] += x["amount"]
            p["count"] += 1
            p["donors"].add(ident)
        for d in donors.values():
            name = d["node"]["label"] if d["node"] else max(d["names"], key=lambda n: (d["names"][n], n))
            d["name"] = SPELLINGS.get(name.lower(), name)
        ranked = sorted(donors.values(), key=lambda d: (-d["total"], d["name"]))
        listed = []
        for d in ranked[:TOP]:
            row = {"name": d["name"], "total": d["total"], "count": d["count"],
                   "to": sorted(([p, v] for p, v in d["to"].items()), key=lambda t: (-t[1], t[0]))}
            if d["associated"]:
                row["associated"] = True
            # Link only where the donor's own page gives this year the same figure.
            if d["node"]:
                kept = (d["node"].get("by_type_year") or {}).get(year, {}).get("donation_received", [0])[0]
                if round(kept) == d["total"]:
                    row["href"] = "/subject/donor/" + quote(d["node"]["label"], safe="")
            listed.append(row)
        total = sum(p["total"] for p in parties.values())
        out.append({"year": year, "total": total, "count": len(y["lines"]), "donor_count": len(donors),
                    "party_transfers": y["transfers"], "returned": y["returned"],
                    "parties": [{"name": n, "total": p["total"], "count": p["count"], "donors": len(p["donors"]),
                                 **({"page": PAGES.get(n, n)} if PAGES.get(n, n) in pages else {}),
                                 **({"lodged_as": LODGED_AS[year, n]} if (year, n) in LODGED_AS else {})}
                                for n, p in sorted(parties.items(), key=lambda t: (-t[1]["total"], t[0]))],
                    "donors": listed})
        text = io.StringIO()
        w = csv.writer(text, lineterminator="\n")
        w.writerow(["financial_year", "donor", "donor_name_on_return", "party", "party_name_on_return", "amount_aud",
                    "aec_associated_entity", "aec_detailed_receipts_line"])
        for x in sorted(y["lines"], key=lambda x: (-x["amount"], x["donor"]["name"], x["line"])):
            w.writerow([year, cell(x["donor"]["name"]), cell(x["payer"]), x["party"], x["lodged"], x["amount"],
                        "yes" if x["donor"]["associated"] else "", x["line"]])
        csvs[year] = text.getvalue()
    stamp = max(i.date_time for i in archive.infolist())
    data = {"source": "AEC Transparency Register, annual returns, Detailed Receipts",
            "source_url": "https://transparency.aec.gov.au/Download/AllAnnualData",
            "downloaded": "%04d-%02d-%02d" % stamp[:3], "years": out}
    return data, csvs, transfers


def main():
    graph = json.loads((OUT / "money-receipts.json").read_text())
    data, csvs, transfers = export(sys.argv[1], graph)
    (OUT / "political-donations.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    for year, text in csvs.items():
        (OUT / f"political-donations-{year}.csv").write_text(text)
    if "--review" in sys.argv:
        print("Counted as party units:", *sorted(transfers), sep="\n  ")


if __name__ == "__main__":
    main()
