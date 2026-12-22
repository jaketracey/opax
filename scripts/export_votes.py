#!/usr/bin/env python3
"""
Export a compact voting record for every parliamentarian with recorded votes
in parli.db. Runs on the data box and writes a static file the portal serves
as-is: the site never touches the DB.

  scp scripts/export_votes.py desktop:/tmp/
  ssh desktop 'python3 /tmp/export_votes.py' > portal/public/votes.json

Two sources, one shape:

  federal   the legacy `votes` / `divisions` / `members` tables (TheyVoteForYou,
            refreshed by parli/ingest/tvfy_refresh.py), keyed by TVFY person_id
            ("10007") -- the key portal/public/photos/people.json maps portrait
            names to, which the front-page slider relies on.
  state     `ext_votes` / `ext_divisions` (NSW, VIC, QLD Hansard divisions loaded
            by parli/ingest/votes_state.py), keyed "{jurisdiction}:{slug}" of the
            normalised name ("nsw:penny-sharpe"). PDF/XML sources carry no stable
            person id, and the normalised name is exactly the KB collaborator
            value, so the page and the corpus agree on who a record belongs to.

  {"10007": {"name": "Anthony Albanese", "party": "Labor", "jurisdiction": "federal",
             "house": "representatives", "ayes": 812, "noes": 1073, "divisions_total": 1885,
             "years": [2006, 2026],
             "for":     [{"name": "Migration Amendment (...) Bill 2012", "stage": "Second reading",
                          "date": "2012-08-15", "jur": "federal", "rebels": 3}, ...],
             "against": [...]},
   "nsw:penny-sharpe": {..., "jurisdiction": "nsw", "house": "nsw_lc", ...},
   "_names": {"anthony albanese": ["10007"], "penny sharpe": ["nsw:penny-sharpe"], ...},
   "_meta": {"content_changed_at": "2026-10-03T03:41:07Z", "latest_division_date": "2026-09-25",
             "latest_division_date_by_jurisdiction": {"federal": "2026-09-11", "nsw": "2026-09-25"},
             "schema": 1}}

`_names` (lowercased display name -> keys) is how a person page finds records
for a name that has no portrait id; a name that voted in two parliaments lists
both keys. `_meta` dates the file:

  content_changed_at  when this content was first exported (UTC). A run whose
                      output matches the file it replaces (PREVIOUS, the
                      checkout's portal/public/votes.json) byte for byte apart
                      from this value keeps the old value, so an unchanged rerun
                      writes an identical file, whatever the clock says now. The
                      old value must be a real UTC time and the file a regular
                      one of at most PREVIOUS_MAX_BYTES; otherwise, or with no
                      previous file, it is now. The previous file is compared,
                      never parsed, so no content there can stop the export.
  latest_division_date  the newest dated division counted in the totals of a
                      published record (null when none). Federal totals count
                      every aye and no in the legacy tables, so a legacy state
                      division a federal record counts dates it too.
  latest_division_date_by_jurisdiction  the same per record `jurisdiction` ({}).
  schema              changes only when the file's shape does.

They are the only non-record keys; both start with "_" and neither carries a
`name`, which is how readers that walk every value (home-data.js) skip them.

`for` and `against` hold up to six bills each, most recent first, one entry per
bill. Only divisions whose question was the bill itself qualify: federally
"pass the bill", "read a second time", "agree with the bill's main idea" and kin
(an aye is for the bill), the inverted "decline a second reading" / "disagree
with bill" (an aye is against it), and -- for the Hansard-style names TVFY
carries before 2010 and from 2026 ("X Bill 2025 — Second Reading", no "what the
vote meant" tail) -- a plain second or third reading stage, where an aye is by
definition a vote to advance the bill. For the states the standardised question
decides: "That this bill be now read a second/third time", "That the bill be
agreed to" (an aye backs the bill); anything on an amendment, a suspension of
standing orders or a closure is procedural and skipped, as are divisions whose
question could not be recovered from the record.

`rebels` is the federal division's own rebellion count when above zero; whether
this person was among the rebels is not derivable from the vote columns.

Divisions TheyVoteForYou marks as duplicates of another division, with a link
to it and the same named votes (scripts/division_rules.py find_duplicates),
are left out of every count and list (the stderr summary says how many;
`_meta` keeps the shipped mobile keys). scripts/vm/divisions_guard.py lets a
published total fall by at most the person's own votes in those divisions,
from duplicate_vote_counts(). Reviewed corrections to state division questions
(scripts/corrections/divisions.json, shared with export_division_pages.py)
decide which question a state division put.
"""

