#!/usr/bin/env python3
"""Fold a surname-only roster print into the one full-name parliamentarian it certainly is.

Hansard prints many members by surname alone ("Senator SHOEBRIDGE"), so the speech export carries a
row "Shoebridge" (4,769 speeches, no portrait) beside "David Shoebridge" (1,649, sitting senator), and
the stub outranked the person on /subject/person. A print folds into a full-name row only when every
test holds; otherwise it keeps its own row. Two people are never merged (fail closed):

  - the print is one word, carries a party, and is not a reviewed witness split (speech_scope), a
    row holding committee-witness testimony (witness_rows: the surname may be a private witness's) or
    a row with a recorded seat of its own (its published roster-profile record would be orphaned);
  - exactly one full-name person in the roster has that surname with an overlapping jurisdiction and
    overlapping years (twin spellings, O'Connor/O’Connor, count as one person: the slug holder wins);
  - that person has the print's party (party, party_now or a recorded party);
  - every jurisdiction and every own-house chamber of the print is the person's, a committee print
    belongs to a federal member with a verified id, and the print's years sit inside the person's
    (one year either way);
  - the print's own id and members-register name, where it has them, are the person's;
  - no other member of that surname served in that jurisdiction in those years, by the members
    register (the SQL dump, dated) and the electorate release's people (dated terms where it has them).

The merge sums the speeches, joins states, chambers and years, and keeps the person's name, slug, id,
seats, portrait and status; a person printed by initials also takes the print's members-register name. The print is kept in `prints`, so the person's page and
searches also read the speeches the knowledge box still holds under the bare surname, and the old
/subject/person/<surname> address forwards to the person.

Last, rows that carry one verified person id under several printed names fold into one person (fold_ids,
docs/ROSTER-FOLDS.md "One verified id, one person"): "Mark Butler" and "Mark Christopher Butler" are one
member, so one row, one address. The row printed under the electorate release's primary name for the id keeps
its name and slug ("Bob Baldwin", not the formal "Robert Baldwin" with more speeches); where no row carries that
name, the row with the most speeches (a tie goes to the sitting member). A surname print never holds it. The other
names become `prints`, so their speeches, old addresses and records reach the one page.

  python3 scripts/roster_fold.py --directory portal/public/parliamentarians.json [--members members.json]

scripts/vm/export_people.sh runs it on the enriched export, so the nightly keeps the folds; run by hand
it rewrites the committed roster in place and prints what folded and what was left, with the reason.
"""
import argparse
import json
import sys
import unicodedata
from itertools import combinations
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.roster_identity import COMMITTEES, FEDERAL, agrees, parts, same_person, usable_alias  # noqa: E402

PUBLIC = ROOT / "portal" / "public"
SPLIT_FIELDS = ("speech_scope", "separated_witnesses", "transcript")
# Wragge's historic Hansard ends before the corpus starts (1993): a member known only by a wragge id
# sat before then. Anyone who also served later has a dated or numeric record of their own.
WRAGGE_LAST_YEAR = 1992


def name_key(name):
    """personNameKey's fold: accents, apostrophes, dots and case do not separate two spellings."""
    s = "".join(c for c in unicodedata.normalize("NFKD", str(name or "")) if not unicodedata.combining(c))
    return " ".join(s.replace("’", "'").replace("‘", "'").replace(".", " ").casefold().split())


def surname(name):
    tokens = parts(name)
    return tokens[-1].replace("'", "") if tokens else ""


def is_print(row):
    return " " not in str(row.get("name") or "").strip()


def _year(value):
    try:
        return int(str(value)[:4])
    except (TypeError, ValueError):
        return None


def overlaps(a_first, a_last, b_first, b_last):
    """Year spans overlap; an unknown bound is open (fail closed: it may overlap)."""
    return (b_last is None or a_first is None or a_first <= b_last) and (b_first is None or a_last is None or b_first <= a_last)


def same_name(a, b):
    return bool(a and b) and (name_key(a) == name_key(b) or agrees(a, b) or agrees(b, a))


def registry_from_members(rows):
    """The members table as scripts/vm/export_people.sh dumps it (full_name, state, chamber, dates)."""
    out = []
    for m in rows:
        chamber = m.get("chamber") or ""
        place = "federal" if chamber in FEDERAL | COMMITTEES else str(m.get("state") or "").lower()
        out.append({"names": [m.get("full_name") or ""], "jurisdiction": place,
                    "first": _year(m.get("entered_house")), "last": _year(m.get("left_house")), "open": not m.get("left_house")})
    return out


