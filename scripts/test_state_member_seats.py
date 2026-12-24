"""State members' official lists and the dated seat rosters the electorate release publishes from them.

Fixtures use invented people. The last tests read the published roster and electorate release.
"""
import copy
import hashlib
import json
from pathlib import Path

import pytest

from parli.electorates import validate
from scripts import state_list_rosters as lists
from scripts import state_member_lists as members

ROOT = Path(__file__).resolve().parents[1]

LIST_TEXT = """
FIFTY-EIGHTH PARLIAMENT, FIRST SESSION
LIST NO. 7                                                                                                    3 December 2026

MEMBER (MP)                        ELECTORATE         PARTY       ELECTORATE OFFICE ADDRESS              TELEPHONE

Citizen, The Hon Jennifer          Example Bay        ALP         1 Example Street, Example Bay 2000     5550 0001
(Jenny) Kathleen, BA
Minister for Examples

Sample, Mr Paul Hugh               Northern           NATS        2 Sample Road, Sampleton 2001          5550 0002
                                   Sampleton

 Voter, Adjunct Professor Tamara    Riverbend          GNS         3 River Road, Riverbend 2002           5550 0003

                              FURTHER DETAILS RELATING TO THE OFFICES OF MINISTERS
Citizen, The Hon Jennifer (Jenny) Kathleen                                      GPO Box 1, Sydney 2001   5550 0009
"""
SHEET = [dict(given="Jenny", surname="Citizen", electorate="Example Bay"),
         dict(given="Hugh", surname="Sample", electorate="Northern Sampleton"),
         dict(given="Tamara", surname="Voter", electorate="Riverbend")]


def test_the_assembly_list_gives_seat_and_party_and_the_sheet_the_preferred_name():
    number, as_of, rows = members.nsw_la_members(LIST_TEXT, SHEET)
    assert (number, as_of) == ("7", "2026-12-03")
    assert rows == [
        {"name": "Jenny Citizen", "aliases": ["Jennifer Citizen"], "electorate": "Example Bay", "party": "Labor"},
        # Known by a middle name: the printed first name is not offered as an alias.
        {"name": "Hugh Sample", "aliases": [], "electorate": "Northern Sampleton", "party": "Nationals"},
        {"name": "Tamara Voter", "aliases": [], "electorate": "Riverbend", "party": "Greens"},
    ]


def test_a_seat_the_list_gives_to_another_surname_stops_the_parse():
    moved = [*SHEET[:2], dict(given="Jane", surname="Newcomer", electorate="Riverbend")]
    with pytest.raises(members.ListError, match="Riverbend"):
        members.nsw_la_members(LIST_TEXT, moved)
    with pytest.raises(members.ListError, match="names 3 members"):
        members.nsw_la_members(LIST_TEXT, SHEET[:2])


def test_the_sa_feed_names_members_by_preferred_name_with_the_legal_name_as_alias():
    feed = {"parliamentNumber": 56, "memberContacts": [
        {"firstName": "Jennifer", "preferredName": "Jenny", "otherName": "Kathleen", "lastName": "Citizen",
         "electorateName": "Example Bay", "politicalPartyName": "ALP"},
        {"firstName": "Sam", "preferredName": None, "otherName": None, "lastName": "Sample",
         "electorateName": "Sampleton", "politicalPartyName": "Pauline Hanson's One Nation"}]}
    assert members.sa_members(feed) == [
        {"name": "Jenny Citizen", "aliases": ["Jennifer Kathleen Citizen"], "electorate": "Example Bay", "party": "Labor"},
        {"name": "Sam Sample", "aliases": [], "electorate": "Sampleton", "party": "One Nation"}]
    feed["memberContacts"][0]["politicalPartyName"] = "A New Party"
    with pytest.raises(members.ListError, match="unreviewed party label"):
        members.sa_members(feed)