import json
import os
import re
import sqlite3
import stat
import sys
import unicodedata
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from corrections.apply import apply as apply_corrections, load as load_corrections  # noqa: E402
import division_rules as rules  # noqa: E402
import vote_member_evidence  # noqa: E402

DB = "file:" + os.path.expanduser("~/.cache/autoresearch/parli.db") + "?mode=ro"
# The file this export replaces (daily_refresh.sh runs this script from the same checkout).
PREVIOUS = Path(__file__).resolve().parent.parent / "portal" / "public" / "votes.json"
PREVIOUS_MAX_BYTES = 20_000_000  # votes.json is about 1.3 MB
PER_SIDE = 6
SCHEMA = 1  # _meta.schema: bump when the shape of the file changes
ISO_DATE = re.compile(r"\d{4}-\d\d-\d\d")
STAMP = re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ")
STAMP_FORMAT = "%Y-%m-%dT%H:%M:%SZ"
STAMP_SLOT = b'"content_changed_at":"'

# Leading category in three-part motion names ("Motions - Climate Change - ...").
CATEGORY_STAGE = {
    "motions": "Motion",
    "business": "Business motion",
    "documents": "Documents",
    "notices": "Notice of motion",
    "matters of urgency": "Urgency motion",
    "matters of public importance": "Matter of public importance",
    "questions without notice": "Question time",
    "questions without notice: additional answers": "Question time",
    "committees": "Committee motion",
    "statements": "Statement",
    "bills": "Bill",
}
STAGE_CASE = {
    "second reading": "Second reading",
    "third reading": "Third reading",
    "in committee": "In committee",
    "consideration in detail": "Consideration in detail",
    "consideration of senate message": "Consideration of Senate message",
    "consideration of house of representatives message": "Consideration of House message",
    "limitation of debate": "Limitation of debate",
}
# The vote description tells which way the question ran. An aye on a POSITIVE
# question backs the bill; an aye on a NEGATIVE one opposes it.
POSITIVE = re.compile(
    r"^(pass the bills?|read a (second|third) time( \(duplicate\))?|agree to the bills?|agree with the bills?|"
    r"agree (with|to) (the )?(bills?'?s?( main idea| as amended)?|main idea( of the bill)?|amended bill))$")
NEGATIVE = re.compile(
    r"^(decline (to read a second time|(a )?second reading)|"
    r"don'?t agree with (the )?bills?'?s? main idea|disagree with (the )?bills?|reject the bills?)$")
READING_STAGES = ("Second reading", "Third reading")
# Hansard-style names put the stage after a semicolon ("Bills — X Bill 2026; Second Reading").
HANSARD_STAGE = re.compile(
    r";\s*((?:Second|Third) Reading|Consideration in Detail|In Committee|Limitation of Debate|"
    r"Consideration of (?:Senate|House of Representatives) Message)\s*$", re.I)
TRAILING_JOINERS = re.compile(r"\s+and\s+(related bills?|another|others?|\d+ others?)\s*$", re.I)
WS = re.compile(r"\s+")

# State divisions: the question as put decides whether the vote was on the bill.
STATE_BILL_QUESTION = re.compile(
    r"^that (this|the) bill(,? as amended,?)? be (now )?read a (second|third) time\b"
    r"|^that the bill(,? as amended,?)? be (now )?agreed to\b"
    r"|^that the (motion|question)(,? as amended,?)? be agreed to\b", re.I)
STATE_PROCEDURAL = ("amendment", "amendments", "suspension", "closure", "adjourn")


def parse_name(raw):
    """Split a division name into (title, stage, detail, is_bill), or None when
    the row is scraper debris (page numbers, sentence fragments, dot leaders)."""
    if not raw:
        return None
    name = WS.sub(" ", raw).strip()
    if "...." in name or re.match(r"^\d", name) or name[:1].islower():
        return None
    name = HANSARD_STAGE.sub(lambda m: f" - {m.group(1)}", name)
    parts = [p.strip() for p in re.split(r"\s+[-—]\s+", name) if p.strip()]
    if len(parts) < 2:
        return None
    head = parts[0]
    is_bill = " bill" in head.lower() or head.lower().endswith("bill")
    if is_bill:
        title, stage, detail = head, parts[1], " - ".join(parts[2:])
    elif head.lower() in CATEGORY_STAGE and len(parts) >= 2:
        stage = CATEGORY_STAGE[head.lower()]
        title = parts[1]
        detail = " - ".join(parts[2:])
        is_bill = stage == "Bill" or " bill" in title.lower()
        if is_bill and len(parts) >= 3:
            stage, detail = parts[2], " - ".join(parts[3:])
    elif len(parts) >= 3:
        title, stage, detail = parts[1], head, " - ".join(parts[2:])
    else:
        title, stage, detail = parts[0], parts[1], ""
    title = TRAILING_JOINERS.sub("", title).strip(" ,;")
    if len(title) < 8:
        return None
    stage = STAGE_CASE.get(stage.lower(), stage[:1].upper() + stage[1:])
    return title, stage, detail, is_bill