def registry_from_reference(reference):
    """The electorate release's people: every member it knows, with dated terms where it has them."""
    terms = {}
    for t in reference.get("terms") or []:
        terms.setdefault(t["person_id"], []).append((_year(t.get("start")), _year(t.get("end"))))
    out = []
    for p in reference.get("people") or []:
        names = [p.get("name") or "", *(p.get("aliases") or [])]
        spans = terms.get(p.get("person_id"))
        legacy = str(p.get("legacy_person_id") or "")
        if not spans and legacy.startswith("wragge_"):
            spans = [(None, WRAGGE_LAST_YEAR)]
        for first, last in spans or [(None, None)]:
            out.append({"names": names, "jurisdiction": p.get("jurisdiction"), "first": first, "last": last,
                        "open": last is None, "pid": legacy, "primary": p.get("name") or ""})
    return out


def default_registry(public=PUBLIC):
    manifest = json.loads((public / "electorates/manifest.json").read_text())
    return registry_from_reference(json.loads((public / manifest["reference_url"].lstrip("/")).read_text()))


def _parties(row):
    return {name_key(p) for p in (row.get("party"), row.get("party_now"), *(row.get("parties") or []),
                                  *(row.get("recorded_parties") or [])) if p}


def _registry_conflict(stub, target, registry):
    """Another member of the surname in the print's jurisdictions and years: the print may be them."""
    sur = surname(stub["name"])
    for m in registry:
        if m.get("jurisdiction") not in stub.get("states", []):
            continue
        names = [n for n in m["names"] if len(parts(n)) >= 2 and parts(n)[0] not in {"by", "in", "an"}]
        if not names or not any(surname(n) == sur for n in names):
            continue
        if target.get("pid") and m.get("pid") == target["pid"]:
            continue
        if any(same_name(n, target["name"]) or same_name(n, target.get("full")) for n in names):
            continue
        if overlaps(stub.get("first"), stub.get("last"), m.get("first"), None if m.get("open") else m.get("last")):
            return names[0]
    return None


def decide(stub, people, registry):
    """(target row, None) when the print certainly is one person, else (None, why)."""
    if any(stub.get(k) for k in SPLIT_FIELDS):
        return None, "a reviewed witness-split record"
    if stub.get("witness_rows"):
        return None, f"holds {stub['witness_rows']} committee-witness rows under the surname"
    if not stub.get("party"):
        return None, "no party recorded on the print"
    sur = surname(stub["name"])
    same = [p for p in people if not is_print(p) and surname(p["name"]) == sur]
    if not same:
        return None, "no full-name row with this surname"
    near = [p for p in same if set(p.get("states") or []) & set(stub.get("states") or [])
            and overlaps(stub.get("first"), stub.get("last"), p.get("first"), p.get("last"))]
    if not near:
        return None, "no full-name row in the same jurisdiction and years"
    persons = {}
    for p in near:
        persons.setdefault(name_key(p["name"]), []).append(p)
    if len(persons) > 1:
        return None, "several people: " + ", ".join(sorted(v[0]["name"] for v in persons.values()))
    # Twin spellings fold to one person: the spelling with more speeches holds the slug.
    target = max(next(iter(persons.values())), key=lambda p: (p.get("speeches") or 0))
    if any(target.get(k) for k in SPLIT_FIELDS):
        return None, f"{target['name']} is a reviewed witness-split record"
    stub_parties = {name_key(p) for p in (stub.get("party"), *(stub.get("parties") or [])) if p}
    if not stub_parties <= _parties(target):
        return None, f"party differs from {target['name']} ({stub['party']} vs {target.get('party_now') or target.get('party') or 'none recorded'})"
    if not set(stub.get("states") or []) <= set(target.get("states") or []):
        return None, f"jurisdictions outside {target['name']}'s"
    own = set(stub.get("chambers") or []) - COMMITTEES
    if not own <= set(target.get("chambers") or []):
        return None, f"chambers outside {target['name']}'s"
    # A committee print needs a federal member with a verified id: the apps admit a full-name row with a
    # senate_committee chamber only when it has a pid (the identity guard), and so does this fold.
    if set(stub.get("chambers") or []) & COMMITTEES and not (set(target.get("chambers") or []) & FEDERAL and target.get("pid")):
        return None, f"committee speeches, but {target['name']} has no verified federal seat"
    if None in (stub.get("first"), stub.get("last"), target.get("first"), target.get("last")) or not (
            target["first"] - 1 <= stub["first"] and stub["last"] <= target["last"] + 1):
        return None, f"years outside {target['name']}'s"
    if stub.get("pid") and stub["pid"] != target.get("pid"):
        return None, f"person id differs from {target['name']}'s"
    if stub.get("full") and not (same_name(stub["full"], target["name"]) or same_name(stub["full"], target.get("full"))):
        return None, f"members-register name {stub['full']} is not {target['name']}"
    other = _registry_conflict(stub, target, registry)
    if other:
        return None, f"the members register also holds {other} in those years"
    if stub.get("representation") or stub.get("affiliations"):
        # Its seat is a published roster-profile record of its own; folding it would orphan that record.
        return None, f"would fold into {target['name']}, but has its own recorded seat (a roster-profile record)"
    return target, None


