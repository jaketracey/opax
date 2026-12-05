"""Office-only NSW talkers require exact, dated, primary member evidence."""
from copy import deepcopy
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import sqlite3
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("export_division_pages", ROOT / "scripts/export_division_pages.py")
D = importlib.util.module_from_spec(spec)
spec.loader.exec_module(D)
V = D.vote_member_evidence


def fixture():
    key = "nsw-lc-2026-09-15-4"
    record = {"key": key, "slug": "division-" + key, "name": "Fixture bill", "question": "That the amendment be agreed to.",
              "date": "2026-09-15", "jurisdiction": "nsw", "house": "nsw_lc", "ayes": 1, "noes": 1,
              "result": "negative", "bills": [], "source_url": "https://example.test/fragment",
              "members": [{"name": "Abigail Boyd", "person_slug": "abigail-boyd", "person_id": "nsw_2257",
                           "vote": "aye", "party": "Greens"}],
              "_meta": {"member_coverage": "partial", "schema": 1, "source": "parli.db-ext-divisions"}}
    member = {"name": "Ben Franklin", "person_slug": "ben-franklin", "person_id": None, "vote": "no",
              "member_source": {"chamber": "nsw_lc", "url": record["source_url"], "table": "fragment",
                                "printed": "Franklin", "service_from": "2019-05-08", "service_through": "2026-09-25",
                                "seat_source_url": "https://example.test/dated-list"}}
    entry = {"division": key, "date": record["date"], "member": member, "expected_ayes": 1, "expected_noes": 1,
             "expected_members_sha256": V.member_roll_hash(record), "primary_check": {"source_sha256": "fixture"}}
    return record, entry