def polarity(parsed, summary=None):
    """+1 when an aye backs the bill, -1 when an aye opposes it, 0 when the
    division was procedural or not about a bill at all. A bare reading stage
    (Hansard-style name, no TVFY tail) counts as the bill question unless the
    stored motion text shows it was an amendment to the reading motion."""
    _, stage, detail, is_bill = parsed
    if not is_bill:
        return 0
    d = detail.lower().strip(" .")
    if POSITIVE.match(d):
        return 1
    if NEGATIVE.match(d):
        return -1
    if not d and stage in READING_STAGES:
        motion = WS.sub(" ", re.sub(r"<[^>]+>", " ", summary or "")).strip()[:400]
        if re.search(r"\b(omit|omitted|amendment|amended|substitut)\w*", motion, re.I):
            return 0
        return 1
    return 0


def state_polarity(question, bill_ref, divided_on):
    """+1 when an aye on a state division backs the bill named in bill_ref, else 0.
    Without a recoverable question the division could be an amendment, so it
    does not qualify."""
    if not bill_ref or not question:
        return 0, None
    if divided_on and any(w in divided_on.lower() for w in STATE_PROCEDURAL):
        return 0, None
    q = WS.sub(" ", question).strip()
    m = STATE_BILL_QUESTION.match(q)
    if not m:
        return 0, None
    stage = "Third reading" if re.search(r"third time", q, re.I) and not re.search(r"second time", q, re.I) \
        else "Second reading" if re.search(r"second time", q, re.I) else "Bill"
    return 1, stage


def xml_polarity(parsed, question):
    """XML bill stances require the actual bill question, not its heading.

    Keep the established TVFY classifier untouched so existing schema 1
    records retain their bytes. A contextual bill link is still evidence for
    the division page, but does not make a closure vote a vote for that bill.
    """
    q = WS.sub(' ', re.sub(r'<[^>]+>', ' ', question or '')).strip().lower().strip(' .')
    if not q or re.search(
            r'\b(?:question be (?:now )?put|adjourn\w*|clos\w*|suspend\w*|suspension|'
            r'standing orders|amendments?|omit\w*|substitut\w*)\b', q):
        return 0
    if POSITIVE.fullmatch(q):
        return 1 if parsed[3] else 0
    if NEGATIVE.fullmatch(q):
        return -1 if parsed[3] else 0
    direct_bill = re.fullmatch(
        r'that (?:this|the) bill(?:,? as amended,?)? be (?:now )?'
        r'(?:read a (?:second|third) time|agreed to|passed)', q)
    return 1 if direct_bill and parsed[3] else 0


def slugify(name):
    s = unicodedata.normalize("NFKD", name or "")
    s = "".join(ch for ch in s if not unicodedata.combining(ch)).lower()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s or None


def note_latest(latest, jur, date):
    """Keep the newest ISO date seen for each jurisdiction (ISO dates sort as strings)."""
    if ISO_DATE.fullmatch(date or "") and date > latest.get(jur, ""):
        latest[jur] = date


def dump(out):
    return json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n"


def read_previous(path):
    """The bytes at `path` if it is a regular file of at most PREVIOUS_MAX_BYTES, else None.
    Opened non-blocking, so a FIFO or device there cannot stall the export."""
    try:
        fd = os.open(path, os.O_RDONLY | getattr(os, "O_NONBLOCK", 0))
    except OSError:
        return None
    try:
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode) or st.st_size > PREVIOUS_MAX_BYTES:
            return None
        with os.fdopen(fd, "rb", closefd=False) as f:
            data = f.read(PREVIOUS_MAX_BYTES + 1)  # +1: a file that grew since fstat is refused too
    except OSError:
        return None
    finally:
        os.close(fd)
    return data if len(data) <= PREVIOUS_MAX_BYTES else None