def _join(a, b):
    return list(a or []) + [x for x in (b or []) if x not in (a or [])]


def merge(target, stub):
    """The person's row, now holding the print's speeches. Identity fields stay the person's."""
    target["speeches"] = (target.get("speeches") or 0) + (stub.get("speeches") or 0)
    target["states"] = _join(target.get("states"), stub.get("states"))
    target["chambers"] = _join(target.get("chambers"), stub.get("chambers"))
    target["first"] = min(target["first"], stub["first"])
    target["last"] = max(target["last"], stub["last"])
    if stub.get("full") and not target.get("full") and stub["full"] != target["name"]:
        # The print's members-register name ("Vincent Tarzia" for "V.A. Tarzia"; decide() checked they agree).
        target["full"] = stub["full"]
    target["prints"] = sorted({*target.get("prints", []), *stub.get("prints", []), stub["name"]})
    return target


def _seats(row):
    return {(r.get("jurisdiction"), r.get("chamber"), r.get("electorate")) for r in row.get("representation") or []}


def twin_target(stub, people):
    """The row a state-parliament spelling twin ("Hugh Mcdermott" beside "Hugh McDermott") certainly is, else None.

    The speech export keys rows by the printed string, so a print that differs only in case or apostrophe
    becomes a second person (members-electorates-011: six NSW and Victorian twins, 8 to 16 speeches each). It
    folds into the spelling with more speeches only when nothing separates them: the same folded name, the
    same parliaments (state only; the federal twins carry ids and are a separate review), the twin's own
    chambers and years inside the other's, no seat, id, party or register name of its own that differs, and
    neither is a reviewed split or holds committee-witness rows."""
    if any(stub.get(k) for k in SPLIT_FIELDS) or stub.get("witness_rows"):
        return None
    states = set(stub.get("states") or [])
    if not states or "federal" in states:
        return None
    twins = [p for p in people if p is not stub and p["name"] != stub["name"] and name_key(p["name"]) == name_key(stub["name"])]
    if len(twins) != 1:
        return None
    target = twins[0]
    if (target.get("speeches") or 0) <= (stub.get("speeches") or 0) or any(target.get(k) for k in SPLIT_FIELDS) or target.get("witness_rows"):
        return None
    own = set(stub.get("chambers") or []) - COMMITTEES
    if set(target.get("states") or []) != states or not own or not own <= set(target.get("chambers") or []):
        return None
    if None in (stub.get("first"), stub.get("last"), target.get("first"), target.get("last")) or not (
            target["first"] - 1 <= stub["first"] and stub["last"] <= target["last"] + 1):
        return None
    if not _seats(stub) <= _seats(target) or stub.get("affiliations"):
        return None
    for field in ("pid", "party"):
        if stub.get(field) and target.get(field) and name_key(stub[field]) != name_key(target[field]):
            return None
    if stub.get("full") and target.get("full") and not same_name(stub["full"], target["full"]):
        return None
    return target


def fold_twins(people):
    """(people with the certain spelling twins folded, [(twin, person)]). Rows are not copied."""
    decisions = [(stub, twin_target(stub, people)) for stub in people]
    folded, gone = [], set()
    for stub, target in decisions:
        if target is None or id(target) in gone:
            continue
        merge(target, stub)
        gone.add(id(stub))
        folded.append((stub["name"], target["name"]))
    return [p for p in people if id(p) not in gone], folded


