#!/usr/bin/env python3
"""
Export IPEA parliamentary expenses per person from parli.db (`ext_expenses`,
loaded by parli.ingest.money_ipea) for the portal's person pages. Runs on the
data box and writes one static file the portal serves as-is: the site never
touches the DB. The monthly refresh group runs it (scripts/weekly_refresh.sh):

  python3 scripts/export_expenses.py > portal/public/expenses.json   # $OPAX_DB, else ~/.cache/autoresearch/parli.db

Output:

  {"meta":  {"source": ..., "licence": "CC BY 3.0 AU", "licence_url": ..., "attribution": ...,
             "quarters": 37, "from": "2017Q02", "to": "2026Q02", "source_url": <latest dataset page>,
             "people": 440, "rows": 1229512, "generated": "2026-09-02T..."},
   "names": {"anthony albanese": "10007", ...},
   "people": {"10007": {"name": "Anthony Albanese", "total": 24402773, "lines": 3201,
                        "from": 2017, "to": 2026,
                        "by_category": [["Domestic Travel", 9123456], ...],
                        "by_year": [[2017, 1234567], ...],
                        "by_financial_year": [["2017-18", 1234567], ...],
                        "top": [{"date": "Apr-Jun 2025", "category": "Domestic Travel",
                                 "description": "Aggregated Total", "amount": 1178514}, ...]}}}

`people` is keyed by members.person_id, digits only. A reviewed provisional id
('aph_25813', scripts/member_ids.py) files under the person's OpenAustralia id; a
person on any other non-numeric id is held out with a printed HELD line, because
every shipped app refuses the whole map for one such key. `names` maps lowercased display names
(members.full_name plus every cleaned IPEA name variant) to a person_id so the
portal can resolve people who have no portrait entry in photos/people.json;
a name shared by two people with expenses is left out rather than guessed.

Linking: the loader's post-load SQL links rows on IPEA first_name + surname,
but some quarters publish neither column, so those rows carry no person_id
even when the member is well known (Barnaby Joyce, Rebekha Sharkie, ...).
This export re-resolves every unlinked member_name by stripping honorifics
and post-nominals ("The Hon Barnaby Joyce MP" -> "barnaby joyce") and
matching members.full_name, preferring the sitting member as the loader does,
then trying common first-name nicknames ("Patrick" -> "Pat") when the exact
name misses. Rows that still resolve to nobody (staff support units, former
PMs absent from `members`) are counted in meta.unlinked and skipped.

Amounts are rounded to whole dollars. Negative lines are IPEA adjustments
and repayments; they stay in the totals as published, but the category bar
list only shows categories with a positive net and the top-five list only
positive lines. The categories left out (net below zero) are summed into the
person's `net_adjustments` (a negative whole-dollar figure, present only when
non-zero), so total = sum(by_category) + net_adjustments within rounding;
meta.notes says so. A person whose total is zero or less has only adjustments
and repayments in the series (they left before April 2017). by_year is keyed on the reporting quarter's calendar year
(from_date is empty on 93% of rows), so 2017 and 2026 are partial years.
Only years with at least one reported amount have a row. A reported zero or
charges and repayments that cancel out still produce a row.
by_financial_year groups the same unrounded lines by the reporting quarter's
July to June year. meta.reporting_periods records the quarters actually held,
so readers can distinguish a complete year from partial or missing coverage.

Licence: meta.licence is parli.ingest.money_ipea.LICENCE. That loader will not
load a quarter whose data.gov.au record names another licence (by license_id
or licence URL), so the published statement cannot drift from the datasets'
own (the CC BY 4.0 notice on ipea.gov.au covers the website, not the data).
"""

import sys as _donor_sys
from pathlib import Path as _DonorPath
_donor_sys.path.insert(0, str(_DonorPath(__file__).resolve().parents[1]))

import os
import json
import re
import sqlite3
import sys
from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parli.ingest.money_ipea import LICENCE, LICENCE_URL  # noqa: E402
from scripts import member_ids  # noqa: E402

DB = "file:" + (os.environ.get("OPAX_DB") or os.path.expanduser("~/.cache/autoresearch/parli.db")) + "?mode=ro"
TOP_ITEMS = 5
MAX_CATEGORIES = 12
DESC_CHARS = 90
SOURCE = f"Independent Parliamentary Expenses Authority quarterly expenditure reports (data.gov.au, {LICENCE})"
# The credit the licence asks for: author (in the form IPEA requests), work, licence, and that OPAX's
# figures are derived from it.
ATTRIBUTION = (
    "Source: Independent Parliamentary Expenses Authority © Commonwealth of Australia, Current and Former Parliamentarians’ "
    f"Expenditure (quarterly datasets on data.gov.au), licensed under {LICENCE} ({LICENCE_URL}). "
    "OPAX's totals, yearly sums and medians are calculated from the published lines.")
NET_ADJUSTMENTS_NOTE = (
    "Totals include IPEA adjustments and repayments as published. by_category lists only categories whose "
    "lines net above zero; a person's net_adjustments is the sum of the categories that net below zero, so "
    "total equals the by_category sum plus net_adjustments, within rounding.")

