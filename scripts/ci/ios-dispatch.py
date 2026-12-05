#!/usr/bin/env python3
"""Validate a dispatch and stage private ASC credentials without printing them."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys


def check(root):
    mode = os.environ.get('OPAX_CI_MODE')
    expected = os.environ.get('OPAX_CI_EXPECTED_COMMIT', '')
    build = os.environ.get('OPAX_CI_BUILD_NUMBER', '')
    if mode not in ('compile', 'testflight'):
        raise ValueError('Mode must be compile or testflight.')
    if os.environ.get('OPAX_PRODUCTION_VOICE') not in ('0', '1'):
        raise ValueError('Voice mode must be 0 or 1.')
    if mode == 'testflight' and not expected:
        raise ValueError('TestFlight requires expected_commit: the full QA-approved SHA.')
    if expected and not re.fullmatch(r'[0-9a-f]{40}', expected):
        raise ValueError('expected_commit must be a full lowercase 40-character SHA.')
    if build and not re.fullmatch(r'[1-9][0-9]*', build):
        raise ValueError('Build number must be positive with no leading zeroes.')
    head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip()
    if expected and head != expected:
        raise ValueError('Checked-out HEAD differs from expected_commit.')
    if subprocess.check_output(['git', 'status', '--porcelain', '--untracked-files=all'], cwd=root):
        raise ValueError('The app checkout must be clean.')
    mobile = root / 'mobile'
    if not (mobile / 'package-lock.json').is_file():
        raise ValueError('Selected app ref has no mobile source tree; choose an app ref.')
    if mode == 'testflight':
        # Fail before reading secrets on an old app ref. Do not patch source or
        # create a synthetic commit: release provenance must stay exact.
        subprocess.run([sys.executable, '-c',
                        "import sys; sys.path.insert(0, 'scripts'); "
                        "from release_support import signing_mode; "
                        "assert signing_mode() == 'asc-api'"], cwd=mobile,
                       env={**os.environ, 'OPAX_SIGNING': 'asc-api'},
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    print(f'Validated {mode} app commit: {head}')


def mask(value):
    # Escape workflow-command control characters, including multiline .p8 keys.
    escaped = value.replace('%', '%25').replace('\r', '%0D').replace('\n', '%0A')
    print(f'::add-mask::{escaped}')


def credentials():
    names = ('ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_KEY_P8', 'APPLE_TEAM_ID')
    values = {name: os.environ.get(name, '') for name in names}
    if any(not value.strip() for value in values.values()):
        raise ValueError('TestFlight requires ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 and APPLE_TEAM_ID secrets.')
    if not (values['ASC_KEY_P8'].startswith('-----BEGIN PRIVATE KEY-----') and
            values['ASC_KEY_P8'].strip().endswith('-----END PRIVATE KEY-----')):
        raise ValueError('ASC_KEY_P8 must contain the .p8 PEM contents.')
    for value in (*values.values(), os.environ.get('POSTHOG_CLI_API_KEY', '')):
        if value:
            mask(value)
            for line in value.splitlines():
                if len(line) >= 40:
                    mask(line)
    os.umask(0o077)
    folder = Path(os.environ['RUNNER_TEMP']) / 'opax-asc'
    folder.mkdir(mode=0o700)
    key = folder / 'AuthKey.p8'
    key.write_text(values.pop('ASC_KEY_P8'))
    values.update(ASC_KEY_PATH=str(key), OPAX_BUNDLE_ID='au.com.opax.app')
    (folder / 'credentials.json').write_text(json.dumps(values))
    mask(str(key))
    print('CI signing credentials staged privately in RUNNER_TEMP.')


if __name__ == '__main__':
    try:
        if sys.argv[1:] == ['check']:
            check(Path.cwd())
        elif sys.argv[1:] == ['credentials']:
            credentials()
        else:
            raise ValueError('Expected check or credentials.')
    except subprocess.CalledProcessError:
        raise SystemExit('App ref must include the asc-api CI release support; merge the companion app PR first.')
    except (ValueError, OSError) as error:
        # No underlying exception here contains secret values or a server body.
        raise SystemExit(str(error))
