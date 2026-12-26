"""scripts/update_corpus_manifest.py without the network.

    python3 -m unittest scripts/test_update_corpus_manifest.py
"""
import copy
import json
import sys
import tempfile
import sqlite3
from contextlib import closing
import unittest
from unittest.mock import patch
from datetime import date, datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import update_corpus_manifest as ucm  # noqa: E402

CORPUS = Path(__file__).resolve().parents[1] / "portal" / "public" / "corpus.json"
NOW = datetime(2026, 9, 29, 3, 40, tzinfo=timezone.utc)

LOG = """\
2026-09-21 05:00:00 ===== daily refresh start (since=2026-08-22, timeout/step=3h, host=desktop) =====
2026-09-21 05:01:00 [nsw] OK in 60s; rows 100 -> 900 (+800); log /x/nsw.log
2026-09-22 05:25:03 ===== daily refresh end =====
2026-09-28 21:05:32 ===== daily refresh start (since=2026-08-29, timeout/step=3h, host=desktop) =====
2026-09-28 21:16:13 [fed_load] OK in 456s; rows 67477 -> 67477 (+0); log /x/fed_load.log
2026-09-28 21:19:42 [austender] OK in 209s; rows 19309 -> 19326 (+17); log /x/austender.log
2026-09-28 21:24:01 [vic] OK in 241s; rows 60568 -> 61241 (+673); log /x/vic.log
2026-09-28 21:37:14 [nsw] OK in 563s; rows 119182 -> 120500 (+1318); log /x/nsw.log
2026-09-28 21:37:25 [sa] FAIL(rc=1) in 10s; rows 68982 -> 68982 (+0); log /x/sa.log
2026-09-28 21:47:12 [releases_nsw_sync] OK in 17s; (no row count); log /x/r.log
2026-09-28 21:50:13 [tvfy_refresh] OK in 4s; rows 10647 -> 10647 (+0); log /x/tvfy.log
2026-09-28 21:50:21   committee_house    newest 2026-09-18  rows 1,200
2026-09-28 21:50:21   committee_joint    newest 2026-09-17  rows 900
2026-09-28 21:50:21   committee_senate   newest 2026-09-24  rows 230,000
2026-09-28 21:50:21   nsw_hansard        newest 2026-09-24  rows 120,500
2026-09-28 21:50:21   openaustralia      newest 2026-09-17  rows 67,477
2026-09-28 21:50:21   qld_hansard        newest 2026-09-16  rows 17,723
2026-09-28 21:50:21   vic_hansard        newest 2026-09-24  rows 61,241
2026-09-28 21:50:21 ===== daily refresh end =====
"""


def manifest():
    return {
        "version": "2026-09-21",
        "expected_resources": 1000,
        "expected_resources_breakdown": {"live_index_before_refresh": 900, "new_speech_resources": 100},
        "collected_speeches": 800,
        "sources": [
            {"name": "NSW Parliament", "docs": 300, "coverage": "2015–2026"},
            {"name": "Federal bill records", "docs": 40, "coverage": "Registry records"},
            {"name": "AEC donations (27+ industries classified)", "docs": 199233, "coverage": "1998–2026"},
        ],
        "refresh": {
            "senate_backfill_enabled": True,
            "checked_at": "2026-09-21T00:00:00+00:00",
            "bills_registry": 40, "current_parliament_bills": 10, "latest_bill_introduced": "2026-09-01",
            "latest_nsw_release": "2026-09-20",
            "source_limitations": ["SA blocked.", "Federal Hansard is current to 2026-09-10; old.", "Other."],
            "resource_counts": {"bill": 40, "press_release": 160, "speech": 800},
            "raw_source_updates": {"federal_speeches": 5},
        },
    }


def kb(**over):
    base = {"resources": 1000, "kinds": {k: 0 for k in ucm.KINDS}, "sources": {s: 0 for s in ucm.SOURCES}}
    base["kinds"].update({"bill": 40, "press_release": 160, "speech": 800})
    base["sources"].update({"nsw_hansard": 300})
    base.update(over)
    return base


def run(prev=None, live=None, log=None, bills=None, nsw="2026-09-20", **kw):
    return ucm.compute(prev or manifest(), live or kb(), log or ucm.parse_daily_log(LOG), bills or {},
                       nsw, date(2026, 9, 29), NOW, **kw)


