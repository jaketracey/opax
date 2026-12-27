"""The House's final action survives both ALRC ingestion and registry export."""
import json
from pathlib import Path
import unittest

from parli.ingest import bills
from scripts import export_bills

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "portal/public/bills"


class HouseEndingsTests(unittest.TestCase):
    def test_source_stage_kept_without_guessing_unknowns(self):
        for raw in ("Discharged from Notice Paper", "Lapsed at dissolution"):
            self.assertEqual(bills._normalise_stage(raw), "other")
        self.assertIsNone(bills._normalise_stage("Discharge motion proposed"))

    def test_reviewed_endings_survive_registry_export_with_original_stages_intact(self):
        reviews = json.loads((ROOT / "scripts/corrections/bill_endings.json").read_text())
        index = {b["key"]: b for b in json.loads((PUBLIC / "index.json").read_text())["bills"]}
        originals, retained = [], []
        for review in reviews:
            key = review["id"].split("|")[0]
            doc = json.loads((PUBLIC / (key + ".json")).read_text())
            originals.append(doc)
            self.assertEqual(doc["key_dates"][-1], {**review["to"], "url": review["evidence_url"]})
            self.assertEqual(doc["status"], "lapsed")
            self.assertEqual(doc["status_as_of"], review["to"]["date"])
            for field in ("ended", "ended_label", "status_as_of"):
                self.assertEqual(index[key][field], doc[field])
            retained.append({**doc, "key_dates": doc["key_dates"][:-1],
                             "status_as_of": review["from"]["date"], "ended": "lapsed", "ended_label": "Lapsed"})

        self.assertEqual(len(originals), 29)
        self.assertEqual(sum(b["ended"] == "discharged" for b in originals), 4)
        export_bills.restore_alrc_house_endings(retained)
        self.assertEqual(retained, originals)
        # A corrected upstream record must trigger review instead of a second insertion.
        with self.assertRaisesRegex(ValueError, "need review"):
            export_bills.restore_alrc_house_endings(retained)

    def test_same_title_or_changed_bill_id_is_not_authority(self):
        doc = json.loads((PUBLIC / "au-federal-alrc-4148.json").read_text())
        doc.update(ended="lapsed", ended_label="Lapsed", status_as_of="2013-03-14")
        doc["key_dates"] = doc["key_dates"][:2]
        doc["sources"] = [{"kind": "em", "url": "https://parlinfo.aph.gov.au/legislation/ems/r49950_ems_x"}]
        with self.assertRaisesRegex(ValueError, "au-federal-alrc-4148.*record not found"):
            export_bills.restore_alrc_house_endings([doc])
        self.assertEqual(len(doc["key_dates"]), 2)
