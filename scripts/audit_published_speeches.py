#!/usr/bin/env python3
"""Offline bill-speech, calendar and evidence projection audit.

Repeated links to one speech in cognate bills are counted separately from
distinct speech ids with identical bodies. The latter remain review candidates:
identical parliamentary wording alone does not prove a duplicate acquisition.
An optional database is opened read-only and queried by primary key only.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re
import sqlite3


def audit(public: Path, db_path: Path | None = None) -> dict:
    index = json.loads((public / 'bills/index.json').read_text())
    counts = Counter()
    conflicts, calendar_conflicts = [], []
    by_slug = defaultdict(list)
    keys = {row['key'] for row in index['bills']}
    for key in sorted(keys):
        doc = json.loads((public / 'bills' / (key + '.json')).read_text())
        counts['bills'] += 1
        for row in doc.get('speeches', []):
            counts['bill_speech_links'] += 1
            by_slug[row['slug']].append((key, row))
    for slug, linked in sorted(by_slug.items()):
        for field in ('speaker', 'date', 'state', 'party'):
            values = {json.dumps(row.get(field), ensure_ascii=False) for _, row in linked}
            if len(values) > 1:
                conflicts.append({'slug': slug, 'field': field,
                                  'records': [{'bill': key, 'value': row.get(field)} for key, row in linked]})
    counts['unique_bill_speeches'] = len(by_slug)
    counts['repeated_cognate_links'] = counts['bill_speech_links'] - len(by_slug)
    counts['conflicting_bill_speech_fields'] = len(conflicts)
    byline_candidates = [{'slug': slug, 'speaker': linked[0][1].get('speaker')}
                         for slug, linked in sorted(by_slug.items())
                         if re.search(r'\band\b|[;\n/&]', linked[0][1].get('speaker') or '', re.I)]
    counts['combined_byline_candidates'] = len(byline_candidates)
    seen = set()
    for path in sorted((public / 'parliament/on-this-day').glob('*.json')):
        counts['calendar_files'] += 1
        doc = json.loads(path.read_text())
        for row in doc['speeches']:
            counts['calendar_speeches'] += 1
            reasons = []
            if row['slug'] in seen:
                reasons.append('repeated_slug')
            seen.add(row['slug'])
            if row['bill'] not in keys:
                reasons.append('bill_not_in_index')
            linked = [r for key, r in by_slug.get(row['slug'], []) if key == row['bill']]
            if not linked:
                reasons.append('missing_bill_speech')
            elif not any(all(row.get(f) == r.get(f) for f in ('speaker', 'date')) for r in linked):
                reasons.append('speaker_or_date_differs')
            if row['date'][5:10] != path.stem:
                reasons.append('wrong_calendar_day')
            if reasons:
                calendar_conflicts.append({'file': str(path), 'row': row, 'reasons': reasons})
    counts['calendar_conflicts'] = len(calendar_conflicts)
    evidence_conflicts = []
    evidence_dates = defaultdict(set)
    for path in sorted((public / 'evidence').glob('??.json')):
        counts['evidence_shards'] += 1
        for entry in json.loads(path.read_text()).get('entries', {}).values():
            for row in entry.get('excerpts', []):
                if row.get('source_table') != 'speeches':
                    continue
                counts['evidence_speech_excerpts'] += 1
                sid = str(row['source_id'])
                evidence_dates[sid].add(row.get('date'))
                if row.get('date') != row.get('details', {}).get('date'):
                    evidence_conflicts.append({'file': str(path), 'id': row['id'], 'source_id': sid,
                                               'date': row.get('date'), 'details_date': row.get('details', {}).get('date')})
    counts['unique_evidence_speeches'] = len(evidence_dates)
    counts['evidence_date_mirror_conflicts'] = len(evidence_conflicts)
    date_conflicts = [{'source_id': sid, 'dates': sorted(dates, key=str)}
                      for sid, dates in sorted(evidence_dates.items()) if len(dates) > 1]
    counts['evidence_cross_entity_date_conflicts'] = len(date_conflicts)
    cross_dates = []
    for slug, linked in sorted(by_slug.items()):
        sid = slug.removeprefix('speech-')
        if sid in evidence_dates:
            counts['bill_evidence_date_comparisons'] += 1
            if evidence_dates[sid] != {row.get('date') for _, row in linked}:
                cross_dates.append({'slug': slug, 'bill_dates': sorted({r.get('date') for _, r in linked}, key=str),
                                    'evidence_dates': sorted(evidence_dates[sid], key=str)})
    counts['bill_evidence_date_conflicts'] = len(cross_dates)
    duplicate_candidates = []
    database_metadata_conflicts = []
    if db_path is not None:
        groups = defaultdict(list)
        with sqlite3.connect(db_path.resolve().as_uri() + '?mode=ro', uri=True) as db:
            db.row_factory = sqlite3.Row
            db.execute('PRAGMA query_only=ON')
            ids = sorted(int(slug[7:]) for slug in by_slug if slug.startswith('speech-') and slug[7:].isdigit())
            for start in range(0, len(ids), 400):
                chunk = ids[start:start + 400]
                sql = ('SELECT speech_id, date, chamber, source, person_id, speaker_name, speaker_name_clean, text '
                       'FROM speeches WHERE speech_id IN (' + ','.join('?' for _ in chunk) + ')')
                for raw in db.execute(sql, chunk):
                    row = dict(raw)
                    counts['database_bill_speeches_found'] += 1
                    slug = 'speech-' + str(row['speech_id'])
                    if any(r.get('date') != row['date'] for _, r in by_slug[slug]):
                        database_metadata_conflicts.append({'slug': slug, 'field': 'date', 'database': row['date'],
                                                            'published': sorted({r.get('date') for _, r in by_slug[slug]}, key=str)})
                    body = row.pop('text') or ''
                    if len(body.strip()) < 200:
                        continue
                    digest = hashlib.sha256(body.encode()).hexdigest()
                    key = (row['date'], row['chamber'], row['speaker_name_clean'] or row['speaker_name'], digest)
                    groups[key].append(row)
            counts['database_bill_speeches_missing'] = len(ids) - counts['database_bill_speeches_found']
        duplicate_candidates = [{'body_sha256': key[-1], 'records': rows} for key, rows in groups.items() if len(rows) > 1]
        counts['exact_body_duplicate_candidate_groups'] = len(duplicate_candidates)
        counts['exact_body_duplicate_candidate_rows'] = sum(len(g['records']) for g in duplicate_candidates)
        counts['database_date_conflicts'] = len(database_metadata_conflicts)
    return {'method': 'Local published JSON; optional primary-key-only read-only SQLite lookups. No fetching.',
            'counts': dict(counts), 'bill_speech_conflicts': conflicts, 'calendar_conflicts': calendar_conflicts,
            'evidence_date_mirror_conflicts': evidence_conflicts, 'evidence_date_conflicts': date_conflicts,
            'bill_evidence_date_conflicts': cross_dates, 'database_metadata_conflicts': database_metadata_conflicts,
            'combined_byline_candidates': byline_candidates,
            'duplicate_candidates': duplicate_candidates,
            'limitations': ['Evidence excerpts contain no speaker/person/chamber fields; attribution cannot be validated from those files.',
                            'Exact-body matches are candidates, not confirmed duplicate speeches. Repeated cognate bill links are expected.',
                            'The optional database may predate published exports; missing ids are coverage, not proven data errors.',
                            'Byline delimiter detection is a review heuristic, not a full raw state-Hansard byline audit.',
                            'Does not compare the live KB or live Ask/MCP results.']}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--public', type=Path, default=Path('portal/public'))
    parser.add_argument('--db', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    result = audit(args.public, args.db)
    args.output.write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n')
    print(json.dumps(result['counts'], sort_keys=True))


if __name__ == '__main__':
    main()
