#!/usr/bin/env python3
"""Dated official member lists of state houses, as reviewed snapshots.

scripts/roster_state_evidence.json holds each chamber's official list as a
snapshot: its date, its source, the file's checksum and every member's name,
seat and party as the list prints them. This script reads three parliaments'
lists and writes theirs:

  nsw_la  the Legislative Assembly's numbered "List of Members" PDF (surname,
          seat and party on the list's own date), with the preferred given
          names from the Assembly's members spreadsheet. A seat whose surname
          differs between the two is refused, never guessed.
  sa_ha   the House of Assembly members feed behind the parliament's members
          page (the same feed the sa_lc snapshot was read from).
  vic_la, vic_lc  the member directory behind the parliament's member search,
          one feed for both houses (the 61st Parliament, opened 21 December 2026).

  python3 scripts/state_member_lists.py --fetch        # 1 request a second, cached, stops on any refusal
  python3 scripts/state_member_lists.py --write        # parse the cache into the evidence file
  ... --only vic                                       # one parliament (nsw, sa or vic)

The cache is portal/private/state-member-lists (git-ignored). --write needs
pdftotext (poppler) and openpyxl; it changes nothing when a list will not
parse to its full house. Other parliaments' sites refused the audit client on
4 Dec 2026 (WA, Tasmania, NT, Queensland), so they have no fetcher here.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / "scripts/roster_state_evidence.json"
CACHE = ROOT / "portal/private/state-member-lists"
USER_AGENT = "opax-improve-audit"

NSW_LA_PAGE = "https://www.parliament.nsw.gov.au/members-and-electorates/members-and-ministers/downloadable-lists"
NSW_LA_LIST = re.compile(r'href="(https://www\.parliament\.nsw\.gov\.au/_media/[^"]*/List-of-Members-No-\d+\.pdf)"')
NSW_LA_NAMES = re.compile(r'href="(https://www\.parliament\.nsw\.gov\.au/_media/[^"]*/la-members-[^"]*\.xlsx)"')
# https://www.parliament.nsw.gov.au/copyright (read 4 Dec 2026): the material may be copied and displayed with this
# notice, not for advertising, satire or ridicule, and not in a misleading context; a link to the site is preferred.
NSW_LICENCE = "© State of New South Wales through the Parliament of New South Wales"
SA_HA_PAGE = "https://www.parliament.sa.gov.au/en/House-of-Assembly/Members"
SA_HA_FEED = "https://contact-details-api.parliament.sa.gov.au/api/HAMembersDetails"
VIC_PAGE = "https://www.parliament.vic.gov.au/members/"
VIC_FEED = "https://www.parliament.vic.gov.au/api/search/members?member-status=current&page={page}&pageSize=100&sortType=2"
VIC_PAGES = 2

# The party column of each list, as printed, to the corpus label. A label not
# here stops the parse: a new party is a person's decision, not a guess.
NSW_PARTIES = {"ALP": "Labor", "Lib": "Liberal", "NATS": "Nationals", "Ind": "Independent", "GNS": "Greens"}
NSW_SHEET_PARTIES = {"Australian Labor Party": "Labor", "Liberal Party": "Liberal", "The Nationals": "Nationals",
                     "Independent": "Independent", "The Greens": "Greens"}
SA_PARTIES = {"ALP": "Labor", "Liberal": "Liberal", "Independent": "Independent",
              "Pauline Hanson's One Nation": "One Nation", "Greens SA": "Greens", "Family First Party": "Family First",
              "SA-Best": "SA-Best", "The Nationals": "Nationals"}
VIC_PARTIES = {"Australian Labor Party": "Labor", "Liberal Party": "Liberal", "The Nationals": "Nationals",
               "The Australian Greens - Victoria": "Greens", "One Nation Victoria": "One Nation"}
VIC_HOUSES = {"Legislative Assembly": "vic_la", "Legislative Council": "vic_lc"}
MONTHS = {m: i for i, m in enumerate(("January February March April May June July August September October "
                                      "November December").split(), 1)}
# Members in each house, and how many each of its seats returns.
SEATS = {"nsw_la": 93, "sa_ha": 47, "vic_la": 88, "vic_lc": 40}
PER_SEAT = {"vic_lc": 5}


class ListError(ValueError):
    """The list does not read as a full, unambiguous house: nothing is written."""


def squash(value) -> str:
    return " ".join(str(value or "").split())


def sa_members(feed: dict) -> list[dict]:
    """Members of an SA house from its feed: the preferred given name with the surname, the full legal name as an
    alias, the seat and the party."""
    out = []
    for m in feed["memberContacts"]:
        given, legal = squash(m.get("preferredName") or m["firstName"]), squash(m["firstName"])
        surname, label = squash(m["lastName"]), squash(m.get("politicalPartyName"))
        if label not in SA_PARTIES:
            raise ListError(f"unreviewed party label {label!r} for {given} {surname}")
        if not (given and surname and squash(m.get("electorateName"))):
            raise ListError("a member has no name or seat")
        name = f"{given} {surname}"
        full = squash(f"{legal} {m.get('otherName') or ''} {surname}")
        out.append({"name": name, "aliases": [full] if full != name else [],
                    "electorate": squash(m["electorateName"]), "party": SA_PARTIES[label]})
    return sorted(out, key=lambda m: (m["name"].split()[-1], m["name"]))


def vic_members(pages: list[dict]) -> dict[str, list[dict]]:
    """Members of both Victorian houses from the directory's pages: name, seat or region, and party."""
    hits = [h for page in pages for h in page["result"]["hits"]]
    total = {page["result"]["totalMatching"] for page in pages}
    if total != {len(hits)} or len({h["id"] for h in hits}) != len(hits):
        raise ListError(f"the directory counts {sorted(total)} members and its pages hold {len(hits)}")
    out: dict[str, list[dict]] = {chamber: [] for chamber in VIC_HOUSES.values()}
    for h in hits:
        name = squash(h["title"])
        fields = {m["title"]: [squash(d) for d in m["details"]] for m in h["memberships"]}
        house, seat, party = (fields.get(k, []) for k in ("House", "Member for", "Party"))
        if not name or len(house) != 1 or house[0] not in VIC_HOUSES or len(seat) != 1 or not seat[0]:
            raise ListError(f"the directory gives {name or 'a member'} no single house and seat")
        if len(party) != 1 or party[0] not in VIC_PARTIES:
            raise ListError(f"unreviewed party label {party!r} for {name}")
        out[VIC_HOUSES[house[0]]].append({"name": name, "electorate": seat[0], "party": VIC_PARTIES[party[0]]})
    return {chamber: sorted(members, key=lambda m: (m["name"].split()[-1], m["name"])) for chamber, members in out.items()}