def carried_stamp(out, previous):
    """The previous file's content_changed_at when that file is byte for byte what this run
    would write with it, else None. Only the stamp's 20 bytes may differ, and they must
    hold a real UTC time; it is not compared with the clock, so a clock set back cannot
    restamp unchanged content. Leaves out["_meta"]["content_changed_at"] for the caller
    to set."""
    old = read_previous(previous)
    if old is None:
        return None
    out["_meta"]["content_changed_at"] = "0000-00-00T00:00:00Z"  # the width of every stamp
    new = dump(out).encode("utf-8")
    at = new.rfind(STAMP_SLOT) + len(STAMP_SLOT)  # _meta is written last, so this is its stamp
    end = at + 20
    if len(old) != len(new) or old[:at] != new[:at] or old[end:] != new[end:]:
        return None
    try:
        stamp = old[at:end].decode("ascii")
        datetime.strptime(stamp, STAMP_FORMAT)
    except ValueError:  # non-ASCII bytes, or no such date or time (2026-02-30, 24:00:00, :60)
        return None
    return stamp if STAMP.fullmatch(stamp) else None


def pick_sides(rows, divisions):
    """rows: [(division_key, vote)] -> {"for": [...], "against": [...]}, one entry
    per bill, most recent first, PER_SIDE each."""
    sides = {"for": [], "against": []}
    for did, vote in rows:
        d = divisions.get(did)
        if not d or not d["polarity"]:
            continue
        backs = (vote == "aye") == (d["polarity"] > 0)
        sides["for" if backs else "against"].append(d)
    out = {}
    for side, picks in sides.items():
        picks.sort(key=lambda d: d["date"], reverse=True)
        seen, chosen = set(), []
        for d in picks:  # one entry per bill: second and third readings repeat the name
            if d["name"] in seen:
                continue
            seen.add(d["name"])
            chosen.append({k: v for k, v in d.items()
                           if k not in ("polarity",) and not (k == "rebels" and not v)})
            if len(chosen) == PER_SIDE:
                break
        out[side] = chosen
    return out


def federal_duplicates(db, division_votes):
    """{legacy division_id: original division_id} for TVFY-marked repeats that prove out."""
    if not {"house", "number"} <= {r[1] for r in db.execute("PRAGMA table_info(divisions)")}:
        return {}  # a legacy table without chamber slots cannot resolve a duplicate's link
    legacy = {did: (house, (date or "")[:10], number, name, summary) for did, house, date, number, name, summary in db.execute(
        "SELECT division_id, house, date, number, name, summary FROM divisions WHERE COALESCE(state, 'federal') = 'federal'")}
    return rules.find_duplicates(legacy, {did: rules.vote_set(rows) for did, rows in division_votes.items() if did in legacy})


def legacy_division_votes(db):
    """{legacy division_id: [(person_id, vote)]} for aye and no votes."""
    division_votes = {}
    for pid, did, vote in db.execute("SELECT person_id, division_id, vote FROM votes WHERE vote IN ('aye', 'no')"):
        division_votes.setdefault(did, []).append((pid, vote))
    return division_votes


def duplicate_vote_counts(db):
    """{person_id: aye/no votes in excluded duplicate divisions}: how far the
    exclusion can lower that person's published totals."""
    division_votes = legacy_division_votes(db)
    counts = Counter()
    for did in federal_duplicates(db, division_votes):
        counts.update(pid for pid, _ in division_votes.get(did, []))
    return dict(counts)