# --- One verified person id, several printed names (portal audit F2, 13 November 2026) ----------------------
#
# The export keys rows by the printed name, so one member printed two ways ("Mark Butler" and, in the 2021-22
# reprints, "Mark Christopher Butler"; "Bob Baldwin" and "Robert Baldwin"; "Brendan O'Connor" with a straight and a
# curly apostrophe) became two rows with the same verified `pid` (scripts/roster_identity.py) and two profile
# addresses. The id is the evidence, checked again here against the record itself: every name must agree with the
# person's (or be listed by hand in scripts/person_identity.json), the rows must share a parliament, every row's years
# must touch the id's dated service where the electorate release has it, and no two rows may hold different seats
# in one house in the same years (two people). Anything a fold cannot merge exactly (a witness split, committee-witness
# rows, pending counts, dated or source-only identity) leaves the group for review.

ID_HOLD_FIELDS = SPLIT_FIELDS + ("witness_rows", "speech_count_basis", "affiliations", "identity_basis",
                                 "identity_evidence", "recorded_parties", "roster_only")


def sub_print(row, group):
    """A print that is only the tail of another name in the group: a surname ("Payman") or a shorter print
    ("Nampijinpa Price" beside "Jacinta Nampijinpa Price"). It never holds the person's name or address."""
    mine = parts(row["name"])
    return len(mine) < 2 or any(o is not row and len(parts(o["name"])) > len(mine)
                                and parts(o["name"])[-len(mine):] == mine for o in group)


def release_names(pid, registry=()):
    """The name keys the electorate release prints one verified id under as its primary name (registry_from_reference)."""
    return {name_key(m["primary"]) for m in registry if pid and m.get("pid") == pid and m.get("primary")}


def id_holder(group, registry=()):
    """The row that keeps the person's name and slug, and takes the other rows' data. The row printed under the
    electorate release's primary name for the id, where the release has one name for it and a row carries it: the
    public "Bob Baldwin", not the formal "Robert Baldwin" with more speeches. Otherwise, and among spelling twins of
    that name, the most speeches, then the sitting member's row. Never a surname print. None when every row is one."""
    names = [p for p in group if not sub_print(p, group)]
    if not names:
        return None
    primary = release_names(str(names[0].get("pid") or ""), registry)
    public = [p for p in names if name_key(p["name"]) in primary] if len(primary) == 1 else []
    return sorted(public or names, key=lambda p: (-(p.get("speeches") or 0), not p.get("current"), p["name"]))[0]


def _houses(row):
    seats = {}
    for r in row.get("representation") or []:
        seats.setdefault((r.get("jurisdiction"), r.get("chamber")), set()).add(r.get("electorate"))
    return seats


def id_problem(group, holder, registry=(), same=None):
    """None when every row of `group` (one verified pid) is `holder`'s person and can merge exactly, else why not."""
    pid = str(holder.get("pid") or "")
    if not pid:
        return "no verified id"
    for p in group:
        if str(p.get("pid") or "") != pid:
            return f"{p['name']} carries another id"
        held = [k for k in ID_HOLD_FIELDS if p.get(k)]
        if held:
            return f"{p['name']} carries {', '.join(held)} (a reviewed record of its own)"
        if not isinstance(p.get("speeches"), int) or isinstance(p.get("speeches"), bool):
            return f"{p['name']} has no speech count"
    same = same_person() if same is None else same
    names = [holder["name"], holder.get("full"), *(holder.get("aliases") or [])]
    names += [n for m in registry if m.get("pid") == pid for n in m["names"]]
    for p in group:
        if p is holder:
            continue
        agreeing = any(same_name(n, m) for n in (p["name"], p.get("full")) if n for m in names if m)
        if not agreeing and same.get(p["name"].strip().lower()) != pid:
            return f"{p['name']} is not a name of {holder['name']} (no agreeing name, not in scripts/person_identity.json)"
        if not set(p.get("states") or []) & set(holder.get("states") or []):
            return f"{p['name']} shares no parliament with {holder['name']}"
    # The electorate release dates House seats only, so only a row printed in the House alone is held to them.
    terms = [m for m in registry if m.get("pid") == pid and m.get("first") is not None]
    for p in group if terms else ():
        if {"senate", "senate_committee"} & set(p.get("chambers") or []) or not set(p.get("states") or []) <= {"federal"}:
            continue
        if not any(overlaps(p.get("first"), p.get("last"), t["first"] - 1,
                            None if t.get("open") or t.get("last") is None else t["last"] + 1) for t in terms):
            return f"{p['name']} ({p.get('first')}-{p.get('last')}) falls outside the dated service of id {pid}"
    for a, b in combinations(group, 2):
        if not overlaps(a.get("first"), a.get("last"), b.get("first"), b.get("last")):
            continue
        sa, sb = _houses(a), _houses(b)
        for house in sa.keys() & sb.keys():
            if not sa[house] & sb[house]:
                return f"{a['name']} and {b['name']} hold different seats in one house in the same years"
    return None