class ParseLog(unittest.TestCase):
    def test_backfill_enablement_follows_current_operator_flag_even_with_old_coverage(self):
        previous = manifest()
        previous['refresh'].update(senate_backfill_enabled=True, federal_hansard_coverage={'empty_senate_years': [2014]})
        for value, enabled in [(None, True), ('0', False), ('1', True)]:
            with self.subTest(value=value), patch.dict('os.environ', {}, clear=True):
                if value is not None:
                    import os
                    os.environ['OPAX_SENATE_BACKFILL'] = value
                current, _ = run(prev=previous)
                self.assertEqual(current['refresh']['senate_backfill_enabled'], enabled)
                self.assertEqual(current['refresh']['federal_hansard_coverage'], {'empty_senate_years': [2014]})

    def test_federal_coverage_updates_without_a_kb_change_and_is_retained_without_evidence(self):
        coverage = {'empty_senate_years': [2014, 2018], 'unpublished_senate_years': [2014, 2018]}
        new, result = run(federal_coverage=coverage)
        self.assertEqual(new['refresh']['federal_hansard_coverage'], coverage)
        self.assertFalse(result['kb_changed'])
        self.assertIn('federal_hansard_coverage', result['changed_fields'])
        retained, _ = run(prev=new)
        self.assertEqual(retained['refresh']['federal_hansard_coverage'], coverage)

    def test_takes_the_last_block_only(self):
        log = ucm.parse_daily_log(LOG)
        self.assertTrue(log["complete"])
        self.assertEqual(log["steps"]["nsw"]["delta"], 1318)  # not the 21 Sep block's +800
        self.assertFalse(log["steps"]["sa"]["ok"])
        self.assertIsNone(log["steps"]["releases_nsw_sync"]["delta"])
        self.assertEqual(log["newest"]["openaustralia"], "2026-09-17")
        self.assertEqual(log["since"], "2026-08-29")

    def test_a_block_without_an_end_line_is_incomplete(self):
        log = ucm.parse_daily_log("\n".join(LOG.splitlines()[:-1]))
        self.assertFalse(log["complete"])

    def test_empty_log(self):
        self.assertFalse(ucm.parse_daily_log("")["complete"])


class ActSource(unittest.TestCase):
    """ACT Legislative Assembly Hansard joins the manifest by itself, then updates like any row."""

    def manifest(self):
        m = manifest()
        m["sources"].insert(1, {"name": "QLD Parliament", "docs": 17000, "coverage": "2024–2026"})
        return m

    def live(self, docs):
        live = kb(resources=1000 + docs)
        live["kinds"]["speech"] = 800 + docs
        live["sources"]["act_hansard"] = docs
        return live

    def test_first_push_adds_the_row_after_qld_with_the_years_it_covers(self):
        log = ucm.parse_daily_log(LOG.replace("2026-09-28 21:50:21   qld_hansard",
                                              "2026-09-28 21:50:21   act_hansard        newest 2026-09-17  rows 900\n"
                                              "2026-09-28 21:50:21   qld_hansard"))
        new, res = run(prev=self.manifest(), live=self.live(600), log=log)
        names = [s["name"] for s in new["sources"]]
        self.assertEqual(names[names.index("QLD Parliament") + 1], "ACT Legislative Assembly")
        row = new["sources"][names.index("ACT Legislative Assembly")]
        self.assertEqual((row["docs"], row["coverage"]), (600, "2024–2026"))
        self.assertIn("sources[ACT Legislative Assembly]", res["changed_fields"])
        line = [x for x in new["refresh"]["source_limitations"] if x.startswith(ucm.FED_LINE)][0]
        self.assertIn("Queensland (2026-09-16), ACT (2026-09-17).", line)

    def test_second_run_updates_docs_and_coverage_and_never_duplicates(self):
        log = ucm.parse_daily_log(LOG)
        first, _ = run(prev=self.manifest(), live=self.live(600), log=log)
        again, _ = run(prev=first, live=self.live(750), log=log)
        rows = [s for s in again["sources"] if s["name"] == "ACT Legislative Assembly"]
        self.assertEqual([r["docs"] for r in rows], [750])

    def test_nothing_is_added_while_the_box_holds_no_act_speeches(self):
        new, _ = run(prev=self.manifest(), live=self.live(0))
        self.assertNotIn("ACT Legislative Assembly", [s["name"] for s in new["sources"]])

    def test_raw_updates_carry_the_act_step(self):
        log = ucm.parse_daily_log(LOG.replace("2026-09-28 21:24:01 [vic]", "2026-09-28 21:26:00 [act] OK in 30s; rows 0 -> 219 (+219); log /x/act.log\n"
                                              "2026-09-28 21:24:01 [vic]"))
        new, _ = run(prev=self.manifest(), live=self.live(600), log=log)
        self.assertEqual(new["refresh"]["raw_source_updates"]["act_speeches"], 219)