def export_federal(db, out, names, newest, stats=None):
    members = {r[0]: r for r in db.execute(
        "SELECT person_id, full_name, COALESCE(party_canonical, party), chamber FROM members")}
    divisions = {}
    for did, name, date, rebellions, summary in db.execute(
            "SELECT division_id, name, date, rebellions, summary FROM divisions WHERE COALESCE(state, 'federal') = 'federal'"):
        parsed = parse_name(name)
        if not parsed or not date:
            continue
        title, stage, _, _ = parsed
        divisions[did] = {"name": title, "stage": stage, "date": date[:10], "jur": "federal",
                          "rebels": int(rebellions or 0), "polarity": polarity(parsed, summary)}
    # `dates` (federal divisions) gives a record its `years`; the totals count every legacy
    # division, whatever its state, so `counted` dates them for _meta.
    dates, counted = {}, {}
    for did, date, state in db.execute(
            "SELECT division_id, date, COALESCE(state, 'federal') FROM divisions WHERE date IS NOT NULL"):
        counted[did] = date[:10]
        if state == "federal":
            dates[did] = date[:10]
    votes = {}
    for pid, did, vote in db.execute("SELECT person_id, division_id, vote FROM votes WHERE vote IN ('aye', 'no')"):
        votes.setdefault(pid, []).append((did, vote))
    division_votes = legacy_division_votes(db)
    # A repeat of another division is one vote, not two: leave it out of totals and lists.
    duplicates = federal_duplicates(db, division_votes)
    if duplicates:
        for did in duplicates:
            divisions.pop(did, None)
            dates.pop(did, None)
            counted.pop(did, None)
        votes = {pid: [(d, v) for d, v in rows if d not in duplicates] for pid, rows in votes.items()}
    if stats is not None:
        stats["excluded_duplicate_divisions"] = len(duplicates)
    # XML-only divisions use the same schema 1 person records. Existing TVFY
    # divisions keep their legacy path, order and bytes; never count them twice.
    has_xml = db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='oa_division_provenance'").fetchone()
    if has_xml:
        legacy_keys = {f"federal-{house}-{did}" for did, house in db.execute(
            "SELECT division_id,house FROM divisions WHERE COALESCE(state,'federal')='federal'")}
        legacy_days = {(house, day, number) for house, day, number in db.execute(
            "SELECT house,date,number FROM divisions WHERE COALESCE(state,'federal')='federal'")}
        extra_days = {}
        for did, name, day, house, question, number in db.execute(
                "SELECT id,name,date,house,question,number FROM ext_divisions WHERE jurisdiction='federal' ORDER BY id"):
            if did in legacy_keys or (house, day, number) in legacy_days:
                continue
            dates[did] = counted[did] = day[:10]
            extra_days[did] = house
            parsed = parse_name(name)
            if parsed:
                title, stage, _, _ = parsed
                divisions[did] = {"name": title, "stage": stage, "date": day[:10], "jur": "federal",
                                  "rebels": 0, "polarity": xml_polarity(parsed, question)}
        for did, scoped, name, vote, party in db.execute(
                "SELECT division_id,person_id,person_name,vote,party FROM ext_votes "
                "WHERE jurisdiction='federal' AND vote IN ('aye','no') ORDER BY id"):
            if did not in extra_days or not scoped:
                continue
            pid = scoped.removeprefix('tvfy_')
            if not pid.isdigit():
                continue
            votes.setdefault(pid, []).append((did, vote))
            if pid not in members and name:
                members[pid] = (pid, name, party, extra_days[did])
    for pid, rows in votes.items():
        member = members.get(pid)
        name = (member and member[1]) or None
        if not name:
            continue
        entry = {
            "name": name,
            "party": (member and member[2]) or None,
            "jurisdiction": "federal",
            "house": (member and member[3]) or None,
            "ayes": sum(1 for _, v in rows if v == "aye"),
            "noes": sum(1 for _, v in rows if v == "no"),
        }
        entry["divisions_total"] = entry["ayes"] + entry["noes"]
        dated = [dates[d] for d, _ in rows if d in dates]
        if dated:
            entry["years"] = [int(min(dated)[:4]), int(max(dated)[:4])]
        entry.update(pick_sides(rows, divisions))
        out[pid] = entry
        counted_dates = [counted[d] for d, _ in rows if d in counted]
        if counted_dates:
            newest[pid] = max(counted_dates)
        names.setdefault(name.lower(), []).append(pid)
    return len(divisions)


def corrected_questions(db, entries=None):
    """{division id: question} where a reviewed correction replaced the question.

    Only the question corrections matter to the vote file (state_polarity reads
    the question). They are applied to the question export_division_pages.py
    publishes (falling back to the name), and a `from` mismatch stops this
    export as it stops that one. An entry whose division is not in this DB is
    left to export_division_pages.py, which fails loudly on it every night."""
    entries = [e for e in (load_corrections("divisions") if entries is None else entries)
               if e["field"] == "question"]
    if not entries:
        return {}
    wanted = {e["id"] for e in entries}
    facts = {did: {"question": question or name}
             for did, name, question in db.execute("SELECT id, name, question FROM ext_divisions")
             if did in wanted}
    applied = apply_corrections("divisions", facts, entries=[e for e in entries if e["id"] in facts])
    return {e["id"]: facts[e["id"]]["question"] for e in applied}


