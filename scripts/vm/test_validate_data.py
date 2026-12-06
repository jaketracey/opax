#!/usr/bin/env python3
"""Tests for the data groups in validate_data.py, run against a throwaway git repo.

    python3 -m unittest scripts/vm/test_validate_data.py -v

The repo mirrors the paths under portal/public that the groups read, with small documents that
have the real files' shape. validate_data.ROOT is pointed at it, so `git show HEAD:...`,
`git ls-tree` and `git status` all see the temp repo. The bills/votes/corpus/wrangler groups are
not covered here; scripts/vm/test_nightly.sh exercises them.
"""
import contextlib
import copy
import importlib.util
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

SCRIPT = Path(__file__).resolve().parent / "validate_data.py"
spec = importlib.util.spec_from_file_location("validate_data_under_test", SCRIPT)
vd = importlib.util.module_from_spec(spec)
spec.loader.exec_module(vd)

P = "portal/public"
GROUPS = ["money", "grants", "suppliers", "access", "expenses", "interests", "fits", "speakers", "people", "pay",
          "discovery", "taxcharity"]
N = 20  # size of the small arrays; 80% of it is 16, 90% is 18, 95% is 19


def rows(n, prefix="r"):
    return [{"id": f"{prefix}{i}"} for i in range(n)]


def objs(n, prefix="k"):
    return {f"{prefix}{i}": {"v": i} for i in range(n)}


def fixture() -> dict:
    """Every file the new groups read, keyed by repo-relative path."""
    f = {}
    for jur in ("", ".qld", ".vic", ".tas"):
        f[f"{P}/graph/money{jur}.json"] = {"meta": {"generated": "2026-09-21"}, "nodes": rows(N), "edges": rows(N)}
    keys = [f"go{i}" for i in range(N)]
    f[f"{P}/graph/grants.federal.json"] = {
        "meta": {"shards": 10, "generated": "2026-09-21T00:00:00Z"}, "agencies": rows(N), "recipients": rows(N),
        "programs": [{"id": k.upper(), "key": k} for k in keys],
        "electorates": [{"n": "Bass", "key": "bass", "st": "tas", "t": 30, "c": 2}]}
    f[f"{P}/grants/federal/seats/bass.json"] = {
        "meta": f[f"{P}/graph/grants.federal.json"]["meta"].copy(),
        "n": "Bass", "key": "bass", "st": "tas", "jur": "federal", "t": 30, "c": 2, "page": 1, "next": None,
        "grants": [{"id": f"GA{i}", "rid": "abn:1", "rn": "Organisation", "k": "company", "n": "Grant",
                    "pid": "GO1", "pr": "Program", "v": v, "fy": "2025-26", "s": "2026-01-01",
                    "el": "Bass", "elst": "tas"} for i, v in enumerate((20, 10))]}
    for i in range(10):
        f[f"{P}/grants/federal/shard-{i:02d}.json"] = {f"abn-{i}": {"n": i}}
    for k in keys:
        f[f"{P}/grants/federal/programs/{k}.json"] = {"id": k.upper(), "key": k}
    f[f"{P}/grants/program-notes.json"] = {"programs": {"federal": {"GO0": {"name": "a"}, "GO7": {"name": "b"}},
                                                          "qld": {"QLD-NOT-IN-FEDERAL-INDEX": {"name": "c"}}}}
    f[f"{P}/suppliers.json"] = {"meta": {"supplier_count": 100}, "suppliers": rows(100)}
    f[f"{P}/agencies.json"] = {"meta": {"agency_count": N}, "agencies": rows(N)}
    for i in range(N):
        f[f"{P}/suppliers/{i:02x}.json"] = {"profiles": {f"s-{i}": {"n": i}}}
        f[f"{P}/agencies/a-{i:04x}.json"] = {"id": f"a-{i:04x}", "total": 1.5}
    f[f"{P}/access.json"] = {"meta": {"generated": "d"}, "donors": objs(N), "ministers": objs(N), "aliases": objs(N)}
    # Keyed as the apps read it: all-digit person ids, and names that point at them.
    f[f"{P}/expenses.json"] = {"meta": {"rows": 1000, "generated": "d"},
                               "names": {f"person {i}": str(10000 + i) for i in range(N)},
                               "people": {str(10000 + i): {"v": i} for i in range(N)}}
    people = {**{str(10000 + i): {"name": f"P{i}", "total": 3} for i in range(10)},
              **{f"n-p{i}": {"name": f"N{i}", "total": 2} for i in range(10)}}
    by_name = {v["name"].lower(): k for k, v in people.items()}
    f[f"{P}/interests/index.json"] = {"_meta": {"people": N}, "_by_name": by_name, "people": people}
    for pid in people:
        f[f"{P}/interests/{pid}.json"] = {"name": people[pid]["name"], "buckets": {"a": [1]}}
    f[f"{P}/interests/recent.json"] = {"meta": {}, "items": rows(3)}
    f[f"{P}/interests/ties-by-donor.json"] = {"meta": {}, "donors": objs(3)}
    f[f"{P}/fits.json"] = {"meta": {"generated": "d"}, "by_entity": objs(N), "people": objs(N)}
    f[f"{P}/speakers.json"] = [[f"S{i}", 100 - i] for i in range(100)]
    f[f"{P}/parliamentarians.json"] = {"meta": {"people": N}, "people": rows(N)}
    f[f"{P}/pay.json"] = {"meta": {"generated": "d"}, "base": rows(N), "offices": objs(N), "current": rows(N),
                          "names": objs(N), "people": objs(N)}
    f[f"{P}/discovery.json"] = {"signals": rows(N), "coverage": {"a": 1}, "methodology": ["m"] * N,
                                "generated_at": "2026-09-21T00:00:00+00:00", "export_seconds": 1.2}
    tc = f"{P}/entities/tax-charity"
    f[f"{tc}/index.json"] = {"meta": {"caveats": {"ais": "a"}, "sources": {"ais": {}},
                                        "counts": {"abns_written": 1000, "charity": 800, "ais": 700, "ato": 300,
                                                   "register_rows": 5000}}}
    f[f"{tc}/names.json"] = {"by_name": objs(N)}
    for i in range(100):
        f[f"{tc}/{i:02d}.json"] = {f"{i:02d}0000000{i:02d}": {"a": [], "c": {"n": "x"}}}
    return f


