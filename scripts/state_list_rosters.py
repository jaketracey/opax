#!/usr/bin/env python3
"""Dated seat rosters for state and territory houses, from their reviewed official member lists.

The electorate release held a dated roster for the federal houses and Victoria only, so no other
state member had a current seat or party in the people catalogue. scripts/roster_state_evidence.json
already holds each house's official list as a reviewed snapshot; its `current_lists` object names,
per house, the date of the snapshot that is the full membership on that day. This script turns each
named list into the rows the release already knows how to publish:

  - one roster observation per seat, dated the list's date, with each member's party;
  - the list as a source;
  - each member as a person: the one existing catalogue person of that state with the same name
    (several legacy ids for one name are one person, the full-name id preferred), else a new
    person minted from the house and name. A name two different seats hold stops the build.

List a house only when its Hansard profiles carry full names (NSW today). Readers show a release
member who has no roster profile under their name as a second, seat-only person
(portal/public/roster-party.js referenceOnlyPeople), and most Queensland, South Australian and ACT
members speak under a surname or initials print: their lists wait until those prints are reviewed
against them (on 4 Dec 2026: 104 members already identified by a print, 42 with an unresolved
surname print in their house, 24 with no profile at all).

Offline. A list that names a seat the release does not hold, overfills a seat, or is not the
snapshot `current_lists` cites, raises and nothing is published. Rosters are observations of one
day: an older roster stays in the bundle and the newest per seat decides who is shown.

  python3 scripts/state_list_rosters.py --check                 # what a publish would add
  python3 scripts/state_list_rosters.py --publish --as-of 2026-12-04
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from parli.electorates import TABLES, canonical_json, stable_id  # noqa: E402

EVIDENCE = ROOT / "scripts/roster_state_evidence.json"
OUT = ROOT / "portal/public/electorates"
# The release's coverage note names the statewide Councils it holds no verified roster for.
COUNCIL_NOTE = re.compile(r"(?:[A-Z]+(?:, [A-Z]+)* and )?[A-Z]+ Council roster data is not yet verified\.|The [A-Z]+ Council roster is not yet verified\.")
COUNCILS = {"nsw_lc": "NSW", "sa_lc": "SA", "wa_lc": "WA"}


def council_note(verified: set) -> str:
    """'SA and WA Council roster data is not yet verified.' for the Councils with no published roster."""
    left = [name for chamber, name in COUNCILS.items() if chamber not in verified]
    if not left:
        return ""
    return f"{', '.join(left[:-1])} and {left[-1]} Council roster data is not yet verified." if len(left) > 1 else f"The {left[0]} Council roster is not yet verified."


def fold(value) -> str:
    return " ".join(str(value or "").replace("’", "'").casefold().split())


def slug(value) -> str:
    return re.sub(r"[^a-z0-9]+", "_", fold(value).replace("'", "")).strip("_")


def label(party: str) -> str:
    """The label the roster and party index use ('Libertarian' is 'Libertarian Party'), so app and web agree."""
    from parli.ingest.speech_hygiene import clean_party
    return clean_party(party) or party


def current_list(evidence: dict, chamber: str) -> dict:
    """The one snapshot `current_lists` cites for `chamber`: every member with a seat and a party."""
    as_of = evidence.get("current_lists", {}).get(chamber)
    hits = [s for s in evidence.get("snapshots", []) if s.get("chamber") == chamber and s.get("as_of") == as_of]
    if len(hits) != 1 or not str(hits[0].get("source_url", "")).startswith("https://"):
        raise ValueError(f"{chamber}: current_lists does not cite one sourced snapshot")
    members = hits[0].get("members") or []
    if not members or not all(isinstance(m.get(k), str) and m[k].strip() for m in members for k in ("name", "electorate", "party")):
        raise ValueError(f"{chamber}: a listed member has no name, seat or party")
    if len({fold(m["name"]) for m in members}) != len(members):
        raise ValueError(f"{chamber}: the list names a member twice")
    return hits[0]


def list_source(snapshot: dict) -> dict:
    sid = stable_id("source", f"official-list:{snapshot['chamber']}:{snapshot['as_of']}")
    row = {"source_id": sid, "url": snapshot["source_url"], "fetched_at": snapshot["as_of"], "licence": snapshot.get("licence") or "See source terms",
           "label": snapshot.get("source_label") or f"Official member list, {snapshot['chamber']}, {snapshot['as_of']}"}
    if snapshot.get("sha256"):
        row["sha256"] = snapshot["sha256"]
    else:  # a list reviewed by hand before checksums were kept: the checksum covers the reviewed members
        row["sha256"] = hashlib.sha256(canonical_json(snapshot["members"]).encode()).hexdigest()
        row["checksum_scope"] = "reviewed member list"
    return row


def held_before(bundle: dict, jurisdiction: str, as_of: str) -> set[str]:
    """The people a roster of this parliament dated before `as_of` names."""
    seats = {e["electorate_id"] for e in bundle["electorates"] if e["jurisdiction"] == jurisdiction}
    return {m["person_id"] for r in bundle.get("rosters", []) if r["electorate_id"] in seats and r["as_of"] < as_of for m in r["members"]}


def pick_person(member: dict, jurisdiction: str, people: list[dict], held: set[str] = frozenset()) -> dict | None:
    """The existing catalogue person a listed member is, or None. Legacy rows that share the member's name in
    the same state are one person under several ids (a surname stub that was later named): the id an earlier
    roster of this parliament names is preferred (`held`), so a member returned at an election stays one person,
    then the full-name id, then the lowest id, so the choice never moves between builds."""
    names = {fold(member["name"]), *map(fold, member.get("aliases", []))}
    hits = [p for p in people if p.get("jurisdiction") == jurisdiction
            and names & {fold(p["name"]), *map(fold, p.get("aliases", []))}]
    if not hits:
        return None
    full = f"{jurisdiction}_{slug(member['name'])}"
    return sorted(hits, key=lambda p: (p["person_id"] not in held, str(p.get("legacy_person_id") or "") != full, p["person_id"]))[0]


def add_list(bundle: dict, snapshot: dict) -> dict:
    """The bundle with the list's source, people and one roster per seat (idempotent)."""
    out = {**bundle, **{k: copy.deepcopy(bundle.get(k, [])) for k in ("sources", "people", "rosters")}}
    jurisdiction, chamber, as_of = snapshot["jurisdiction"], snapshot["chamber"], snapshot["as_of"]
    seats = {fold(e["name"]): e for e in bundle["electorates"]
             if e["jurisdiction"] == jurisdiction and e["chamber"] == chamber and e.get("status") == "current"}
    source = list_source(snapshot)
    out["sources"] = [s for s in out["sources"] if s["source_id"] != source["source_id"]] + [source]
    by_id = {p["person_id"]: p for p in out["people"]}
    held = held_before(bundle, jurisdiction, as_of)
    grouped: dict[str, list] = {}
    for member in snapshot["members"]:
        seat = seats.get(fold(member["electorate"]))
        if seat is None:
            raise ValueError(f"{chamber}: the release holds no current seat named {member['electorate']!r}")
        person = pick_person(member, jurisdiction, out["people"], held)
        if person is None:
            person = {"person_id": stable_id("person", f"official-list:{chamber}:{fold(member['name'])}"),
                      "name": member["name"], "aliases": [], "jurisdiction": jurisdiction, "sources": [],
                      "source_url": snapshot["source_url"]}
            if person["person_id"] in by_id:
                raise ValueError(f"{chamber}: {member['name']} is already another catalogue person")
            out["people"].append(person)
            by_id[person["person_id"]] = person
        for alias in [member["name"], *member.get("aliases", [])]:  # the list's own name for a person known by another
            if fold(alias) not in {fold(person["name"]), *map(fold, person["aliases"])}:
                person["aliases"].append(alias)
        if source["source_id"] not in person["sources"]:
            person["sources"].append(source["source_id"])
        grouped.setdefault(seat["electorate_id"], []).append({"person_id": person["person_id"], "party": label(member["party"])})
    capacity = {e["electorate_id"]: e.get("capacity", 1) for e in seats.values()}
    for eid, members in grouped.items():
        if len(members) > capacity[eid] or len({m["person_id"] for m in members}) != len(members):
            raise ValueError(f"{chamber}: the list overfills a seat or names one person twice in it")
        roster = {"roster_id": stable_id("roster", f"official-list:{as_of}:{eid}"), "electorate_id": eid, "as_of": as_of,
                  "capacity": capacity[eid], "complete": True, "members": members, "sources": [source["source_id"]]}
        out["rosters"] = [r for r in out["rosters"] if r["roster_id"] != roster["roster_id"]] + [roster]
    return out