HONORIFIC_RE = re.compile(
    r"^(?:(?:the|senator|hon|mr|mrs|ms|miss|dr|lady|sir|dame|prof|professor)\.?\s+)+", re.I)
POSTNOMINALS = frozenset("MP AC AO AM OAM QC KC SC DSC CSC CBE OBE MBE KCMG RFD ED JP".split())
NICKNAMES = {
    "patrick": ["pat"], "robert": ["bob", "rob"], "anthony": ["tony"], "james": ["jim"],
    "christopher": ["chris"], "michael": ["mike"], "william": ["bill"], "joshua": ["josh"],
    "susan": ["sue"], "matthew": ["matt"], "nicholas": ["nick"], "andrew": ["andy"],
    "timothy": ["tim"], "daniel": ["dan"], "benjamin": ["ben"], "thomas": ["tom"],
    "edward": ["ed"], "richard": ["rick", "dick"], "david": ["dave"], "jessica": ["jess"],
    "katherine": ["kate", "katie"], "catherine": ["cathy", "cath"], "elizabeth": ["liz"],
    "rebecca": ["bec"], "samuel": ["sam"], "alexander": ["alex"], "stephen": ["steve"],
    "peter": ["pete"], "kenneth": ["ken"], "ronald": ["ron"], "raymond": ["ray"],
}
ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}")
# The id every shipped app accepts for an expenses person (mobile legacyPersonId): digits only.
APP_PERSON_ID = re.compile(r"\d+")


def hold_unreadable_ids(people, names):
    """(people, names, held) with every person whose id is not all digits left out.

    Shipped apps decode `people` as a map keyed by a numeric person id and refuse the whole
    map for one other key (23 Nov 2026: a new member still on a provisional `aph_` roster id
    took expenses away from every app build). Such a person is held, with their name rows,
    until the roster gives them a numeric id; nothing else about the export changes."""
    held = {pid: p for pid, p in people.items() if not APP_PERSON_ID.fullmatch(str(pid))}
    kept_people = {pid: p for pid, p in people.items() if pid not in held}
    kept_names = {name: pid for name, pid in names.items() if APP_PERSON_ID.fullmatch(str(pid))}
    return kept_people, kept_names, held


def clean_name(member_name):
    """'The Hon Anthony ALBANESE MP' -> 'anthony albanese'."""
    s = HONORIFIC_RE.sub("", (member_name or "").strip())
    words = s.split()
    while len(words) > 1 and words[-1] in POSTNOMINALS:
        words.pop()
    return " ".join(words).lower()


def display_name(key):
    return " ".join(w[:1].upper() + w[1:] for w in key.split(" "))