ENV = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
ENV.update(GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")


class Base(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        env = mock.patch.dict(os.environ, ENV, clear=True)
        env.start()
        self.addCleanup(env.stop)
        self.files = fixture()
        self.make()

    def make(self, head=None):
        """(Re)build the repo: write every fixture file, commit those in `head` (default: all)."""
        self.root = Path(self._tmp.name) / "repo"
        if self.root.exists():
            subprocess.run(["rm", "-rf", str(self.root)], check=True)
        self.root.mkdir()
        self.git("init", "-q")
        for rel, doc in self.files.items():
            self.write(rel, doc)
        keep = [r for r in self.files if head is None or r in head]
        self.git("add", "--", *keep)
        self.git("-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false",
                 "commit", "-q", "--allow-empty", "-m", "fixture")
        patcher = mock.patch.object(vd, "ROOT", self.root)
        patcher.start()
        self.addCleanup(patcher.stop)

    def git(self, *args):
        return subprocess.run(["git", "-C", str(self.root), *args], check=True, capture_output=True)

    def write(self, rel, doc):
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(doc if isinstance(doc, bytes) else json.dumps(doc).encode())

    def load(self, rel):
        return json.loads((self.root / rel).read_text())

    def edit(self, rel, fn):
        doc = self.load(rel)
        fn(doc)
        self.write(rel, doc)

    def errs(self, group):
        return vd.CHECKS[group]()

    def assertOk(self, group):
        self.assertEqual(self.errs(group), [], group)

    def assertFails(self, group, needle):
        errs = self.errs(group)
        self.assertTrue(errs, f"{group} passed but should have failed on {needle!r}")
        self.assertTrue(any(needle in e for e in errs), f"{needle!r} not in {errs}")


def truncate(doc, path, keep):
    """Cut the array or object at a dotted path to its first `keep` entries."""
    *parents, last = path.split(".") if path else [""]
    node = doc
    for part in parents:
        node = node[part]
    if not path:
        del doc[keep:]
    elif isinstance(node[last], list):
        node[last] = node[last][:keep]
    else:
        node[last] = dict(list(node[last].items())[:keep])


class EveryGroupTests(Base):
    # group -> (file, key to drop, path to truncate, entries to keep in a 20-entry structure at the tolerance)
    SINGLE = {
        "money": (f"{P}/graph/money.json", "edges", "nodes", 16),
        "access": (f"{P}/access.json", "ministers", "donors", 16),
        "expenses": (f"{P}/expenses.json", "names", "people", 19),
        "fits": (f"{P}/fits.json", "by_entity", "by_entity", 16),
        "people": (f"{P}/parliamentarians.json", "meta", "people", 19),
        "pay": (f"{P}/pay.json", "offices", "current", 16),
        "discovery": (f"{P}/discovery.json", "generated_at", "signals", 16),
        "speakers": (f"{P}/speakers.json", None, "", 95),
        "suppliers": (f"{P}/suppliers.json", "meta", "suppliers", 95),
        "grants": (f"{P}/graph/grants.federal.json", "recipients", "recipients", 16),
    }

    def test_identical_committed_data_passes(self):
        for g in GROUPS:
            with self.subTest(g):
                self.assertOk(g)

    def test_group_registry_has_every_group(self):
        for g in GROUPS:
            self.assertIn(g, vd.CHECKS)
        registry = (SCRIPT.parent / "data_groups.sh").read_text()
        groups = re.search(r"^DATA_GROUPS=\(([^)]+)\)", registry, re.M).group(1).split()
        self.assertEqual(list(vd.CHECKS), groups)

    def test_all_groups_skips_absent_unpublished_instruments(self):
        checks = {g: mock.Mock(return_value=[]) for g in vd.CHECKS}
        checks['instruments'] = mock.Mock(side_effect=vd.check_instruments)
        for empty_directory in (False, True):
            if empty_directory:
                (self.root / P / 'instruments').mkdir()
            out = io.StringIO()
            with mock.patch.object(vd, 'CHECKS', checks), mock.patch.object(sys, 'argv', ['validate_data.py']), contextlib.redirect_stdout(out):
                self.assertEqual(vd.main(), 0)
            self.assertIn('SKIP instruments (no catalogue)', out.getvalue())
        checks['instruments'].assert_not_called()

    def test_explicit_instruments_check_still_fails_without_catalogue(self):
        out = io.StringIO()
        with mock.patch.object(sys, 'argv', ['validate_data.py', 'instruments']), contextlib.redirect_stdout(out):
            self.assertEqual(vd.main(), 1)
        self.assertIn('FAIL instruments', out.getvalue())

    def test_deleted_tracked_catalogue_is_not_skipped(self):
        rel = P + '/instruments/manifest.json'
        self.write(rel, {})
        self.git('add', rel)
        self.git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'catalogue fixture')
        (self.root / rel).unlink(); (self.root / P / 'instruments').rmdir()
        checks = {g: mock.Mock(return_value=[]) for g in vd.CHECKS}
        checks['instruments'] = vd.check_instruments
        out = io.StringIO()
        with mock.patch.object(vd, 'CHECKS', checks), mock.patch.object(sys, 'argv', ['validate_data.py']), contextlib.redirect_stdout(out):
            self.assertEqual(vd.main(), 1)
        self.assertNotIn('SKIP instruments', out.getvalue())
        self.assertIn('FAIL instruments', out.getvalue())

    def test_truncated_below_tolerance_fails_and_at_tolerance_passes(self):
        for g, (rel, _, path, keep) in self.SINGLE.items():
            with self.subTest(g):
                self.edit(rel, lambda d: truncate(d, path, keep))
                if g == "suppliers":
                    self.edit(rel, lambda d: d["meta"].update(supplier_count=len(d["suppliers"])))
                if g == "people":
                    self.edit(rel, lambda d: d["meta"].update(people=len(d["people"])))
                if g == "expenses":  # a name goes with its person
                    self.edit(rel, lambda d: d.update(names={k: v for k, v in d["names"].items() if v in d["people"]}))
                self.assertOk(g)  # exactly at the tolerance is fine
                self.edit(rel, lambda d: truncate(d, path, keep - 1))
                self.assertFails(g, "fell from")
                self.git("checkout", "-q", "--", rel)

    def test_growth_passes(self):
        def grow(d, path):
            *parents, last = path.split(".") if path else [""]
            node = d
            for part in parents:
                node = node[part]
            if not path:
                d.extend([["extra", 1]] * 50)
            elif isinstance(node[last], list):
                node[last] = node[last] + rows(50, "new")
            else:
                node[last] = {**node[last], **objs(50, "new")}

        for g, (rel, _, path, _) in self.SINGLE.items():
            with self.subTest(g):
                self.edit(rel, lambda d: grow(d, path))
                if g == "expenses":  # new people arrive on all-digit ids, the only kind the apps read
                    self.edit(rel, lambda d: d.update(people={
                        (k if k.isdigit() else str(20000 + i)): v for i, (k, v) in enumerate(d["people"].items())}))
                self.assertOk(g)
                self.git("checkout", "-q", "--", rel)

    def test_unparseable_json_fails(self):
        for g, (rel, *_rest) in self.SINGLE.items():
            with self.subTest(g):
                self.write(rel, b'{"truncated": [1, 2,')
                self.assertFails(g, "unreadable")
                self.git("checkout", "-q", "--", rel)

    def test_empty_file_and_empty_document_fail(self):
        for g, (rel, *_rest) in self.SINGLE.items():
            for body in (b"", b"{}", b"[]", b"null"):
                with self.subTest(g, body=body):
                    self.write(rel, body)
                    self.assertTrue(self.errs(g))
                    self.git("checkout", "-q", "--", rel)

    def test_dropped_required_key_fails(self):
        for g, (rel, key, *_rest) in self.SINGLE.items():
            if key is None:
                continue
            with self.subTest(g):
                self.edit(rel, lambda d: d.pop(key))
                self.assertTrue(any(f"lacks {key!r}" in e or "not an array" in e for e in self.errs(g)), self.errs(g))
                self.git("checkout", "-q", "--", rel)

    def test_deleted_file_fails(self):
        for g, (rel, *_rest) in self.SINGLE.items():
            with self.subTest(g):
                (self.root / rel).unlink()
                self.assertFails(g, "deleted")
                self.git("checkout", "-q", "--", rel)

    def test_file_absent_from_head_gets_only_the_absolute_checks(self):
        rels = [v[0] for v in self.SINGLE.values()]
        self.files = fixture()
        for rel in rels:
            # a document far smaller than the fixture would trip the ratio if HEAD had it
            self.files[rel] = truncate_copy(self.files[rel])
        self.make(head=[r for r in self.files if r not in rels])
        for g in self.SINGLE:
            with self.subTest(g):
                self.assertOk(g)

    def test_file_absent_from_head_is_still_checked_for_shape(self):
        rel = f"{P}/access.json"
        self.make(head=[r for r in self.files if r != rel])
        self.edit(rel, lambda d: d.pop("donors"))
        self.assertFails("access", "lacks 'donors'")
        self.edit(rel, lambda d: d.update(donors={}, ministers={}, aliases={}, meta={"generated": "d"}))
        self.assertFails("access", "donors is empty")


def truncate_copy(doc):
    doc = copy.deepcopy(doc)
    for path in ("nodes", "edges", "donors", "ministers", "people", "names", "by_entity", "current", "suppliers",
                 "recipients", "signals", "methodology", "aliases", "base", "offices"):
        if isinstance(doc, dict) and isinstance(doc.get(path), (list, dict)) and len(doc[path]) > 3:
            truncate(doc, path, 3)
    if isinstance(doc, list):
        del doc[3:]
    return doc


class MoneyTests(Base):
    def test_state_files_are_optional_when_neither_head_nor_disk_has_them(self):
        rels = [f"{P}/graph/money.{j}.json" for j in ("qld", "vic", "tas")]
        self.make(head=[r for r in self.files if r not in rels])
        for r in rels:
            (self.root / r).unlink()
        self.assertOk("money")

    def test_state_file_that_head_has_must_still_exist(self):
        (self.root / f"{P}/graph/money.vic.json").unlink()
        self.assertFails("money", "money.vic.json deleted")

    def test_state_file_present_but_broken_fails_even_though_optional(self):
        rel = f"{P}/graph/money.tas.json"
        self.make(head=[r for r in self.files if r != rel])
        self.write(rel, b"not json")
        self.assertFails("money", "money.tas.json unreadable")

    def test_new_state_file_is_accepted_and_checked_absolutely(self):
        rel = f"{P}/graph/money.qld.json"
        self.make(head=[r for r in self.files if r != rel])
        self.assertOk("money")
        self.edit(rel, lambda d: d.update(nodes=[]))
        self.assertFails("money", "nodes is empty")

    def test_each_state_file_is_held_to_its_own_head(self):
        self.edit(f"{P}/graph/money.qld.json", lambda d: truncate(d, "edges", 10))
        self.assertFails("money", "money.qld.json edges fell from 20 to 10")
        self.assertEqual(len(self.errs("money")), 1, "only the shrunken file should be flagged")

    def test_missing_money_json_that_head_lacks_is_an_error(self):
        rel = f"{P}/graph/money.json"
        self.make(head=[r for r in self.files if r != rel])
        (self.root / rel).unlink()
        self.assertFails("money", "money.json missing")

    def test_a_node_id_published_twice_fails_once_head_is_clean(self):
        # state-datasets-008: two "donor:tim mead" nodes in money.tas.json
        self.edit(f"{P}/graph/money.tas.json", lambda d: d["nodes"].append({"id": "r3"}))
        self.assertFails("money", "money.tas.json has 1 duplicate node ids (HEAD 0)")

    def test_a_fault_head_already_has_is_not_a_regression(self):
        rel = f"{P}/graph/money.tas.json"
        self.files[rel]["nodes"].append({"id": "r3"})
        self.make()
        self.assertOk("money")
        self.edit(rel, lambda d: d["nodes"].append({"id": "r4"}))
        self.assertFails("money", "has 2 duplicate node ids (HEAD 1)")

    def test_federal_references_must_be_aec_returns_with_a_year(self):
        # money-donations-001/-004/-012: icacpls and ECQ rows cited as AEC returns, some with no year
        refs = [{"return_type": "AEC annual return", "year": "2024-25"},
                {"return_type": "icacpls", "year": "2015-16"},
                {"return_type": "ECQ direct", "year": "2020-21"},
                {"return_type": "AEC election return", "year": None}]
        self.edit(f"{P}/graph/money.json", lambda d: d["nodes"][0].update(returnReferences=refs))
        self.assertFails("money", "money.json has 2 non-AEC return references (HEAD 0)")
        self.assertFails("money", "money.json has 1 return references without a year (HEAD 0)")

    def test_state_graphs_and_state_disclosures_keep_their_own_commission(self):
        ecq = [{"return_type": "ECQ gift", "year": None}]
        self.edit(f"{P}/graph/money.qld.json", lambda d: d["nodes"][0].update(returnReferences=ecq))
        rel = f"{P}/graph/donor-disclosures.json"
        self.write(rel, {"version": 1, "references": [], "donors": [
            {"id": "donor:a:federal", "jurisdiction": "federal", "returnReferences": [{"return_type": "AEC annual return", "year": "2024-25"}]},
            {"id": "donor:a:qld", "jurisdiction": "qld", "returnReferences": ecq}]})
        self.assertOk("money")
        self.edit(rel, lambda d: d["donors"][0]["returnReferences"].append({"return_type": "ECQ direct", "year": "2021-22"}))
        self.assertFails("money", "donor-disclosures.json has 1 non-AEC return references (HEAD 0)")


class SuppliersTests(Base):
    def profile(self, **over):
        good = {"total": 30.5, "count": 2, "contracts": [
            {"id": "CN1", "amount": 10.25, "start_date": "2025-07-01", "end_date": "2026-06-30",
             "url": "https://www.tenders.gov.au/Search/KeywordSearch?keyword=CN1"},
            {"id": "CN2", "amount": 20.25, "start_date": None, "end_date": None,
             "url": "https://www.tenders.gov.au/Search/KeywordSearch?keyword=CN2"}],
            "withheld": [{"id": "CN3", "amount": 9e9, "status": "value_under_review", "caveat": "AusTender lists ..."}]}
        return good | over

    def put_profile(self, profile):
        self.edit(f"{P}/suppliers/00.json", lambda d: d["profiles"].update({"s-0": profile}))

    def test_counted_contracts_must_reconcile_and_link_to_their_notice(self):
        self.put_profile(self.profile())
        self.assertOk("suppliers")
        # a withheld value leaking into the total (contracts-grants-001), a cancelled stub's placeholder date
        # (search-hubs-004) and the AusTender home page as the source (contracts-grants-007) each fail
        self.put_profile(self.profile(total=9000000030.5))
        self.assertFails("suppliers", "is not the sum of its counted contracts")
        bad = self.profile()
        bad["contracts"][1]["start_date"] = "1900-01-01"
        self.put_profile(bad)
        self.assertFails("suppliers", "counts a placeholder date")
        bad = self.profile()
        bad["contracts"][0]["url"] = "https://www.tenders.gov.au/"
        self.put_profile(bad)
        self.assertFails("suppliers", "links to the AusTender home page")
        self.put_profile(self.profile(withheld=[{"id": "CN3", "amount": 1, "status": "cancelled_at_source"}]))
        self.assertFails("suppliers", "without a recorded status and reason")

    def test_supplier_count_meta_is_held_to_the_same_ratio(self):
        self.edit(f"{P}/suppliers.json", lambda d: d["meta"].update(supplier_count=94))
        self.assertFails("suppliers", "supplier_count fell from 100 to 94")
        self.edit(f"{P}/suppliers.json", lambda d: d["meta"].update(supplier_count=95))
        self.assertOk("suppliers")

    def test_agencies_json_is_checked(self):
        self.edit(f"{P}/agencies.json", lambda d: truncate(d, "agencies", 17))
        self.assertFails("suppliers", "agencies.json agencies fell from 20 to 17")
        self.edit(f"{P}/agencies.json", lambda d: d.pop("meta"))
        self.assertFails("suppliers", "lacks 'meta'")

    def test_shard_count_under_ninety_percent_fails(self):
        for i in (0, 1):
            (self.root / f"{P}/suppliers/{i:02x}.json").unlink()
        self.assertOk("suppliers")  # 18 of 20 is exactly 90%
        (self.root / f"{P}/suppliers/02.json").unlink()
        self.assertFails("suppliers", "suppliers/ file count fell from 20 to 17")

    def test_agency_shard_count_under_ninety_percent_fails(self):
        for i in range(3):
            (self.root / f"{P}/agencies/a-{i:04x}.json").unlink()
        self.assertFails("suppliers", "agencies/ file count fell from 20 to 17")

    def test_changed_shard_that_does_not_parse_fails(self):
        self.write(f"{P}/suppliers/05.json", b'{"profiles": {"s-1":')
        self.assertFails("suppliers", "suppliers/05.json unreadable")

    def test_changed_agency_shard_that_does_not_parse_fails(self):
        self.write(f"{P}/agencies/a-0003.json", b"")
        self.assertFails("suppliers", "a-0003.json unreadable")

    def test_new_untracked_shard_is_parsed_too(self):
        self.write(f"{P}/suppliers/ff.json", b"garbage")
        self.assertFails("suppliers", "suppliers/ff.json unreadable")
        self.write(f"{P}/suppliers/ff.json", {"profiles": {"s-9": {}}})
        self.assertOk("suppliers")

    def test_changed_shard_with_no_content_fails(self):
        self.write(f"{P}/suppliers/06.json", {})
        self.assertFails("suppliers", "suppliers/06.json is empty")

    def test_files_that_are_not_shards_are_ignored(self):
        self.write(f"{P}/suppliers/notes.txt", b"not json")
        self.write(f"{P}/suppliers/README.json", b"not json")
        self.assertOk("suppliers")

    def test_shard_growth_passes(self):
        for i in range(0x14, 0x30):
            self.write(f"{P}/suppliers/{i:02x}.json", {"profiles": {f"s-{i}": {}}})
        self.assertOk("suppliers")

    def test_many_bad_shards_report_a_bounded_number_of_errors(self):
        for i in range(N):
            self.write(f"{P}/suppliers/{i:02x}.json", b"x")
        self.assertLessEqual(len(self.errs("suppliers")), 12)


class FirstsTests(Base):
    """people/firsts.json: the side file of first speeches and divisions the firsts group owns."""
    REL = f"{P}/people/firsts.json"

    def setUp(self):
        super().setUp()
        # the three-person fixture is under the real floor; the floor has its own test below
        floor = mock.patch.object(vd, "FIRSTS_MIN_PEOPLE", 3)
        floor.start()
        self.addCleanup(floor.stop)

    def doc(self, **people):
        roster = {"meta": {"people": 3}, "people": [{"name": "Avery Example", "pid": "90001"},
                                                    {"name": "Blair Sample", "pid": "90002"},
                                                    {"name": "Casey Specimen"}]}
        by_pid = {"90001": {"service_from": "2007-11-24",
                            "first_speech": {"date": "2008-02-12", "chamber": "representatives", "first": True,
                                             "slug": "speech-11"},
                            "first_division": {"date": "2008-02-13", "chamber": "representatives", "first": True,
                                               "source": "theyvoteforyou",
                                               "url": "https://theyvoteforyou.org.au/divisions/representatives/2008-02-13/1"}},
                  "90002": {"first_speech": {"date": "2011-08-16", "chamber": "senate", "slug": "speech-21"}}}
        by_name = {"Casey Specimen": {"first_speech": {"date": "2019-05-07", "chamber": "nsw_la", "slug": "speech-30"}}}
        by_pid.update(people)
        return roster, {"meta": {"schema": 1, "people": len(by_pid) + len(by_name),
                                 "coverage": {"speeches": {"representatives": "1995-06-01"},
                                              "divisions": {"representatives": "2006-02-07"}},
                                 "sources": {"speech": "Hansard", "divisions": {"theyvoteforyou": "They Vote For You"}}},
                        "by_pid": by_pid, "by_name": by_name}

    def publish(self, firsts=None):
        roster, doc = self.doc()
        self.files[f"{P}/parliamentarians.json"] = roster
        self.files[self.REL] = doc if firsts is None else firsts
        self.make()

    def test_a_file_neither_on_disk_nor_in_head_is_not_an_error_but_a_deleted_one_is(self):
        self.assertFalse((self.root / self.REL).exists())
        self.assertOk("firsts")
        self.publish()
        self.assertOk("firsts")
        (self.root / self.REL).unlink()
        self.assertFails("firsts", "deleted (HEAD has it)")

    def test_the_empty_seed_passes_and_the_first_export_replaces_it(self):
        _, doc = self.doc()
        seed = {**doc, "meta": {**doc["meta"], "people": 0}, "by_pid": {}, "by_name": {}}
        self.publish(seed)
        self.assertOk("firsts")
        self.write(self.REL, doc)
        self.assertOk("firsts")

    def test_an_export_under_the_floor_fails_and_the_untouched_seed_passes(self):
        _, doc = self.doc()
        seed = {**doc, "meta": {**doc["meta"], "people": 0}, "by_pid": {}, "by_name": {}}
        self.publish(seed)
        self.assertEqual(vd.FIRSTS_MIN_PEOPLE, 3)
        self.assertOk("firsts")                                   # the seed, byte for byte HEAD's
        # A broken first export: valid, empty, and not the seed's bytes.
        self.write(self.REL, {**seed, "meta": {**seed["meta"], "generated": "2026-11-17"}})
        self.assertFails("firsts", "0 people, under the floor of 3 for an export")
        del doc["by_pid"]["90002"]
        doc["meta"]["people"] = 2
        self.write(self.REL, doc)
        self.assertFails("firsts", "2 people, under the floor of 3 for an export")
        with mock.patch.object(vd, "FIRSTS_MIN_PEOPLE", 500):
            _, doc = self.doc()
            self.write(self.REL, doc)
            self.assertFails("firsts", "3 people, under the floor of 500 for an export")

    def test_the_real_floor_is_a_third_of_the_roster(self):
        self.assertEqual(SCRIPT.read_text().count("FIRSTS_MIN_PEOPLE = 500"), 1)

    def test_people_may_not_shrink_under_the_ratio(self):
        self.publish()
        _, doc = self.doc()
        del doc["by_pid"]["90002"]
        doc["meta"]["people"] = 2
        self.write(self.REL, doc)
        with mock.patch.object(vd, "FIRSTS_MIN_PEOPLE", 2):
            self.assertFails("firsts", "2 people, under 90% of HEAD's 3")

    def test_a_first_needs_an_entry_date_inside_its_chambers_record(self):
        self.publish()
        for edit, why in (
                (lambda d: d["by_pid"]["90001"].pop("service_from"), "no entry date"),
                (lambda d: d["by_pid"]["90001"].update(service_from="1990-03-24"), "entered before the record"),
                (lambda d: d["meta"]["coverage"]["divisions"].clear(), "no coverage start"),
                (lambda d: d["by_pid"]["90002"]["first_speech"].update(first=True), "no entry date, no coverage"),
                (lambda d: d["by_pid"]["90001"]["first_speech"].update(first=False), "first is true or absent"),
        ):
            with self.subTest(why):
                _, doc = self.doc()
                edit(doc)
                self.write(self.REL, doc)
                self.assertFails("firsts", "marked first without an entry date")

    def test_people_must_be_in_the_roster_and_counted(self):
        self.publish()
        _, doc = self.doc(**{"99999": {"first_speech": {"date": "2020-02-04", "chamber": "senate", "slug": "speech-9"}}})
        self.write(self.REL, doc)
        self.assertFails("firsts", "1 people are not in the roster on disk")
        _, doc = self.doc()
        doc["by_name"]["Avery Example"] = doc["by_name"].pop("Casey Specimen")   # a row with a pid, under its name
        self.write(self.REL, doc)
        self.assertFails("firsts", "not in the roster on disk")
        _, doc = self.doc()
        doc["meta"]["people"] = 7
        self.write(self.REL, doc)
        self.assertFails("firsts", "meta.people is 7 but the file holds 3")

    def test_each_fact_needs_its_document_or_named_source(self):
        self.publish()
        for edit, needle in (
                (lambda d: d["by_pid"]["90001"]["first_speech"].update(slug="legal-3"), "no speech document"),
                (lambda d: d["by_pid"]["90001"]["first_division"].update(url="http://example.org/x"), "no named source"),
                (lambda d: d["by_pid"]["90001"]["first_division"].update(source="unnamed"), "no named source"),
                (lambda d: d["by_pid"]["90002"]["first_speech"].pop("chamber"), "no date or chamber"),
                (lambda d: d["by_pid"].update({"90002": {}}), "holds neither fact"),
                (lambda d: d["meta"].update(schema=2), "meta.schema is 2"),
        ):
            with self.subTest(needle):
                _, doc = self.doc()
                edit(doc)
                self.write(self.REL, doc)
                self.assertFails("firsts", needle)


class SpeakersTests(Base):
    def test_speakers_must_be_at_least_95_percent(self):
        self.write(f"{P}/speakers.json", self.load(f"{P}/speakers.json")[:95])
        self.assertOk("speakers")
        self.write(f"{P}/speakers.json", self.load(f"{P}/speakers.json")[:94])
        self.assertFails("speakers", "speakers.json rows fell from 100 to 94")

    def test_empty_array_fails(self):
        self.write(f"{P}/speakers.json", [])
        self.assertFails("speakers", "is empty")

    def test_scalar_document_is_rejected(self):
        self.write(f"{P}/speakers.json", b"42")
        self.assertTrue(self.errs("speakers"))
        self.write(f"{P}/speakers.json", b'"text"')
        self.assertFails("speakers", "not an array, object or count")


class NonPersonNameTests(Base):
    """speeches-press-011, members-electorates-005/008: labels and Handbook brackets are not names."""

    def test_a_non_person_speaker_fails(self):
        self.edit(f"{P}/speakers.json", lambda d: d.append(["Government members", 56]))
        self.assertFails("speakers", "non-person name(s): Government members")
        # a label HEAD already has is not new (the export that drops it clears it for good)
        self.git("add", "--", f"{P}/speakers.json")
        self.git("-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false",
                 "commit", "-q", "-m", "label committed")
        self.assertOk("speakers")

    def test_a_non_person_roster_row_fails_unless_its_drop_is_under_review(self):
        self.edit(f"{P}/parliamentarians.json", lambda d: d["people"].append({"name": "Mr", "speeches": 2}))
        self.assertFails("people", "non-person row(s) with no reviewed drop: Mr")
        self.write("scripts/roster_accept.json", {"drop": {"Mr": {"row": {"name": "Mr", "speeches": 2}}}})
        self.assertOk("people")

    def test_a_new_unfolded_state_spelling_twin_fails(self):
        # members-electorates-011: 'Hugh Mcdermott' beside 'Hugh McDermott', same seat.
        seat = [{"jurisdiction": "nsw", "chamber": "nsw_la", "electorate": "Prospect"}]
        def add(d):
            d["people"] += [dict(name="Ann McExample", speeches=900, states=["nsw"], chambers=["nsw_la"], first=2015, last=2026, representation=seat),
                            dict(name="Ann Mcexample", speeches=9, states=["nsw"], chambers=["nsw_la"], first=2015, last=2016, representation=seat)]
        self.edit(f"{P}/parliamentarians.json", add)
        self.assertFails("people", "unfolded state spelling twin(s): Ann Mcexample")

    def test_a_new_long_representation_state_fails(self):
        # members-electorates-010: senators stored 'QUEENSLAND' where every other seat holds 'QLD'.
        self.edit(f"{P}/parliamentarians.json", lambda d: d["people"].append(dict(name="Sam Senator", speeches=5,
            representation=[{"jurisdiction": "federal", "chamber": "senate", "electorate": "Queensland", "state": "QUEENSLAND"}])))
        self.assertFails("people", "not a state code: Sam Senator QUEENSLAND")

    def test_a_handbook_bracket_as_a_pay_name_fails(self):
        def bracket(d):
            d["people"][next(iter(d["people"]))]["name"] = "formerly Martin Sullivan"
        self.edit(f"{P}/pay.json", bracket)
        self.assertFails("pay", "from a Handbook bracket")


class TaxCharityTests(Base):
    TC = f"{P}/entities/tax-charity"

    def test_counts_held_to_ninety_percent(self):
        self.edit(f"{self.TC}/index.json", lambda d: d["meta"]["counts"].update(abns_written=900))
        self.assertOk("taxcharity")
        self.edit(f"{self.TC}/index.json", lambda d: d["meta"]["counts"].update(abns_written=899))
        self.assertFails("taxcharity", "abns_written fell from 1,000 to 899")

    def test_zero_count_fails(self):
        self.edit(f"{self.TC}/index.json", lambda d: d["meta"]["counts"].update(ato=0))
        self.assertFails("taxcharity", "counts.ato is empty")

    def test_missing_caveats_fails(self):
        self.edit(f"{self.TC}/index.json", lambda d: d["meta"].pop("caveats"))
        self.assertFails("taxcharity", "lacks 'meta.caveats'")

    def test_names_file_must_keep_its_names(self):
        self.edit(f"{self.TC}/names.json", lambda d: truncate(d, "by_name", 17))
        self.assertFails("taxcharity", "by_name fell from 20 to 17")

    def test_shard_files_below_ninety_percent_fail(self):
        for i in range(10, 20):
            (self.root / self.TC / f"{i:02d}.json").unlink()
        self.assertOk("taxcharity")   # exactly 90% of HEAD's shards is still fine
        (self.root / self.TC / "20.json").unlink()
        self.assertFails("taxcharity", "file count fell from 100 to 89")

    def test_changed_shard_that_does_not_parse_fails(self):
        self.write(f"{self.TC}/42.json", b"{oops")
        self.assertFails("taxcharity", "unreadable")

    def test_index_and_names_are_not_counted_as_shards(self):
        for i in range(100):
            (self.root / self.TC / f"{i:02d}.json").unlink()
        self.assertFails("taxcharity", "has no files matching")


class ExpensesTests(Base):
    def _people(self, d, person):
        d["people"]["10000"] = person

    def test_categories_plus_net_adjustments_reconcile(self):
        self.edit(f"{P}/expenses.json", lambda d: self._people(d, {
            "total": 14480101, "by_category": [["Office", 14000000], ["Travel", 489407]], "net_adjustments": -9306}))
        self.assertOk("expenses")
        self.edit(f"{P}/expenses.json", lambda d: self._people(d, {"total": -645, "by_category": [], "net_adjustments": -645}))
        self.assertOk("expenses")

    def test_categories_that_do_not_reconcile_fail(self):
        self.edit(f"{P}/expenses.json", lambda d: self._people(d, {
            "total": 14480101, "by_category": [["Office", 14000000], ["Travel", 489407]]}))
        self.assertFails("expenses", "person 10000: by_category plus net_adjustments is +9,306 from the total")

    def test_a_person_id_the_apps_cannot_read_holds_the_group(self):
        # 23 Nov 2026: one `aph_25813` key and every shipped app refused the whole people map.
        def provisional(d):
            d["people"]["aph_25813"] = {"v": 1}
            d["names"]["vanessa bleyer"] = "aph_25813"
        self.edit(f"{P}/expenses.json", provisional)
        self.assertFails("expenses", "people has 1 key(s) the apps cannot read (not all digits): aph_25813")
        self.assertFails("expenses", "names has 1 value(s) the apps cannot read (not all digits): vanessa bleyer -> aph_25813")

    def test_a_name_that_points_at_nobody_holds_the_group(self):
        self.edit(f"{P}/expenses.json", lambda d: d["names"].update({"gone": "19999"}))
        self.assertFails("expenses", "names points at 1 id(s) that people does not hold: 19999")


class FitsTests(Base):
    REG = {"registrant": "RICHARDSON COUTTS PTY LTD", "from": "2024-03-06", "to": "2023-12-31", "status": "ceased"}

    def test_inverted_interval_without_note_fails_and_with_note_passes(self):
        self.edit(f"{P}/fits.json", lambda d: d["by_entity"].update({"richardson coutts": [dict(self.REG)]}))
        self.assertFails("fits", "by_entity richardson coutts: 2024-03-06 to 2023-12-31 is inverted and has no date_note")
        self.edit(f"{P}/fits.json", lambda d: d["by_entity"].update({"richardson coutts": [dict(self.REG, date_note="n")]}))
        self.assertOk("fits")


class AccessTests(Base):
    def test_meeting_dated_after_the_export_fails(self):
        def future(d):
            d["meta"]["generated"] = "2026-10-18T00:00:00Z"
            d["ministers"]["k1"] = {"recent": [{"date": "2026-12-09", "org": "Full Stop Australia"}]}
        self.edit(f"{P}/access.json", future)
        self.assertFails("access", "minister k1 has a meeting dated 2026-12-09 after the export (2026-10-18)")

    def test_meetings_up_to_the_export_date_pass(self):
        def past(d):
            d["meta"]["generated"] = "2026-10-18T00:00:00Z"
            d["ministers"]["k1"] = {"recent": [{"date": "2026-10-18"}, {"date": "2026-06-29"}]}
            d["donors"]["k2"] = {"meetings": [{"date": "2025-10-01"}]}
        self.edit(f"{P}/access.json", past)
        self.assertOk("access")


class InterestsTests(Base):
    def test_index_that_lists_a_person_without_a_file_fails(self):
        (self.root / f"{P}/interests/10003.json").unlink()
        self.assertFails("interests", "index lists 10003 but 10003.json is missing")

    def test_changed_person_file_that_does_not_parse_fails(self):
        self.write(f"{P}/interests/n-p4.json", b'{"name": "N4", ')
        self.assertFails("interests", "interests/n-p4.json unreadable")

    def _person(self, *descriptions):
        return {"name": "P2", "buckets": {"shareholdings": {"count": len(descriptions), "items": [
            {"holder": "self", "description": d, "kind": "statement"} for d in descriptions]}}}

    def test_changed_person_file_with_a_nil_answer_or_share_fragment_fails(self):
        for desc in ("No", "No.", ".", "100%"):
            self.write(f"{P}/interests/10002.json", self._person("Medibank", desc))
            self.assertFails("interests", f"publishes a placeholder interest {desc!r}")

    def test_real_interests_and_unchanged_files_pass(self):
        self.write(f"{P}/interests/10002.json", self._person("Medibank", "Nobel Ltd", "Windsor, unit; 100%"))
        self.assertOk("interests")
        # a placeholder already committed at HEAD is not re-reported while the export is unchanged
        self.files[f"{P}/interests/10002.json"] = self._person("No")
        self.make()
        self.assertOk("interests")

    def test_changed_numeric_person_file_that_does_not_parse_fails(self):
        self.write(f"{P}/interests/10001.json", b"")
        self.assertFails("interests", "interests/10001.json unreadable")

    def test_index_shrinking_under_ninety_percent_fails(self):
        def cut(d, keep):
            d["people"] = dict(list(d["people"].items())[:keep])
        self.edit(f"{P}/interests/index.json", lambda d: cut(d, 18))
        self.assertOk("interests")
        self.edit(f"{P}/interests/index.json", lambda d: cut(d, 17))
        self.assertFails("interests", "people fell from 20 to 17")

    def test_index_key_dropped_fails(self):
        self.edit(f"{P}/interests/index.json", lambda d: d.pop("_by_name"))
        self.assertFails("interests", "lacks '_by_name'")

    def test_broken_index_stops_early_without_a_traceback(self):
        self.write(f"{P}/interests/index.json", b"{")
        self.assertEqual(len(self.errs("interests")), 1)

    def test_person_files_deleted_below_ninety_percent_fail(self):
        for pid in ("10000", "10001", "10002"):
            (self.root / f"{P}/interests/{pid}.json").unlink()
        self.assertTrue(any("file count fell" in e for e in self.errs("interests")))

    def test_a_new_file_under_a_reviewed_provisional_id_fails(self):
        # members-electorates-012: Vanessa Bleyer files under 11065, not aph_25813.
        self.write(f"{P}/interests/aph_25813.json", {"name": "Vanessa Bleyer", "total": 1})
        self.edit(f"{P}/interests/index.json", lambda d: d["people"].update({"aph_25813": {"name": "Vanessa Bleyer", "total": 1}}))
        self.assertFails("interests", "interests filed under provisional id aph_25813; the reviewed id is 11065")

    def test_a_provisional_id_head_already_has_is_not_a_new_fault(self):
        self.files[f"{P}/interests/aph_25813.json"] = {"name": "Vanessa Bleyer", "total": 1}
        index = self.files[f"{P}/interests/index.json"]
        index["people"]["aph_25813"] = {"name": "Vanessa Bleyer", "total": 1}
        self.make()
        self.edit(f"{P}/interests/index.json", lambda d: d["_meta"].update({"generated": "2026-11-11"}))
        self.assertOk("interests")

    def test_recent_and_ties_files_are_parsed_when_changed(self):
        self.write(f"{P}/interests/recent.json", b"[")
        self.assertFails("interests", "interests/recent.json unreadable")

    def test_new_person_with_good_file_passes(self):
        self.write(f"{P}/interests/n-new.json", {"name": "New", "buckets": {}})
        self.assertOk("interests")


class GrantsTests(Base):
    FED = f"{P}/grants/federal"
    IDX = f"{P}/graph/grants.federal.json"

    def test_missing_or_unreadable_seat_page_fails(self):
        page = f"{self.FED}/seats/bass.json"
        (self.root / page).unlink()
        self.assertFails("grants", "bass.json unreadable or missing")
        self.write(page, b"{")
        self.assertFails("grants", "bass.json unreadable or missing")

    def test_seat_totals_count_and_metadata_must_equal_index(self):
        for key, value, message in (("t", 31, "does not match the seat index"),
                                    ("c", 3, "does not match the seat index"),
                                    ("meta", {"source_fetched": "another load"}, "metadata does not match")):
            with self.subTest(key=key):
                page = f"{self.FED}/seats/bass.json"
                good = self.load(page)
                self.edit(page, lambda d: d.update({key: value}))
                self.assertFails("grants", message)
                self.write(page, good)

    def test_a_seat_page_kept_from_an_earlier_night_differs_only_by_its_stamp(self):
        # export_step.sh puts back a seat page whose grants did not change, so it keeps the older stamp.
        page = f"{self.FED}/seats/bass.json"
        self.edit(page, lambda d: d.update({"meta": {**d["meta"], "generated": "an earlier night"}}))
        self.assertOk("grants")
        self.edit(page, lambda d: d.update({"meta": {**d["meta"], "source_fetched": "another load"}}))
        self.assertFails("grants", "metadata does not match")

    def test_seat_grant_sum_count_sort_and_required_fields_are_checked(self):
        page = f"{self.FED}/seats/bass.json"
        good = self.load(page)
        cases = [
            (lambda d: d["grants"][0].update(v=21), "sum/count"),
            (lambda d: d["grants"].pop(), "expected 2"),
            (lambda d: d["grants"].reverse(), "not sorted"),
            (lambda d: d["grants"][0].pop("pid"), "missing required fields"),
            (lambda d: d["grants"][0].update(el="Other seat"), "seat/state"),
            (lambda d: d["grants"][0].update(v=float("nan")), "finite value"),
            (lambda d: d["grants"][1].update(id="GA0"), "duplicates grant"),
            (lambda d: d.update(next="/grants/federal/seats/bass.json"), "invalid next"),
        ]
        for edit, message in cases:
            with self.subTest(message=message):
                self.edit(page, edit)
                self.assertFails("grants", message)
                self.write(page, good)

    def test_complete_paged_seat_and_cross_page_sort(self):
        page = f"{self.FED}/seats/bass.json"
        first = self.load(page)
        row = first["grants"][0]
        first.update(c=501, t=501, next="/grants/federal/seats/bass-2.json",
                     grants=[dict(row, id=f"GA{i}", v=1) for i in range(500)])
        last = dict(first, page=2, next=None, grants=[dict(row, id="GA500", v=1)])
        self.edit(self.IDX, lambda d: d["electorates"][0].update(c=501, t=501))
        self.write(page, first)
        self.write(f"{self.FED}/seats/bass-2.json", last)
        self.assertOk("grants")
        self.edit(f"{self.FED}/seats/bass-2.json", lambda d: d["grants"][0].update(v=2))
        self.assertFails("grants", "not sorted")
        (self.root / f"{self.FED}/seats/bass-2.json").unlink()
        self.assertFails("grants", "bass-2.json unreadable or missing")

    def test_zero_grant_index_entry_is_rejected_even_with_a_matching_empty_slice(self):
        self.edit(self.IDX, lambda d: d["electorates"][0].update(c=0, t=0))
        self.edit(f"{self.FED}/seats/bass.json", lambda d: d.update(c=0, t=0, grants=[]))
        self.assertFails("grants", "seat Bass has 0 matched grants; omit it from the index")

    def test_nonempty_zero_dollar_total_is_valid(self):
        self.edit(self.IDX, lambda d: d["electorates"][0].update(t=0))
        self.edit(f"{self.FED}/seats/bass.json", lambda d: d.update(t=0, grants=[dict(g, v=0) for g in d["grants"]]))
        self.assertOk("grants")

    def test_orphan_page_is_rejected(self):
        self.write(f"{self.FED}/seats/bass-2.json", {})
        self.assertFails("grants", "unlinked pages")

    def test_source_cents_reconcile_with_index_rounded_once(self):
        self.edit(f"{self.FED}/seats/bass.json", lambda d: d["grants"][0].update(v=20.49))
        self.assertOk("grants")
        self.edit(f"{self.FED}/seats/bass.json", lambda d: d["grants"][0].update(v=20.51))
        self.assertFails("grants", "sum/count")

    def test_changed_shard_that_does_not_parse_fails(self):
        self.write(f"{self.FED}/shard-03.json", b"{")
        self.assertFails("grants", "shard-03.json unreadable")

    def test_changed_program_file_that_does_not_parse_fails(self):
        self.write(f"{self.FED}/programs/go4.json", b"")
        self.assertFails("grants", "programs/go4.json unreadable")

    def test_shard_files_below_ninety_percent_fail(self):
        (self.root / f"{self.FED}/shard-00.json").unlink()
        self.assertFails("grants", "says 10 shards but")  # 9 of 10 is exactly 90%, but meta.shards disagrees
        self.edit(self.IDX, lambda d: d["meta"].update(shards=9))
        self.edit(f"{self.FED}/seats/bass.json", lambda d: d["meta"].update(shards=9))
        self.assertOk("grants")
        (self.root / f"{self.FED}/shard-01.json").unlink()
        self.assertFails("grants", "grants/federal/ file count fell from 10 to 8")

    def test_meta_shards_must_match_the_files(self):
        self.edit(self.IDX, lambda d: d["meta"].update(shards=12))
        self.assertFails("grants", "says 12 shards but")

    def test_listed_program_without_a_file_fails(self):
        (self.root / f"{self.FED}/programs/go5.json").unlink()
        self.assertFails("grants", "programs/go5.json is missing")

    def test_every_listed_award_keeps_its_value_and_a_real_title(self):
        # search-hubs-008: a $0.00 GrantConnect award is published as 0, never dropped
        good = {"abn-3": {"n": "R", "grants": [{"id": "GA14347", "v": 0}, {"id": "GA1", "v": 12.5, "n": "Rent"}]}}
        self.write(f"{self.FED}/shard-03.json", good)
        self.assertOk("grants")
        self.write(f"{self.FED}/shard-03.json", {"abn-3": {"n": "R", "grants": [{"id": "GA14347"}]}})
        self.assertFails("grants", "award GA14347 has no value")
        # search-hubs-017: a QLD placeholder title falls back to the program name at export
        self.write(f"{P}/grants/qld/shard-03.json", {"abn-3": {"n": "R", "grants": [{"id": "qld-1", "v": 5, "n": "N/A"}]}})
        self.assertFails("grants", "award qld-1 is titled 'N/A'")

    def test_extra_program_files_are_harmless(self):
        self.write(f"{self.FED}/programs/stale.json", {"id": "x"})
        self.assertOk("grants")

    def test_program_notes_rule_a_named_federal_program_must_stay_in_the_index(self):
        def drop(d):
            d["programs"] = [p for p in d["programs"] if p["id"] != "GO7"]
        self.edit(self.IDX, drop)
        self.assertFails("grants", "program-notes.json names federal programs missing")
        self.assertTrue(any("GO7" in e for e in self.errs("grants")))

    def test_program_notes_rule_ignores_other_jurisdictions_and_other_programs(self):
        def drop(d):
            d["programs"] = [p for p in d["programs"] if p["id"] not in ("GO3", "GO4")]
        self.edit(self.IDX, drop)
        self.edit(self.IDX, lambda d: d["meta"].update(shards=10))
        self.assertFalse(any("program-notes" in e for e in self.errs("grants")))

    def test_absent_or_broken_notes_file_is_not_this_groups_problem(self):
        (self.root / f"{P}/grants/program-notes.json").unlink()
        self.assertOk("grants")
        self.write(f"{P}/grants/program-notes.json", b"{")
        self.assertOk("grants")

    def test_index_that_loses_programs_fails(self):
        self.edit(self.IDX, lambda d: truncate(d, "programs", 15))
        self.assertTrue(any("programs fell from 20 to 15" in e for e in self.errs("grants")))

    def test_growth_of_programs_and_shards_passes(self):
        def grow(d):
            d["programs"] += [{"id": f"GOX{i}", "key": f"gox{i}"} for i in range(5)]
            d["meta"]["shards"] = 12
        self.edit(self.IDX, grow)
        self.edit(f"{self.FED}/seats/bass.json", lambda d: d["meta"].update(shards=12))
        for i in range(5):
            self.write(f"{self.FED}/programs/gox{i}.json", {"id": f"GOX{i}"})
        for i in (10, 11):
            self.write(f"{self.FED}/shard-{i}.json", {"abn-x": {}})
        self.assertOk("grants")

    def test_program_without_a_key_fails(self):
        self.edit(self.IDX, lambda d: d["programs"].append({"id": "GO99"}))
        self.assertFails("grants", "index lists program GO99")


class CommandLineTests(Base):
    def run_main(self, *groups):
        out, err = io.StringIO(), io.StringIO()
        with mock.patch.object(sys, "argv", ["validate_data.py", *groups]):
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                rc = vd.main()
        return rc, out.getvalue(), err.getvalue()

    def test_all_good_prints_ok_lines_and_exits_zero(self):
        rc, out, _ = self.run_main("money", "grants", "speakers")
        self.assertEqual(rc, 0)
        self.assertEqual(out.splitlines(), ["ok   money", "ok   grants", "ok   speakers"])

    def test_exit_status_is_the_number_of_failing_groups(self):
        self.edit(f"{P}/graph/money.json", lambda d: truncate(d, "nodes", 5))
        self.write(f"{P}/speakers.json", b"[")
        rc, out, _ = self.run_main("money", "fits", "speakers")
        self.assertEqual(rc, 2)
        lines = out.splitlines()
        self.assertTrue(lines[0].startswith("FAIL money: "), lines)
        self.assertIn("nodes fell from 20 to 5", lines[0])
        self.assertEqual(lines[1], "ok   fits")
        self.assertTrue(lines[2].startswith("FAIL speakers: "), lines)

    def test_unknown_group_is_refused(self):
        rc, out, err = self.run_main("nope")
        self.assertEqual((rc, out), (64, ""))
        self.assertIn("money", err)

    def test_all_new_groups_run_in_one_call(self):
        rc, out, _ = self.run_main(*GROUPS)
        self.assertEqual((rc, len(out.splitlines())), (0, len(GROUPS)))


class RealTreeTests(unittest.TestCase):
    """The default ROOT is still this repo, and the committed data passes."""

    def test_default_root_is_the_repo(self):
        self.assertEqual(vd.ROOT, Path(__file__).resolve().parents[2])

    @unittest.skipUnless((vd.ROOT / P / "graph" / "money.json").exists(), "no portal data in this checkout")
    def test_committed_data_passes_every_new_group(self):
        # pathspec * crosses directories, so this is every JSON file under portal/public
        dirty = subprocess.run(["git", "status", "--porcelain", "--", f"{P}/*.json"], cwd=vd.ROOT,
                               capture_output=True, text=True)
        if dirty.returncode != 0 or dirty.stdout.strip():
            self.skipTest("working tree has uncommitted data changes; this test is for clean checkouts")
        for g in GROUPS:
            with self.subTest(g):
                self.assertEqual(vd.CHECKS[g](), [])



class SenateVideoTests(Base):
    """video/senate.json accumulates links to the Senate's own uploads; it never shrinks or repoints."""
    REL = f"{P}/video/senate.json"

    def setUp(self):
        super().setUp()
        row = lambda vid, kind="question_time", **extra: {"id": vid, "title": "Senate Question Time, 15 October 2026", "published": "2026-10-16T01:00:00+00:00",
                                                           "kind": kind, "date": "2026-10-15", "chamber": "senate", **extra, "url": f"https://www.youtube.com/watch?v={vid}"}
        self.files[self.REL] = {"meta": {"schema": 1}, "videos": [row("aaaaaaaaaaa"), row("bbbbbbbbbbb", "first_speech", person_slug="jane-quill")]}
        self.make()

    def test_good_file_passes(self):
        self.assertOk("video")

    def test_a_shrunk_file_fails(self):
        self.edit(self.REL, lambda d: d["videos"].pop())
        self.assertFails("video", "videos")

    def test_rows_that_repeat_repoint_or_misname_fail(self):
        self.edit(self.REL, lambda d: d["videos"].append(dict(d["videos"][0])))
        self.assertFails("video", "repeats")
        self.make()
        self.edit(self.REL, lambda d: d["videos"][0].update(url="https://example.invalid/video"))
        self.assertFails("video", "watch page")
        self.make()
        self.edit(self.REL, lambda d: d["videos"][0].update(person_slug="jane-quill"))
        self.assertFails("video", "not a first speech")

    def test_a_weekend_question_time_fails(self):
        # speeches-press-008: 'Senate Question Time, 2 March 2025' was the Monday 2 March 2026 sitting.
        self.edit(self.REL, lambda d: d["videos"][0].update(date="2025-03-02"))
        self.assertFails("video", "to a weekend")
        self.make()
        self.edit(self.REL, lambda d: d["videos"][0].update(date="2026-03-02"))
        self.assertOk("video")

    def test_a_first_speech_whose_titled_date_was_not_read_fails(self):
        # speeches-press-009: 'First speech: Senator Babet - 3 August, 2022' was left undated.
        self.edit(self.REL, lambda d: d["videos"][1].update(title="First speech: Senator Babet - 3 August, 2022", date=None))
        self.assertFails("video", "titled date was not parsed")
        self.make()
        self.edit(self.REL, lambda d: d["videos"][1].update(title="First speech: Senator Babet", date=None))
        self.assertOk("video")


class DivisionRecordRulesTests(unittest.TestCase):
    """division_record_rules: the per-shard publication rules check_divisions applies."""

    OFFICES = {"pres", "dpres", "spk", "cwm"}
    PLACEHOLDERS = {"No motion text available"}
    CORRECTION = {"id": "federal-senate-1", "field": "result", "from": "affirmative", "to": "negative",
                  "evidence_url": "https://data.openaustralia.org.au/scrapedxml/senate_debates/2014-07-09.xml",
                  "evidence": "divisioncount ayes 37, noes 37", "finding": "divisions-votes-002",
                  "reviewed": "2026-11-10"}

    def record(self, **over):
        base = {"key": "federal-senate-1", "jurisdiction": "federal", "house": "senate", "ayes": 37, "noes": 37,
                "result": "negative", "question": "That the motion be agreed to.",
                "members": [{"name": "A", "vote": "aye", "office": "PRES"}, {"name": "B", "vote": "no", "party": "Labor"}],
                "_meta": {}}
        base.update(over)
        return base

    def errs(self, record, keys=("federal-senate-1", "federal-senate-2"), reviewed=None):
        reviewed = {(self.CORRECTION["id"], "result"): self.CORRECTION} if reviewed is None else reviewed
        return vd.division_record_rules(record, set(keys), reviewed, self.OFFICES, self.PLACEHOLDERS)

    def test_a_clean_record_passes(self):
        self.assertEqual(self.errs(self.record()), [])
        # A House or state tie needs the casting vote, so either result passes.
        self.assertEqual(self.errs(self.record(house="representatives", result="affirmative")), [])
        self.assertEqual(self.errs(self.record(jurisdiction="nsw", house="nsw_lc", result="affirmative")), [])

    def test_each_rule_fails(self):
        cases = [
            (self.record(members=[{"name": "A", "vote": "aye", "party": "PRES"}]), "office code"),
            (self.record(question="No motion text available"), "placeholder"),
            (self.record(result="affirmative"), "disagrees with its tally"),  # Senate tie
            (self.record(ayes=75, noes=74, house="representatives"), "disagrees with its tally"),
            (self.record(ayes=5, noes=25, jurisdiction="nsw", house="nsw_lc", result="affirmative"), "disagrees"),
            (self.record(_meta={"duplicate_of": "federal-senate-9"}), "duplicate_of"),
            (self.record(_meta={"duplicate_of": "federal-senate-1"}), "duplicate_of"),
            (self.record(_meta={"corrections": [dict(self.CORRECTION, to="tied")]}), "not in scripts/corrections"),
        ]
        for record, needle in cases:
            with self.subTest(needle=needle):
                errs = self.errs(record)
                self.assertEqual(len(errs), 1, errs)
                self.assertIn(needle, errs[0])

    def test_a_carried_correction_that_matches_the_file_passes(self):
        carried = {k: self.CORRECTION[k] for k in ("field", "from", "to", "finding", "evidence_url", "reviewed")}
        self.assertEqual(self.errs(self.record(_meta={"corrections": [carried], "duplicate_of": "federal-senate-2"})), [])
        self.assertTrue(self.errs(self.record(_meta={"corrections": [carried]}), reviewed={}))


    def test_a_retained_record_skips_only_the_tally_rule(self):
        retained = {"refresh_retained": True}
        # nsw-lc-2025-12-23-23 style: a retained shard whose tally disagrees passes.
        self.assertEqual(self.errs(self.record(ayes=5, noes=25, jurisdiction="nsw", house="nsw_lc",
                                               result="affirmative", _meta=dict(retained))), [])
        cases = [
            (self.record(members=[{"name": "A", "vote": "aye", "party": "PRES"}], _meta=dict(retained)), "office code"),
            (self.record(question="No motion text available", _meta=dict(retained)), "placeholder"),
            (self.record(_meta={**retained, "duplicate_of": "federal-senate-9"}), "duplicate_of"),
            (self.record(_meta={**retained, "corrections": [dict(self.CORRECTION, to="tied")]}), "not in scripts/corrections"),
        ]
        for record, needle in cases:
            with self.subTest(needle=needle):
                errs = self.errs(record)
                self.assertEqual(len(errs), 1, errs)
                self.assertIn(needle, errs[0])


class DivisionTallyProvenanceTests(unittest.TestCase):
    """The nightly must accept recount evidence without trusting a finding label."""

    @classmethod
    def setUpClass(cls):
        from scripts import division_tallies
        cls.tallies = division_tallies
        cls.doc = division_tallies.load()
        cls.proof = next(p for p in cls.doc['divisions'].values()
                         if all(a != b for a, b in zip(p['before'], p['after'])))
        cls.record = json.loads((division_tallies.ROOT /
            f"portal/public/divisions/division-{cls.proof['key']}.json").read_text())
        cls.carried = division_tallies.correction(cls.proof, 'ayes', cls.doc)

    def setUp(self):
        self.record = copy.deepcopy(type(self).record)
        self.record['_meta']['corrections'] = [copy.deepcopy(self.carried)]

    def errs(self, record=None):
        record = self.record if record is None else record
        keys = {record['key'], record.get('_meta', {}).get('duplicate_of')}
        return vd.division_record_rules(record, keys, {}, DivisionRecordRulesTests.OFFICES,
                                       DivisionRecordRulesTests.PLACEHOLDERS)

    def test_exact_carried_recount_passes_without_legacy_registration(self):
        self.assertEqual(self.errs(), [])

    def test_a_known_finding_without_its_recount_proof_is_rejected(self):
        doc = {**self.doc, 'divisions': {}}
        with mock.patch.object(self.tallies, 'load', return_value=doc):
            self.assertTrue(self.errs())
        self.assertEqual(self.errs(), [])

    def test_tampered_provenance_cannot_piggyback_on_a_valid_carried_correction(self):
        for field, value in [('from', self.carried['from'] + 1), ('to', self.carried['to'] + 1),
                             ('evidence_url', 'https://example.invalid/unproved'),
                             ('finding', 'unproved'), ('reviewed', '1900-01-01')]:
            with self.subTest(field=field):
                bad = {**self.carried, field: value}
                self.record['_meta']['corrections'] = [self.carried, bad]
                self.assertEqual(len(self.errs()), 1)
        self.record['_meta']['corrections'] = [{**self.carried, 'unreviewed': True}]
        self.assertTrue(self.errs())

    def test_published_values_identity_and_entire_roll_must_still_match(self):
        cases = [('key', 'federal-senate-unproved'), ('date', '1900-01-01'),
                 ('house', 'unproved'), ('source_url', 'https://example.invalid/unproved'),
                 ('ayes', self.proof['after'][0] + 1), ('noes', self.proof['after'][1] + 1)]
        for field, value in cases:
            with self.subTest(field=field):
                record = copy.deepcopy(self.record)
                record[field] = value
                self.assertTrue(self.errs(record))
        for field, value in [('person_id', 'tvfy_unproved'), ('name', 'Unproved person'), ('vote', 'paired')]:
            with self.subTest(member_field=field):
                record = copy.deepcopy(self.record)
                record['members'][0][field] = value
                self.assertTrue(self.errs(record))

    def test_noop_tally_is_not_a_reviewed_correction(self):
        proof = next(p for p in self.doc['divisions'].values() if p['before'][0] == p['after'][0])
        record = json.loads((self.tallies.ROOT / f"portal/public/divisions/division-{proof['key']}.json").read_text())
        record['_meta']['corrections'] = [self.tallies.correction(proof, 'ayes', self.doc)]
        self.assertTrue(self.errs(record))

    def test_refresh_retention_does_not_bypass_unproved_corrections(self):
        self.record['_meta']['refresh_retained'] = True
        self.record['_meta']['corrections'] = [{**self.carried, 'finding': 'unproved'}]
        self.assertTrue(self.errs())



class BillDocShapeTests(unittest.TestCase):
    """validate_data.bill_doc_errors: the shape rules from data cleanup wave 1 (bills)."""
    GOOD = {"key": "au-federal-s1062", "status": "negatived", "sponsor": "WHISH-WILSON, Sen Peter",
            "sponsor_party": "Greens", "portfolio": None,
            "sponsors": [{"name": "WHISH-WILSON, Sen Peter", "person_id": "10780", "party": "Greens"},
                         {"name": "HANSON, Sen Pauline", "person_id": "10280", "party": "One Nation"}],
            "key_dates": [{"stage": "second_reading", "house": "senate", "date": "2017-03-20"},
                          {"stage": "royal_assent", "house": None, "date": "2017-03-21"}]}

    def errs(self, **change):
        return vd.bill_doc_errors({**copy.deepcopy(self.GOOD), **change})

    def test_a_clean_bill_passes(self):
        self.assertEqual(self.errs(), [])

    def test_each_defect_fails(self):
        cases = {
            "not a known party": {"sponsor_party": "independent candidate for the federal seat of Bass, Tas"},
            "HTML entity": {"sponsor": "O&#39;CONNOR, Brendan, MP"},
            "published as the portfolio": {"portfolio": "(s) ENTSCH, Warren, MP"},
            "is not a chamber": {"key_dates": [{"stage": "royal_assent", "house": "Assent", "date": "2017-03-21"}]},
            "published vocabulary": {"status": "defeated"},
            "sponsors[1].party": {"sponsors": [self.GOOD["sponsors"][0], {"name": "X", "party": "xx"}]},
        }
        for needle, change in cases.items():
            with self.subTest(needle=needle):
                self.assertTrue(any(needle in e for e in self.errs(**change)), self.errs(**change))


class StateBillShapeTests(unittest.TestCase):
    """state_bill_shape_errors: the record-level rules for bills-act and bills-tas."""

    def bill(self, **kw):
        ev = [{"stage": "First reading", "date": "2024-11-19", "house": "House of Assembly", "date_raw": "19/11/2024"},
              {"stage": "2nd Reading moved", "date": "2024-11-21", "house": "House of Assembly", "date_raw": "21/11/2024"},
              {"stage": "2nd Reading Agreed", "date": "2024-11-21", "house": "House of Assembly", "date_raw": "21/11/2024"}]
        values = [{"house": e["house"], "stage": e["stage"], "value": e["date_raw"]} for e in ev]
        b = {"key": "au-tas-2024-1", "jurisdiction": "tas", "source_id": "1 of 2024", "events": ev,
             "stage_values": values, "stage": ev[-1]["stage"], "last_action": ev[-1]}
        b.update(kw)
        return b

    def test_clean_projection_passes(self):
        self.assertEqual(vd.state_bill_shape_errors({"bills": [self.bill()]}), [])

    def test_same_day_stages_out_of_source_order_fail(self):
        b = self.bill()
        b["events"] = [b["events"][0], b["events"][2], b["events"][1]]
        b["last_action"], b["stage"] = b["events"][-1], b["events"][-1]["stage"]
        self.assertTrue(any("out of source order" in e for e in vd.state_bill_shape_errors({"bills": [b]})))

    def test_repeated_event_and_stale_stage_fail(self):
        b = self.bill()
        b["events"] = b["events"] + [dict(b["events"][-1])]
        errs = vd.state_bill_shape_errors({"bills": [b]})
        self.assertTrue(any("repeats event" in e for e in errs))
        b = self.bill(stage="Resumed")
        self.assertTrue(any("not its last event" in e for e in vd.state_bill_shape_errors({"bills": [b]})))

    def test_two_act_bills_sharing_a_register_identifier_fail(self):
        one = {"key": "au-act-10-a", "jurisdiction": "act", "source_id": "db_64044", "events": []}
        two = {**one, "key": "au-act-10-b"}
        self.assertTrue(any("share register identifier db_64044" in e for e in vd.state_bill_shape_errors({"bills": [one, two]})))


if __name__ == "__main__":
    unittest.main()
