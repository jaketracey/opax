"""Offline checks for dispatch provenance and private credential staging."""
import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import stat
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('ios_dispatch', Path(__file__).with_name('ios-dispatch.py'))
dispatch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dispatch)


class DispatchTests(unittest.TestCase):
    def setUp(self):
        self.scratch = tempfile.TemporaryDirectory()
        self.addCleanup(self.scratch.cleanup)
        self.root = Path(self.scratch.name)
        subprocess.run(['git', 'init', '-q', str(self.root)], check=True)
        subprocess.run(['git', 'config', 'user.name', 'CI test'], cwd=self.root, check=True)
        subprocess.run(['git', 'config', 'user.email', 'ci@example.invalid'], cwd=self.root, check=True)
        (self.root / 'mobile').mkdir()
        (self.root / 'mobile/package-lock.json').write_text('{}')
        subprocess.run(['git', 'add', '.'], cwd=self.root, check=True)
        subprocess.run(['git', 'commit', '-qm', 'fixture'], cwd=self.root, check=True)
        self.head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=self.root, text=True).strip()
        self.env = dict(OPAX_CI_MODE='compile', OPAX_PRODUCTION_VOICE='1')

    def check(self, **changes):
        with patch.dict(os.environ, {**self.env, **changes}, clear=True), contextlib.redirect_stdout(io.StringIO()):
            dispatch.check(self.root)

    def test_compile_requires_no_credentials_and_checks_an_optional_sha(self):
        self.check()
        self.check(OPAX_CI_EXPECTED_COMMIT=self.head)
        with self.assertRaisesRegex(ValueError, 'differs'):
            self.check(OPAX_CI_EXPECTED_COMMIT='a' * 40)

    def test_upload_requires_full_sha_and_support_on_selected_app_ref(self):
        with self.assertRaisesRegex(ValueError, 'requires expected_commit'):
            self.check(OPAX_CI_MODE='testflight')
        with self.assertRaisesRegex(ValueError, 'full lowercase'):
            self.check(OPAX_CI_MODE='testflight', OPAX_CI_EXPECTED_COMMIT=self.head[:12])
        with self.assertRaises(subprocess.CalledProcessError):
            self.check(OPAX_CI_MODE='testflight', OPAX_CI_EXPECTED_COMMIT=self.head)

    def test_invalid_build_voice_and_dirty_checkout_fail(self):
        for build in ('0', '01', '-1', '1; echo unexpected', 'a\n1'):
            with self.subTest(build=build), self.assertRaises(ValueError):
                self.check(OPAX_CI_BUILD_NUMBER=build)
        with self.assertRaises(ValueError): self.check(OPAX_PRODUCTION_VOICE='true')
        (self.root / 'uncommitted').write_text('changed')
        with self.assertRaisesRegex(ValueError, 'clean'): self.check()

    def test_credentials_are_private_and_masked_before_any_other_output(self):
        key = '-----BEGIN PRIVATE KEY-----\n' + 'synthetic-key-data-' * 4 + '\n-----END PRIVATE KEY-----\n'
        env = dict(ASC_KEY_ID='SYNTHETIC_KEY', ASC_ISSUER_ID='SYNTHETIC_ISSUER',
                   APPLE_TEAM_ID='SYNTHETIC_TEAM', ASC_KEY_P8=key, RUNNER_TEMP=str(self.root))
        output = io.StringIO()
        old_umask = os.umask(0o022)
        try:
            with patch.dict(os.environ, env, clear=True), contextlib.redirect_stdout(output):
                dispatch.credentials()
        finally:
            os.umask(old_umask)
        folder = self.root / 'opax-asc'
        self.assertEqual(stat.S_IMODE(folder.stat().st_mode), 0o700)
        for name in ('AuthKey.p8', 'credentials.json'):
            self.assertEqual(stat.S_IMODE((folder / name).stat().st_mode), 0o600)
        self.assertEqual((folder / 'AuthKey.p8').read_text(), key)
        record = json.loads((folder / 'credentials.json').read_text())
        self.assertEqual(record['OPAX_BUNDLE_ID'], 'au.com.opax.app')
        self.assertNotIn('ASC_KEY_P8', record)
        ordinary_output = '\n'.join(line for line in output.getvalue().splitlines()
                                    if not line.startswith('::add-mask::'))
        for value in env.values(): self.assertNotIn(value, ordinary_output)
        self.assertIn('%0A', output.getvalue())


if __name__ == '__main__':
    unittest.main()
