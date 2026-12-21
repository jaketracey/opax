"""Build the NSW 2023 Legislative Assembly results used by the 2027 guide.

Run with a directory containing the NSW Electoral Commission files below.
Save the HTML as results.html, elected.html and turnout.html, and the workbook as votes.xlsx.
https://pastvtr.elections.nsw.gov.au/SG2301/LA/results
https://pastvtr.elections.nsw.gov.au/SG2301/LA/state/elected
https://pastvtr.elections.nsw.gov.au/SG2301/LA/state/turnout
https://pastvtr.elections.nsw.gov.au/SG2301/LA/state/SGE%202023%20LA%20Final%20Votes.xlsx
"""
from collections import Counter, defaultdict
import html
import json
from pathlib import Path
import re
import sys

import openpyxl


def rows(path):
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", path.read_text(), re.S | re.I):
        cells = re.findall(r"<td[^>]*>(.*?)</td>", row, re.S | re.I)
        if cells:
            yield [html.unescape(re.sub(r"<[^>]*>", "", s)).strip() for s in cells]


def fold(name):
    return re.sub("[^a-z0-9]", "", name.lower())


def build(folder, portal):
    winners = {fold(row[0]): row[1] for row in rows(folder / "elected.html") if len(row) == 3}
    turnout = {fold(row[0]): row for row in rows(folder / "turnout.html") if len(row) == 7}
    links = re.findall(r"/SG2301/LA/([a-zA-Z0-9_-]+)/cc/fp_summary", (folder / "results.html").read_text())
    urls = {fold(slug): slug for slug in links}
    data = defaultdict(Counter)
    workbook = openpyxl.load_workbook(folder / "votes.xlsx", read_only=True, data_only=True)
    for district, _, _, _, kind, name, code, party, votes in workbook["Data"].iter_rows(min_row=2, values_only=True):
        if kind == "Formal":
            data[fold(district)][(name, code or "", party or "")] += votes or 0
    workbook.close()
    manifest = json.loads((portal / "public/electorates/manifest.json").read_text())
    seats = json.loads((portal / "public" / manifest["index_url"].lstrip("/")).read_text())["electorates"]
    out = {}
    for seat in seats:
        if seat["chamber"] != "nsw_la":
            continue
        key = fold(seat["name"])
        winner = winners[key]
        _, formal, informal, total, _, enrolled, rate = turnout[key]
        votes = data[key]
        formal, informal, total, enrolled = (int(n.replace(",", "")) for n in (formal, informal, total, enrolled))
        if (sum(votes.values()) != formal or formal + informal != total
                or f"{total / enrolled:.2%}" != rate or sum(n == winner for n, _, _ in votes) != 1):
            raise ValueError(f"Unreconciled NSW election result for {key}")
        out[seat["slug"].removeprefix("nsw-nsw-la-nsw-")] = {
            "name": seat["name"], "district": urls[key], "winner": winner, "formal": formal,
            "informal": informal, "enrolled": enrolled, "turnout": rate,
            "candidates": [{"name": n, "party": p or a, "votes": v} for (n, a, p), v in votes.most_common()],
        }
    if len(out) != 93 or len({row["district"] for row in out.values()}) != 93:
        raise ValueError("Expected 93 NSW districts")
    return out


if __name__ == "__main__":
    portal = Path(__file__).resolve().parents[1] / "portal"
    result = build(Path(sys.argv[1]), portal)
    (portal / "src/nsw-2023.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
