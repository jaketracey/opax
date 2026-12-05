#!/usr/bin/env python3
"""Offline audit of the approved ACT source mirror; never deduplicate or infer dates.

Download the exact asset named in data/promoted/act-invoices/release.json to a
temporary directory, then pass --release-asset PATH. This command only reads
files. Its output contains source coordinates, not a supplier identity index.
Suspect source records require publisher review; only reconciliation mismatches
make the command fail. The original source snapshot remains authoritative.
"""
import argparse
from collections import Counter
from datetime import date
from decimal import Decimal
import gzip
import hashlib
import json
from pathlib import Path

from scripts.act_invoices.parse import FIELDS, TYPES, records

ROOT = Path(__file__).resolve().parents[1]


def verified_release(asset, root=ROOT):
    manifest = json.loads((root / 'data/promoted/act-invoices/release.json').read_text())
    receipt_bytes = (root / manifest['review']['receipt']).read_bytes()
    receipt = json.loads(receipt_bytes)
    compressed = Path(asset).read_bytes()
    digest = lambda value: hashlib.sha256(value).hexdigest()
    if (len(compressed) != manifest['bytes'] or digest(compressed) != manifest['sha256']
            or digest(receipt_bytes) != manifest['review']['sha256']):
        raise ValueError('Release asset or review receipt differs from pinned manifest')
    raw = gzip.decompress(compressed)
    if len(raw) != manifest['uncompressed_bytes'] or digest(raw) != manifest['uncompressed_sha256']:
        raise ValueError('Uncompressed release differs from pinned manifest')
    wire = json.loads(raw)
    if (wire['format'] != 'opax-act-invoices-source-records-v1'
            or receipt['status'] != 'approved'
            or wire['review']['status'] != 'approved'
            or wire['review']['receipt_sha256'] != digest(receipt_bytes)
            or wire['review']['inputs'] != receipt['inputs']
            or wire['review']['reviewed_commit'] != receipt['reviewed_commit']
            or receipt['reviewed_commit'] != manifest['review']['reviewed_commit']
            or wire['provenance']['snapshot_sha256'] != manifest['snapshot_sha256']
            or wire['provenance']['snapshot'] != manifest['snapshot']
            or digest(wire['records_jsonl'].encode()) != wire['review']['records_sha256']):
        raise ValueError('Release provenance differs from approved receipt')
    rows = [json.loads(line) for line in wire['records_jsonl'].splitlines()]
    if len(rows) != wire['provenance']['rows'] or len(rows) != wire['review']['rows']:
        raise ValueError('Release row count differs from approved receipt')
    for position, row in enumerate(rows, 1):
        if (row['source_row_position'] != position
                or row['snapshot_sha256'] != manifest['snapshot_sha256']
                or row['snapshot'] != manifest['snapshot']):
            raise ValueError('Release source coordinates differ from snapshot')
    return rows, manifest


def audit(rows, expected):
    # Reuse the ingestion parser over the eight original field values, with the
    # original Socrata ID. No production or reviewed input is regenerated.
    fields = (':id',) + FIELDS
    payload = {'meta': {'view': {'columns': [
        {'fieldName': key, 'dataTypeName': kind}
        for key, kind in zip(fields, ('meta_data',) + TYPES)]}},
        'data': [[row.get('socrata_id'), *(row[key] for key in FIELDS)] for row in rows]}
    _, measured = records(payload, {'sha256': '0' * 64, 'snapshot': 'audit-only'})
    differences = {key: {'stored': value, 'measured': measured.get(key, 'unsupported metric')}
                   for key, value in expected.items() if key not in measured or measured[key] != value}
    if not measured['unique_socrata_ids']:
        differences['unique_socrata_ids'] = {'stored': True, 'measured': False}
    counts = Counter()
    examples = {}

    def flag(kind, row):
        counts[kind] += 1
        if len(examples.setdefault(kind, [])) < 10:
            examples[kind].append({key: row[key] for key in (
                'source_row_position', 'payment_date', 'date_invoice_received', 'payment_amount')})

    for row in rows:
        payment = date.fromisoformat(row['payment_date'][:10]) if row['payment_date'] else None
        received = date.fromisoformat(row['date_invoice_received'][:10]) if row['date_invoice_received'] else None
        if payment and received and received > payment:
            flag('received_after_payment', row)
        if payment and payment < date(2015, 7, 1):
            flag('payment_before_catalogued_period', row)
        if received and received < date(2015, 7, 1):
            flag('received_before_catalogued_period', row)
        if payment and received and (payment - received).days > 3650:
            flag('received_over_ten_years_before_payment', row)
        if row['payment_amount'] and Decimal(row['payment_amount']) < 0:
            flag('negative_payment', row)
    summary = {key: value for key, value in measured.items() if key not in ('duplicates', 'by_month', 'by_year')}
    return {'rows': len(rows), 'reconciliation_mismatches': differences,
            'existing_reconciliation': summary, 'source_review_counts': dict(counts),
            'source_review_examples': examples, 'fixed_values': 0,
            'note': 'Flags overlap. Repeated eight-field records are not proven duplicate invoices; no unique invoice ID exists.'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--release-asset', type=Path, required=True)
    parser.add_argument('--root', type=Path, default=ROOT)
    args = parser.parse_args()
    rows, manifest = verified_release(args.release_asset, args.root)
    expected = json.loads((args.root / 'data/staged/act-invoices/reconciliation.json').read_text())
    result = audit(rows, expected)
    result['source'] = {'url': 'https://www.data.act.gov.au/api/views/kzmf-7uhp/rows.json',
                        'snapshot_sha256': manifest['snapshot_sha256'],
                        'release_url': f"https://github.com/{manifest['repository']}/releases/tag/{manifest['release_tag']}",
                        'asset_sha256': manifest['sha256']}
    print(json.dumps(result, indent=2, allow_nan=False))
    return bool(result['reconciliation_mismatches'])


if __name__ == '__main__':
    raise SystemExit(main())
