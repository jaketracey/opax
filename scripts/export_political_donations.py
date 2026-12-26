"""Yearly political donations, read straight from the AEC's annual returns download.

    python3 scripts/export_political_donations.py path/to/AllAnnualData.zip

Reads the file itself, not the money graph, because the graph holds only the parties it maps:
in 2024-25 it had no Trumpet of Patriots (lodged as "Australian Federation Party"), whose
Mineralogy receipts were the year's largest. Every party return counts here.

Counts "Donation Received" lines on political party returns, as the party reported them. Donor
returns are never added. Left out of the donor and party totals, each with its own published sum:
money paid by a party or its branches, lines marked returned or refunded, and lines whose receipt
type the party left blank (the largest of those is named, because it can exceed the top donation).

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
FIRST_YEAR = "2006-07"  # earlier returns leave far more receipts "Unspecified"; later blanks are published
TOP = 100

# AEC "Party Group", under the names OPAX uses. The LNP and CLP are listed on their own.
GROUPS = {"Australian Labor Party": "Labor", "Liberal": "Liberal", "The Greens": "Greens",
          "The Nationals": "Nationals", "One Nation": "One Nation", "Democrats": "Australian Democrats",
          "Family First": "Family First", "Democratic Labor Party": "Democratic Labour Party",
          "Christian Democratic Party (Fred Nile Group)": "Christian Democratic Party"}
# Branches the AEC gives no group.
BRANCHES = [(re.compile(r"^Australian Conservatives\b"), "Australian Conservatives"),
            (re.compile(r"^Liberal Democratic Party\b"), "Liberal Democratic Party"),
            (re.compile(r"^Libertarian Party\b"), "Libertarian Party"),
            (re.compile(r"^One Nation\b"), "One Nation")]
PARTIES = {
    "Liberal National Party of Queensland": "Liberal National Party (Qld)",
    "Katter's Australian Party (KAP)": "Katter's Australian Party",
    "Country Liberal Party (NT)": "Country Liberal Party (NT)",
    "Family First Party Australia": "Family First",
    "Affordable Housing Now - Sustainable Australia Party": "Sustainable Australia Party",
}
# Party page names, where they differ from the name shown here.
PAGES = {"Liberal National Party (Qld)": "LNP", "Country Liberal Party (NT)": "Country Liberal Party"}
# A party readers knew by another name in one year only: (year, name on the return) -> that name.
YEAR_NAMES = {("2024-25", "Australian Federation Party"): "Trumpet of Patriots"}
LODGED_AS = {(year, name): lodged for (year, lodged), name in YEAR_NAMES.items()}
# Reviewed misspellings and second spellings of one payer.
SPELLINGS = {
    "sa porgressive business": "SA Progressive Business",
    "minerology pty ltd": "Mineralogy Pty Ltd",
    "minerology": "Mineralogy Pty Ltd",
    "minerology pty lt": "Mineralogy Pty Ltd",
    "david walsh estate / douglas hoskins legal": "Estate of the Late David Walsh",
    "australian manufacturers workers union (nsw)": "Australian Manufacturing Workers' Union",
    "amwu - australian manufacturing workers union-nsw": "Australian Manufacturing Workers' Union",
    "amwu - australian manufacturing workers unionnsw": "Australian Manufacturing Workers' Union",
    "liquor hopitality and miscellaneous workers union, nsw branch": "LHMU",
    "liquor hospitality & misc union": "LHMU",
    "liquor, hospitality & misc workers union": "LHMU",
    "free enterprise foundation, the": "The Free Enterprise Foundation",
}

PARTY_UNIT = re.compile(
    r"\balp\b|\baustralian labor party\b|\bcountry labor\b|\bliberal party\b|\bliberal national party\b|^lnp\b"
    r"|\bnational party of australia\b|\bthe nationals\b|\bnationals? (?:nsw|wa|sa|vic\w*)\b|\bgreens\b|\bone nation\b|\bcountry liberal party\b"
    r"|\bliberal democratic party\b|\bfamily first party\b", re.I)
# Reviewed names of electorate committees, secretariats and branches, whatever else the name says. Party fundraising
# clubs, foundations and companies are not here: the file does not show they are the party itself.
REVIEWED_UNIT = re.compile(
    r"\baustralian conservatives\b|^family first\b|\bfec\b|\belectorate (?:council|committee|conference)\b"
    r"|\bfederal electoral committee\b|\blpa \w+(?: \w+)? division\b|\bliberal federal campaign\b|\blp campaign\b"
    r"|^curtin campaign fund$|\belectoral campaign liberal\b|^(?:national|federal|npa federal) secretariat$"
    r"|^parliamentary (?:labor|national) party$|^aust labor\b|^national party of (?:aust|victoria)\b"
    r"|^shooters and fishers party\b|^nsw party branch\b|^wa labor$", re.I)
PARTY_LIKE = re.compile(r"\b(?:alp|labor|liberals?|lnp|clp|nationals|national party|greens|one nation|conservatives|party"
                        r"|electorate|campaign|secretariat)\b", re.I)
NOT_A_UNIT = re.compile(r"\b(?:union|foundation|holdings?|trust|club|forum|pty|limited|ltd|business|estate|friends)\b", re.I)
PUBLIC = re.compile(r"electoral commission|electoral funding|election funding|taxation office|department of", re.I)
RETURNED = re.compile(r"\b(?:returned|refund(?:ed)?|reversed)\b", re.I)


def clean(text):
    return re.sub(r"\s+", " ", html.unescape(html.unescape(text or ""))).strip(" ,\t")


def key(name):
    """A payer's identity: its reviewed spelling, normalised."""
    s = clean(name)
    return normal(SPELLINGS.get(s.lower(), s))