def main():
    db = sqlite3.connect(DB, uri=True)
    id_corrections = member_ids.corrections.load(member_ids.DATASET)

    # members.full_name -> preferred person_id (sitting member first, then most
    # recently departed), mirroring the loader's LINK_SQL tie-break.
    full_name = {}
    candidates = defaultdict(list)
    for pid, name, left in db.execute("SELECT person_id, full_name, left_house FROM members"):
        if not pid or not name:
            continue
        full_name[pid] = name.strip()
        # A reviewed provisional id ('aph_25813') is the same person as its OpenAustralia id ('11065').
        full_name.setdefault(member_ids.canonical(pid, id_corrections), name.strip())
        candidates[name.strip().lower()].append((left is None, left or "", pid))
    preferred = {k: max(v)[2] for k, v in candidates.items()}

    # Names the loader already linked resolve their unlinked casing variants.
    linked_by_name = {}
    for member_name, pid in db.execute(
            "SELECT DISTINCT member_name, person_id FROM ext_expenses WHERE person_id IS NOT NULL"):
        linked_by_name.setdefault(clean_name(member_name), pid)

    resolved = {}
    recovered = {}
    unresolved = defaultdict(float)

    def resolve(member_name, pid):
        if pid:
            return pid
        if member_name in resolved:
            return resolved[member_name]
        key = clean_name(member_name)
        hit = linked_by_name.get(key) or preferred.get(key)
        if not hit and " " in key:
            first, rest = key.split(" ", 1)
            for nick in NICKNAMES.get(first, []):
                hit = linked_by_name.get(f"{nick} {rest}") or preferred.get(f"{nick} {rest}")
                if hit:
                    break
        resolved[member_name] = hit
        if hit:
            recovered[member_name] = hit
        return hit

    people = {}
    variants = defaultdict(set)   # pid -> cleaned IPEA name variants
    periods = set()
    rows = 0
    for (member_name, pid, category, cat_major, cat_minor, description, from_date,
         reporting_period, period_id, period_start, amount) in db.execute(
            "SELECT member_name, person_id, category, category_major, category_minor, description, "
            "from_date, reporting_period, reporting_period_id, period_start, amount "
            "FROM ext_expenses WHERE amount IS NOT NULL"):
        rows += 1
        periods.add(period_id)
        pid = resolve(member_name, pid)
        if not pid:
            unresolved[member_name] += amount
            continue
        # File a reviewed provisional id under the person's OpenAustralia id, as the roster and the
        # interests register do (scripts/member_ids.py): the apps read only all-digit ids.
        pid = str(member_ids.canonical(pid, id_corrections))
        p = people.get(pid)
        if p is None:
            p = people[pid] = {"total": 0.0, "lines": 0, "cats": defaultdict(float),
                               "years": defaultdict(float), "financial_years": defaultdict(Decimal), "top": []}
        variants[pid].add(clean_name(member_name))
        year = int(period_start[:4])
        p["total"] += amount
        p["lines"] += 1
        p["cats"][category or "Uncategorised"] += amount
        p["years"][year] += amount
        fy_start = year if int(period_start[5:7]) >= 7 else year - 1
        p["financial_years"][f"{fy_start}-{(fy_start + 1) % 100:02d}"] += Decimal(str(amount))
        top = p["top"]
        if amount > 0 and (len(top) < TOP_ITEMS or amount > top[-1][0]):
            desc = (description or cat_minor or cat_major or "").strip()
            if len(desc) > DESC_CHARS:
                desc = desc[:DESC_CHARS - 1].rstrip() + "…"
            date = from_date if from_date and ISO_DATE_RE.match(from_date) else reporting_period
            top.append((amount, date, category or "Uncategorised", desc))
            top.sort(key=lambda t: -t[0])
            del top[TOP_ITEMS:]

    out_people = {}
    for pid, p in people.items():
        cats = sorted(((k, v) for k, v in p["cats"].items() if v > 0), key=lambda kv: -kv[1])
        # categories whose lines net below zero (IPEA adjustments and repayments) are not bars:
        # by_category feeds the chamber medians. Their sum is published beside it instead.
        net_adjustments = sum(v for v in p["cats"].values() if v < 0)
        if len(cats) > MAX_CATEGORIES:
            rest = sum(v for _, v in cats[MAX_CATEGORIES:])
            cats = cats[:MAX_CATEGORIES] + [(f"Other ({len(cats) - MAX_CATEGORIES} categories)", rest)]
        y0, y1 = min(p["years"]), max(p["years"])
        out_people[pid] = {
            "name": full_name.get(pid) or display_name(sorted(variants[pid])[0]),
            "total": round(p["total"]),
            "lines": p["lines"],
            "from": y0,
            "to": y1,
            "by_category": [[k, round(v)] for k, v in cats],
            **({"net_adjustments": round(net_adjustments)} if round(net_adjustments) else {}),
            "by_year": [[y, round(value)] for y, value in sorted(p["years"].items())],
            "by_financial_year": [[fy, round(value)] for fy, value in sorted(p["financial_years"].items())],
            "top": [{"date": d, "category": c, "description": s, "amount": round(a)}
                    for a, d, c, s in p["top"]],
        }

    # Name index: every display name and IPEA variant, dropped when ambiguous.
    name_hits = defaultdict(set)
    for pid in out_people:
        name_hits[out_people[pid]["name"].lower()].add(pid)
        for v in variants[pid]:
            name_hits[v].add(pid)
    names = {k: next(iter(v)) for k, v in sorted(name_hits.items()) if len(v) == 1}

    out_people, names, held = hold_unreadable_ids(out_people, names)
    if held:
        print(f"HELD {len(held)} people without an all-digit person id, left out of expenses.json "
              f"(${sum(p['total'] for p in held.values()):,} in total): "
              + ", ".join(f"{pid} {p['name']}" for pid, p in sorted(held.items())), file=sys.stderr)

    latest = max(periods)
    (latest_url,) = db.execute(
        "SELECT source_url FROM ext_expenses WHERE reporting_period_id = ? LIMIT 1", (latest,)).fetchone()
    out = {
        "meta": {
            "source": SOURCE,
            "licence": LICENCE,
            "licence_url": LICENCE_URL,
            "attribution": ATTRIBUTION,
            "source_url": latest_url,
            "quarters": len(periods),
            "reporting_periods": sorted(periods),
            "from": min(periods),
            "to": latest,
            "people": len(out_people),
            "rows": rows,
            "unlinked": {"names": len(unresolved), "amount": round(sum(unresolved.values()))},
            "notes": [NET_ADJUSTMENTS_NOTE],
            "generated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        },
        "names": names,
        "people": dict(sorted(out_people.items())),
    }
    blob = json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    sys.stdout.buffer.write(blob)

    print(f"people={len(out_people)} rows={rows} quarters={len(periods)} bytes={len(blob)}", file=sys.stderr)
    print(f"recovered {len(recovered)} unlinked name variants: "
          + ", ".join(f"{k} -> {v}" for k, v in sorted(recovered.items())), file=sys.stderr)
    print(f"still unlinked ({len(unresolved)}): "
          + ", ".join(f"{k} ${v:,.0f}" for k, v in sorted(unresolved.items(), key=lambda kv: -kv[1])),
          file=sys.stderr)


if __name__ == "__main__":
    main()
