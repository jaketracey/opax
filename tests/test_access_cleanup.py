"""Run with: python3 -m unittest discover -s tests -p test_access_cleanup.py

Data cleanup wave 1 (10 Nov 2026) rules for the ministerial diaries and access.json:

* interests-expenses-006 / registers-001: a printed meeting date that lies in the future, or
  more than a month after the diary's own period end while the diary's other rows sit in
  that period, is not used as the meeting date (parli.ingest.diary_dates). The row is kept
  and counted, the printed cell is kept, and the date is never rewritten; it cannot rank as
  the minister's newest meeting, and latest_pdf follows the diary's own period.
* interests-expenses-008 / registers-009: a minister's by_org list groups spacing variants of
  one organisation ("Unions NSW" / "UnionsNSW") and shows the commonest spelling.
"""

import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from parli.ingest import diary_dates as D  # noqa: E402
from parli.ingest import money_diaries, money_lobbyists  # noqa: E402

TODAY = date(2026, 11, 10)
DEPUTY_Q1_2024 = (
    "https://www.nsw.gov.au/sites/default/files/noindex/2024-04/Deputy%20Premier%2C%20Minister%20for%20"
    "Education%20and%20Early%20Learning%20and%20Minister%20for%20Western%20Sydney%20-%20Diary%20"
    "Disclosure%20-%202024%20Q1.pdf"
)


class DiaryDates(unittest.TestCase):
    def test_deputy_diary_keeps_the_raw_cell_and_only_withholds_the_verified_typo(self):
        header = {"period_start": "2024-01-01", "period_end": "2024-03-31", "period_corroborated": True}
        item = {"meeting_date": "2023-01-31", "meeting_date_raw": "31/1/2023", "org_lines": ["School"],
                "purpose_lines": ["Visit"], "pdf_page": 1, "row_order": 10}

        def dates(url, hdr=header, meeting=item):
            row = money_diaries._meeting_row("nsw", "nsw_diary", hdr, "current", meeting, url)
            return [row[money_diaries.COLUMNS.index(k)] for k in ("meeting_date", "meeting_date_raw")]

        self.assertEqual(dates(DEPUTY_Q1_2024), [None, "31/1/2023"])
        self.assertEqual(dates("another.pdf")[0], "2023-01-31")
        self.assertEqual(dates(DEPUTY_Q1_2024, {**header, "period_corroborated": False})[0], "2023-01-31")
        self.assertEqual(dates(DEPUTY_Q1_2024, meeting={**item, "meeting_date": "2024-01-31"})[0], "2024-01-31")

    def test_typo_year_after_a_corroborated_period_is_set_aside(self):
        # QLD Nicholls November 2025 diary prints "26 November 2026"; NSW AG Q4 2025 prints "9/12/2026"
        self.assertEqual(D.date_problem("2026-11-26", "2025-11-01", "2025-11-30", True, TODAY), "future date")
        self.assertEqual(D.date_problem("2026-12-09", "2025-10-01", "2025-12-31", True, TODAY), "future date")
        # NSW Toole Q4 2021 diary prints "24/11/2022": in the past, but a year after the period
        self.assertEqual(D.date_problem("2022-11-24", "2021-10-06", "2021-12-21", True, TODAY),
                         "after the diary's own period")
        self.assertIsNone(D.sane_date("2022-11-24", "2021-10-06", "2021-12-21", True, TODAY))

    def test_dates_inside_or_just_after_the_period_stand(self):
        self.assertIsNone(D.date_problem("2025-11-26", "2025-11-01", "2025-11-30", True, TODAY))
        self.assertIsNone(D.date_problem("2025-12-15", "2025-11-01", "2025-11-30", True, TODAY))  # month-end spill
        self.assertEqual(D.sane_date("2025-11-26", "2025-11-01", "2025-11-30", True, TODAY), "2025-11-26")

    def test_wrong_header_period_rejects_nothing(self):
        # a NSW header that states the wrong quarter: every row is out of period, so the
        # header is what is wrong and the printed dates stand
        dates = ["2020-04-02", "2020-05-11", "2020-06-30"]
        self.assertFalse(D.period_corroborated(dates, "2019-04-01", "2019-06-30"))
        self.assertIsNone(D.date_problem("2020-05-11", "2019-04-01", "2019-06-30", False, TODAY))
        # an inverted period (start after end) is never corroborated
        self.assertFalse(D.period_corroborated(["2022-05-05"], "2022-04-01", "2022-03-31"))

    def test_corroboration_by_the_diary_majority(self):
        dates = ["2025-10-02", "2025-11-14", "2025-12-01", "2026-12-09", None]
        self.assertTrue(D.period_corroborated(dates, "2025-10-01", "2025-12-31"))

    def test_typo_years_still_dropped(self):
        self.assertEqual(D.date_problem("2926-01-01", "2025-10-01", "2025-12-31", False, TODAY), "typo year")
        self.assertEqual(D.date_problem("2005-01-01", "2025-10-01", "2025-12-31", False, TODAY), "typo year")

    def test_loader_keeps_the_printed_cell(self):
        hdr = {"minister_name": "The Hon. Tim Nicholls MP", "period_start": "2025-11-01",
               "period_end": "2025-11-30", "period_label": "November 2025"}
        meetings = [{"meeting_date": d, "meeting_date_raw": raw, "org_lines": ["Org"], "purpose_lines": ["Visit"],
                     "pdf_page": 1, "row_order": i}
                    for i, (d, raw) in enumerate([("2025-11-03", "3 November 2025"), ("2025-11-20", "20 November 2025"),
                                                  ("2026-11-26", "26 November 2026")])]
        money_diaries._corroborate(hdr, meetings)
        self.assertTrue(hdr["period_corroborated"])
        rows = [money_diaries._meeting_row("qld", "qld_diary", hdr, "current", m, "https://x/y.pdf") for m in meetings]
        col = money_diaries.COLUMNS.index
        self.assertEqual([r[col("meeting_date")] for r in rows], ["2025-11-03", "2025-11-20", None])
        self.assertEqual(rows[2][col("meeting_date_raw")], "26 November 2026")


