"""Recipient names must not turn an unrelated Green organisation into Greens."""
import copy
import unittest

from parli.ingest.ext_common import canonical_party
from parli.ingest.money_state_donations import COLUMNS, _row
from scripts.audit_state_donation_parties import RECIPIENT, repair_graph


class StateDonationPartyTests(unittest.TestCase):
    def test_singular_green_is_not_a_party_affiliation(self):
        for recipient in (RECIPIENT, "Green Shirts Movement Australia Ltd", "Simon Green", "Green Building Council"):
            self.assertIsNone(canonical_party(recipient), recipient)
        for recipient in ("Queensland Greens", "Australian Greens Victoria", "The Greens (WA) Inc", "Tasmanian Greens"):
            self.assertEqual(canonical_party(recipient), "Greens")

    def test_ingestion_keeps_the_third_party_recipient_and_amount(self):
        row = dict(zip(COLUMNS, _row("qld", "qld_ecq", "example", "Example Harbour Pty Ltd", RECIPIENT,
                                    572.43, "2020-10-16", None, "gift", "2020 State General Election",
                                    None, None, None, "https://disclosures.ecq.qld.gov.au/Map")))
        self.assertEqual(row["recipient"], RECIPIENT)
        self.assertEqual(row["amount"], 572.43)
        self.assertEqual(row["financial_year"], "2020-21")
        self.assertIsNone(row["recipient_party"])

    def fixture(self):
        party = {"id": "party:Greens", "total": 3000, "count": 2, "byYear": {"2020": [3000, 2]}}
        meta = {"rows_considered": 2, "rows_used": 2,
                "political_donation_flag": {"political_donation": 0, "gift_not_political_donation": 0, "unflagged": 2}}
        before = {"nodes": [party], "edges": [], "meta": meta}
        after = copy.deepcopy(before)
        after["nodes"][0].update(total=2000, count=1, byYear={"2020": [2000, 1]})
        after["meta"].update(rows_considered=1, rows_used=1)
        after["meta"]["political_donation_flag"]["unflagged"] = 1
        rows = [{"Recipient": RECIPIENT, "Date Gift Made": "01-10-2020", "Gift value": "1000.00"},
                {"Recipient": "Queensland Greens", "Date Gift Made": "01-11-2020", "Gift value": "2000.00"}]
        return before, after, rows

    def test_published_repair_preserves_newer_years_and_is_idempotent(self):
        before, after, rows = self.fixture()
        graph = copy.deepcopy(before)
        graph["nodes"][0].update(total=3500, count=3)
        graph["nodes"][0]["byYear"]["2026"] = [500, 1]
        graph["meta"].update(rows_considered=3, rows_used=3)
        graph["meta"]["political_donation_flag"]["unflagged"] = 3
        fixed, changed = repair_graph(graph, before, after, rows)
        self.assertTrue(changed)
        self.assertEqual(fixed["nodes"][0], {"id": "party:Greens", "total": 2500, "count": 2,
                                          "byYear": {"2020": [2000, 1], "2026": [500, 1]}})
        self.assertEqual(fixed["meta"]["rows_used"], 2)
        self.assertEqual(repair_graph(fixed, before, after, rows), (fixed, False))
        self.assertEqual(graph["nodes"][0]["total"], 3500)

    def test_unexpected_historical_values_require_review(self):
        before, after, rows = self.fixture()
        graph = copy.deepcopy(before)
        graph["nodes"][0]["byYear"]["2020"][0] += 1
        with self.assertRaisesRegex(ValueError, "published affected-year"):
            repair_graph(graph, before, after, rows)

    def test_donor_changes_require_a_full_rebuild(self):
        before, after, rows = self.fixture()
        after["edges"].append({"source": "donor:example", "target": "party:Greens"})
        with self.assertRaisesRegex(ValueError, "membership"):
            repair_graph(before, before, after, rows)


if __name__ == "__main__":
    unittest.main()
