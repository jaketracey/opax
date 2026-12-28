#!/usr/bin/env python3
"""Offline fixtures for FRL paging, catalogue integrity and nightly staging.

No refresh command, network request or production database is invoked. The test
uses a small mapfile shim on macOS Bash 3; the production VM uses Bash 4+.
"""
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
WEEKLY = (ROOT / "scripts/weekly_refresh.sh").read_text()
GROUPS = (ROOT / "scripts/vm/data_groups.sh").read_text()
NIGHTLY = (ROOT / "scripts/vm/nightly.sh").read_text()
# The frl group's body (scripts/weekly_refresh.sh runs it alone on Thursdays since 18 Oct 2026).
WEEKLY_BLOCK = WEEKLY.split("  # Metadata-only FRL group.", 1)[1].split(
    "\nfi\n\nif [ \"$want_weekly\" = 1 ]", 1)[0] + "\n"
# Retain the exact production control flow; only its log and runner are stubbed.
WEEKLY_BLOCK = "  # Metadata-only FRL group." + WEEKLY_BLOCK
TRACKED_HELPER = re.search(r"^tracked_data_paths\(\) \{\n.*?^\}", GROUPS, re.M | re.S).group()
COMMIT_BLOCK = NIGHTLY.split("# ---- 6. commit", 1)[1].split('others=""', 1)[0]
COMMIT_BLOCK = "# ---- 6. commit" + COMMIT_BLOCK
OWNED = [re.search(r'\[' + group + r'\]="([^"]+)"', GROUPS).group(1)
         for group in ("bills", "instruments")]