COLS = ["jurisdiction", "source", "minister_name", "minister_title", "period_start", "period_end", "period_label",
        "meeting_date", "meeting_date_raw", "organisation", "purpose", "source_url"]


def run_export(meetings, speaker="Tim Nicholls", *, source_page=None, clients=()):
    with tempfile.TemporaryDirectory() as d:
        db = Path(d) / "parli.db"
        con = sqlite3.connect(db)
        con.executescript(money_diaries.DDL)
        con.executemany(f"INSERT INTO ext_ministerial_meetings ({','.join(COLS)}) VALUES ({','.join('?' * len(COLS))})",
                        meetings)
        if source_page:
            con.execute("UPDATE ext_ministerial_meetings SET pdf_page=? WHERE source_url=?", source_page)
        con.executescript(money_lobbyists.DDL)
        con.executemany("INSERT INTO ext_lobbyist_clients (jurisdiction, lobbyist_name, derived_from, "
                        "active, date_added, date_ceased, source, client_name) "
                        "VALUES (?, ?, ?, ?, ?, ?, 'fixture', 'Unions NSW')", clients)
        con.commit()
        con.close()
        money = Path(d) / "money.json"
        money.write_text(json.dumps({"nodes": [{"kind": "donor", "label": "Unions NSW"}]}))
        speakers = Path(d) / "speakers.json"
        speakers.write_text(json.dumps([[speaker, 10]]))
        out = subprocess.run([sys.executable, str(ROOT / "scripts/export_access.py"), str(money), str(speakers)],
                             env={**os.environ, "OPAX_DB": str(db)}, capture_output=True, text=True, check=True)
        return json.loads(out.stdout)