class ReleaseCoverage(unittest.TestCase):
    def test_count_uses_publication_dates_without_assuming_catalog_order(self):
        class Catalog:
            def catalog_post(self, body):
                return {"fulltext": {"total": 283}, "resources": {
                    slug: {"slug": slug, "extra": {"metadata": {"date": day}}}
                    for slug, day in [("press-vic-backfill", "2026-09-16"), ("press-vic-2", "2026-12-24"),
                                      ("press-vic-3", "2026-12-29"), ("press-qld-3", "2026-12-25"),
                                      ("press-vic-4", "invalid"), ("press-vic-5", None)]}}
        self.assertEqual(ucm.release_totals(Catalog(), "vic", date(2026, 12, 26)), (283, "2026-12-24"))

    def test_day_ranges_can_advance_without_a_count_change_but_never_regress(self):
        prev = manifest()
        prev["sources"].append({"name": "Victorian Premier releases", "docs": 283,
                                "coverage": "31 Aug 2026 – 18 Dec 2026"})
        expected = "31 Aug 2026 – 24 Dec 2026"
        for latest in ["2026-12-24", "2026-11-30", None]:
            prev, result = run(prev=prev, live=kb(release_dates={"vic": latest}))
            self.assertFalse(result["kb_changed"])
            self.assertEqual(prev["sources"][-1]["coverage"], expected)


