"""Normalise saved Buying for Victoria, Tenders WA and NT QTOL award pages."""
import argparse
from collections import Counter
from datetime import datetime
import json
from pathlib import Path
import re
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit

from bs4 import BeautifulSoup

from export_state_contracts import amount, digest, financial_year, published_end
from prepare_state_contracts import clean, contract


VICTORIA = "https://www.tenders.vic.gov.au"
WA = "https://www.tenders.wa.gov.au"
WA_LIST = WA + "/watenders/contract/list.action"
NT = "https://tendersonline.nt.gov.au"
NT_LIST = NT + "/Tender/Search/Awarded"
WAYBACK = "https://web.archive.org"


def text(element):
    return clean(element.get_text(" ", strip=True)) if element else None


def local_date(value, *formats):
    if value in (None, "", "-", "N/A", "Information not available"):
        return None
    value = value.replace(" Sept ", " Sep ")
    for fmt in formats:
        try:
            return datetime.strptime(value, fmt).date().isoformat()
        except ValueError:
            continue
    raise ValueError(f"Unexpected publisher date: {value}")


def disclosed_amount(value):
    if not value or value.casefold() in {
        "-", "n/a", "not specified", "not available", "information not available",
        "not disclosed", "commercial in confidence", "commercial-in-confidence",
    }:
        return None
    number = re.sub(r"[\s$,]", "", value)
    if not re.fullmatch(r"-?\d+(?:\.\d+)?", number):
        raise ValueError(f"Unexpected publisher value: {value}")
    return amount(number)


def read_page(path):
    source = json.loads(path.with_suffix(".json").read_text())
    if source["sha256"] != digest(path):
        raise ValueError(f"Publisher page changed after acquisition: {path}")
    return BeautifulSoup(path.read_bytes(), "html.parser"), source


def victoria_rows(page, source):
    expected = ["Contract Number", "Title", "Status", "Start Date", "Expiry Date", "Total Value"]
    table = page.select_one("table.contract-table")
    # Mobile tables repeat headings within every data cell after hydration.
    for label in page.select("table.contract-table .tablesaw-cell-label"):
        label.decompose()
    if table is None or [text(label) for label in table.select("thead th")] != expected:
        raise ValueError("Unexpected Buying for Victoria contract listing format")
    for line in table.select('tr[id^="contractRow"]'):
        code, title, status, start, expiry, value = line.find_all("td", recursive=False)
        if text(status) not in {"Current", "Expired"}:
            continue
        link = title.select_one("a[href]")
        original = urljoin(VICTORIA, link["href"])
        number, = parse_qs(urlsplit(original).query)["id"]
        if not number.isdecimal() or urlsplit(original).path != "/contract/view":
            raise ValueError(f"Unexpected Victorian contract link {original}")
        day = local_date(text(start), "%d %b %Y", "%d %B %Y")
        yield contract(
            "VIC", f"buying-for-victoria:{number}", text(link), None, source["agency"],
            "Published total contract value", original, reference=text(code),
            published_status=text(status) if source.get("captured") else None, status_date=source.get("captured"),
            start_date=day, end_date=published_end(day, local_date(text(expiry), "%d %b %Y", "%d %B %Y")),
            award_date=day, financial_year=financial_year(day), amount=disclosed_amount(text(value)),
        )


def wayback_url(capture_url, original):
    """Keep only the capture timestamp and the public original URL."""
    stamp = urlsplit(capture_url).path.split("/")[2]
    if not re.fullmatch(r"\d{14}", stamp):
        raise ValueError(f"Unexpected archive timestamp {stamp}")
    return f"{WAYBACK}/web/{stamp}/{original}"