class LobbyingEvidence(unittest.TestCase):
    def export(self, clients):
        return run_export([], clients=clients)["donors"]["Unions NSW"]

    def test_source_dates_and_status_survive_the_legacy_firm_join(self):
        clients = [
            ("qld", "Example", "contact_log", None, "2018-10-15", None),
            ("sa", "Example", "register", 0, "2022-04-06", "2023-01-01"),
            ("nsw", "Example", "register", 1, None, None),
        ]
        item = self.export(clients)["lobbyists"][0]
        # The old row's earliest date is a contact. It cannot date either register.
        self.assertEqual(item["registered"], "2018-10-15")
        self.assertEqual(item["jurisdiction"], "NSW, QLD, SA")
        self.assertFalse(item["ceased"])
        self.assertEqual(item["evidence"], [
            {"jurisdiction": "NSW", "basis": "register", "status": "current",
             "registered": None, "first_contact": None, "ceased_on": None},
            {"jurisdiction": "QLD", "basis": "contact_log", "status": "unknown",
             "registered": None, "first_contact": "2018-10-15", "ceased_on": None},
            {"jurisdiction": "SA", "basis": "register", "status": "ceased",
             "registered": "2022-04-06", "first_contact": None, "ceased_on": "2023-01-01"},
        ])

    def test_client_list_and_unconfirmed_flags_never_establish_a_current_relationship(self):
        clients = [
            ("qld", "(unlinked: QLD client list)", "client_list", 1, None, None),
            ("qld", "Undated", "contact_log", None, None, None),
            ("qld", "Unknown", None, 1, "2023-01-01", None),
            ("nsw", "Missing", "register", None, None, None),
            *[(j, j, "register", 1, None, None) for j in ("federal", "wa", "vic", "sa")],
        ]
        rows = self.export(clients)["lobbyists"]
        proofs = {r["firm"]: r["evidence"][0] for r in rows}
        self.assertEqual(len(proofs), 8)
        self.assertEqual(proofs["(unlinked: QLD client list)"]["basis"], "client_list")
        self.assertEqual(proofs["Unknown"]["basis"], "unknown")
        for evidence in proofs.values():
            self.assertEqual(evidence["status"], "unknown")
            self.assertIsNone(evidence["registered"])
            self.assertIsNone(evidence["first_contact"])

    def test_terms_are_distinct_and_deterministic_across_all_grouped_labels(self):
        clients = [
            ("sa", "Example", "register", 1, "2020-01-01", None),
            ("sa", "Example", "register", 0, "2018-10-15", "2019-05-01"),
            ("sa", "Example", "register", 1, "2020-01-01", None),
            *[("nsw", f"Firm {i}", "register", 0, None, None) for i in range(10)],
        ]
        donor = self.export(clients)
        self.assertEqual(donor, self.export(clients[::-1]))
        self.assertEqual(donor["lobbyists_total"], 11)
        self.assertEqual([row["firm"] for row in donor["lobbyists"]],
                         ["Example", *[f"Firm {i}" for i in range(10)]])
        self.assertEqual([e["registered"] for e in donor["lobbyists"][0]["evidence"]],
                         ["2018-10-15", "2020-01-01"])

    def test_lobbying_records_beyond_eight_do_not_expand_the_diary_preview(self):
        meetings = [("nsw", "nsw_diary", None, "Premier", "2023-04-01", "2023-06-30", "Q2 2023",
                     f"2023-05-{i:02}", f"{i}/05/2023", "Unions NSW", "Meeting", "q2.pdf")
                    for i in range(1, 13)]
        clients = [("nsw", f"Firm {i}", "register", 1, None, None) for i in range(8)]
        clients.append(("qld", "Zulu", "contact_log", None, "2022-03-04", None))
        data = run_export(meetings, clients=clients)
        donor = data["donors"]["Unions NSW"]
        self.assertEqual(donor["lobbyists_total"], 9)
        self.assertEqual(len(donor["lobbyists"]), 9)
        contact = donor["lobbyists"][-1]["evidence"][0]
        self.assertEqual((contact["basis"], contact["first_contact"], contact["status"]),
                         ("contact_log", "2022-03-04", "unknown"))
        self.assertEqual((donor["meetings_total"], len(donor["meetings"])), (12, 8))
        self.assertEqual(len(data["ministers"]["chris minns"]["recent"]), 8)