def nsw_la_list(text: str) -> tuple[str, str, dict]:
    """(list number, ISO date, {surname: [(first word of the seat, party label, legal given name)]}) from the Assembly list's text
    (pdftotext -layout). Only the member table is read: it ends where the ministers' office details begin."""
    head = re.search(r"LIST NO\. (\d+)\s+(\d{1,2}) ([A-Z][a-z]+) (\d{4})", text)
    if not head or head.group(3) not in MONTHS:
        raise ListError("the list has no number and date")
    as_of = f"{int(head.group(4)):04d}-{MONTHS[head.group(3)]:02d}-{int(head.group(2)):02d}"
    body = text.split("FURTHER DETAILS RELATING TO THE OFFICES OF MINISTERS")[0]
    codes = "|".join(map(re.escape, NSW_PARTIES))
    rows: dict[str, list] = {}
    for line in body.split("\n"):
        m = re.match(rf"^ {{0,3}}([A-Z][A-Za-z'’\-]+(?: [A-Z][A-Za-z'’\-]+)*), (.*?)\s{{2,}}(\S+(?: \S+)*?)\s{{2,}}({codes})\s{{2,}}", line)
        if m:
            rows.setdefault(squash(m.group(1)).replace("’", "'"), []).append((m.group(3).split()[0], m.group(4), legal_given(m.group(2))))
    return head.group(1), as_of, rows


def legal_given(printed: str) -> str:
    """The first given name the list prints after the title: 'The Hon Prudence (Prue)' is 'Prudence'."""
    text = re.sub(r"\([^)]*\)", " ", printed.split(",")[0])
    text = re.sub(r"^(?:(?:The Hon|Adjunct Professor|Professor|Mr|Ms|Mrs|Dr)\.?\s+)+", "", squash(text))
    return text.split()[0] if text.split() else ""


def nsw_la_members(text: str, sheet: list[dict]) -> tuple[str, str, list[dict]]:
    """(list number, ISO date, members): each spreadsheet member (preferred given name, surname, seat, legal
    initials) confirmed on the dated list by surname and seat, with the party the list prints. The list decides
    the party; a seat the list gives to another surname, or does not hold, stops the parse."""
    number, as_of, rows = nsw_la_list(text)
    out = []
    for r in sheet:
        given, surname, seat = squash(r["given"]), squash(r["surname"]).replace("’", "'"), squash(r["electorate"])
        hits = [(party, legal) for first, party, legal in rows.get(surname, []) if first == seat.split()[0]]
        if len(hits) != 1:
            raise ListError(f"list No. {number} does not give {seat} to {surname} once")
        name, legal = f"{given} {surname}", squash(f"{hits[0][1]} {surname}")
        # Only where the preferred name shortens the printed one (Jenny, Jennifer): a member known by a middle
        # name would otherwise gain an alias that is another person's name.
        short = hits[0][1][:2].casefold() == given[:2].casefold()
        out.append({"name": name, "aliases": [legal] if short and legal != name else [],
                    "electorate": seat, "party": NSW_PARTIES[hits[0][0]]})
    if sum(map(len, rows.values())) != len(out):
        raise ListError(f"list No. {number} names {sum(map(len, rows.values()))} members, the spreadsheet {len(out)}")
    return number, as_of, sorted(out, key=lambda m: (m["name"].split()[-1], m["name"]))