def merge_ids(target, variants):
    """The person's row holding every other row of their id. Field by field (a field of the result reads only that
    field of the rows), so a merge of the reviewed baseline and of today's rows differ only where the rows do:
    speeches sum, houses and years join, seats join, the other names become prints and, where they are full names,
    aliases (ahead of the reviewed source aliases); party labels the other rows spoke under join `parties`; a print's
    members-register name fills an empty `full`, as in merge(); the person's name, id, party and status stay theirs."""
    for v in variants:
        target["speeches"] = (target.get("speeches") or 0) + (v.get("speeches") or 0)
        target["states"] = _join(target.get("states"), v.get("states"))
        target["chambers"] = _join(target.get("chambers"), v.get("chambers"))
        for key, pick in (("first", min), ("last", max)):
            values = [x for x in (target.get(key), v.get(key)) if x is not None]
            if values:
                target[key] = pick(values)
    group = [target, *variants]
    own = name_key(target["name"])
    full = next((v["full"] for v in variants if v.get("full") and name_key(v["full"]) != own), None)
    if full and not target.get("full"):
        # A print's members-register name ("Dave Tollner" on "Tollner"), as merge() takes it.
        target["full"] = full
    spoken = [v["name"] for v in variants if usable_alias(v["name"]) and not sub_print(v, group)]
    aliases = [n for n in dict.fromkeys([*spoken, *(target.get("aliases") or []),
                                         *(a for v in variants for a in v.get("aliases") or [])]) if name_key(n) != own]
    if aliases or "aliases" in target:
        target["aliases"] = aliases
    labels, seen = [], set()
    for p in (target.get("party"), *(target.get("parties") or []),
              *(x for v in variants for x in (v.get("party"), *(v.get("parties") or [])))):
        if p and name_key(p) not in seen:
            seen.add(name_key(p))
            labels.append(p)
    if labels and not target.get("party"):
        target["party"] = labels[0]
    if len(labels) > 1:
        target["parties"] = labels
    sitting = next((v for v in variants if v.get("current")), None)
    if sitting and not target.get("current"):
        target["current"] = True
        if sitting.get("party_now") and not target.get("party_now"):
            target["party_now"] = sitting["party_now"]
    seats = list(target.get("representation") or [])
    have = {(r.get("jurisdiction"), r.get("chamber"), r.get("electorate")) for r in seats}
    for v in variants:
        for r in v.get("representation") or []:
            key = (r.get("jurisdiction"), r.get("chamber"), r.get("electorate"))
            if key not in have:
                have.add(key)
                seats.append(r)
    if seats or "representation" in target:
        target["representation"] = seats
    target["prints"] = sorted({*target.get("prints", []), *(n for v in variants for n in (v["name"], *v.get("prints", [])))})
    return target


def id_groups(people):
    """{pid: [rows]} for every verified id the roster prints under more than one name."""
    groups = {}
    for p in people:
        if p.get("pid"):
            groups.setdefault(str(p["pid"]), []).append(p)
    return {pid: rows for pid, rows in groups.items() if len(rows) > 1}


