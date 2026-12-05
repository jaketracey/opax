"""Cross-surface checks distinguish repeated links from conflicting records."""
import json
from pathlib import Path
import sqlite3

from scripts.audit_published_speeches import audit


def corpus(tmp_path):
    for directory in ('bills', 'parliament/on-this-day', 'evidence'):
        (tmp_path / directory).mkdir(parents=True)
    speech = {'slug': 'speech-1', 'speaker': 'Sample Member', 'date': '2000-01-01',
              'state': 'federal', 'party': 'Sample Party'}
    keys = ['au-federal-r1', 'au-federal-r2']
    (tmp_path / 'bills/index.json').write_text(json.dumps({'bills': [{'key': k} for k in keys]}))
    for key in keys:
        (tmp_path / 'bills' / (key + '.json')).write_text(json.dumps({'key': key, 'speeches': [speech]}))
    (tmp_path / 'parliament/on-this-day/01-01.json').write_text(json.dumps({'speeches': [
        {**{k: speech[k] for k in ('slug', 'date', 'speaker')}, 'bill': keys[0]}]}))
    (tmp_path / 'evidence/00.json').write_text(json.dumps({'entries': {'sample': {'excerpts': [
        {'id': 'example', 'source_table': 'speeches', 'source_id': '1',
         'date': '2000-01-01', 'details': {'date': '2000-01-01'}}]}}}))
    return keys, speech


def test_cognate_links_are_not_duplicate_speeches(tmp_path):
    corpus(tmp_path)
    result = audit(tmp_path)
    assert result['counts']['bill_speech_links'] == 2
    assert result['counts']['unique_bill_speeches'] == 1
    assert result['counts']['repeated_cognate_links'] == 1
    assert result['counts']['bill_evidence_date_comparisons'] == 1
    assert not result['bill_speech_conflicts']
    assert not result['calendar_conflicts']
    assert not result['bill_evidence_date_conflicts']


def test_conflicting_speaker_and_calendar_are_reported(tmp_path):
    keys, speech = corpus(tmp_path)
    (tmp_path / 'bills' / (keys[0] + '.json')).write_text(json.dumps({
        'key': keys[0], 'speeches': [{**speech, 'speaker': 'Different Member', 'date': '2000-02-01'}]}))
    result = audit(tmp_path)
    assert {r['field'] for r in result['bill_speech_conflicts']} == {'speaker', 'date'}
    assert result['calendar_conflicts'][0]['reasons'] == ['speaker_or_date_differs']
    assert len(result['bill_evidence_date_conflicts']) == 1


def test_exact_bodies_stay_candidates_and_database_is_unchanged(tmp_path):
    public = tmp_path / 'public'
    public.mkdir()
    keys, speech = corpus(public)
    (public / 'bills' / (keys[0] + '.json')).write_text(json.dumps({
        'key': keys[0], 'speeches': [speech, {**speech, 'slug': 'speech-2'}]}))
    path = tmp_path / 'sample.db'
    with sqlite3.connect(path) as db:
        db.execute('CREATE TABLE speeches (speech_id INTEGER PRIMARY KEY, date, chamber, source, person_id, '
                   'speaker_name, speaker_name_clean, text)')
        db.executemany('INSERT INTO speeches VALUES (?,?,?,?,?,?,?,?)', [
            (i, '2000-01-01', 'representatives', 'sample', '1', 'Sample Member', 'Sample Member', 'Repeated wording. ' * 20)
            for i in (1, 2)])
    before = path.read_bytes()
    result = audit(public, path)
    assert result['counts']['exact_body_duplicate_candidate_groups'] == 1
    assert result['counts']['exact_body_duplicate_candidate_rows'] == 2
    assert not result['database_metadata_conflicts']
    assert path.read_bytes() == before
