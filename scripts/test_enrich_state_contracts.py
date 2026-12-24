"""Regression cases for the saved state register and public detail parsers."""
import sys
from pathlib import Path
import unittest

from bs4 import BeautifulSoup

sys.path.insert(0, str(Path(__file__).resolve().parent))
from enrich_state_contracts import fill, qld_period, tas_detail, victoria_detail, wa_detail
from export_state_contracts import published_end, retain_details, with_details
from prepare_state_contracts import nsw_period_date


def soup(html):
    return BeautifulSoup(html, "html.parser")


class ContractDetails(unittest.TestCase):
    def test_unregistered_victorian_supplier_and_final_expiry_only(self):
        fields = {"Contract Number": "802007", "Starting Date": "1 Sept 2026",
                  "Initial Expiry Date": "2 Sept 2026", "Expiry Date": "20 Dec 2026"}
        labels = "".join(f'<div><span class="LIST_TITLE">{k}</span></div><div>{v}</div>'
                         for k, v in fields.items())
        supplier = """<tr class="contractor"><td>1</td>
            <td class="contractor-details"><span class="strong">Devotion Digital Pty Ltd</span>
            <table><tr><td><i class="fa-hashtag"></i></td><td>15 137 478 730 (ABN)</td></tr>
            <tr><td>Contact</td><td>private@example.org</td></tr></table></td></tr>"""
        detail = victoria_detail(soup(labels + "<h3>Unregistered Suppliers</h3><table>" + supplier + "</table>"))
        self.assertEqual(detail["supplier"], "Devotion Digital Pty Ltd")
        self.assertEqual(detail["supplier_abn"], "15137478730")
        self.assertEqual((detail["start_date"], detail["end_date"]), ("2026-09-01", "2026-12-20"))
        self.assertNotIn("private@", str(detail))

    def test_multiple_wa_contractors_ignore_address_and_initial_expiry(self):
        page = soup("""<table><tr><td class="label">Initial Expiry Date</td><td>30 Jun, 2027</td></tr>
          <tr><td class="label">Number of Submissions</td><td>0</td></tr>
          <tr><td><h2 class="thtitle">Contractors</h2></td></tr>
          <tr><td class="label">1)</td><td><div>Alpha</div><div>Address</div></td></tr>
          <tr><td class="label">2)</td><td><div>Beta</div></td></tr></table>""")
        detail = wa_detail(page)
        self.assertEqual(detail["supplier"], "Alpha · Beta")
        self.assertIsNone(detail["supplier_abn"])
        self.assertEqual(detail["submissions"], 0)
        self.assertIsNone(detail["end_date"])

    def test_tas_businesses_invited_to_quote_are_not_awardees(self):
        page = soup("""<div id="content">
        <div class="editor-label">Period of the Contract</div>
        <div>From 01/07/2026 to 30/06/2027 This contract has an option to extend</div>
        <label>Successful Supplier(s)*</label><table><tr><td>Alpha</td></tr></table>
        <label>Additional Businesses Invited to Quote</label><table><tr><td>Beta</td></tr></table>
        <label>Superintendent(s)</label><table><tr><td>Gamma</td></tr></table></div>""")
        detail = tas_detail(page)
        self.assertEqual(detail["supplier"], "Alpha")
        self.assertEqual(detail["end_date"], "2027-06-30")

    def test_publisher_date_conventions_and_placeholders(self):
        self.assertEqual(nsw_period_date("2025-06-29T13:00:00Z"), "2025-06-30")
        self.assertEqual(nsw_period_date("2024-12-30T13:00:00Z"), "2024-12-31")
        self.assertIsNone(nsw_period_date("9999-01-01T00:00:00Z"))
        self.assertEqual(qld_period("30-Jun-26"), "2026-06-30")
        self.assertIsNone(qld_period("na"))
        self.assertIsNone(published_end("2025-01-01", "3035-09-30"))
        self.assertIsNone(published_end("2011-11-30", "2010-07-23"))
        self.assertEqual(published_end("2017-11-15", "2116-11-14"), "2116-11-14")

    def test_replaying_a_listing_keeps_saved_details_only_on_an_exact_match(self):
        old = with_details(dict(id="vic:buying-for-victoria:233510", reference="802007", title="Kentico",
                                award_date="2026-09-01", supplier="Devotion Digital Pty Ltd", end_date="2026-12-20"))
        sparse = dict(old, supplier=None, end_date=None)
        self.assertEqual(retain_details(sparse.copy(), old)["supplier"], old["supplier"])
        self.assertEqual(retain_details(sparse.copy(), old)["end_date"], old["end_date"])
        self.assertIsNone(retain_details(dict(sparse, reference="another contract"), old)["supplier"])

    def test_conflicts_do_not_replace_or_add_fields(self):
        row = with_details(dict(id="wa:tenders-wa:1", reference="R1", supplier="Alpha", award_date="2021-01-01"))
        self.assertIsNone(row["start_date"])
        for conflict in (dict(reference="R2"), dict(supplier="Beta"), dict(start_date="2027-01-01")):
            self.assertFalse(fill(row, dict(end_date="2026-01-01", **conflict)))
            self.assertIsNone(row["end_date"])
        self.assertTrue(fill(row, dict(end_date="2026-01-01")))
        self.assertFalse(fill(row, dict(end_date="2026-01-01")))