def export_state(db, out, names, newest, corrected=None):
    corrected = corrected or {}
    divisions = {}
    for did, name, question, bill_ref, date, extra in db.execute(
            "SELECT id, name, question, bill_ref, date, extra FROM ext_divisions WHERE jurisdiction != 'federal'"):
        divided_on = (json.loads(extra or "{}").get("divided_on") or "") if extra else ""
        question = corrected.get(did, question)
        pol, stage = state_polarity(question, bill_ref, divided_on)
        divisions[did] = {"name": bill_ref or name, "stage": stage or "Bill", "date": date[:10],
                          "jur": did.split("-", 1)[0], "polarity": pol}
    people = {}
    vote_rows = list(db.execute(
            "SELECT jurisdiction, house, person_key, person_name, division_id, vote, date, party FROM ext_votes "
            "WHERE jurisdiction != 'federal' AND person_key IS NOT NULL AND vote IN ('aye', 'no')"))
    vote_rows.extend((r["jurisdiction"], r["house"], m["name"].casefold(), m["name"], r["key"], m["vote"],
                      r["date"], None) for r, m in vote_member_evidence.database_recoveries(db))
    vic_names = vote_member_evidence.vic_name_corrections(db)
    for jur, house, pkey, pname, did, vote, date, party in vote_rows:
        if jur == "vic" and (did, pname) in vic_names:
            pname = vic_names[did, pname]
            pkey = pname.casefold()
        p = people.setdefault((jur, pkey), {"names": Counter(), "houses": Counter(), "parties": Counter(),
                                            "rows": [], "dates": []})
        if pname:
            p["names"][pname] += 1
        p["houses"][house] += 1
        if party:
            p["parties"][party] += 1
        p["rows"].append((did, vote))
        p["dates"].append(date[:10])
    for (jur, pkey), p in people.items():
        name = p["names"].most_common(1)[0][0] if p["names"] else None
        slug = slugify(pkey)
        if not name or not slug:
            continue
        key = f"{jur}:{slug}"
        rows = p["rows"]
        entry = {
            "name": name,
            "party": p["parties"].most_common(1)[0][0] if p["parties"] else None,
            "jurisdiction": jur,
            "house": p["houses"].most_common(1)[0][0],
            "ayes": sum(1 for _, v in rows if v == "aye"),
            "noes": sum(1 for _, v in rows if v == "no"),
        }
        entry["divisions_total"] = entry["ayes"] + entry["noes"]
        entry["years"] = [int(min(p["dates"])[:4]), int(max(p["dates"])[:4])]
        entry.update(pick_sides(rows, divisions))
        out[key] = entry  # two person keys can share a slug: the later one replaces the earlier
        newest[key] = max(p["dates"])
        names.setdefault(name.lower(), []).append(key)
    return len(divisions), sum(1 for d in divisions.values() if d["polarity"])


def main():
    db = sqlite3.connect(DB, uri=True)
    out, names, newest, stats = {}, {}, {}, {}
    n_fed = export_federal(db, out, names, newest, stats)
    n_state, n_state_bill = export_state(db, out, names, newest, corrected_questions(db))
    latest = {}
    for key, date in newest.items():  # one date per published key, so a replaced record leaves none
        note_latest(latest, out[key]["jurisdiction"], date)
    out["_names"] = names
    out["_meta"] = {
        "content_changed_at": None,
        "latest_division_date": max(latest.values(), default=None),
        "latest_division_date_by_jurisdiction": dict(sorted(latest.items())),
        "schema": SCHEMA,
    }
    carried = carried_stamp(out, PREVIOUS)
    out["_meta"]["content_changed_at"] = carried or datetime.now(timezone.utc).strftime(STAMP_FORMAT)

    sys.stdout.write(dump(out))
    people = [e for k, e in out.items() if not k.startswith("_")]
    with_lists = sum(1 for e in people if e["for"] or e["against"])
    by_jur = Counter(e["jurisdiction"] for e in people)
    print(f"people {len(people)} ({dict(by_jur)}), with listed bills {with_lists}, "
          f"federal divisions parsed {n_fed} (TVFY-marked duplicates excluded {stats.get('excluded_duplicate_divisions', 0)}), "
          f"state divisions {n_state} (bill questions {n_state_bill}), "
          f"names indexed {len(names)}, latest division {out['_meta']['latest_division_date']}, "
          f"content {'unchanged since' if carried else 'changed at'} {out['_meta']['content_changed_at']}", file=sys.stderr)


if __name__ == "__main__":
    main()
