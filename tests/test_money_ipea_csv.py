"""IPEA's original CSV headings must preserve the same facts as newer files."""
import csv
from pathlib import Path
import tempfile
import unittest

from parli.ingest.money_ipea import COLUMNS, parse_csv


class IpeaCsvTests(unittest.TestCase):
    def parse(self, rows):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "2017q02_dataextract.csv"
            with path.open("w", newline="", encoding="utf-8-sig") as out:
                writer = csv.DictWriter(out, fieldnames=list(dict.fromkeys(k for r in rows for k in r)))
                writer.writeheader()
                writer.writerows(rows)
            return [dict(zip(COLUMNS, r)) for r in parse_csv(path, {
                "quarter": "2017q02", "dataset_url": "https://data.gov.au/data/dataset/2017q02"})]

    def test_original_record_id_role_and_annotation_are_preserved(self):
        # Published 2017 Q2 CSV, record 77848 (CSV row 20).
        row = self.parse([{"ReportDataID": "77848", "FullNameWithTitle": "The Hon Tony Abbott MP",
                           "RoleType": "Parliamentarian", "Amount": "40.00", "PrincipalOffice": "Sydney",
                           "AnnotationSuperscript": "1", "AnnotationText": "Cancelled/No Show."}])[0]
        self.assertEqual((row["unique_id"], row["role"], row["notes"], row["amount"]),
                         ("77848", "Parliamentarian", "Cancelled/No Show.", 40.0))
        self.assertEqual(row["reporting_period_id"], "2017Q02")
        self.assertEqual(row["homebase"], "Sydney")

    def test_original_refund_note_keeps_negative_amount(self):
        row = self.parse([{"ReportDataID": "21833", "FullNameWithTitle": "Senator the Hon George Brandis QC",
                           "RoleType": "Parliamentarian", "Amount": "-334.35", "Notes": "Refund"}])[0]
        self.assertEqual((row["notes"], row["amount"]), ("Refund", -334.35))

    def test_all_distinct_notes_survive_and_repeated_text_is_only_kept_once(self):
        rows = self.parse([
            {"FullNameWithTitle": "A Member", "Notes": "Refund", "AnnotationText": "Cancelled."},
            {"FullNameWithTitle": "A Member", "PublishableNotes": "Refund", "Notes": "Refund"},
        ])
        self.assertEqual([r["notes"] for r in rows], ["Refund; Cancelled.", "Refund"])

    def test_modern_headings_take_priority_and_blank_fields_remain_null(self):
        rows = self.parse([
            {"FullNameWithTitle": "A Member", "UniqueId": "000123", "ReportDataID": "456",
             "Role": "Office holder", "RoleType": "Parliamentarian", "PublishableNotes": "Published note",
             "ReportingPeriodId": "2026Q03", "Amount": "100.25", "Homebase": "Canberra", "PrincipalOffice": "Sydney"},
            {"FullNameWithTitle": "B Member", "Amount": ""},
        ])
        self.assertEqual((rows[0]["unique_id"], rows[0]["role"], rows[0]["notes"], rows[0]["reporting_period_id"]),
                         ("000123", "Office holder", "Published note", "2026Q03"))
        self.assertEqual(rows[0]["homebase"], "Canberra")
        self.assertTrue(all(rows[1][field] is None for field in ["unique_id", "role", "notes", "amount"]))


if __name__ == "__main__":
    unittest.main()
