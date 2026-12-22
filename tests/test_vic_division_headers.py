"""Victorian PDF running heads must not split a member's vote history."""
import json
from pathlib import Path
import re
import sqlite3
import sys

import pytest

from parli.ingest import votes_state as source

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import export_division_pages as pages
import export_recent_votes as recent
import export_votes as profiles
import vote_member_evidence as evidence


def test_header_within_name_and_between_sides():
    day = {"date": "2026-09-10", "house": "vic_la", "label": "Assembly", "pdf": "https://example.test/a.pdf"}
    text = """Assembly divided on motion:
Ayes (2): A Member, Meng
\f3948

Legislative Assembly
Thursday 10 September 2026
BILLS
Heang Tak
Noes (2): A Voter,
\fThursday 10 September 2026
Legislative Assembly – PROOF
75
BUSINESS OF THE HOUSE
Second Voter
Motion agreed to."""
    divisions, votes = source.vic_parse_text(text, day)
    assert [(v.person_raw, v.vote) for v in votes] == [
        ("A Member", "aye"), ("Meng Heang Tak", "aye"), ("A Voter", "no"), ("Second Voter", "no")]
    assert divisions[0].extra["members_listed"] == {"aye": 2, "no": 2}


def published(did):
    path = ROOT / "portal/public/divisions" / f"division-{did}.json"
    return json.loads(path.read_text(encoding="utf-8"))


@pytest.fixture
def rolls():
    entries = json.loads((ROOT / "scripts/evidence/vic-division-headers.json").read_text())["corrections"]
    db = sqlite3.connect(":memory:")
    db.executescript(source.EXT_DDL)
    for entry in entries:
        did, name, old = entry["division"], entry["name"], entry["old_name"]
        division = published(did)
        other = published(entry["other_roll"])
        assert other["key"] != did and other["house"] == division["house"]
        assert sum(m["name"] == name for m in other["members"]) == 1
        assert " ".join(re.sub(r"\d+|Legislative (Council|Assembly)", "", old).split()) == name
        db.execute("""INSERT INTO ext_divisions
            (id,jurisdiction,house,date,name,ayes_count,noes_count,source,source_url,ingested_at)
            VALUES (?, 'vic', ?, ?, ?, ?, ?, 'vic_hansard_pdf', ?, '')""",
                   (did, division["house"], division["date"], division["name"],
                    division["ayes"], division["noes"], division["source_url"]))
        # Replay the pre-repair name and prove the entire roll matches its original hash.
        for member in division["members"]:
            raw = old if member["name"] == name else member["name"]
            db.execute("""INSERT INTO ext_votes
                (division_id,jurisdiction,house,date,source,person_name,person_key,person_id,vote)
                VALUES (?, 'vic', ?, ?, 'vic_hansard_pdf', ?, ?, ?, ?)""",
                       (did, division["house"], division["date"], raw, source.person_key(raw),
                        member["person_id"], member["vote"]))
    yield db, entries
    db.close()


def test_historical_rolls_resolve_in_each_export_once(rolls):
    db, entries = rolls
    # Victoria rotates this prefix even when it serves the identical asset.
    db.execute("UPDATE ext_divisions SET source_url='https://www.parliament.vic.gov.au/abc123' "
               "|| substr(source_url, instr(source_url, '/globalassets/'))")
    projected = pages.database_projection(db, {})
    people = {}
    profiles.export_state(db, people, {}, {})
    windows = recent.projection(db, people, corrections=[])["people"]
    assert len(evidence.vic_name_corrections(db)) == len(entries)
    for entry in entries:
        did, name, old = entry["division"], entry["name"], entry["old_name"]
        key = "vic:" + pages.person_slug(name)
        assert "vic:" + pages.person_slug(old) not in people
        assert [(m["name"], m["vote"]) for m in projected[did]["members"]] == [
            (m["name"], m["vote"]) for m in published(did)["members"]]
        assert any(v["division_id"] == did and v["vote"] == "aye" for v in windows[key]["recent"])
        db.execute("UPDATE ext_votes SET person_name=?, person_key=? WHERE division_id=? AND person_name=?",
                   (name, source.person_key(name), did, old))
    assert evidence.vic_name_corrections(db) == {}
    clean = {}
    profiles.export_state(db, clean, {}, {})
    assert clean == people
    assert recent.projection(db, clean, corrections=[])["people"] == windows


@pytest.mark.parametrize("change", [
    "UPDATE ext_divisions SET source_url='https://example.test/other.pdf'",
    "UPDATE ext_divisions SET noes_count=noes_count+1",
    "UPDATE ext_votes SET person_id='unexpected' WHERE vote='no'",
])
def test_unreviewed_sources_tallies_and_identities_stop_a_repair(rolls, change):
    db, _ = rolls
    db.execute(change)
    with pytest.raises(ValueError, match="Victorian roll changed"):
        evidence.vic_name_corrections(db)