class MemberEvidenceTests(unittest.TestCase):
    def test_exact_recovery_retains_parties_and_is_idempotent(self):
        record, entry = fixture()
        before = deepcopy(record)
        applied = V.recover_members({record["key"]: record}, [entry])
        self.assertEqual(len(applied), 1)
        self.assertEqual(applied[0]["before"]["recorded_noes"], 0)
        self.assertEqual(applied[0]["after"]["recorded_noes"], 1)
        self.assertEqual(record["members"][0], before["members"][0])
        self.assertNotIn("party", record["members"][1])
        self.assertEqual(V.recover_members({record["key"]: record}, [entry]), [])

    def test_changed_roll_source_date_tally_or_service_bounds_prevents_recovery(self):
        for change in [lambda r: r.update(source_url="https://example.test/other"),
                       lambda r: r.update(date="2026-09-16"),
                       lambda r: r.update(house="nsw_la"),
                       lambda r: r.update(noes=2),
                       lambda r: r["members"][0].update(vote="no"),
                       lambda r: r["members"][0].update(person_id="nsw_other")]:
            record, entry = fixture()
            change(record)
            self.assertEqual(V.recover_members({record["key"]: record}, [entry]), [])
        record, entry = fixture()
        entry["member"]["member_source"]["service_through"] = "2026-09-14"
        self.assertEqual(V.recover_members({record["key"]: record}, [entry]), [])

    def test_primary_check_requires_the_entire_named_roll_on_the_right_sides(self):
        record, entry = fixture()
        xml = b'''<hansard><fragment.text>
          <p>That the amendment be agreed to.</p><p>The Committee divided .</p>
          <p class="DivisionHeading">AYES</p><p class="DivisionNames">Boyd</p>
          <p class="DivisionHeading">NOES</p><p class="DivisionNames">Franklin</p>
          <p>Amendment negatived.</p></fragment.text></hansard>'''
        self.assertEqual(V.verify_primary(record, entry, xml)["matching_blocks"], [1])
        with self.assertRaises(ValueError):
            V.verify_primary(record, entry, xml.replace(b"Boyd", b"Other"))
        with self.assertRaises(ValueError):
            V.verify_primary(record, entry, xml.replace(b">Franklin<", b">Wrong<"))

    def test_mobile_and_recent_exports_use_the_same_recovery_once(self):
        import export_votes as X
        import export_recent_votes as R
        record, entry = fixture()
        with sqlite3.connect(":memory:") as db:
            db.executescript('''CREATE TABLE ext_divisions (id TEXT, date TEXT, house TEXT, jurisdiction TEXT,
                source_url TEXT, ayes_count INT, noes_count INT, name TEXT, question TEXT, bill_ref TEXT, extra TEXT);
                CREATE TABLE ext_votes (division_id TEXT, person_id TEXT, person_name TEXT, vote TEXT,
                jurisdiction TEXT,house TEXT,person_key TEXT,date TEXT,party TEXT);''')
            db.execute("INSERT INTO ext_divisions VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                       tuple(record[k] for k in ("key", "date", "house", "jurisdiction", "source_url", "ayes", "noes", "name", "question"))
                       + (None, "{}"))
            db.execute("INSERT INTO ext_votes VALUES (?,?,?,?,?,?,?,?,?)",
                       (record["key"], "nsw_2257", "Abigail Boyd", "aye", "nsw", "nsw_lc", "abigail boyd", record["date"], "Greens"))
            db.execute("INSERT INTO ext_votes VALUES (?,?,?,?,?,?,?,?,?)",
                       (record["key"], "nsw_133", None, "no", "nsw", "nsw_lc", None, record["date"], None))
            with patch.object(V, "load_evidence", return_value=[entry]):
                out, names = {}, {}
                X.export_state(db, out, names, {})
                self.assertEqual(out["nsw:ben-franklin"]["divisions_total"], 1)
                self.assertEqual(out["nsw:ben-franklin"]["noes"], 1)
                self.assertEqual(names["ben franklin"], ["nsw:ben-franklin"])
                self.assertEqual(R.projection(db, out)["people"]["nsw:ben-franklin"]["recent"][0]["vote"], "no")
                db.execute("UPDATE ext_votes SET person_name='Ben Franklin',person_key='ben franklin' WHERE person_id='nsw_133'")
                out, names = {}, {}
                X.export_state(db, out, names, {})
                self.assertEqual(out["nsw:ben-franklin"]["divisions_total"], 1)

    def test_held_profile_repair_adds_only_reviewed_person_and_is_idempotent(self):
        record, entry = fixture()
        V.recover_members({record["key"]: record}, [entry])
        votes = {"_names": {}, "existing": {"fixture": True}}
        recent = {"_meta": {"person_count": 1}, "people": {"existing": {"fixture": True}}}
        self.assertEqual(V.refresh_profiles({record["key"]: record}, votes, recent, [entry]), ["nsw:ben-franklin"])
        self.assertEqual(votes["nsw:ben-franklin"]["divisions_total"], 1)
        self.assertEqual(votes["existing"], {"fixture": True})
        self.assertEqual(recent["people"]["existing"], {"fixture": True})
        self.assertEqual(V.refresh_profiles({record["key"]: record}, votes, recent, [entry]), [])
        votes["nsw:ben-franklin"]["noes"] = 2
        with self.assertRaisesRegex(ValueError, "Existing voting profile needs review"):
            V.refresh_profiles({record["key"]: record}, votes, recent, [entry])

    def test_question_repair_requires_exact_source_roll_and_old_value(self):
        record, _ = fixture()
        record["question"] = "That is ordinary speech."
        evidence = {"division": record["key"], **{k: record[k] for k in ("date", "house", "jurisdiction", "source_url")},
                    "from": record["question"], "to": "That the amendment be agreed to.", "expected_ayes": 1,
                    "expected_noes": 1, "expected_members_sha256": V.member_roll_hash(record)}
        with patch.object(V, "load_question_evidence", return_value=[evidence]):
            self.assertTrue(V.authorize_question_change(record, evidence["from"], evidence["to"]))
            self.assertTrue(D.reviewed_change(record, "question", evidence["from"], evidence["to"]))
            record["members"][0]["vote"] = "no"
            self.assertFalse(V.authorize_question_change(record, evidence["from"], evidence["to"]))
            self.assertFalse(D.reviewed_change(record, "question", evidence["from"], evidence["to"]))
            self.assertEqual(V.apply_questions({record["key"]: record}), [])
            record["members"][0]["vote"] = "aye"
            self.assertEqual(len(V.apply_questions({record["key"]: record})), 1)
            self.assertEqual(record["question"], evidence["to"])
            self.assertEqual(V.apply_questions({record["key"]: record}), [])

    def test_member_refresh_preserves_retention_and_party_refresh_never_adds_members(self):
        record, entry = fixture()
        key = record["key"]
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            with patch.object(V, "load_evidence", return_value=[]):
                D.write_projection({key: record}, out)
            path = out / (record["slug"] + ".json")
            published = json.loads(path.read_text())
            published["_meta"].update(refresh_retained=True, refresh_retained_reason="missing-division")
            published["_meta"]["party_fill"] = {"filled": 1, "rule": "dated-roster"}
            published["_meta"]["party_check"] = {"corrected": 0, "withheld": 0}
            path.write_text(json.dumps(published))
            with patch.object(V, "load_evidence", return_value=[entry]):
                D.write_projection(D.read_previous_projection(out), out, party_refresh=True)
                self.assertEqual(len(json.loads(path.read_text())["members"]), 1)
                D.write_projection(D.read_previous_projection(out), out, member_refresh=True)
                recovered = json.loads(path.read_text())
                self.assertEqual(len(recovered["members"]), 2)
                self.assertEqual(recovered["_meta"]["member_coverage"], "recorded")
                self.assertEqual(recovered["_meta"]["named_member_count"], 2)
                self.assertTrue(recovered["_meta"]["refresh_retained"])
                self.assertEqual(recovered["_meta"]["refresh_retained_reason"], "missing-division")
                self.assertEqual(recovered["_meta"]["party_fill"], published["_meta"]["party_fill"])
                self.assertEqual(recovered["_meta"]["party_check"], published["_meta"]["party_check"])
                before = path.read_bytes()
                D.write_projection(D.read_previous_projection(out), out, member_refresh=True)
                self.assertEqual(path.read_bytes(), before)

    def test_member_refresh_keeps_derived_party_metadata_on_an_unretained_snapshot(self):
        record, entry = fixture()
        key = record["key"]
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            with patch.object(V, "load_evidence", return_value=[]):
                D.write_projection({key: record}, out)
            path = out / (record["slug"] + ".json")
            published = json.loads(path.read_text())
            published["_meta"]["party_fill"] = {"filled": 1, "rule": "dated-roster"}
            published["_meta"]["party_check"] = {"corrected": 1, "withheld": 0}
            path.write_text(json.dumps(published))
            with patch.object(V, "load_evidence", return_value=[entry]):
                D.write_projection(D.read_previous_projection(out), out, member_refresh=True)
            after = json.loads(path.read_text())
            self.assertFalse(after["_meta"]["refresh_retained"])
            for field in ("party_fill", "party_check"):
                self.assertEqual(after["_meta"][field], published["_meta"][field])


if __name__ == "__main__":
    unittest.main()
