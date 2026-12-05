"""Offline tests for the explicit hosted-runner signing path."""
import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

from release_support import ReleaseError, load_credentials, run_logged, signing_mode

spec = importlib.util.spec_from_file_location('release_step_ci', Path(__file__).with_name('release-step.py'))
step = importlib.util.module_from_spec(spec)
spec.loader.exec_module(step)


class CISigningTests(unittest.TestCase):
    def fixture(self, directory):
        folder = Path(directory) / 'opax-asc'
        folder.mkdir(mode=0o700)
        key = folder / 'AuthKey.p8'
        key.write_text('-----BEGIN ' + 'PRIVATE KEY-----\nsynthetic-key\n-----END ' + 'PRIVATE KEY-----\n')
        key.chmod(0o600)
        values = dict(ASC_KEY_PATH=str(key), ASC_KEY_ID='SYNTHETIC_KEY_ID',
                      ASC_ISSUER_ID='SYNTHETIC_ISSUER_ID', APPLE_TEAM_ID='SYNTHETIC_TEAM_ID',
                      OPAX_BUNDLE_ID='au.com.opax.app')
        record = folder / 'credentials.json'
        record.write_text(json.dumps(values))
        record.chmod(0o600)
        env = dict(OPAX_SIGNING='asc-api', GITHUB_ACTIONS='true', RUNNER_TEMP=directory,
                   DEVELOPER_DIR='/Applications/Xcode_27.2.app/Contents/Developer',
                   OPAX_RELEASE_COMMIT='a' * 40)
        return values, env, folder, record, key

    def test_default_is_local_and_unknown_or_non_ci_modes_fail(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(signing_mode(), 'local')
        for env in ({'OPAX_SIGNING': 'auto'}, {'OPAX_SIGNING': ''}, {'OPAX_SIGNING': 'asc-api'}):
            with self.subTest(env=env), patch.dict(os.environ, env, clear=True):
                with self.assertRaises(ReleaseError):
                    signing_mode()

    def test_ci_loads_staged_credentials_without_local_mac_file(self):
        with tempfile.TemporaryDirectory() as directory:
            values, env, *_ = self.fixture(directory)
            with patch.dict(os.environ, env, clear=True), patch('release_support.subprocess.run') as source:
                self.assertEqual(load_credentials(), values)
                self.assertEqual(os.environ['ASC_KEY_ID'], values['ASC_KEY_ID'])
                source.assert_not_called()

    def test_private_steps_reload_after_public_environment_strips_secrets(self):
        with tempfile.TemporaryDirectory() as directory:
            values, env, *_ = self.fixture(directory)
            log = Path(directory) / 'public.log'
            command = [sys.executable, '-c',
                       "import os; assert 'ASC_KEY_ID' not in os.environ; "
                       "from release_support import load_credentials; "
                       "print(load_credentials()['ASC_KEY_ID'])"]
            with patch.dict(os.environ, {**env, **values}, clear=True):
                run_logged(command, log, public_env=True,
                           env={**os.environ, 'PYTHONPATH': str(Path(__file__).parent.resolve())})
            self.assertNotIn(values['ASC_KEY_ID'], log.read_text())
            self.assertIn('[ASC_KEY_ID redacted]', log.read_text())

    def test_ci_refuses_loose_files_symlinks_wrong_app_and_key_path(self):
        for attack in ('folder-mode', 'record-mode', 'key-mode', 'symlink', 'app', 'key-path', 'missing'):
            with self.subTest(attack=attack), tempfile.TemporaryDirectory() as directory:
                values, env, folder, record, key = self.fixture(directory)
                if attack == 'folder-mode': folder.chmod(0o755)
                elif attack == 'record-mode': record.chmod(0o644)
                elif attack == 'key-mode': key.chmod(0o644)
                elif attack == 'symlink':
                    target = folder / 'other.p8'
                    key.rename(target)
                    key.symlink_to(target)
                else:
                    if attack == 'app': values['OPAX_BUNDLE_ID'] = 'invalid.app'
                    elif attack == 'key-path': values['ASC_KEY_PATH'] = '/other/key.p8'
                    else: values.pop('APPLE_TEAM_ID')
                    record.write_text(json.dumps(values))
                with patch.dict(os.environ, env, clear=True):
                    with self.assertRaises(ReleaseError): load_credentials()

    def test_ci_archive_and_export_authenticate_and_use_automatic_signing(self):
        with tempfile.TemporaryDirectory() as directory:
            values, env, *_ = self.fixture(directory)
            mobile = Path(directory)
            with patch.dict(os.environ, env, clear=True), \
                 patch.object(step, 'clean_commit'), patch.object(step, 'run_logged') as logged, \
                 patch.object(step, 'APPLE_RSYNC', Path(sys.executable)), \
                 contextlib.redirect_stdout(io.StringIO()):
                for name in ('archive', 'export'):
                    step.run(name, mobile, mobile)
                    command = logged.call_args.args[0]
                    self.assertIn('-allowProvisioningUpdates', command)
                    for flag, variable in (('-authenticationKeyPath', 'ASC_KEY_PATH'),
                                           ('-authenticationKeyID', 'ASC_KEY_ID'),
                                           ('-authenticationKeyIssuerID', 'ASC_ISSUER_ID')):
                        self.assertEqual(command[command.index(flag) + 1], values[variable])
                    self.assertTrue(logged.call_args.kwargs['public_env'])
                    if name == 'archive': self.assertIn('CODE_SIGN_STYLE=Automatic', command)
                import plistlib
                options = plistlib.loads((mobile / 'ExportOptions.plist').read_bytes())
                self.assertEqual(options['signingStyle'], 'automatic')
                self.assertNotIn('signingCertificate', options)

    def test_local_mode_still_requires_original_mode_600_mac_file(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {}, clear=True), \
             patch('release_support.Path.home', return_value=Path(directory)):
            with self.assertRaisesRegex(ReleaseError, 'local ASC environment file'):
                load_credentials()


if __name__ == '__main__':
    unittest.main()