def normal(name):
    s = clean(name).lower().replace("&", " and ").replace("’", "'")
    s = re.sub(r",? \d{2} \d{3} \d{3} \d{3}$", "", s)  # an ABN typed after the name
    s = re.sub(r"^(.*), the$", r"\1", s)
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


def payer_name(payer, lodged):
    """The payer's reviewed name where the return's own words are not enough to tell who it is, else "".
    Two bodies are called The 500 Club: the AEC registers one with the Victorian Liberals and one with the WA Liberals,
    and each is named the same way on its own division's return."""
    if re.fullmatch(r"(?:the )?500 club(?: \((?:wa|vic)\))?(?: inc)?", payer.lower()):
        if "Victorian" in lodged or "(VIC)" in payer:
            return "The 500 Club (Victoria)"
        if "W.A." in lodged or "(WA)" in payer:
            return "The 500 Club (WA)"
    return "Kooyong 200 Club" if "kooyong 200 club" in payer.lower() else ""


def known_donors(graph):
    """Reviewed names from the published receipts export: normalised spelling -> node, or None if two share it.
    A node's own label outranks another's alias, and is never None. SPELLINGS is for payers only: applied to the nodes here, a
    misspelt node and the right one would share a key and neither would match."""
    found, labels = {}, {}
    for node in graph["nodes"]:
        if node["kind"] != "donor":
            continue
        label = normal(node["label"])
        # Payers with one normalised name are one row whichever node is used: take the node with most reviewed names.
        if len(node.get("aliases", [])) > len(labels[label].get("aliases", [])) if label in labels else label:
            labels[label] = node
        for name in {normal(n) for n in node.get("aliases", [])} - {""}:
            found[name] = node if found.get(name, node) is node else None
    return {**found, **labels}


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
        associated.setdefault(year_label(r["Financial Year"]), set()).add(
            {"The 500 Club (VIC)": "The 500 Club (Victoria)", "The 500 Club Inc": "The 500 Club (WA)"}.get(clean(r["Name"]))
            or key(r["Name"]))
    known = known_donors(graph)

    pages = {n["label"] for n in graph["nodes"] if n["kind"] == "party"}

    def party(name, year):
        branch = next((n for rx, n in BRANCHES if rx.search(name)), None)
        return YEAR_NAMES.get((year, name)) or PARTIES.get(name) or branch or GROUPS.get(group.get(name, "")) or name

    years, transfers = {}, defaultdict(list)
    for line, r in enumerate(rows(archive, "Detailed Receipts.csv"), 2):
        if r["Return Type"] != "Political Party Return" or r["Receipt Type"] not in ("Donation Received", "", "Unspecified"):
            continue
        year = year_label(r["Financial Year"])
        amount = round(float(r["Value"].replace(",", "") or 0))
        if year < FIRST_YEAR or amount <= 0:
            continue
        payer, lodged = clean(r["Received From"]), clean(r["Recipient Name"])
        y = years.setdefault(year, {"lines": [], "transfers": 0, "returned": 0, "untyped": []})
        unit = REVIEWED_UNIT.search(payer) or (PARTY_UNIT.search(payer) and not NOT_A_UNIT.search(payer))
        if PUBLIC.search(payer):
            unit = True
            if r["Receipt Type"] == "Donation Received":
                continue
        if r["Receipt Type"] != "Donation Received":
            y["untyped"].append((amount, payer, party(lodged, year), bool(unit)))
        elif RETURNED.search(payer):
            y["returned"] += amount
        elif unit:
            y["transfers"] += amount
            transfers[payer].append(year)
        else:
            y["lines"].append({"payer": payer, "lodged": lodged, "party": party(lodged, year), "amount": amount, "line": line})

    out, csvs = [], {}
    for year in sorted(years, reverse=True):
        y = years[year]
        donors, parties = {}, {}
        for x in y["lines"]:
            named = payer_name(x["payer"], x["lodged"])
            # The donor pages join the two 500 Clubs, so neither links there.
            k = x["key"] = named if named.startswith("The 500 Club") else key(named or x["payer"])
            node = known.get(k)
            ident = node["id"] if node else k or x["payer"]
            d = donors.setdefault(ident, {"names": defaultdict(int), "node": node, "total": 0, "count": 0,
                                          "to": defaultdict(int), "registered": set(), "keys": set()})
            d["names"][named or x["payer"]] += x["amount"]
            d["total"] += x["amount"]
            d["count"] += 1
            d["to"][x["party"]] += x["amount"]
            d["keys"].add(k)
            if k in associated.get(year, ()):
                d["registered"].add(k)
            x["donor"] = d
            p = parties.setdefault(x["party"], {"total": 0, "count": 0, "donors": set()})
            p["total"] += x["amount"]
            p["count"] += 1
            p["donors"].add(ident)
        for d in donors.values():
            name = d["node"]["label"] if d["node"] else max(d["names"], key=lambda n: (d["names"][n], n))
            d["name"] = SPELLINGS.get(clean(name).lower(), clean(name))
            # A union joined from its branches may hold one registered branch: "part", never the whole.
            d["associated"] = "all" if d["registered"] == d["keys"] else "part" if d["registered"] else ""
        ranked = sorted(donors.values(), key=lambda d: (-d["total"], d["name"]))
        listed = []
        for d in ranked[:TOP]:
            row = {"name": d["name"], "total": d["total"], "count": d["count"],
                   "to": sorted(([p, v] for p, v in d["to"].items()), key=lambda t: (-t[1], t[0]))}
            if d["associated"]:
                row["associated"] = d["associated"]
            # Link only where the donor's own page gives this year the same figure.
            if d["node"]:
                kept = (d["node"].get("by_type_year") or {}).get(year, {}).get("donation_received", [0])[0]
                if round(kept) == d["total"]:
                    row["href"] = "/subject/donor/" + quote(d["node"]["label"], safe="")
            listed.append(row)
        total = sum(p["total"] for p in parties.values())
        # The total is every blank line; the one named is the largest that isn't party or public money.
        untyped = sorted((u for u in y["untyped"] if not u[3]), reverse=True)
        out.append({"year": year, "total": total, "count": len(y["lines"]), "donor_count": len(donors),
                    "party_transfers": y["transfers"], "returned": y["returned"],
                    **({"untyped": {"total": sum(u[0] for u in y["untyped"]),
                                    **({"largest": untyped[0][0], "from": clean(untyped[0][1]), "to": untyped[0][2]}
                                       if untyped else {})}} if y["untyped"] else {}),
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
                        "yes" if x["key"] in associated.get(year, ()) else "", x["line"]])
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
        print("Left out as party units:", *sorted(transfers), sep="\n  ")
        kept = {r["donor_name_on_return"] for t in csvs.values() for r in csv.DictReader(io.StringIO(t))}
        print("Party-like names kept as donors:", *sorted(n for n in kept if PARTY_LIKE.search(n)), sep="\n  ")


if __name__ == "__main__":
    main()