def wa_rows(page, capture):
    table = page.select_one("#contractTable")
    if table is None:
        return
    heading = [text(label) for label in table.select("thead th")]
    expected = ["Internal Agency", "Reference #", "Title", "Agency", "Award Date",
                "Final Expiry Date", "Contract Value", None]
    if heading != expected:
        raise ValueError(f"Unexpected Tenders WA contract table headers {heading}")
    captured = datetime.strptime(urlsplit(capture).path.split("/")[2], "%Y%m%d%H%M%S").date()
    for line in table.select("tbody tr"):
        if line.select_one("td[colspan]"):
            continue
        _, reference, title, agency, date, expiry, value, _ = line.find_all("td", recursive=False)
        link = title.select_one("a[href]")
        if link is None:
            continue
        target = link["href"].rsplit("/watenders/contract/view.action", 1)
        ids = parse_qs(urlsplit("/watenders/contract/view.action" + target[-1]).query).get("id", [])
        if len(target) != 2 or len(ids) != 1 or not ids[0].isdecimal():
            raise ValueError("Unexpected Tenders WA contract link")
        number = ids[0]
        original = WA + "/watenders/contract/view.action?" + urlencode({"id": number})
        day = local_date(text(date), "%Y-%m-%d", "%d/%m/%Y")
        yield contract(
            "WA", f"tenders-wa:{number}", text(link), None, text(agency),
            "Published contract value", original, reference=text(reference),
            award_date=day, financial_year=financial_year(day), amount=disclosed_amount(text(value)),
            end_date=published_end(None, local_date(text(expiry), "%Y-%m-%d", "%d/%m/%Y", "%d %b, %Y")),
            description=f"Source listing captured by the Internet Archive on {captured.isoformat()}.",
        )


def nt_list_rows(page, capture):
    for card in page.select(".tender-card"):
        link = card.select_one(".tender-card__title a[href]")
        award = re.match(r"Awarded (\d{2}/\d{2}/\d{4})", text(card.select_one(".tender-card__closing-date")) or "")
        number = re.search(r"/Tender/Details/(\d+)", link["href"]) if link else None
        agency = text(card.select_one(".tender-card__agency-text"))
        reference = text(card.select_one(".tender-card__tender-number"))
        if not (link and award and number and agency and reference):
            continue
        day = local_date(award[1], "%d/%m/%Y")
        yield contract(
            "NT", f"qtol:{number[1]}", text(link), None, agency, "Award notice",
            wayback_url(capture, NT_LIST), award_date=day, financial_year=financial_year(day),
            reference=reference.removeprefix("Tender "),
        )


def nt_detail_rows(page, capture):
    section = page.select_one("#accordionAwardedListBody")
    title = text(page.select_one("#tenderTitle h1"))
    agency = text(page.select_one("#mainContent h3.fs-20"))
    date = next((text(cell.select("p")[-1]) for cell in page.select(".stepper-info-cell")
                 if len(cell.select("p")) > 1 and text(cell.select("p")[0]) == "Award"), None)
    reference = text(page.select_one("p.leader"))
    number = re.search(r"/Tender/Details/(\d+)", capture, re.I)
    if not (section and title and agency and reference and number):
        return
    contractors = []
    for group in section.find_all("div", recursive=False):
        name = text(group.select_one("p.fw-bold.m-0"))
        price = text(group.select_one("p.text-end span"))
        abn_element = next((p for p in group.select("p") if (text(p) or "").startswith("ABN:")), None)
        abn = re.sub(r"[^0-9]", "", text(abn_element) or "")
        if name:
            contractors.append((name, disclosed_amount(price), abn if len(abn) == 11 else None))
    day = local_date(date, "%d/%m/%Y")
    public_capture = wayback_url(capture, f"{NT}/Tender/Details/{number[1]}")
    if parse_qs(urlsplit(capture).query).get("status") == ["Awarded"]:
        public_capture += "?status=Awarded"
    for index, (name, price, abn) in enumerate(contractors, 1):
        # A tender can award different suppliers or packages at different values.
        key = f"qtol:{number[1]}"
        if len(contractors) > 1:
            key += f":{index}"
        yield contract(
            "NT", key, title, name, agency, "Published contractor award value",
            public_capture, reference=reference.removeprefix("Tender number "), supplier_abn=abn,
            award_date=day, financial_year=financial_year(day), amount=price,
        )