class Compute(unittest.TestCase):
    def test_no_change_in_the_box_writes_nothing(self):
        new, res = run()
        self.assertFalse(res["changed"])
        self.assertEqual(new, manifest())

    def test_always_stamp_touches_only_checked_at(self):
        new, res = run(always_stamp=True)
        self.assertEqual(res["changed_fields"], ["checked_at"])
        want = manifest()
        want["refresh"]["checked_at"] = "2026-09-29T03:40:00+00:00"
        self.assertEqual(new, want)

    def test_stamp_after_hours_stamps_only_a_stale_manifest(self):
        # the fixture manifest was checked 2026-09-21; NOW is 2026-09-29 03:40
        new, res = run(stamp_after_hours=12)
        self.assertEqual(res["changed_fields"], ["checked_at"])
        self.assertEqual(new["refresh"]["checked_at"], "2026-09-29T03:40:00+00:00")
        fresh = manifest()
        fresh["refresh"]["checked_at"] = "2026-09-29T00:00:00+00:00"   # 3h40m ago
        new2, res2 = run(prev=fresh, stamp_after_hours=12)
        self.assertFalse(res2["changed"])
        self.assertEqual(new2, fresh)
        fresh["refresh"]["checked_at"] = "2026-09-28T03:40:00+00:00"   # exactly a day ago
        self.assertTrue(run(prev=fresh, stamp_after_hours=12)[1]["changed"])
        broken = manifest()
        broken["refresh"]["checked_at"] = "not a date"
        self.assertTrue(run(prev=broken, stamp_after_hours=12)[1]["changed"])

    def test_growth_updates_the_whole_manifest_and_the_breakdown_sums(self):
        live = kb(resources=1130)
        live["kinds"].update({"speech": 900, "press_release": 190})
        live["sources"]["nsw_hansard"] = 400
        new, res = run(live=live, bills={"bills_registry": 41, "current_parliament_bills": 11,
                                          "latest_bill_introduced": "2026-09-25"})
        self.assertTrue(res["kb_changed"])
        self.assertEqual(res["new_resources"], 130)
        self.assertEqual(new["version"], "2026-09-29")
        self.assertEqual(new["expected_resources"], 1130)
        self.assertEqual(new["expected_resources_breakdown"],
                         {"live_index_before_refresh": 1000, "new_press_release_resources": 30,
                          "new_speech_resources": 100})
        self.assertEqual(sum(new["expected_resources_breakdown"].values()), new["expected_resources"])
        self.assertEqual(new["collected_speeches"], 900)
        self.assertEqual(new["sources"][0]["docs"], 400)
        self.assertEqual(new["sources"][1]["docs"], 40)  # bill kind total
        self.assertEqual(new["sources"][2]["docs"], 199233, "hand-kept row untouched")
        r = new["refresh"]
        self.assertEqual(r["resource_counts"]["speech"], 900)
        self.assertEqual(r["raw_source_updates"], {"federal_speeches": 0, "nsw_speeches": 1318,
                                                   "vic_speeches": 673, "austender_contracts": 17,
                                                   "new_federal_divisions": 0})
        self.assertEqual((r["bills_registry"], r["current_parliament_bills"], r["latest_bill_introduced"]),
                         (41, 11, "2026-09-25"))
        self.assertEqual(r["checked_at"], "2026-09-29T03:40:00+00:00")

    def test_federal_line_is_replaced_and_others_kept(self):
        live = kb(resources=1001)
        live["kinds"]["speech"] = 801
        new, _ = run(live=live)
        limits = new["refresh"]["source_limitations"]
        self.assertEqual(limits[0], "SA blocked.")
        self.assertEqual(limits[2], "Other.")
        self.assertEqual(limits[1],
                         "Federal Hansard records in OPAX extend to 2026-09-17. "
                         "The latest state and territory Hansard records include NSW (2026-09-24), "
                         "Victoria (2026-09-24), Queensland (2026-09-16). "
                         "The latest federal committee hearing records include Senate (2026-09-24), "
                         "House (2026-09-18), Joint (2026-09-17).")

    def test_house_and_joint_committee_rows_appear_once_the_box_holds_them_and_are_then_kept_current(self):
        live = kb(resources=1001)
        live["kinds"]["speech"] = 801
        live["sources"].update({"committee_house": 0, "committee_joint": 0})
        new, _ = run(live=live)
        self.assertEqual([r["name"] for r in new["sources"]], [r["name"] for r in manifest()["sources"]],
                         "no docs in the box yet: no row")
        live["sources"].update({"committee_house": 700, "committee_joint": 400})
        new, res = run(live=live)
        self.assertEqual([r["name"] for r in new["sources"]][-2:], ["House committee hearings", "Joint committee hearings"])
        house = next(r for r in new["sources"] if r["name"] == "House committee hearings")
        joint = next(r for r in new["sources"] if r["name"] == "Joint committee hearings")
        self.assertEqual((house["docs"], house["coverage"]), (700, "2025–2026"))
        self.assertEqual((joint["docs"], joint["coverage"]), (400, "2025–2026"))
        self.assertIn("sources[House committee hearings]", res["changed_fields"])
        # next night: the existing rows are updated through SOURCE_ROWS, not duplicated
        live["sources"]["committee_house"] = 750
        live["resources"] = 1051                       # the box grew, so the nightly rewrites the row totals
        again, _ = run(prev=new, live=live)
        self.assertEqual([r["name"] for r in again["sources"]].count("House committee hearings"), 1)
        self.assertEqual(next(r for r in again["sources"] if r["name"] == "House committee hearings")["docs"], 750)

    def test_each_committee_reports_only_its_own_latest_date(self):
        dates = ucm.parse_daily_log(LOG)["newest"]
        dates["committee_senate"] = "2026-06-05"
        line = ucm.federal_line(dates, {})
        self.assertIn("Senate (2026-06-05), House (2026-09-18), Joint (2026-09-17)", line)
        del dates["committee_house"], dates["committee_joint"]
        line = ucm.federal_line(dates, {})
        self.assertIn("Senate (2026-06-05)", line)
        self.assertNotIn("House", line)
        self.assertNotIn("Joint", line)

    def test_committee_access_and_dates_change_without_index_growth(self):
        access = {"committees": {"status": "paused", "host": "parlinfo.aph.gov.au"}}
        first, result = run(source_access=access)
        self.assertFalse(result["kb_changed"])
        self.assertIn("Automated access to ParlInfo committee transcripts is paused.",
                      first["refresh"]["source_limitations"][1])
        log = ucm.parse_daily_log(LOG)
        log["newest"]["committee_joint"] = "2026-09-25"
        updated, _ = run(prev=first, log=log, source_access=access)
        self.assertIn("Joint (2026-09-25)", updated["refresh"]["source_limitations"][1])
        self.assertEqual(updated["refresh"]["latest_source_dates"]["committee_joint"], "2026-09-25")
        again, result = run(prev=updated, log=log, source_access=access)
        self.assertFalse(result["changed"])
        self.assertEqual(again, updated)
        # A missing access receipt cannot clear a pause. A bills-only pause cannot cause one.
        kept, _ = run(prev=updated, live=kb(resources=1001), log=log, source_access=None)
        self.assertEqual(kept["refresh"]["source_limitations"], updated["refresh"]["source_limitations"])
        bills = {"bills": {"status": "paused", "host": "parlinfo.aph.gov.au"}}
        cleared, _ = run(prev=updated, log={"complete": False}, source_access=bills)
        line = cleared["refresh"]["source_limitations"][1]
        self.assertNotIn("paused", line)
        self.assertIn("Joint (2026-09-25)", line)

    def test_removals_and_unclassified_still_sum_to_the_total(self):
        live = kb(resources=1000 + 7 - 3)
        live["kinds"].update({"speech": 810, "press_release": 157})
        new, _ = run(live=live)
        bd = new["expected_resources_breakdown"]
        self.assertEqual(bd["removed_press_release_resources"], -3)
        self.assertEqual(bd["new_speech_resources"], 10)
        self.assertEqual(sum(bd.values()), new["expected_resources"])
        live2 = kb(resources=1005)  # box says 5 more resources, no kind accounts for them
        new2, _ = run(live=live2)
        self.assertEqual(new2["expected_resources_breakdown"]["other_resource_change"], 5)
        self.assertEqual(sum(new2["expected_resources_breakdown"].values()), 1005)

    def test_a_shrunken_box_is_refused(self):
        with self.assertRaises(ucm.Refused):
            run(live=kb(resources=500))
        run(live=kb(resources=500), allow_shrink=True)  # explicit override

    def test_a_missing_kind_is_refused(self):
        live = kb()
        live["kinds"]["speech"] = None
        with self.assertRaises(ucm.Refused):
            run(live=live)

    def test_bill_and_release_fields_move_without_the_box(self):
        new, res = run(bills={"bills_registry": 42, "current_parliament_bills": 10,
                              "latest_bill_introduced": "2026-09-01"}, nsw="2026-09-28")
        self.assertFalse(res["kb_changed"])
        self.assertTrue(res["changed"])
        self.assertEqual(sorted(res["changed_fields"]), ["bills_registry", "checked_at", "latest_nsw_release"])
        self.assertEqual(new["version"], "2026-09-21", "version stays with the last box change")

    def test_incomplete_log_leaves_raw_updates_and_the_federal_line(self):
        live = kb(resources=1001)
        live["kinds"]["speech"] = 801
        incomplete = ucm.parse_daily_log("\n".join(LOG.splitlines()[:-1]))
        new, _ = run(live=live, log=incomplete)
        self.assertEqual(new["refresh"]["raw_source_updates"], {"federal_speeches": 5})
        self.assertTrue(new["refresh"]["source_limitations"][1].endswith("old."))

    def test_no_sitting_claim_from_zero_new_rows(self):
        log = ucm.parse_daily_log(LOG)
        self.assertEqual(log["steps"]["fed_load"]["delta"], 0)
        new, _ = run(log=log, source_access={})
        line = new["refresh"]["source_limitations"][1]
        self.assertIn("2026-09-17", line)
        self.assertNotIn("sittings", line)
        self.assertNotIn("current to", line)

    def test_coverage_only_extends(self):
        self.assertEqual(ucm.extend_coverage("2015–2026", "2027-01-06"), "2015–2027")
        self.assertEqual(ucm.extend_coverage("2015–2026", "2026-09-24"), "2015–2026")
        self.assertEqual(ucm.extend_coverage("Registry records", "2027-01-06"), "Registry records")

    def test_coverage_wording_is_plain(self):
        self.assertEqual(ucm.plain_coverage("7–21 Sep 2026 refresh"), "7–21 Sep 2026")
        self.assertEqual(ucm.plain_coverage("9 Sep 2026 refresh"), "9 Sep 2026")
        self.assertEqual(ucm.plain_coverage("Complete source versions; historical import verified"),
                         "Complete source versions, checked against the originals")
        for kept in ("2015–2026", "9 Sep 2026 snapshot", "7–21 Sep 2026 publication window; awards, not payments",
                     "Registry records; source versions counted separately"):
            self.assertEqual(ucm.plain_coverage(kept), kept)

    def test_old_wording_is_rewritten_without_a_box_change(self):
        prev = manifest()
        prev["sources"] += [{"name": "Victorian Premier releases", "docs": 185, "coverage": "7–21 Sep 2026 refresh"},
                            {"name": "GrantConnect award notices (recent refresh)", "docs": 978,
                             "coverage": "7–21 Sep 2026 publication window; awards, not payments"}]
        new, res = run(prev=prev)
        rows = {r["name"]: r for r in new["sources"]}
        self.assertEqual(rows["Victorian Premier releases"]["coverage"], "7–21 Sep 2026")
        self.assertIn("GrantConnect award notices (recent window)", rows)
        self.assertNotIn("GrantConnect award notices (recent refresh)", rows)
        self.assertTrue(res["changed"])
        self.assertFalse(res["kb_changed"])
        again, _ = run(prev=new)
        self.assertEqual(again["sources"], new["sources"])

    def test_bill_facts_ignore_exposure_drafts(self):
        index = {"bills": [
            {"status": "passed", "parliament": 48, "introduced": "2026-09-17"},
            {"status": "introduced", "parliament": 47, "introduced": "2025-01-01"},
            {"status": "exposure_draft", "parliament": 48, "introduced": "2026-12-01"},
        ]}
        self.assertEqual(ucm.bill_facts(index), {"bills_registry": 2, "current_parliament_bills": 1,
                                                "latest_bill_introduced": "2026-09-17"})