def vic_hit(name, house, seat, party):
    return {"id": name, "title": name, "memberships": [
        {"title": "House", "details": [house]}, {"title": "Member for", "details": [seat]}, {"title": "Party", "details": [party]}]}


def test_the_victorian_directory_gives_each_member_one_house_seat_and_party_across_its_pages():
    hits = [vic_hit("Jenny Citizen", "Legislative Assembly", "Example Bay", "Australian Labor Party"),
            vic_hit("Sam  Sample", "Legislative Council", "Example Region", "The Nationals")]
    page = lambda *rows: {"result": {"totalMatching": 2, "hits": list(rows)}}  # noqa: E731
    assert members.vic_members([page(hits[0]), page(hits[1])]) == {
        "vic_la": [{"name": "Jenny Citizen", "electorate": "Example Bay", "party": "Labor"}],
        "vic_lc": [{"name": "Sam Sample", "electorate": "Example Region", "party": "Nationals"}]}
    # A page that did not load, or the same page twice, is not a full list.
    for short in ([page(hits[0])], [page(hits[0]), page(hits[0])]):
        with pytest.raises(members.ListError, match="its pages hold"):
            members.vic_members(short)
    with pytest.raises(members.ListError, match="unreviewed party label"):
        members.vic_members([page(hits[0], vic_hit("Sam Sample", "Legislative Council", "Example Region", "A New Party"))])
    with pytest.raises(members.ListError, match="no single house and seat"):
        members.vic_members([page(hits[0], vic_hit("Sam Sample", "Both Houses", "Example Region", "The Nationals"))])


def test_a_snapshot_is_added_in_the_evidence_files_layout_and_only_once():
    text = ('{\n  "reviewed": "2026-10-06",\n  "snapshots": [\n    {"source_url": "https://example.org/a", "as_of": "2026-01-01", '
            '"chamber": "sa_lc", "members": [\n      {"name": "Jane Citizen"}\n    ]}\n  ]\n}\n')
    snapshot = {"source_url": "https://example.org/b", "as_of": "2026-12-04", "chamber": "sa_ha",
                "members": [{"name": "Sam Sample", "aliases": [], "electorate": "Sampleton", "party": "Labor"}]}
    out = members.upsert(text, snapshot)
    assert out.startswith(text[:-len("\n  ]\n}\n")]) and json.loads(out)["snapshots"][-1] == snapshot
    assert members.upsert(out, snapshot) == out
    with pytest.raises(members.ListError, match="already holds a different list"):
        members.upsert(out, {**snapshot, "members": []})


def bundle():
    return {"schema_version": 1, "coverage": {"notes": [], "jurisdictions": {"nsw": {
                "electorates": 2, "roster_constituencies": 0, "roster_members": 0, "roster_dates": []}}},
            "sources": [{"source_id": "source_legacy", "label": "OPAX existing parliamentary person identifiers",
                         "url": "https://opax.com.au/subject/person", "fetched_at": "2026-09-09", "sha256": "0" * 64}],
            "electorates": [
                {"electorate_id": "el_bay", "name": "Example Bay", "jurisdiction": "nsw", "chamber": "nsw_la",
                 "state_code": "nsw", "capacity": 1, "kind": "district", "status": "current", "slug": "nsw-example-bay", "sources": []},
                {"electorate_id": "el_town", "name": "Sampleton", "jurisdiction": "nsw", "chamber": "nsw_la",
                 "state_code": "nsw", "capacity": 1, "kind": "district", "status": "current", "slug": "nsw-sampleton", "sources": []}],
            "people": [
                # One member under two legacy ids: a surname stub that was later named, and the full-name id.
                {"person_id": "person_stub", "legacy_person_id": "nsw_citizen", "name": "Jenny Citizen", "aliases": [],
                 "jurisdiction": "nsw", "sources": ["source_legacy"]},
                {"person_id": "person_full", "legacy_person_id": "nsw_jenny_citizen", "name": "Jenny Citizen", "aliases": [],
                 "jurisdiction": "nsw", "sources": ["source_legacy"]},
                {"person_id": "person_other", "legacy_person_id": "vic_jenny_citizen", "name": "Jenny Citizen", "aliases": [],
                 "jurisdiction": "vic", "sources": ["source_legacy"]}],
            "rosters": [], "terms": [], "boundaries": [], "keys": [], "elections": [], "contests": [],
            "demographics": [], "relations": []}