def fold_ids(people, registry=(), same=None):
    """(people with each verified id's rows folded into one, [(print, person)], [(names, why)]). Rows are not copied.
    The other rows merge in name order, so the result does not depend on the roster's order."""
    registry = list(registry)
    folded, skipped, gone = [], [], set()
    for pid, group in id_groups(people).items():
        holder = id_holder(group, registry)
        why = "every row is a surname print" if holder is None else id_problem(group, holder, registry, same)
        if why:
            skipped.append((" / ".join(sorted(p["name"] for p in group)), why))
            continue
        variants = sorted((p for p in group if p is not holder), key=lambda p: p["name"])
        merge_ids(holder, variants)
        gone.update(id(v) for v in variants)
        folded += [(v["name"], holder["name"]) for v in variants]
    return [p for p in people if id(p) not in gone], folded, skipped


def fold(people, registry=(), same=None):
    """(people with the certain prints folded, [(print, person)], [(print, why)]). Rows are not copied.

    Spelling twins fold first (fold_twins), so a surname print is judged against one row per person; rows that
    share a verified id fold last (fold_ids), so the surname rule reads the rows as exported."""
    registry = list(registry)
    people, twins = fold_twins(people)
    folded, skipped, gone = list(twins), [], set()
    # Every print is judged against the roster as exported, before any merge widens a person's row.
    decisions = [(stub, *decide(stub, people, registry)) for stub in people if is_print(stub)]
    for stub, target, why in decisions:
        if target is None:
            skipped.append((stub["name"], why))
            continue
        merge(target, stub)
        gone.add(id(stub))
        folded.append((stub["name"], target["name"]))
    out = [p for p in people if id(p) not in gone]
    out, by_id, id_skipped = fold_ids(out, registry, same)
    folded += by_id
    skipped += id_skipped
    out.sort(key=lambda r: (-(r.get("speeches") or 0), r["name"]))
    return out, folded, skipped


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--directory", type=Path, default=PUBLIC / "parliamentarians.json")
    ap.add_argument("--members", type=Path, help="the members table dump (export_people.sh); adds dated terms")
    ap.add_argument("--report", type=Path, help="write the folded and skipped prints as JSON")
    ap.add_argument("--ids-only", action="store_true",
                    help="fold only the rows that share a verified id (fold_ids): how a review applies them to the "
                         "committed roster, which the other folds were already judged on")
    ap.add_argument("--twins-only", action="store_true",
                    help="fold only state case/apostrophe twins, preserving all other reviewed rows")
    ap.add_argument("--rebase-accept", type=Path, metavar="ACCEPT",
                    help="with --ids-only or --twins-only: move the reviewed accept-list groups onto their person "
                         "(scripts/roster_accept.py rebase_folds), rewriting ACCEPT in place")
    a = ap.parse_args(argv)
    doc = json.loads(a.directory.read_text())
    registry = default_registry()
    if a.members:
        registry += registry_from_members(json.loads(a.members.read_text() or "[]"))
    before = doc["people"]
    if a.ids_only and a.twins_only:
        ap.error("--ids-only and --twins-only are mutually exclusive")
    if a.ids_only or a.twins_only:
        import copy
        if a.twins_only:
            doc["people"], folded = fold_twins(copy.deepcopy(before))
            skipped = []
        else:
            doc["people"], folded, skipped = fold_ids(copy.deepcopy(before), registry)
        # The shipped order is a stable sort by speeches (roster_accept.ordered): only moved rows move.
        doc["people"].sort(key=lambda r: -(r.get("speeches") or 0))
    elif a.rebase_accept:
        ap.error("--rebase-accept needs --ids-only or --twins-only")
    else:
        doc["people"], folded, skipped = fold(before, registry)
    if a.rebase_accept:
        from scripts import roster_accept
        text = a.rebase_accept.read_text(encoding="utf-8")
        folds = {}
        for stub, person in folded:
            folds.setdefault(person, []).append(stub)
        changes = roster_accept.rebase_folds(json.loads(text), before, doc["people"], folds, twins=a.twins_only)
        a.rebase_accept.write_text(roster_accept.edit_records(text, changes), encoding="utf-8")
    doc["meta"]["people"] = len(doc["people"])
    doc["meta"]["prints_folded"] = sum(len(p.get("prints") or []) for p in doc["people"])
    a.directory.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n")
    if a.report:
        a.report.write_text(json.dumps({"folded": folded, "skipped": skipped}, ensure_ascii=False, indent=1) + "\n")
    print(f"[fold] {len(folded)} prints folded into their person, {len(skipped)} left as they are", file=sys.stderr)


if __name__ == "__main__":
    main()
