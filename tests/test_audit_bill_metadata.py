"""Offline publication repair requires primary cells and keeps projections aligned."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import xml.etree.ElementTree as ET
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import audit_bill_metadata as audit  # noqa: E402


def workbook(path, rows):
    ns = audit.NS["m"]
    strings = []
    sheet = ET.Element(f"{{{ns}}}worksheet")
    data = ET.SubElement(sheet, f"{{{ns}}}sheetData")
    for number, cells in enumerate([{"A": "type"}, *rows], 1):
        row = ET.SubElement(data, f"{{{ns}}}row", r=str(number))
        for column, value in cells.items():
            strings.append(value)
            cell = ET.SubElement(row, f"{{{ns}}}c", r=f"{column}{number}", t="s")
            ET.SubElement(cell, f"{{{ns}}}v").text = str(len(strings) - 1)
    shared = ET.Element(f"{{{ns}}}sst")
    for value in strings:
        ET.SubElement(ET.SubElement(shared, f"{{{ns}}}si"), f"{{{ns}}}t").text = value
    path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("xl/sharedStrings.xml", ET.tostring(shared))
        archive.writestr("xl/worksheets/sheet2.xml", ET.tostring(sheet))


class BillMetadataAuditTests(unittest.TestCase):
    def fixture(self, root):
        directory = root / "portal/public/bills"
        directory.mkdir(parents=True)
        bill = {"key": "au-federal-rfixture", "title": "Fixture Bill 2024",
                "introduced": "2024-01-01", "originating_house": "representatives",
                "sponsor": None, "portfolio": "(s) EXAMPLE, Member, MP", "status": "lapsed",
                "key_dates": [{"stage": "royal_assent", "date": "2024-01-01", "house": "Assent", "url": None}],
                "divisions": [], "speeches": [], "acts": []}
        item = {k: bill[k] for k in ("key", "title", "introduced", "originating_house", "sponsor", "portfolio", "status")}
        item.update(divisions=0, speeches=0, acts=0)
        (directory / "index.json").write_text(json.dumps({"count": 1, "bills": [item]}))
        (directory / (bill["key"] + ".json")).write_text(json.dumps(bill))
        return directory, bill

    @patch.object(audit.export, "load_suppressed", return_value=[])
    def test_primary_cells_repair_values_and_both_surfaces_idempotently(self, _):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            directory, before = self.fixture(root)
            cache = root / "cache"
            workbook(cache / "bills/status.xlsx", [{"H": "Fixture Bill 2024", "B": "45292", "E": "House of Representatives",
                "D": "(s) EXAMPLE, Member, MP", "L": "https://example.test/?bId=rfixture"}])
            workbook(cache / "bills/progress.xlsx", [{"H": "Fixture Bill 2024", "B": "45292", "E": "House of Representatives",
                "I": "Assent", "J": "Assent", "K": "45292", "L": "https://example.test/?bId=rfixture"}])
            path = cache / "bills_v2/billhome/rfixture.html"
            path.parent.mkdir(parents=True)
            path.write_text('<short-title>Fixture Bill 2024</short-title><table class="bills-progress">'
                '<tr class="bills-progress-key-item"><td>Second reading negatived</td><td>02/01/24</td></tr></table>')
            report = audit.audit(root, cache, apply=True)
            self.assertEqual(len(report["fixes"]), 4)
            self.assertFalse(report["open_items"])
            after = json.loads((directory / "au-federal-rfixture.json").read_text())
            item = json.loads((directory / "index.json").read_text())["bills"][0]
            self.assertEqual(set(after), set(before))
            self.assertEqual(after["sponsor"], "EXAMPLE, Member, MP")
            self.assertIsNone(after["portfolio"])
            self.assertIsNone(after["key_dates"][0]["house"])
            self.assertEqual(after["status"], "negatived")
            for field in ("sponsor", "portfolio", "status"):
                self.assertEqual(after[field], item[field])
            self.assertTrue(all(f["source_url"] and f["location"] and f["sha256"] for f in report["fixes"]))
            self.assertNotIn("cache_path", json.dumps(report))
            self.assertNotIn(str(cache), json.dumps(report))
            self.assertEqual(len((directory / "au-federal-rfixture.json").read_text().splitlines()), 1)
            self.assertFalse(audit.audit(root, cache)["fixes"])

    @patch.object(audit.export, "load_suppressed", return_value=[])
    def test_missing_primary_evidence_keeps_values_unchanged(self, _):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            directory, before = self.fixture(root)
            report = audit.audit(root, root / "no-cache", apply=True)
            self.assertFalse(report["fixes"])
            self.assertEqual(report["counts"]["open_items"], 3)
            self.assertEqual(json.loads((directory / "au-federal-rfixture.json").read_text()), before)


    def test_recovered_sponsor_ids_require_dated_service_and_a_full_name_profile(self):
        root = Path(__file__).resolve().parents[1]
        bundle = audit.reference(root)
        public = root / "portal/public"
        roster = json.loads((public / "parliamentarians.json").read_text())["people"]
        index = {b["key"]: b for b in json.loads((public / "bills/index.json").read_text())["bills"]}
        keys = json.loads((root / "portal/test/fixtures/portal-facts.json").read_text())["sponsor_party_null_keys"]
        expected = {"KATTER": "10352", "BANDT": "10734", "WILKIE": "10727", "THOMSON": "10630",
                    "HOCKEY": "10306", "MORRISON": "10468", "ABBOTT": "10001"}
        checked = 0
        for key in keys:
            bill = json.loads((public / "bills" / (key + ".json")).read_text())
            unlinked = dict(bill, sponsor_person_id=None)
            if bill["sponsor"].startswith("OAKESHOTT"):
                self.assertIsNone(bill["sponsor_person_id"])
                self.assertIsNone(audit.sponsor_identity(unlinked, bundle, roster))
                continue
            pid = expected[bill["sponsor"].split(",")[0]]
            self.assertEqual(bill["sponsor_person_id"], pid, key)
            self.assertEqual(index[key]["sponsor_person_id"], pid, key)
            resolved, evidence = audit.sponsor_identity(unlinked, bundle, roster)
            self.assertEqual(resolved, pid)
            self.assertTrue(evidence["source_url"] and evidence["sha256"] and evidence["location"])
            self.assertIsNone(audit.sponsor_identity(unlinked, bundle, []))
            self.assertIsNone(audit.sponsor_identity(dict(unlinked, introduced="1800-01-01"), bundle, roster))
            checked += 1
        self.assertEqual(checked, 19)


if __name__ == "__main__":
    unittest.main()
