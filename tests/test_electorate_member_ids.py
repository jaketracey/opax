"""Previously published electorate bundles apply reviewed provisional-id pairs too."""
import copy
import json
from pathlib import Path

import pytest

from parli.electorates import export_bundle, stable_id
from scripts.export_electorates import republish
from scripts.member_ids import electorate_bundle


OLD = stable_id("person", "opax:aph_25813")
NEW = stable_id("person", "opax:11065")
PUBLIC = Path(__file__).resolve().parents[1] / "portal/public/electorates"


def example(twin=False):
    person = {"person_id": OLD, "legacy_person_id": "aph_25813", "name": "Vanessa Bleyer",
              "jurisdiction": "federal", "aliases": [], "sources": ["s1"]}
    people = [person]
    if twin:
        people.append(dict(person, person_id=NEW, legacy_person_id="11065", sources=["s2"]))
    return {"people": people, "terms": [{"person_id": OLD}],
            "rosters": [{"members": [{"person_id": OLD, "party": "Greens"}]}],
            "contests": [{"candidates": [{"person_id": OLD}, {"person_id": None}]}]}


def test_reviewed_id_rekeys_every_person_reference_without_mutating_input():
    before = example()
    snapshot = copy.deepcopy(before)
    after = electorate_bundle(before)
    assert before == snapshot
    assert after["people"][0]["person_id"] == NEW
    assert after["people"][0]["legacy_person_id"] == "11065"
    assert after["terms"][0]["person_id"] == NEW
    assert after["rosters"][0]["members"][0]["person_id"] == NEW
    assert after["contests"][0]["candidates"] == [{"person_id": NEW}, {"person_id": None}]
    assert electorate_bundle(after) == after
    assert electorate_bundle(before, entries=[]) == before


def test_reviewed_twins_merge_only_agreeing_identity_and_roster_values():
    before = example(twin=True)
    before["rosters"][0]["members"].append({"person_id": NEW, "party": "Greens"})
    after = electorate_bundle(before)
    assert len(after["people"]) == 1
    assert after["people"][0]["sources"] == ["s1", "s2"]
    assert after["rosters"][0]["members"] == [{"person_id": NEW, "party": "Greens"}]
    for field, value in [("name", "Another Person"), ("jurisdiction", "vic")]:
        changed = copy.deepcopy(before)
        changed["people"][1][field] = value
        snapshot = copy.deepcopy(changed)
        with pytest.raises(ValueError, match="conflicts"):
            electorate_bundle(changed)
        assert changed == snapshot
    before["rosters"][0]["members"][1]["party"] = "Labor"
    with pytest.raises(ValueError, match="conflicting roster"):
        electorate_bundle(before)


def test_republish_applies_reviewed_ids_once_and_retains_old_immutable_release(tmp_path):
    manifest = json.loads((PUBLIC / "manifest.json").read_text())
    bundle = json.loads((PUBLIC / "releases" / manifest["release_id"] / "reference.json").read_text())
    # Recreate the pre-fix release even after the committed publication is fixed.
    canonical = electorate_bundle(bundle)
    for row in canonical["people"]:
        if row["person_id"] == NEW:
            row.update(person_id=OLD, legacy_person_id="aph_25813")
    for roster in canonical["rosters"]:
        for member in roster["members"]:
            if member["person_id"] == NEW:
                member["person_id"] = OLD
    first = export_bundle(canonical, tmp_path, generated="2026-12-05")
    old_bytes = (tmp_path / "releases" / first["release_id"] / "reference.json").read_bytes()
    second = republish(tmp_path, bundle.get("dissolutions", []), "2026-12-05")
    assert second and second["release_id"] != first["release_id"]
    assert (tmp_path / "releases" / first["release_id"] / "reference.json").read_bytes() == old_bytes
    new = json.loads((tmp_path / "releases" / second["release_id"] / "reference.json").read_text())
    assert [p["legacy_person_id"] for p in new["people"] if p["name"] == "Vanessa Bleyer"] == ["11065"]
    assert republish(tmp_path, bundle.get("dissolutions", []), "2026-12-05") is None


def test_published_electorate_identity_matches_the_roster():
    manifest = json.loads((PUBLIC / "manifest.json").read_text())
    release = PUBLIC / "releases" / manifest["release_id"]
    people = json.loads((release / "people.json").read_text())["people"]
    bleyer = next(p for p in people if p["name"] == "Vanessa Bleyer")
    assert bleyer["legacy_person_id"] == "11065"
    assert bleyer["person_id"] == NEW