def evidence(party="Labor"):
    return {"current_lists": {"nsw_la": "2026-12-03"}, "snapshots": [
        {"source_url": "https://www.parliament.nsw.gov.au/list.pdf", "source_label": "Legislative Assembly list No. 7",
         "sha256": "a" * 64, "as_of": "2026-12-03", "jurisdiction": "nsw", "chamber": "nsw_la", "members": [
             {"name": "Jenny Citizen", "aliases": ["Jennifer Citizen"], "electorate": "Example Bay", "party": party},
             {"name": "Sam Sample", "aliases": [], "electorate": "Sampleton", "party": "Nationals"}]}]}


def test_a_list_becomes_dated_seat_rosters_without_a_second_person_for_a_known_name():
    out = lists.add_lists(bundle(), evidence())
    validate(out)
    people = {p["person_id"]: p for p in out["people"]}
    rosters = {r["electorate_id"]: r for r in out["rosters"]}
    assert rosters["el_bay"]["members"] == [{"person_id": "person_full", "party": "Labor"}]
    assert rosters["el_bay"]["as_of"] == "2026-12-03" and rosters["el_bay"]["complete"] is True
    source = next(x for x in out["sources"] if x["source_id"] == rosters["el_bay"]["sources"][0])
    assert (source["url"], source["sha256"], source["licence"]) == ("https://www.parliament.nsw.gov.au/list.pdf", "a" * 64, "See source terms")
    noticed = lists.list_source({**evidence()["snapshots"][0], "licence": "© Example Parliament"})
    assert noticed["licence"] == "© Example Parliament"
    assert people["person_full"]["aliases"] == ["Jennifer Citizen"]
    listed_as = lists.add_lists(bundle(), {**evidence(), "snapshots": [{**evidence()["snapshots"][0], "members": [
        {"name": "Jen Citizen", "aliases": ["Jenny Citizen"], "electorate": "Example Bay", "party": "Labor"}]}]})
    assert next(p for p in listed_as["people"] if p["person_id"] == "person_full")["aliases"] == ["Jen Citizen"]
    assert len(people) == 4  # only Sam Sample is new; the Victorian namesake and the stub are untouched
    new = people[rosters["el_town"]["members"][0]["person_id"]]
    assert (new["name"], new["jurisdiction"], new["source_url"]) == ("Sam Sample", "nsw", "https://www.parliament.nsw.gov.au/list.pdf")
    assert "legacy_person_id" not in new and new["person_id"].startswith("person_")
    assert people["person_stub"] == bundle()["people"][0] and people["person_other"] == bundle()["people"][2]
    assert out["coverage"]["jurisdictions"]["nsw"] == {"electorates": 2, "roster_constituencies": 2, "roster_members": 2,
                                                       "roster_dates": ["2026-12-03"]}
    # A second run adds nothing, whatever order the rows come back in (publish() then writes no release).
    again = lists.add_lists({**out, "sources": out["sources"][::-1], "rosters": out["rosters"][::-1]}, evidence())
    assert lists.rows(again) == lists.rows(out) and lists.rows(out) != lists.rows(bundle())


def test_parties_take_the_labels_the_roster_and_party_index_use():
    listed = evidence("Libertarian")
    listed["snapshots"][0]["members"][1]["party"] = "Shooters, Fishers and Farmers"
    out = lists.add_lists(bundle(), listed)
    parties = sorted(m["party"] for r in out["rosters"] for m in r["members"])
    assert parties == ["Libertarian Party", "Shooters, Fishers and Farmers Party"]


