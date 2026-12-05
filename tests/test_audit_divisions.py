"""The audit distinguishes coverage gaps from contradictory projections."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from audit_divisions import audit
from export_division_pages import member_counts, party_tallies


class AuditDivisionsTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.public = Path(self.temp.name)
        self.row = {"key": "federal-senate-1", "slug": "division-federal-senate-1",
                    "name": "Example Bill", "question": None, "house": "senate", "date": "2026-09-17",
                    "jurisdiction": "federal", "ayes": 2, "noes": 0, "result": "affirmative",
                    "source_url": "https://theyvoteforyou.org.au/divisions/senate/2026-09-17/1",
                    "members": [{"name": "Alex Example", "person_slug": "alex-example",
                                 "person_id": "tvfy_1", "party": "Labor", "vote": "aye"}],
                    "bills": [], "_meta": {"member_coverage": "partial"}}
        self.votes = {"_names": {}, "_meta": {"schema": 1, "content_changed_at": "2026-12-05T00:00:00Z",
                      "latest_division_date": None, "latest_division_date_by_jurisdiction": {}}}
        self.recent = {"people": {}}

    def write(self, path, value):
        target = self.public / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(value))

    def run_audit(self, summary_changes=None):
        row = self.row
        self.write(f"divisions/{row['slug']}.json", row)
        summary = {"key": row["key"], "slug": row["slug"], "date": row["date"], "bills": row["bills"],
                   "member_coverage": row["_meta"]["member_coverage"], **member_counts(row), **party_tallies(row)}
        summary.update(summary_changes or {})
        self.write("divisions/index.json", {"count": 1, "divisions": [summary]})
        self.write("votes.json", self.votes)
        self.write("seo/recent-votes.json", self.recent)
        return audit(self.public)

    def test_partial_tallies_and_null_questions_are_reported_without_inventing_errors(self):
        result = self.run_audit()
        self.assertEqual(result["candidate_counts"], {"null_questions": 1, "tally_member_mismatches": 1})
        self.assertEqual(result["counts"]["divisions"], 1)

    def test_complete_label_cannot_hide_incomplete_roll(self):
        self.row["_meta"]["member_coverage"] = "recorded"
        self.assertEqual(self.run_audit()["candidate_counts"]["incorrect_complete_coverage"], 1)

    def test_canonical_ids_detect_two_spellings_of_same_member(self):
        self.row["members"].append({**self.row["members"][0], "person_id": "1"})
        result = self.run_audit()
        self.assertEqual(result["candidate_counts"]["duplicate_member_ids"], 1)
        self.assertEqual(result["candidate_counts"]["duplicate_member_names"], 1)

    def test_index_party_tallies_are_recomputed_from_member_rows(self):
        result = self.run_audit({"party_tallies": []})
        self.assertEqual(result["candidates"]["index_shard_mismatches"][0]["fields"]["party_tallies"]["shard"],
                         [{"party": "Labor", "votes": {"aye": 1}}])

    def test_bill_and_recent_projections_keep_source_facts_and_corrected_title(self):
        row = self.row
        self.write("bills/example.json", {"key": "example", "divisions": [{"key": row["key"],
                   "date": row["date"], "house": row["house"], "ayes": 99, "noes": 0,
                   "outcome": row["result"], "url": row["source_url"]}]})
        self.recent = {"people": {"1": {"name": "Alex Example", "recent": [{"division_id": row["key"],
                      "date": row["date"], "jur": "federal", "vote": "aye", "title": "Truncated Bill"}]}}}
        result = self.run_audit()
        self.assertEqual(result["candidate_counts"]["bill_division_fact_mismatches"], 1)
        self.assertEqual(result["candidate_counts"]["missing_reverse_bill_links"], 1)
        self.assertEqual(result["candidate_counts"]["recent_title_mismatches"], 1)
        self.assertNotIn("recent_member_vote_mismatches", result["candidate_counts"])


if __name__ == "__main__":
    unittest.main()