def recount(bundle: dict, jurisdiction: str) -> dict:
    """The bundle's coverage row for one parliament, as the release counts it: every roster date, the seats that
    have a roster, and the members of each seat's newest one."""
    coverage = bundle.get("coverage") or {}
    row = (coverage.get("jurisdictions") or {}).get(jurisdiction)
    if row is None:
        return bundle
    home = {e["electorate_id"] for e in bundle["electorates"] if e["jurisdiction"] == jurisdiction}
    rosters = [r for r in bundle["rosters"] if r["electorate_id"] in home]
    newest = {}
    for r in sorted(rosters, key=lambda r: (r["as_of"], r.get("priority", 0))):
        newest[r["electorate_id"]] = r
    row = {**row, "roster_dates": sorted({r["as_of"] for r in rosters}), "roster_constituencies": len(newest),
           "roster_members": sum(len(r["members"]) for r in newest.values())}
    return {**bundle, "coverage": {**coverage, "jurisdictions": {**coverage["jurisdictions"], jurisdiction: row}}}


def add_lists(bundle: dict, evidence: dict) -> dict:
    """The bundle with every list `current_lists` names."""
    out = bundle
    for chamber in sorted(evidence.get("current_lists", {})):
        snapshot = current_list(evidence, chamber)
        out = recount(add_list(out, snapshot), snapshot["jurisdiction"])
    seated = {e["chamber"] for e in out["electorates"] if any(r["electorate_id"] == e["electorate_id"] and r.get("complete") for r in out["rosters"])}
    notes = (out.get("coverage") or {}).get("notes")
    if notes:
        fixed = [" ".join(COUNCIL_NOTE.sub(council_note(seated), n).split()) for n in notes]
        out = {**out, "coverage": {**out["coverage"], "notes": fixed}}
    return out