class ExportAccess(unittest.TestCase):
    SAFFIN_Q3 = "https://www.nsw.gov.au/sites/default/files/noindex/2026-10/minister-saffin-dairy-disclosure-2026-q3.pdf"

    def test_historical_deputy_typo_cannot_move_a_disclosure_to_the_previous_officeholder(self):
        def meeting(day, raw, url=DEPUTY_Q1_2024, start="2024-01-01", end="2024-03-31"):
            return ("nsw", "nsw_diary", None, "Deputy Premier", start, end, None, day, raw,
                    "Unions NSW", "Meeting", url)

        data = run_export([meeting("2022-12-13", "13/12/2022", "2022.pdf", "2022-10-01", "2022-12-31"),
                           meeting("2024-01-30", "30/1/2024"), meeting("2023-01-31", "31/1/2023"),
                           meeting("2024-02-01", "1/2/2024")], speaker="Prue Car")
        self.assertEqual(data["meta"]["meeting_dates_set_aside"], {"before the diary's own period": 1})
        previous = data["ministers"]["paul toole"]
        self.assertEqual((previous["meetings_total"], previous["latest_pdf"]), (1, "2022.pdf"))
        current = data["ministers"]["prue car"]
        self.assertEqual((current["meetings_total"], current["external_total"]), (3, 3))
        self.assertEqual([r["date"] for r in current["recent"]], ["2024-02-01", "2024-01-30", "2024-01-01"])
        self.assertEqual([r["minister"] for r in data["donors"]["Unions NSW"]["meetings"]],
                         ["Prue Car", "Prue Car", "Prue Car", "Paul Toole"])

    def test_diary_typo_is_corrected_only_for_the_verified_source(self):
        header = money_diaries.nsw_header("", {"url": self.SAFFIN_Q3})
        self.assertEqual((header["minister_name"], header["period_label"]), ("Saffin", "Q3 2026"))
        other = self.SAFFIN_Q3.replace("www.nsw.gov.au", "example.org")
        self.assertEqual(money_diaries.nsw_header("", {"url": other})["minister_name"], "Saffin Dairy")

    def test_historical_fix_requires_both_filename_and_original_value(self):
        def meeting(name, url):
            return ("nsw", "nsw_diary", name, None, "2026-07-01", "2026-09-30", "Q3 2026",
                    "2026-09-01", "1/9/2026", "Unions NSW", "Meeting", url)

        rows = [meeting("Saffin Dairy", "other.pdf"), meeting("Park", self.SAFFIN_Q3)]
        self.assertEqual(set(run_export(rows)["ministers"]), {"saffin dairy", "ryan park"})

    def test_retained_diary_typo_is_fixed_before_title_and_donor_resolution(self):
        def meeting(name, day, url):
            return ("nsw", "nsw_diary", name, "Minister for Recovery", "2026-07-01", "2026-09-30",
                    "Q3 2026", day, day, "Unions NSW", "Meeting", url)

        rows = [meeting("Saffin", "2026-07-01", "prior.pdf"),
                meeting("Saffin Dairy", "2026-07-03", self.SAFFIN_Q3),
                meeting(None, "2026-07-02", "office-only.pdf")]
        out = run_export(rows, speaker="Janelle Saffin")
        self.assertEqual(list(out["ministers"]), ["janelle saffin"])
        self.assertNotIn("dairy", out["aliases"])
        m = out["ministers"]["janelle saffin"]
        self.assertEqual((m["meetings_total"], m["external_total"]), (3, 3))
        self.assertEqual(m["latest_pdf"], self.SAFFIN_Q3)
        self.assertEqual(m["by_org"], [["Unions NSW", 3]])
        self.assertEqual(out["meta"]["minister_resolution"], {"nsw_surname_mapped": 2, "nsw_office_by_title": 1})
        self.assertEqual({(r["minister"], r["page"]) for r in out["donors"]["Unions NSW"]["meetings"]},
                         {("Janelle Saffin", "Janelle Saffin")})

    def test_typo_dated_row_neither_tops_recent_nor_picks_latest_pdf(self):
        nov = "https://cabinet.qld.gov.au/x/2025/november/timothy-nicholls.pdf"
        aug = "https://cabinet.qld.gov.au/x/2026/august/timothy-nicholls.pdf"
        q = lambda d, raw, org, url, ps, pe: ("qld", "qld_diary", "The Hon. Tim Nicholls MP", "Minister for Health",  # noqa: E731
                                              ps, pe, None, d, raw, org, "Visit", url)
        rows = [q("2025-11-03", "3 November 2025", "Peach Tree", nov, "2025-11-01", "2025-11-30"),
                q("2025-11-20", "20 November 2025", "AMA Queensland", nov, "2025-11-01", "2025-11-30"),
                q("2026-11-26", "26 November 2026", "Cairns & Hinterland HHS", nov, "2025-11-01", "2025-11-30"),
                q("2026-08-27", "27 August 2026", "Queensland Nurses Union", aug, "2026-08-01", "2026-08-31")]
        out = run_export(rows, source_page=(2, nov))
        m = out["ministers"]["tim nicholls"]
        self.assertEqual(m["meetings_total"], 4)
        self.assertEqual(m["recent"][0]["date"], "2026-08-27")
        self.assertTrue(all(r["date"] <= date.today().isoformat() for r in m["recent"]))
        self.assertEqual(m["latest_pdf"], aug)
        self.assertEqual([entry["source_url"] for entry in m["recent"]], [aug, *([nov + "#page=2"] * 3)])
        # "future date" until 26 Nov 2026, "after the diary's own period" from then on
        self.assertEqual(sum(out["meta"]["meeting_dates_set_aside"].values()), 1)

    def test_by_org_groups_spacing_variants(self):
        url = "https://www.nsw.gov.au/x/Premier-Q2-2023.pdf"
        n = lambda d, org: ("nsw", "nsw_diary", None, "Premier", "2023-04-01", "2023-06-30", "Q2 2023",  # noqa: E731
                            d, d, org, "Meeting", url)
        rows = [n("2023-05-0%d" % i, "Unions NSW") for i in range(1, 4)] + [n("2023-05-08", "UnionsNSW")]
        out = run_export(rows)
        minns = out["ministers"]["chris minns"]
        self.assertEqual(minns["by_org"][0], ["Unions NSW", 4])
        self.assertEqual(len(minns["by_org"]), 1)
        # donor matching still keys on norm(): only the spaced spelling meets the "Unions NSW" donor
        self.assertEqual(out["donors"]["Unions NSW"]["meetings_total"], 3)


if __name__ == "__main__":
    unittest.main()