def add_page_receipt(receipts, source, url=None):
    receipt = {**source, "url": url or source["url"]}
    receipts.append({key: receipt[key] for key in ("url", "sha256")})


def prepare(root):
    sources = {}
    rows = {}
    victorian_pages = sorted((root / "vic-register-pages").glob("*.html"))
    visible_agencies = set()
    vic_inputs = []
    for path in victorian_pages:
        page, source = read_page(path)
        captured = list(victoria_rows(page, source))
        if not captured:
            continue
        visible_agencies.add(parse_qs(urlsplit(source["url"]).query)["buyerId"][0])
        for row in captured:
            rows.setdefault(row["id"], row)
        add_page_receipt(vic_inputs, source)
    if vic_inputs:
        sources["VIC"] = {
            "name": "Buying for Victoria contract register and public audit reports",
            "url": VICTORIA + "/contract/buyerIndex", "inputs": vic_inputs,
            "coverage": f"Victoria includes {len(vic_inputs):,} contract listing pages from {len(visible_agencies):,} agency listings and selected audited contracts. "
                        "Listing dates are contract commencement dates. Supplier fields are blank in the listing extract.",
        }

    archive_pages = sorted((root / "archived-pages").glob("*.html"), key=lambda path: (
        json.loads(path.with_suffix(".json").read_text())["url"]), reverse=True)
    wa_inputs, nt_inputs = [], []
    nt_covered = set()
    for path in archive_pages:
        page, source = read_page(path)
        if path.name.startswith("wa-list-"):
            captured = list(wa_rows(page, source["url"]))
            if captured:
                add_page_receipt(wa_inputs, source, wayback_url(source["url"], WA_LIST + "?action=contract-view"))
                for row in captured:
                    rows.setdefault(row["id"], row)
        elif path.name.startswith("nt-detail-"):
            captured = list(nt_detail_rows(page, source["url"]))
            if captured and (tender := ":".join(captured[0]["id"].split(":")[:3])) not in nt_covered:
                add_page_receipt(nt_inputs, source, captured[0]["url"])
                nt_covered.add(tender)
                for row in captured:
                    rows[row["id"]] = row
    for path in archive_pages:
        if not path.name.startswith("nt-list-"):
            continue
        page, source = read_page(path)
        captured = [row for row in nt_list_rows(page, source["url"]) if row["id"] not in nt_covered]
        if captured:
            add_page_receipt(nt_inputs, source, wayback_url(source["url"], NT_LIST))
            for row in captured:
                rows.setdefault(row["id"], row)
    if wa_inputs:
        sources["WA"] = {
            "name": "Tenders WA, preserved by the Internet Archive",
            "url": WAYBACK + "/web/*/" + WA_LIST + "*", "inputs": wa_inputs,
            "coverage": f"Western Australia includes awards from {len(wa_inputs):,} archived Tenders WA listing captures and selected WA Government announcements. "
                        "Archived lists publish award dates and whole-dollar contract values. Supplier fields are blank in the listing extract.",
        }
    if nt_inputs:
        sources["NT"] = {
            "name": "NT Quotations and Tenders Online, preserved by the Internet Archive",
            "url": WAYBACK + "/web/*/" + NT_LIST, "inputs": nt_inputs,
            "coverage": "The Northern Territory includes archived Quotations and Tenders Online awards and selected Territory Generation announcements. "
                        "Archived detail pages can identify individual awarded contractors and their disclosed values. Archived list entries can have fewer fields.",
        }

    (root / "reviewed-sources.json").write_text(json.dumps(sources, ensure_ascii=False, indent=2) + "\n")
    with (root / "reviewed-awards.ndjson").open("w", encoding="utf-8") as stream:
        for row in sorted(rows.values(), key=lambda row: row["id"]):
            stream.write(json.dumps(row, ensure_ascii=False, allow_nan=False) + "\n")
    print(dict(Counter(row["jurisdiction"] for row in rows.values())))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    prepare(parser.parse_args().input)