def check(chamber: str, members: list[dict]) -> None:
    seats = Counter(m["electorate"] for m in members)
    if len(members) != SEATS[chamber] or set(seats.values()) != {PER_SEAT.get(chamber, 1)} or len({m["name"] for m in members}) != len(members):
        raise ListError(f"{chamber}: {len(members)} members over {len(seats)} seats, not a full house of {SEATS[chamber]}")


def snapshot_text(snapshot: dict) -> str:
    """One snapshot in the evidence file's layout: its header, then a member a line."""
    head = json.dumps({k: v for k, v in snapshot.items() if k != "members"}, ensure_ascii=False)[:-1]
    members = ",\n".join("      " + json.dumps(m, ensure_ascii=False) for m in snapshot["members"])
    return f'    {head}, "members": [\n{members}\n    ]}}'


def upsert(text: str, snapshot: dict) -> str:
    """The evidence file's text with `snapshot` added at the end, so a review diff shows only its lines. A
    snapshot for the same chamber and date is already reviewed evidence: it must be this one exactly."""
    held = [s for s in json.loads(text)["snapshots"] if (s.get("chamber"), s.get("as_of")) == (snapshot["chamber"], snapshot["as_of"])]
    if held:
        if held != [snapshot]:
            raise ListError(f"{snapshot['chamber']} already holds a different list dated {snapshot['as_of']}")
        return text
    tail = "\n    ]}\n  ]\n}\n"
    if not text.endswith(tail):
        raise ListError("the evidence file does not end with a snapshot")
    out = text[:-len("\n  ]\n}\n")] + ",\n" + snapshot_text(snapshot) + "\n  ]\n}\n"
    if json.loads(out)["snapshots"][-1] != snapshot:
        raise ListError("the written snapshot differs from the parsed list")
    return out


# --- the cache ---

def cached(url: str, cache: Path = CACHE) -> tuple[bytes, str]:
    """(bytes, UTC fetch time) of a cached source."""
    path = cache / "raw" / hashlib.sha256(url.encode()).hexdigest()[:16]
    note = Path(str(path) + ".url").read_text().split("\n")
    return path.read_bytes(), note[1]


def fetch(url: str, cache: Path = CACHE) -> None:
    """One polite request, kept under the cache. Any refusal raises: the caller stops, and never retries."""
    path = cache / "raw" / hashlib.sha256(url.encode()).hexdigest()[:16]
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    time.sleep(1.1)
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=40) as response:
            body, kind = response.read(), response.headers.get("content-type")
    except urllib.error.HTTPError as err:
        raise SystemExit(f"refused ({err.code}): {url}; stopping") from None
    path.write_bytes(body)
    Path(str(path) + ".url").write_text(f"{url}\n{datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}\n{kind}")


def fetch_nsw(cache: Path = CACHE) -> None:
    fetch(NSW_LA_PAGE, cache)
    page = cached(NSW_LA_PAGE, cache)[0].decode("utf-8", "replace")
    for pattern in (NSW_LA_LIST, NSW_LA_NAMES):
        fetch(pattern.search(page).group(1), cache)


def fetch_sa(cache: Path = CACHE) -> None:
    fetch(SA_HA_PAGE, cache)
    fetch(SA_HA_FEED, cache)


def fetch_vic(cache: Path = CACHE) -> None:
    for page in range(1, VIC_PAGES + 1):
        fetch(VIC_FEED.format(page=page), cache)