def rows(bundle: dict) -> str:
    """The bundle's content whatever its row order: a release is written sorted by key (export_bundle)."""
    return canonical_json({name: sorted(bundle.get(name, []), key=lambda r: r[key]) for name, (key, _) in TABLES.items()}
                          | {"coverage": bundle.get("coverage")})


def publish(out_dir: Path, evidence: dict, as_of: str) -> dict | None:
    """Publish a release that adds the lists to the published bundle; None when it already holds them. The
    reviewed dissolutions, roster corrections and vacancies are applied as every export applies them."""
    from scripts import export_electorates as export
    manifest = json.loads((out_dir / "manifest.json").read_text())
    bundle = json.loads((out_dir / "releases" / manifest["release_id"] / "reference.json").read_text())
    current = add_lists(bundle, evidence)
    if rows(current) == rows(bundle):
        return None
    # Read afresh, as a republish does: a new parliament's opening day (seated_on) and its list go out together.
    dissolutions = export.load_dissolutions(export.DISSOLUTIONS) if export.DISSOLUTIONS.is_file() else []
    if dissolutions:
        current = {**current, "dissolutions": dissolutions}
    export.report_corrections(*export.correct_rosters(current))
    vacancies = export.load_vacancies(export.VACANCIES) if export.VACANCIES.is_file() else []
    new = export.export_bundle(export.apply_vacancies(current, vacancies), out_dir, generated=as_of)
    if export.GOLD.is_file():
        text = export.GOLD.read_text()
        export.GOLD.write_text(text.replace(f'"release_id": "{manifest["release_id"]}"', f'"release_id": "{new["release_id"]}"'))
    return new


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true", help="report what each list adds; write nothing")
    ap.add_argument("--publish", action="store_true", help="publish an electorate release with the lists")
    ap.add_argument("--as-of", help="the release date (with --publish)")
    ap.add_argument("--out-dir", type=Path, default=OUT)
    ap.add_argument("--evidence", type=Path, default=EVIDENCE)
    a = ap.parse_args(argv)
    evidence = json.loads(a.evidence.read_text(encoding="utf-8"))
    if a.publish:
        if not a.as_of:
            ap.error("--publish needs --as-of")
        manifest = publish(a.out_dir, evidence, a.as_of)
        print(f"Published electorate release {manifest['release_id']}" if manifest else "Electorate release already holds every list")
        return 0
    if not a.check:
        ap.error("use --check or --publish")
    manifest = json.loads((a.out_dir / "manifest.json").read_text())
    bundle = json.loads((a.out_dir / "releases" / manifest["release_id"] / "reference.json").read_text())
    had = {p["person_id"] for p in bundle["people"]}
    for chamber in sorted(evidence.get("current_lists", {})):
        snapshot = current_list(evidence, chamber)
        after = add_list(bundle, snapshot)
        print(f"{chamber}: {len(snapshot['members'])} members as at {snapshot['as_of']}, "
              f"{len(after['rosters']) - len(bundle['rosters'])} new seat rosters, "
              f"{sum(p['person_id'] not in had for p in after['people'])} new people")
    return 0


if __name__ == "__main__":
    sys.exit(main())
