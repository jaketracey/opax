"""Rebuild the separated Christian parties' published return blocks offline.

The separated Christian party blocks and repeated-name itemised party cells
are repaired. Only aec-extras party values and its party count are replaced. The archive is
the ordinary cached AEC AllAnnualData ZIP; this command never fetches or writes
the shared database. Source spellings, amounts and financial years are retained.
"""
import argparse
from contextlib import redirect_stdout
import csv
import hashlib
import io
import json
from pathlib import Path
import sqlite3
from unittest.mock import patch
import zipfile

from parli.ingest import money_aec_extras as loader
from scripts import export_aec_extras as exporter

PARTIES = ('Australian Christians', 'Christian Democratic Party (Fred Nile Group)')


def source_party_blocks(archive, parties=PARTIES, *, former_projection=False, wa_predecessor_projection=False):
    with zipfile.ZipFile(archive) as zf:
        bundle = loader.Bundle(zf)
        db = sqlite3.connect(':memory:')
        db.row_factory = sqlite3.Row
        try:
            for table, ddl, columns, build in loader.TABLES.values():
                db.executescript(ddl)
                db.executemany(
                    f"INSERT INTO {table} ({','.join(columns)}) VALUES ({','.join('?' for _ in columns)})",
                    build(bundle))
            if wa_predecessor_projection:
                # Reproduce only the reviewed PR's earlier WA grouping, so its
                # correction is guarded by the same exact source-baseline check.
                for table, column, name in (
                    ('ext_aec_returns', 'entity_canonical', 'entity_name'),
                    ('ext_aec_debts', 'recipient_canonical', 'recipient'),
                    ('ext_aec_benefits', 'recipient_canonical', 'recipient'),
                ):
                    db.execute(f"UPDATE {table} SET {column}=? WHERE {name} LIKE ?",
                               (PARTIES[0], 'Christian Democratic Party%WA Branch%'))
            if former_projection:
                # Reproduce the former label mapping solely for a precondition
                # check. This never writes a source or the shared database.
                for table, column in (('ext_aec_returns', 'entity_canonical'),
                                      ('ext_aec_debts', 'recipient_canonical'),
                                      ('ext_aec_benefits', 'recipient_canonical')):
                    db.execute(f"UPDATE {table} SET {column}=? WHERE {column}=?", PARTIES)
            output = io.StringIO()
            with patch.object(exporter, 'open_db', return_value=db), redirect_stdout(output):
                exporter.main()
            result = json.loads(output.getvalue())
            if former_projection:
                old_itemised = {(r[0], r[1]): list(r[2:]) for r in db.execute(
                    "SELECT entity_canonical,financial_year,SUM(itemised_donations),"
                    "SUM(itemised_other_receipts),SUM(itemised_public_funding) "
                    "FROM ext_aec_returns WHERE kind='party' GROUP BY 1,2")}
                for party in parties:
                    for row in result['parties'][party]['returns']:
                        row[5:] = old_itemised[party, row[0]]
            return {party: result['parties'][party] for party in parties}
        finally:
            db.close()


def repair(published, archive):
    source = source_party_blocks(archive, (*PARTIES, 'One Nation'))
    blocks = {party: source[party] for party in PARTIES}
    before = {party: published['parties'].get(party) for party in PARTIES}
    baseline = source_party_blocks(archive, ('Australian Christians', 'One Nation'), former_projection=True)
    already_correct = all(before[party] == blocks[party] for party in PARTIES)
    if not already_correct:
        previous = source_party_blocks(archive, wa_predecessor_projection=True)
        original_baseline = before['Australian Christians'] == baseline['Australian Christians'] and before[PARTIES[1]] is None
        reviewed_baseline = all(before[party] == previous[party] for party in PARTIES)
        if not original_baseline and not reviewed_baseline:
            raise ValueError('Published Christian party blocks differ from the cached source baseline; review required')
    itemised_changes = []
    # One Nation's three repeated-name years have the same join problem as
    # the Fred Nile party. Guard their independently retained headline cells
    # and replace only the itemised columns, preserving every other value.
    current_one_nation = published['parties']['One Nation']
    source_years = {row[0]: row for row in source['One Nation']['returns']}
    baseline_years = {row[0]: row for row in baseline['One Nation']['returns']}
    for row in current_one_nation['returns']:
        corrected = source_years[row[0]]
        if row[5:] != corrected[5:]:
            if row != baseline_years[row[0]] or row[:5] != corrected[:5]:
                raise ValueError(f"One Nation {row[0]} differs from cached source baseline; review required")
            itemised_changes.append({'party': 'One Nation', 'year': row[0],
                                     'before': list(row), 'after': list(corrected)})
    # Validate all affected rows before applying any correction.
    for change in itemised_changes:
        row = next(row for row in current_one_nation['returns'] if row[0] == change['year'])
        row[5:] = change['after'][5:]
    published['parties'].update(blocks)
    published['parties'] = dict(sorted(published['parties'].items()))
    published['meta']['counts']['parties'] = len(published['parties'])
    rows = {party: {} for party in (*PARTIES, 'One Nation')}
    with zipfile.ZipFile(archive) as zf:
        for filename, name_column in (
            ('Party Returns.csv', 'Name'), ('Detailed Receipts.csv', 'Recipient Name'),
            ('Detailed Debts.csv', 'Name'), ('Detailed Discretionary Benefits.csv', 'Name'),
        ):
            for line, row in enumerate(csv.DictReader(io.StringIO(zf.read(filename).decode('utf-8-sig'))), 2):
                if 'Return Type' in row and row['Return Type'] != 'Political Party Return':
                    continue
                name = row.get(name_column, '')
                if 'christian' not in name.lower() and 'one nation' not in name.lower():
                    continue
                party = loader.canon_party(name)
                if party in rows:
                    rows[party].setdefault(filename, []).append(line)
    return {'source_url': loader.AEC_ANNUAL_URL,
            'archive_sha256': hashlib.sha256(Path(archive).read_bytes()).hexdigest(),
            'source_rows': rows, 'before': before, 'after': blocks,
            'itemised_changes': itemised_changes}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive', type=Path, required=True)
    parser.add_argument('--published', type=Path, default=Path('portal/public/graph/aec-extras.json'))
    parser.add_argument('--audit', type=Path, required=True)
    args = parser.parse_args()
    published = json.loads(args.published.read_text())
    changes = repair(published, args.archive)
    args.published.write_text(json.dumps(published, ensure_ascii=False, separators=(',', ':')) + '\n')
    args.audit.write_text(json.dumps(changes, indent=2) + '\n')


if __name__ == '__main__':
    main()