ENV = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
ENV.update(GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")


class RefreshTests(unittest.TestCase):
    def setUp(self):
        state = ROOT / "scripts/state/frl"
        state.mkdir(parents=True, exist_ok=True)
        tmp = tempfile.TemporaryDirectory(dir=state)
        self.addCleanup(tmp.cleanup)
        self.repo = Path(tmp.name)
        self.git("init", "-q")
        self.write("CODE.md", "original\n")
        self.git("add", "--", "CODE.md")
        self.git("commit", "-q", "-m", "fixture seed")

    def git(self, *args):
        result = subprocess.run(
            ["git", "-c", "user.name=fixture", "-c", "user.email=fixture@example.invalid",
             "-c", "commit.gpgsign=false", *args], cwd=self.repo, env=ENV,
            text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        return result.stdout

    def write(self, path, text="{}\n"):
        dest = self.repo / path
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(text)
        return dest

    def publish_fixture(self):
        self.write(OWNED[1] + "/manifest.json")
        self.write(OWNED[1] + "/catalogue-old.json")
        self.git("add", "--", OWNED[1])
        self.git("commit", "-q", "-m", "fixture catalogue bootstrap")

    def shell(self, source):
        result = subprocess.run(["/bin/bash"], input=source, cwd=self.repo, env=ENV,
                                text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        return result.stdout

    def weekly(self, held=False):
        stubs = '''
set -eu
PY=unused
EXPORT=unused
log() { echo "$1"; }
run_step() {
  echo "STEP $1"
  if [ "$1" = frl_instruments ] && [ "$HELD" = 1 ]; then return 3; fi
  return 0
}
'''
        return self.shell(stubs + f"HELD={int(held)}\n" + WEEKLY_BLOCK)

    def staging(self):
        paths = "\n".join(OWNED)
        stubs = '''
set -eu
fail() { echo "$1" >&2; }
finish() { exit 1; }
# An old allowlist must be refreshed from HEAD before commit.
DATA_PATHS=(portal/public/bills)
# Portable substitute for the VM's Bash 4+ mapfile; no eval is needed.
mapfile() {
  [ "$1" = -t ] && [ "$2" = DATA_PATHS ] || return 1
  DATA_PATHS=()
  local p
  while IFS= read -r p; do DATA_PATHS+=("$p"); done
}
'''
        all_paths = "all_data_paths() { cat <<'PATHS'\n" + paths + "\nPATHS\n}\n"
        self.shell(stubs + all_paths + TRACKED_HELPER + "\n" + COMMIT_BLOCK)

    def test_weekly_absent_and_untracked_catalogue_skip_both_steps(self):
        for untracked in (False, True):
            if untracked:
                self.write(OWNED[1] + "/manifest.json")
            trace = self.weekly()
            self.assertIn("SKIP: catalogue not yet tracked on main", trace)
            self.assertNotIn("STEP ", trace)

    def test_weekly_tracked_catalogue_runs_acquisition_then_export(self):
        self.publish_fixture()
        self.assertEqual(self.weekly().splitlines(), ["STEP frl_instruments", "STEP x_instruments"])

    def test_weekly_held_acquisition_preserves_export(self):
        self.publish_fixture()
        trace = self.weekly(held=True)
        self.assertIn("STEP frl_instruments", trace)
        self.assertIn("SKIP: FRL acquisition held", trace)
        self.assertNotIn("STEP x_instruments", trace)

    def test_commit_refreshes_allowlist_and_stages_new_and_deleted_chunks(self):
        self.publish_fixture()
        self.write(OWNED[1] + "/manifest.json", '{"count":2}\n')
        self.write(OWNED[1] + "/ready.json")
        self.write(OWNED[1] + "/catalogue-new.json")
        (self.repo / OWNED[1] / "catalogue-old.json").unlink()
        self.write("CODE.md", "unowned edit\n")
        self.write("unowned.json")
        self.staging()
        staged = set(self.git("diff", "--cached", "--name-status", "--no-renames").splitlines())
        self.assertEqual(staged, {
            "M\t" + OWNED[1] + "/manifest.json", "A\t" + OWNED[1] + "/ready.json",
            "A\t" + OWNED[1] + "/catalogue-new.json", "D\t" + OWNED[1] + "/catalogue-old.json"})

    def test_commit_with_no_tracked_groups_stages_nothing(self):
        self.write(OWNED[1] + "/manifest.json")
        self.write("CODE.md", "unowned edit\n")
        self.staging()
        self.assertEqual(self.git("diff", "--cached", "--name-only"), "")


class CatalogueTests(unittest.TestCase):
    def test_later_window_checks_interrupted_page_then_requires_ordered_membership(self):
        from parli.ingest import frl_instruments as frl

        # A filtered page returned a repealed title late in the crawl, despite a stable count.
        day = datetime(2026, 12, 27, 14, tzinfo=timezone.utc)
        rows = [{"id": f"F2026L{i:05d}", "name": f"Example Rules {i}", "isInForce": True,
                 "collection": "LegislativeInstrument"} for i in range(101)]

        class Stub:
            requests = 0

            def __init__(self, conflicts):
                self.offsets = []
                self.conflicts = conflicts

            def json(self, params):
                self.requests += 1
                if "$skip" not in params:
                    return {"@odata.count": len(rows)}
                offset = params["$skip"]
                page = rows[offset:offset + params["$top"]]
                if "$expand" in params:
                    page = [dict(r, versions=[], administeringDepartments=[]) for r in page]
                elif "$select" in params:
                    page = [{"id": r["id"]} for r in page]
                else:
                    self.offsets.append(offset)
                    if offset == 100 and self.offsets.count(100) in self.conflicts:
                        page = [dict(page[0], isInForce=False, status="Repealed")]
                return {"@odata.count": len(rows), "value": page}

        with tempfile.TemporaryDirectory() as tmp, patch.object(frl, "ROOT", Path(tmp).resolve()):
            out, checkpoint = Path(tmp) / "snapshot.json", Path(tmp) / "checkpoint"
            previous = b'{"exported":101}\n'
            out.write_bytes(previous)
            # The probe alone never supplies a title, even if the conflict disappears briefly.
            for conflicts, offsets in [({1}, [0, 100]), ({1}, [100]), ({2}, [100, 0, 100])]:
                http = Stub(conflicts)
                with self.assertRaisesRegex(frl.Held, "offset 100, index 0: .*F2026L00100"):
                    frl.acquire(http, out, checkpoint, now=lambda: day)
                self.assertEqual(out.read_bytes(), previous)
                self.assertFalse((checkpoint / "complete.json").exists())
                self.assertEqual(http.offsets, offsets)
                day += timedelta(days=1)
            http = Stub(set())
            result = frl.acquire(http, out, checkpoint, now=lambda: day)
            self.assertEqual(http.offsets, [100, 0, 100])
            self.assertEqual([r["id"] for r in result["titles"]], [r["id"] for r in rows])

    def test_directory_fields_must_match_their_own_detail_record(self):
        from parli.ingest.frl_instruments import SCOPE
        from scripts.export_instruments import plan_export
        from scripts.vm.validate_data import check_instruments

        title = {"id": "F2026L00001", "name": "Example Rules", "collection": "LegislativeInstrument",
                 "isInForce": True, "status": "InForce", "isPrincipal": True,
                 "versions": [{"start": "2026-09-01"}],
                 "administeringDepartments": [{"portfolio": "Example"}]}
        payloads, _ = plan_export({"scope": SCOPE, "count": 1, "odata_count": 1, "metadata_only": True,
                                   "metadata_coverage": {"expanded_titles": 1, "missing_expansion_ids": []},
                                   "generated_at": "2026-10-30T18:54:29+00:00", "titles": [title]})
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            for name, data in payloads.items():
                (dest / name).write_bytes(data)
            self.assertEqual(check_instruments(dest, compare_head=False), [])
            # Same count and ids, but readers and tool searches now disagree with the detail.
            for i, wrong in enumerate(["Other Rules", [], "Amending", "2026-09-01", "Repealed", 1], 1):
                index = json.loads(payloads["index.json"])
                with self.subTest(field=index["fields"][i]):
                    index["records"][0][i] = wrong
                    (dest / "index.json").write_text(json.dumps(index))
                    errors = check_instruments(dest, compare_head=False)
                    self.assertTrue(errors)
                    self.assertIn(title["id"], errors[0])


if __name__ == "__main__":
    unittest.main()