def test_the_coverage_note_names_only_the_councils_with_no_published_roster():
    assert lists.council_note(set()) == "NSW, SA and WA Council roster data is not yet verified."
    assert lists.council_note({"nsw_lc"}) == "SA and WA Council roster data is not yet verified."
    assert lists.council_note({"nsw_lc", "sa_lc"}) == "The WA Council roster is not yet verified."
    assert lists.council_note({"nsw_lc", "sa_lc", "wa_lc"}) == ""
    held = bundle()
    held["coverage"]["notes"] = ["Senate and state Council results/history are not yet indexed. NSW, SA and WA Council roster data is not yet verified."]
    held["electorates"].append({"electorate_id": "el_lc", "name": "New South Wales", "jurisdiction": "nsw", "chamber": "nsw_lc",
                                "state_code": "nsw", "capacity": 42, "kind": "statewide", "status": "current", "slug": "nsw-lc", "sources": []})
    council = {"source_url": "https://www.parliament.nsw.gov.au/lc.pdf", "as_of": "2026-09-25", "jurisdiction": "nsw", "chamber": "nsw_lc",
               "members": [{"name": "Morgan Fixture", "aliases": [], "electorate": "New South Wales", "party": "Greens"}]}
    both = {"current_lists": {"nsw_la": "2026-12-03", "nsw_lc": "2026-09-25"}, "snapshots": [*evidence()["snapshots"], council]}
    want = ["Senate and state Council results/history are not yet indexed. SA and WA Council roster data is not yet verified."]
    once = lists.add_lists(held, both)
    assert once["coverage"]["notes"] == want and lists.add_lists(once, both)["coverage"]["notes"] == want
    assert lists.add_lists(held, evidence())["coverage"]["notes"] == held["coverage"]["notes"]  # the Assembly alone changes nothing


def test_a_list_that_names_an_unknown_seat_or_is_not_the_cited_snapshot_is_refused():
    wrong = evidence()
    wrong["snapshots"][0]["members"][1]["electorate"] = "Nowhere"
    with pytest.raises(ValueError, match="no current seat named 'Nowhere'"):
        lists.add_lists(bundle(), wrong)
    with pytest.raises(ValueError, match="does not cite one sourced snapshot"):
        lists.add_lists(bundle(), {**evidence(), "current_lists": {"nsw_la": "2026-01-01"}})
    crowded = evidence()
    crowded["snapshots"][0]["members"][1]["electorate"] = "Example Bay"
    with pytest.raises(ValueError, match="overfills a seat"):
        lists.add_lists(bundle(), crowded)


# --- the published data ---

def published():
    roster = json.loads((ROOT / "portal/public/parliamentarians.json").read_text())["people"]
    manifest = json.loads((ROOT / "portal/public/electorates/manifest.json").read_text())
    people = json.loads((ROOT / "portal/public" / manifest["people_url"].lstrip("/")).read_text())["people"]
    return roster, manifest, people


@pytest.mark.parametrize("name, party, seat, as_of", [
    ("Chris Minns", "Labor", "Kogarah", "2026-12-03"), ("Tina Ayyad", "Liberal", "Holsworthy", "2026-12-03"),
    ("Dave Layzell", "Nationals", "Upper Hunter", "2026-12-03"), ("Penny Sharpe", "Labor", "New South Wales", "2026-09-25"),
    ("Bev McArthur", "Liberal", "Western Victoria", "2026-12-24"), ("Melina Bath", "Nationals", "Eastern Victoria", "2026-12-24"),
    ("Georgie Crozier", "Liberal", "Southern Metropolitan", "2026-12-24"),
    # Moved seat or house at the 28 November 2026 election: one current seat, the new one.
    ("Nick McGowan", "Liberal", "Ringwood", "2026-12-24"), ("Ryan Batchelor", "Labor", "North-Eastern Metropolitan", "2026-12-24")])
