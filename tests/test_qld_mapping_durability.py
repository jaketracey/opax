"""A held acquisition cannot revert the corrected graphs/catalogue from a stale DB."""
from copy import deepcopy
import os
import sqlite3
import subprocess
import sys

import pytest

from scripts.audit_state_donation_parties import RECIPIENT, repair_donor_catalog
from scripts.donor_disclosure import require_current_qld_party_mapping
from scripts.repair_qld_party_mapping import repair


def database(path=':memory:', count=20):
    db = sqlite3.connect(path)
    db.execute('CREATE TABLE ext_donations(source,recipient,amount,recipient_party)')
    db.executemany('INSERT INTO ext_donations VALUES (?,?,?,?)',
                   [('qld_ecq', RECIPIENT, 1000 if i < 19 else 16247.14, 'Greens') for i in range(count)])
    db.execute("INSERT INTO ext_donations VALUES ('qld_ecq','Queensland Greens',42,'Greens')")
    db.commit()
    return db


def test_one_off_repair_is_bounded_idempotent_and_leaves_genuine_greens():
    with database() as db:
        with pytest.raises(ValueError, match='export held'):
            require_current_qld_party_mapping(db)
        assert repair(db)['rows'] == 20
        require_current_qld_party_mapping(db)
        assert repair(db)['rows'] == 0
        assert db.execute("SELECT recipient_party FROM ext_donations WHERE recipient='Queensland Greens'").fetchone() == ('Greens',)


def test_unexpected_database_baseline_rolls_back():
    with database(count=19) as db:
        with pytest.raises(ValueError, match='Unexpected Green Shirts baseline'):
            repair(db)
        assert db.execute("SELECT count(*) FROM ext_donations WHERE recipient_party='Greens'").fetchone()[0] == 20


@pytest.mark.parametrize('export', ['map', 'catalogue'])
def test_export_step_keeps_published_file_when_db_is_stale(tmp_path, export):
    path = tmp_path / 'db.sqlite'
    database(path).close()
    published = tmp_path / 'corrected.json'
    published.write_text('{"corrected":true}\n')
    command = ([sys.executable, '-m', 'scripts.export_state_money', 'qld'] if export == 'map' else
               [sys.executable, '-m', 'scripts.export_donor_disclosures', '--db', str(path)])
    result = subprocess.run(['bash', 'scripts/vm/export_step.sh', 'json', str(published), *command],
                            env={**os.environ, 'OPAX_DB': str(path), 'PY': sys.executable}, capture_output=True, text=True)
    assert result.returncode != 0
    assert 'export held' in result.stderr
    assert published.read_text() == '{"corrected":true}\n'


def test_catalogue_removal_keeps_other_jurisdictions_and_refuses_changed_totals():
    node = {'id': 'example:qld', 'label': 'Grand Hotel Clermont', 'jurisdiction': 'qld', 'total': 7000, 'count': 2}
    other = {**node, 'id': 'example:federal', 'jurisdiction': 'federal'}
    catalog = {'version': 2, 'donors': [node, other]}
    rows = [{'Donor': node['label'], 'Recipient': RECIPIENT, 'Gift value': str(v)} for v in (2500, 4500)]
    fixed, removed = repair_donor_catalog(catalog, rows)
    assert fixed['donors'] == [other] and len(removed) == 1
    assert len(catalog['donors']) == 2
    assert repair_donor_catalog(fixed, rows) == (fixed, [])
    newer = deepcopy(catalog)
    newer['donors'][0]['total'] += 1
    with pytest.raises(ValueError, match='Donor baseline differs'):
        repair_donor_catalog(newer, rows)