def nsw_la_snapshot(cache: Path = CACHE) -> dict:
    import io

    import openpyxl
    page = cached(NSW_LA_PAGE, cache)[0].decode("utf-8", "replace")
    list_url, names_url = NSW_LA_LIST.search(page).group(1), NSW_LA_NAMES.search(page).group(1)
    pdf, _ = cached(list_url, cache)
    text = subprocess.run(["pdftotext", "-layout", "-", "-"], input=pdf, capture_output=True, check=True).stdout.decode()
    rows = list(openpyxl.load_workbook(io.BytesIO(cached(names_url, cache)[0]), read_only=True).active.iter_rows(values_only=True))
    col = {name: i for i, name in enumerate(rows[0])}
    sheet = [{"given": r[col["NAME"]], "surname": r[col["SURNAME"]], "electorate": r[col["ELECTORATE"]]} for r in rows[1:] if r[col["SURNAME"]]]
    number, as_of, members = nsw_la_members(text, sheet)
    check("nsw_la", members)
    day = datetime.strptime(as_of, "%Y-%m-%d")
    return {"source_url": list_url, "names_url": names_url,
            "source_label": f"Legislative Assembly list No. {number}, {day.day} {day.strftime('%B %Y')}",
            "sha256": hashlib.sha256(pdf).hexdigest(), "as_of": as_of, "jurisdiction": "nsw", "chamber": "nsw_la",
            "licence": NSW_LICENCE,
            "note": "Surname, seat and party as the dated list prints them (ALP is Labor, Lib is Liberal, NATS is "
                    "Nationals, GNS is Greens, Ind is Independent). Given names are the preferred names in the "
                    "Assembly's members spreadsheet (names_url), each confirmed on the list by surname and seat; "
                    "the alias is the first given name the list prints, where it differs.",
            "members": members}


def sa_ha_snapshot(cache: Path = CACHE) -> dict:
    raw, fetched = cached(SA_HA_FEED, cache)
    feed = json.loads(raw)
    members = sa_members(feed)
    check("sa_ha", members)
    day = datetime.strptime(fetched[:10], "%Y-%m-%d")
    return {"source_url": SA_HA_PAGE, "data_url": SA_HA_FEED,
            "source_label": f"House of Assembly members, {feed['parliamentNumber']}th Parliament, fetched {day.day} {day.strftime('%B %Y')}",
            "sha256": hashlib.sha256(raw).hexdigest(), "as_of": fetched[:10], "jurisdiction": "sa", "chamber": "sa_ha",
            "note": "Party labels as printed: ALP is Labor, Pauline Hanson's One Nation is One Nation. The name is the "
                    "preferred given name with the surname; the full legal name is an alias.",
            "members": members}


def vic_snapshot(chamber: str, cache: Path = CACHE) -> dict:
    raw = [cached(VIC_FEED.format(page=page), cache) for page in range(1, VIC_PAGES + 1)]
    members = vic_members([json.loads(body) for body, _ in raw])[chamber]
    check(chamber, members)
    fetched = min(when for _, when in raw)[:10]
    day = datetime.strptime(fetched, "%Y-%m-%d")
    house = next(name for name, key in VIC_HOUSES.items() if key == chamber)
    return {"source_url": VIC_PAGE, "data_url": VIC_FEED.format(page=1),
            "source_label": f"{house} members, 61st Parliament of Victoria, fetched {day.day} {day.strftime('%B %Y')}",
            "sha256": hashlib.sha256(b"".join(body for body, _ in raw)).hexdigest(), "as_of": fetched,
            "jurisdiction": "vic", "chamber": chamber,
            "note": "Names, seats and parties as the parliament's member directory prints them (Australian Labor Party is "
                    "Labor, Liberal Party is Liberal, The Nationals is Nationals, The Australian Greens - Victoria is "
                    "Greens, One Nation Victoria is One Nation). The checksum covers the feed's two pages in order.",
            "members": members}


# Each parliament's fetcher and the snapshots it writes.
LISTS = {"nsw": (fetch_nsw, [nsw_la_snapshot]), "sa": (fetch_sa, [sa_ha_snapshot]),
         "vic": (fetch_vic, [lambda cache: vic_snapshot("vic_la", cache), lambda cache: vic_snapshot("vic_lc", cache)])}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--fetch", action="store_true", help="fetch the lists into the cache (1 request a second)")
    ap.add_argument("--write", action="store_true", help="write the parsed snapshots into the evidence file")
    ap.add_argument("--only", choices=sorted(LISTS), action="append", help="one parliament; repeat for more (default: all)")
    ap.add_argument("--cache", type=Path, default=CACHE)
    ap.add_argument("--evidence", type=Path, default=EVIDENCE)
    a = ap.parse_args(argv)
    chosen = a.only or sorted(LISTS)
    if a.fetch:
        for name in chosen:
            LISTS[name][0](a.cache)
    if a.write:
        text = a.evidence.read_text(encoding="utf-8")
        for build in [build for name in chosen for build in LISTS[name][1]]:
            snapshot = build(a.cache)
            text = upsert(text, snapshot)
            print(f"{snapshot['chamber']}: {len(snapshot['members'])} members as at {snapshot['as_of']}")
        a.evidence.write_text(text, encoding="utf-8")
    if not a.fetch and not a.write:
        ap.error("use --fetch, --write or both")
    return 0


if __name__ == "__main__":
    sys.exit(main())
