"""Repair source-confirmed roster identity collisions from an offline AEC ZIP.

Preserve unrelated published fields and stale-source differences. Recompute the
published cap from existing entries plus the split identities; no shared DB writes.
"""
import argparse
from collections import defaultdict
import csv
import hashlib
import io
import json
from pathlib import Path
import sqlite3
import zipfile

from parli.ingest import money_aec_extras as loader
from scripts import export_aec_extras as exporter


def source_splits(archive):
    with zipfile.ZipFile(archive) as zf:
        bundle = loader.Bundle(zf)
        db = sqlite3.connect(':memory:')
        db.row_factory = sqlite3.Row
        try:
            db.executescript(loader.DDL_RETURNS)
            cols = loader.COLS_RETURNS
            db.executemany(f"INSERT INTO ext_aec_returns ({','.join(cols)}) "
                           f"VALUES ({','.join('?' for _ in cols)})", loader.build_returns(bundle))
            roster = exporter.roster_entities(lambda sql, *p: db.execute(sql, p).fetchall())
        finally:
            db.close()
        groups, evidence = defaultdict(set), defaultdict(list)
        for filename in ('Associated Entity Returns.csv', 'Significant Third Party Returns.csv', 'Third Party Returns.csv'):
            for line, row in enumerate(csv.DictReader(io.StringIO(zf.read(filename).decode('utf-8-sig'))), 2):
                old = exporter.norm_key(row['Name'])
                groups[old].add(exporter.roster_key(row['Name']))
                evidence[old].append({'file': filename, 'row': line, 'value': row})
        return [{'old_key': key, 'entities': [roster[k] for k in sorted(keys)], 'source_rows': evidence[key]}
                for key, keys in sorted(groups.items()) if len(keys) > 1]


def repair(published, splits, *, capped):
    before = published['entities']
    replacements = {s['old_key']: s for s in splits}
    def year_cells(entries):
        return sorted(json.dumps(row) for entry in entries for row in entry['years'])
    merged = set()
    for split in splits:
        existing = [entry for entry in before if exporter.norm_key(entry['name']) == split['old_key']]
        if not existing:
            continue
        expected = [entry for entry in split['entities'] if entry['peak'] >= exporter.ROSTER_FLOOR]
        if len(existing) == 1 and year_cells(existing) == year_cells(split['entities']):
            merged.add(split['old_key'])
        elif (len(existing) == len(expected)
              and {entry['name'] for entry in existing} == {entry['name'] for entry in expected}
              and all(any(entry['name'] == target['name'] and entry['years'] == target['years']
                          and entry['peak'] == target['peak'] for target in expected) for entry in existing)):
            pass  # Already repaired and still equal to this cached source.
        else:
            raise ValueError(f"Published roster differs from the source for {split['old_key']}; review before replacing")
    entries, applied = [], []
    for entry in before:
        split = replacements.get(exporter.norm_key(entry['name']))
        if split:
            if split['old_key'] in merged:
                entries.extend(e for e in split['entities'] if e['peak'] >= exporter.ROSTER_FLOOR)
                applied.append(split)
            else:
                entries.append(entry)
        else:
            entries.append(entry)
    if capped:
        counts = defaultdict(int)
        retained = []
        for entry in sorted(entries, key=lambda e: (-e['peak'], e['name'].lower())):
            if counts[entry['kind']] < exporter.ROSTER_CAPS[entry['kind']]:
                retained.append(entry)
                counts[entry['kind']] += 1
        entries = sorted(retained, key=lambda e: e['name'].lower())
    else:
        entries.sort(key=lambda e: (-e['peak'], e['name'].lower()))
    published['entities'] = entries
    counts = published['meta']['counts']
    counts['entities'] = len(entries)
    key = 'roster_by_kind' if capped else 'by_kind'
    counts[key] = {kind: sum(e['kind'] == kind for e in entries) for kind in counts[key]}
    before_count = 'entities_before_cap' if capped else 'entities_before_floor'
    counts[before_count] += sum(len(s['entities']) - 1 for s in applied)
    return {'before': [e for e in before if exporter.norm_key(e['name']) in replacements],
            'after': [e for e in entries if exporter.norm_key(e['name']) in replacements],
            'removed_by_cap': [e['name'] for e in before if e['name'] not in {n['name'] for n in entries}
                               and exporter.norm_key(e['name']) not in replacements]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive', required=True, type=Path)
    parser.add_argument('--public', type=Path, default=Path('portal/public/graph'))
    parser.add_argument('--audit', required=True, type=Path)
    args = parser.parse_args()
    splits = source_splits(args.archive)
    changes = {}
    for filename, capped in (('aec-extras.json', True), ('campaigners.json', False)):
        path = args.public / filename
        published = json.loads(path.read_text())
        changes[filename] = repair(published, splits, capped=capped)
        path.write_text(json.dumps(published, ensure_ascii=False, separators=(',', ':')) + '\n')
    args.audit.write_text(json.dumps({'source_url': loader.AEC_ANNUAL_URL,
        'archive_sha256': hashlib.sha256(args.archive.read_bytes()).hexdigest(),
        'splits': splits, 'changes': changes}, indent=2) + '\n')


if __name__ == '__main__':
    main()
