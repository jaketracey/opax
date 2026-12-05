"""Replay the held Cunningham speeches linked to Senate namesake Steve Martin."""
import json
from pathlib import Path

import pytest

from parli.ingest.arag_sync import map_speech
from parli.ingest.speaker_identity import identity_for, resolve_attribution
from scripts.audit_speech_service import service_index, service_problem
from scripts.roster_source_profiles import reference


ROWS = json.loads((Path(__file__).parent / 'fixtures/speech-identities/stephen-martin.json').read_text())
TARGET = 'person_9c02d321caef54b2ba21a1f8'


@pytest.mark.parametrize('row', ROWS, ids=lambda r: str(r['speech_id']))
def test_held_cunningham_speech_maps_to_the_sourced_house_member(row):
    original = dict(row)
    index = service_index(reference())
    assert service_problem(row, index) == 'missing_service_evidence'
    resolved = resolve_attribution(row)
    assert resolved == dict(row, person_id=TARGET)
    assert service_problem(resolved, index) is None
    doc = map_speech(dict(row, text='Held parliamentary speech.', word_count=3, topic=None))
    assert doc['extra']['metadata']['person_id'] == TARGET
    assert doc['extra']['metadata']['speaker_raw'] == 'Martin, Stephen, MP'
    assert doc['origin']['collaborators'] == ['Stephen Martin']
    assert row == original


@pytest.mark.parametrize('change', [
    {'chamber': 'senate'}, {'date': '2018-02-12'}, {'electorate': ''},
    {'electorate': 'Reid'}, {'speaker_name': 'Martin, Steve'},
    {'source': 'wragge_xml'}, {'state': 'nsw'}, {'speaker_type': 'witness'},
    {'witness_name': 'Stephen Martin'}, {'person_id': 'unreviewed-id'},
])
def test_additional_namesake_id_still_requires_the_exact_source_context(change):
    row = dict(ROWS[0], **change)
    assert identity_for(row) is None
    assert resolve_attribution(row) == row


def test_nightly_repair_queues_the_alias_cohort_once_without_touching_source_fields():
    import sqlite3
    from parli.ingest.speaker_identity import apply_identities

    db = sqlite3.connect(':memory:')
    db.row_factory = sqlite3.Row
    db.execute('CREATE TABLE members (person_id PRIMARY KEY, full_name, first_name, last_name, '
               'state, chamber, electorate, entered_house, left_house)')
    fields = list(ROWS[0])
    db.execute('CREATE TABLE speeches (' + ','.join(fields) + ')')
    db.executemany('INSERT INTO speeches VALUES (' + ','.join('?' for _ in fields) + ')',
                   [[r[k] for k in fields] for r in ROWS])
    assert apply_identities(db) == 344
    assert apply_identities(db) == 0
    assert db.execute('SELECT COUNT(*) FROM ext_kb_patch_queue').fetchone()[0] == 344
    assert db.execute('SELECT COUNT(*) FROM ext_committee_relinks').fetchone()[0] == 344
    originals = {r['speech_id']: r for r in ROWS}
    for row in db.execute('SELECT * FROM speeches'):
        assert dict(row) == dict(originals[row['speech_id']], person_id=TARGET)