def test_named_state_members_have_their_dated_party_and_seat_in_the_catalogue(name, party, seat, as_of):
    """The roster profile keeps no party of its own (docs/reports/2026-11-12-state-party-gaps.md); every reader
    takes the dated one from the release, by the person's exact name."""
    roster, _manifest, people = published()
    hits = [p for p in people if name in (p["name"], *p["aliases"]) and any(s["current"] for s in p["electorates"])]
    assert len(hits) == 1
    current = [s for s in hits[0]["electorates"] if s["current"]]
    assert [(s["party"], s["name"], s["as_of"]) for s in current] == [(party, seat, as_of)]
    # One roster profile is that person (the list's "Dave Layzell" is the profile "David Layzell", by alias).
    known = {hits[0]["name"], *hits[0]["aliases"]}
    profile = [p for p in roster if p["name"] in known]
    assert len(profile) == 1 and not profile[0].get("party_now")


def test_a_member_first_elected_in_november_2026_is_in_the_catalogue_and_a_defeated_one_holds_no_seat():
    _roster, _manifest, people = published()
    [adams] = [p for p in people if p["name"] == "Natalie Adams"]
    assert [(s["name"], s["chamber"], s["party"], s["as_of"]) for s in adams["electorates"] if s["current"]] == [
        ("North-Eastern Metropolitan", "vic_lc", "One Nation", "2026-12-24")]
    allan = [p for p in people if p["name"] == "Jacinta Allan"]
    assert allan and not any(s["current"] for p in allan for s in p["electorates"])


def test_the_catalogue_holds_the_listed_houses_and_no_canonical_id_is_a_roster_pid():
    roster, manifest, people = published()
    current = {}
    for p in people:
        for seat in p["electorates"]:
            if seat["current"]:
                current[seat["chamber"]] = current.get(seat["chamber"], 0) + 1
                assert seat["party"] and seat["as_of"]
    assert {c: current.get(c) for c in ("nsw_la", "nsw_lc", "vic_la", "vic_lc", "qld_la", "sa_ha", "sa_lc", "act_la")} == {
        "nsw_la": 93, "nsw_lc": 41, "vic_la": 88, "vic_lc": 40, "qld_la": None, "sa_ha": None, "sa_lc": None, "act_la": None}
    for jurisdiction in ("nsw", "vic"):
        row = manifest["coverage"]["jurisdictions"][jurisdiction]
        seated = sum(1 for p in people for s in p["electorates"] if s["current"] and s["jurisdiction"] == jurisdiction)
        assert row["roster_members"] == seated  # the app reads this to tell a full house from a partial one
    names = [p["name"] for p in people if p.get("jurisdiction") == "nsw"]
    assert len(names) == 134 and len(set(names)) == 134  # one catalogue person per member, whatever legacy ids exist
    assert not [p["name"] for p in roster if str(p.get("pid") or "").startswith("person_")]


def test_a_returned_member_keeps_the_id_their_earlier_roster_names():
    people = [{"person_id": "person_a", "legacy_person_id": "vic_david_southwick", "name": "David Southwick", "aliases": [], "jurisdiction": "vic"},
              {"person_id": "person_b", "legacy_person_id": "vic_southwick", "name": "David Southwick", "aliases": [], "jurisdiction": "vic"}]
    member = {"name": "David Southwick", "aliases": [], "electorate": "Caulfield", "party": "Liberal"}
    assert lists.pick_person(member, "vic", people)["person_id"] == "person_a"
    assert lists.pick_person(member, "vic", people, {"person_b"})["person_id"] == "person_b"
    old = {"electorates": [{"electorate_id": "s", "jurisdiction": "vic"}, {"electorate_id": "n", "jurisdiction": "nsw"}],
           "rosters": [{"electorate_id": "s", "as_of": "2026-09-09", "members": [{"person_id": "person_b"}]},
                       {"electorate_id": "s", "as_of": "2026-12-24", "members": [{"person_id": "person_a"}]},
                       {"electorate_id": "n", "as_of": "2026-09-09", "members": [{"person_id": "person_c"}]}]}
    assert lists.held_before(old, "vic", "2026-12-24") == {"person_b"}


