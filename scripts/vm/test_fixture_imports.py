"""Dependency omissions must fail during fixture setup, with useful diagnostics."""

import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
CHECK = ROOT / "scripts/vm/check_fixture_imports.py"


class FixtureImportTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.fixture = Path(temp.name)

    def write(self, name, content):
        path = self.fixture / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content)

    def copy(self, *names):
        for name in names:
            path = self.fixture / name
            path.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / name, path)

    def check(self, *exporters):
        # Deliberately expose the real checkout; -I must still reject omissions.
        env = {**os.environ, "PYTHONPATH": str(ROOT / "scripts")}
        return subprocess.run([sys.executable, "-I", str(CHECK), str(self.fixture), *exporters],
                              cwd=ROOT, env=env, capture_output=True, text=True)

    def test_bills_missing_identity_is_not_supplied_by_the_real_checkout(self):
        self.copy("scripts/export_bills.py")
        result = self.check("scripts/export_bills.py")
        self.assertEqual(result.returncode, 1)
        self.assertIn("FIXTURE IMPORT ERROR: scripts/export_bills.py", result.stderr)
        self.assertIn("roster_identity", result.stderr)
        self.assertIn("Copy the missing dependency", result.stderr)

    def test_bills_missing_transitive_dependency_is_reported(self):
        self.copy("scripts/export_bills.py", "scripts/roster_identity.py",
                  "parli/__init__.py", "parli/ingest/__init__.py")
        result = self.check("scripts/export_bills.py")
        self.assertEqual(result.returncode, 1)
        self.assertIn("parli.ingest.speaker_names", result.stderr)

    def test_real_bills_and_people_import_with_their_dependencies(self):
        self.copy("scripts/export_bills.py", "scripts/export_parliamentarians.py", "scripts/export_people_firsts.py",
                  "scripts/roster_identity.py", "scripts/enrich_profile_jurisdictions.py",
                  "scripts/roster_accept.py",
                  "scripts/bills_registry/bills_stages.py", "parli/__init__.py", "parli/arag.py",
                  "scripts/vote_parties.py", "scripts/division_rules.py",
                  "scripts/corrections/__init__.py", "scripts/corrections/apply.py",
                  "parli/ingest/federal_affiliations.py", "parli/ingest/tvfy_refresh.py",
                  "parli/ingest/honest_http.py",
                  "parli/ingest/__init__.py", "parli/ingest/arag_sync.py",
                  "parli/ingest/nsw_publication.py", "parli/ingest/backfill_guard.py", "parli/ingest/senate_backfill_policy.py",
                  "parli/ingest/http.py", "parli/ingest/user-agent.json",
                  "parli/ingest/speech_hygiene.py", "parli/ingest/speaker_names.py",
                  "parli/ingest/speaker_identity.py", "parli/ingest/federal_speaker_identities.json",
                  "parli/ingest/speaker_roles.py")
        result = self.check("scripts/export_bills.py", "scripts/export_parliamentarians.py")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout, "")

    def test_electorate_export_imports_with_its_reviewed_member_id_dependency(self):
        self.copy("scripts/export_electorates.py", "parli/electorates.py",
                  "scripts/corrections/__init__.py", "scripts/corrections/apply.py")
        missing = self.check("scripts/export_electorates.py")
        self.assertEqual(missing.returncode, 1)
        self.assertIn("scripts.member_ids", missing.stderr)
        self.copy("scripts/member_ids.py", "scripts/corrections/member-ids.json")
        complete = self.check("scripts/export_electorates.py")
        self.assertEqual(complete.returncode, 0, complete.stderr)

    def test_incompatible_identity_stub_is_reported(self):
        self.write("scripts/export_people.py", "from scripts.roster_identity import federal_members\n")
        self.write("scripts/roster_identity.py", "def verify(): pass\n")
        result = self.check("scripts/export_people.py")
        self.assertEqual(result.returncode, 1)
        self.assertIn("FIXTURE IMPORT ERROR: scripts/export_people.py", result.stderr)
        self.assertIn("federal_members", result.stderr)

    def test_import_does_not_execute_exporter_main(self):
        self.write("scripts/export_fixture.py",
                   "if __name__ == '__main__':\n    raise RuntimeError('must not run exporter')\n")
        result = self.check("scripts/export_fixture.py")
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_deferred_import_is_checked_without_running_the_function(self):
        self.write("scripts/export_fixture.py",
                   "def export():\n    import missing_fixture_helper\n"
                   "    raise RuntimeError('must not run exporter')\n")
        result = self.check("scripts/export_fixture.py")
        self.assertEqual(result.returncode, 1)
        self.assertIn("missing_fixture_helper", result.stderr)


if __name__ == "__main__":
    unittest.main()