class InterestsStatus(unittest.TestCase):
    def test_structured_counts_use_readonly_source_and_published_profiles_separately(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'source.sqlite'
            with closing(sqlite3.connect(path)) as db:
                db.executescript("CREATE TABLE ext_contracts_current(id); INSERT INTO ext_contracts_current VALUES (1),(2);")
            before = path.read_bytes()
            published = Path(tmp) / 'suppliers.json'
            published.write_text(json.dumps({'meta': {'contract_count': 1}}))
            facts = ucm.structured_source_facts(str(path), published)
            self.assertEqual(facts, {'austender_latest_contracts': 2, 'published_supplier_contracts': 1})
            self.assertEqual(path.read_bytes(), before)
            new, _ = run(structured_stats=facts)
            self.assertEqual(new['refresh']['structured_sources'], facts)

    def test_only_complete_evidence_advances_manifest_coverage(self):
        stats = json.loads((CORPUS.parent / 'evidence/stats.json').read_text())
        new, result = run(evidence_stats=stats)
        self.assertIn('enrichment', result['changed_fields'])
        self.assertEqual(new['enrichment']['source_records'], stats['source_records'])
        broken = copy.deepcopy(stats)
        broken['processed_records']['speeches'] -= 1
        kept, _ = run(prev=new, evidence_stats=broken)
        self.assertEqual(kept['enrichment'], new['enrichment'])
        self.assertFalse(ucm.valid_evidence_stats({'complete': True}))

    def test_paused_warning_is_named_and_idempotent(self):
        generic = 'source paused: honest agent refused (awaiting permission); existing disclosures were preserved.'
        prev = manifest()
        prev['refresh']['source_limitations'].extend([generic, generic])
        status = {'complete': False, 'limitations': [generic]}
        first, _ = run(prev=prev, interests_status=status)
        again, result = run(prev=first, interests_status=status)
        self.assertEqual(again, first)
        self.assertFalse(result['changed'])
        self.assertEqual(first['refresh']['source_limitations'].count('Federal interests ' + generic), 1)
        self.assertNotIn(generic, first['refresh']['source_limitations'])

    def test_named_source_pauses_and_source_dates_update_without_kb_growth(self):
        access = {'bills': {'status': 'paused', 'host': 'parlinfo.aph.gov.au'}}
        new, result = run(source_access=access)
        self.assertFalse(result['kb_changed'])
        self.assertEqual(new['refresh']['source_access'], access)
        self.assertEqual(new['refresh']['latest_source_dates']['nsw_hansard'], '2026-09-24')
        kept, _ = run(prev=new, source_access=None)
        self.assertEqual(kept['refresh']['source_access'], access)

    def test_access_receipts_drop_private_fields_and_preserve_on_corruption(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            path = root / 'bills.json'
            path.write_text(json.dumps({'bills': {'status': 'paused', 'host': 'parlinfo.aph.gov.au',
                                                'private': 'not public'}}))
            self.assertEqual(ucm.read_source_access(root),
                             {'bills': {'status': 'paused', 'host': 'parlinfo.aph.gov.au'}})
            path.write_text('{')
            self.assertIsNone(ucm.read_source_access(root))
            for value in ({}, {'bills': {}}, {'bills': {'status': 'unknown'}}):
                path.write_text(json.dumps(value))
                self.assertIsNone(ucm.read_source_access(root))

    def test_success_clears_old_warning_even_without_kb_change(self):
        prev = manifest()
        prev['refresh']['source_limitations'] = ['Federal interests pages returned no usable records. Existing disclosures were preserved.', 'Other source']
        new, _ = run(prev=prev, interests_status={'complete': True, 'held_count': 2, 'limitations': []})
        self.assertEqual(new['refresh']['source_limitations'], ['Other source'])

    def test_out_of_credits_replaces_warning_and_absence_preserves_it(self):
        line = 'Federal interests refresh incomplete: Firecrawl out of credits. Existing disclosures were preserved.'
        prev = manifest()
        prev['refresh']['source_limitations'] = ['Federal interests pages returned no usable records.']
        new, _ = run(prev=prev, interests_status={'complete': False, 'limitations': [line]})
        self.assertEqual(new['refresh']['source_limitations'], [line])
        kept, _ = run(prev=new)
        self.assertEqual(kept['refresh']['source_limitations'], [line])


class CommittedManifest(unittest.TestCase):
    """Guards on the real file, so a rename cannot silently stop a row updating."""

    def setUp(self):
        self.corpus = json.loads(CORPUS.read_text(encoding="utf-8"))

    def test_every_mapped_source_row_exists(self):
        names = {s["name"] for s in self.corpus["sources"]}
        # rows in NEW_SOURCE_ROWS are added by the script itself once the box holds them
        self.assertEqual(set(ucm.SOURCE_ROWS) - set(ucm.NEW_SOURCE_ROWS) - names, set())

    def test_breakdown_sums_and_kinds_are_all_known(self):
        self.assertEqual(sum(self.corpus["expected_resources_breakdown"].values()),
                         self.corpus["expected_resources"])
        self.assertEqual(sorted(self.corpus["refresh"]["resource_counts"]), sorted(ucm.KINDS))

    def test_visitor_wording_is_already_plain(self):
        for row in self.corpus["sources"]:
            self.assertEqual(ucm.plain_coverage(row["coverage"]), row["coverage"], row["name"])
            self.assertNotIn(row["name"], ucm.PLAIN_SOURCE_NAMES)
            self.assertNotRegex(f"{row['name']} {row['coverage']}", r"(?i)\b(refresh|import|ingest|backfill|export)")

    def test_file_is_in_the_layout_the_script_writes(self):
        raw = CORPUS.read_text(encoding="utf-8")
        self.assertEqual(raw, ucm.dump(json.loads(raw)))

    def test_an_unchanged_box_is_a_no_op_on_the_real_manifest(self):
        counts = self.corpus["refresh"]["resource_counts"]
        live = {"resources": self.corpus["expected_resources"], "kinds": dict(counts),
                "sources": {s: 0 for s in ucm.SOURCES}}
        # A night that runs a weekly or monthly group switches the Senate backfill off (nightly.sh) and the
        # manifest records it; an unchanged box keeps whatever the committed file says.
        backfill = "1" if self.corpus["refresh"].get("senate_backfill_enabled", True) else "0"
        with patch.dict('os.environ', {"OPAX_SENATE_BACKFILL": backfill}):
            new, res = ucm.compute(copy.deepcopy(self.corpus), live, {"complete": False, "steps": {}, "newest": {}},
                                   {}, None, date(2026, 9, 29), NOW)
        self.assertFalse(res["changed"])
        self.assertEqual(new, self.corpus)


if __name__ == "__main__":
    unittest.main()