def test_nobody_is_two_people_in_one_victorian_seat():
    _, _, people = published()
    seen: dict = {}
    for person in people:
        for seat in person["electorates"]:
            if seat["jurisdiction"] == "vic":
                seen.setdefault((person["name"].casefold().replace("’", "'"), seat["chamber"], seat["name"]), set()).add(person["person_id"])
    assert {key: ids for key, ids in seen.items() if len(ids) > 1} == {}


def test_every_listed_assembly_member_with_a_party_less_profile_is_found_by_their_recorded_seat():
    """Readers match a profile to the release through a seat it records (portal/public/roster-party.js
    rosterSeatParty). A member who changed seats at the 2023 redistribution needs the listed seat on the profile."""
    roster, manifest, people = published()
    index = json.loads((ROOT / "portal/public" / manifest["index_url"].lstrip("/")).read_text())["electorates"]
    seats = {(e["chamber"], lists.fold(e["name"])): e for e in index}
    unmatched = []
    for p in roster:
        if p.get("party") or p.get("party_now") or p["chambers"] != ["nsw_la"] or p["last"] < 2026 or " " not in p["name"]:
            continue
        holds = [m for r in p["representation"] for m in seats.get((r["chamber"], lists.fold(r["electorate"])), {}).get("representatives", [])
                 if lists.fold(p["name"]) in {lists.fold(m["person"]["name"]), *map(lists.fold, m["person"]["aliases"])}]
        listed = any(lists.fold(p["name"]) in {lists.fold(c["name"]), *map(lists.fold, c["aliases"])} and any(s["current"] for s in c["electorates"]) for c in people)
        if listed and len(holds) != 1:
            unmatched.append(p["name"])
    assert unmatched == []
    for name, seat in (("Tanya Davies", "Badgerys Creek"), ("Alister Henskens", "Wahroonga"), ("Mark Taylor", "Winston Hills")):
        first = next(p for p in roster if p["name"] == name)["representation"][0]
        assert (first["electorate"], first["as_of"]) == (seat, "2026-12-03") and first["source_url"].startswith("https://www.parliament.nsw.gov.au/")


def test_the_release_and_the_party_index_agree_on_labels_and_nsw_entries_end_at_the_2027_election():
    roster, manifest, people = published()
    index = json.loads((ROOT / "portal/public/graph/party-members.json").read_text())
    nsw = [(party, m) for party, members in index["seat_rosters"].items() for m in members if m["jurisdiction"] == "nsw"]
    assert len(nsw) > 125 and {m["next_election"] for _p, m in nsw} == {"2027-03-27"}
    seated = {s["party"] for p in people for s in p["electorates"] if s["current"] and s["jurisdiction"] == "nsw"}
    assert seated == {party for party, _m in nsw} | {"Labor"}
    assert {"Libertarian Party", "Shooters, Fishers and Farmers Party"} <= seated and not {"Libertarian", "Shooters, Fishers and Farmers"} & seated
    notes = " ".join(manifest["coverage"]["notes"])
    assert "SA and WA Council roster data is not yet verified." in notes and "NSW, SA" not in notes


def test_every_listed_nsw_member_is_a_roster_profile_so_no_seat_only_person_is_added():
    """A release member with no roster row by name is shown as a second, seat-only person
    (portal/public/roster-party.js referenceOnlyPeople). NSW Hansard profiles carry full names, so none is."""
    roster, _manifest, people = published()
    spoken = {lists.fold(n) for p in roster for n in [p["name"], *(p.get("prints") or [])]}
    missing = [p["name"] for p in people if p.get("jurisdiction") == "nsw" and any(s["current"] for s in p["electorates"])
               and not ({lists.fold(p["name"]), *map(lists.fold, p["aliases"])} & spoken)]
    assert missing == []
