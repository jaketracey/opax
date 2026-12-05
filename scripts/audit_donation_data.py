"""Offline donation audit; source duplicates/outliers are leads, never deletions.

python3 -m scripts.audit_donation_data --cache ~/.cache/autoresearch/aec --out /tmp/donations.json
Reads cached primary AEC CSVs and published money graphs. No network or DB writes.
CSV row numbers are logical records (header=1), not physical multiline offsets.
Donor identities are hashed so the audit does not republish individual names.
"""
import argparse
from collections import Counter, defaultdict
import csv
from datetime import datetime
from decimal import Decimal, InvalidOperation
import hashlib
import io
import json
from pathlib import Path
import re
import zipfile

from parli.ingest.aec_receipts import FILES


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def number(raw):
    """Validate grouping before conversion; never concatenate footnotes/digits."""
    value = (raw or '').strip()
    if value in ('', '-', 'N/A'):
        return None
    if not re.fullmatch(r'\$?[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?', value):
        raise ValueError(value)
    return Decimal(value.replace('$', '').replace(',', ''))


def source_audit(cache):
    archives = []
    for archive, specs in FILES.items():
        path = cache / f'{archive}.zip'
        bundle = {'archive': archive, 'source_url': f'https://transparency.aec.gov.au/Download/{archive}',
                  'available': path.exists(), 'files': []}
        archives.append(bundle)
        if not path.exists():
            continue
        bundle['sha256'] = digest(path.read_bytes())
        with zipfile.ZipFile(path) as z:
            for filename in sorted(z.namelist()):
                if not filename.endswith('.csv'):
                    continue
                raw = z.read(filename)
                try:
                    text = raw.decode('utf-8-sig')
                except UnicodeDecodeError:
                    text = raw.decode('latin-1')
                reader = csv.DictReader(io.StringIO(text))
                numeric = [c for c in reader.fieldnames or []
                           if re.search(r'Value|Amount|Total|Expenditure|owed', c)]
                counts, amounts, repeated = Counter(), Counter(), Counter()
                issues, date_issues, largest = [], [], []
                spec = specs.get(filename)
                for row_number, row in enumerate(reader, 2):
                    counts['rows'] += 1
                    repeated[tuple(sorted((k, v) for k, v in row.items() if k is not None))] += 1
                    for col in numeric:
                        counts['numeric_cells'] += 1
                        try:
                            number(row[col])
                        except (ValueError, InvalidOperation):
                            counts['malformed_numeric_cells'] += 1
                            if len(issues) < 10:
                                issues.append({'row': row_number, 'column': col, 'value': row[col]})
                    if not spec:
                        continue
                    donor_col, recipient_col, amount_col, period_col, date_col, side, *_ = spec
                    try:
                        amount = number(row[amount_col])
                    except (ValueError, InvalidOperation):
                        amount = None
                    if amount is not None:
                        amounts[side] += amount
                        if amount <= 0:
                            counts['nonpositive_amount_rows'] += 1
                        largest.append({'row': row_number, 'aud': float(amount), 'period': row[period_col],
                                        'donor_sha256': digest(row[donor_col].strip().encode()),
                                        'recipient': row[recipient_col], 'side': side})
                    period = row[period_col].strip()
                    if archive == 'AllAnnualData':
                        m = re.fullmatch(r'(\d{4})-(\d{2}|\d{4})', period)
                        if not m or str(int(m[1]) + 1)[-len(m[2]):] != m[2]:
                            counts['invalid_financial_year_rows'] += 1
                        if date_col and row.get(date_col):
                            date = None
                            for fmt in ('%d/%m/%Y', '%Y-%m-%d', '%d/%m/%Y %H:%M:%S'):
                                try:
                                    date = datetime.strptime(row[date_col].strip(), fmt)
                                    break
                                except ValueError:
                                    pass
                            if date is None:
                                counts['unrecognised_date_rows'] += 1
                            elif m and date.year - (date.month < 7) != int(m[1]):
                                counts['gift_date_outside_return_year_rows'] += 1
                                if len(date_issues) < 10:
                                    date_issues.append({'row': row_number, 'date_column': date_col,
                                                        'date': row[date_col], 'financial_year': period})
                counts['identical_source_row_groups'] = sum(n > 1 for n in repeated.values())
                counts['identical_source_row_excess'] = sum(n - 1 for n in repeated.values())
                bundle['files'].append({'file': filename, 'sha256': digest(raw), 'counts': dict(counts),
                                        'amounts_by_side_aud': {k: float(v) for k, v in amounts.items()},
                                        'numeric_issues_sample': issues,
                                        'date_outside_return_year_sample': date_issues,
                                        'largest_amount_rows': sorted(largest, key=lambda x: -x['aud'])[:3]})
    return archives


def graph_audit(path):
    graph = json.loads(path.read_text())
    counts = Counter(nodes=len(graph['nodes']), edges=len(graph['edges']))
    ids = Counter(n['id'] for n in graph['nodes'])
    counts['duplicate_node_ids'] = sum(n - 1 for n in ids.values())
    pairs = Counter((e['source'], e['target']) for e in graph['edges'])
    counts['duplicate_edge_pairs'] = sum(n - 1 for n in pairs.values())
    nodes = {n['id']: n for n in graph['nodes']}
    incident = defaultdict(lambda: defaultdict(Decimal))
    for edge in graph['edges']:
        if nodes.get(edge['source'], {}).get('kind') == 'donor' and nodes.get(edge['target'], {}).get('kind') == 'party':
            for typ, value in edge.get('by_type', {}).items():
                incident[edge['source']][typ] += Decimal(str(value))
    examples = []
    for kind, records in [('node', graph['nodes']), ('edge', graph['edges'])]:
        for i, record in enumerate(records):
            if kind == 'edge' and (record['source'] not in ids or record['target'] not in ids):
                counts['dangling_edges'] += 1
            if 'by_type_year' not in record or 'by_type' not in record:
                continue
            counts['typed_records_checked'] += 1
            totals = defaultdict(Decimal)
            for types in record['by_type_year'].values():
                for typ, cell in types.items():
                    totals[typ] += Decimal(str(cell[0]))
            reported = {typ: Decimal(str(v)) for typ, v in record['by_type'].items()}
            if any(abs(totals[typ] - reported.get(typ, Decimal(0))) > Decimal('.01')
                   for typ in totals.keys() | reported.keys()):
                counts['typed_sum_mismatches'] += 1
                if len(examples) < 10:
                    examples.append({'kind': kind, 'index': i})
    for node in graph['nodes']:
        if node.get('kind') != 'donor' or 'by_type' not in node:
            continue
        counts['donor_incident_sums_checked'] += 1
        actual = incident[node['id']]
        reported = node['by_type']
        if any(abs(actual[typ] - Decimal(str(reported.get(typ, 0)))) > Decimal('.01')
               for typ in actual.keys() | reported.keys()):
            counts['donor_incident_sum_mismatches'] += 1
    return {'file': path.name, 'sha256': digest(path.read_bytes()), 'counts': dict(counts), 'examples': examples}


def shared_receipts_audit(public):
    paths = [public / 'graph' / f for f in ('money.json', 'money-receipts.json')]
    if not all(p.exists() for p in paths):
        return {'available': False}
    graphs = [json.loads(p.read_text()) for p in paths]
    indices = [{(e['source'], e['target']): e for e in g['edges'] if 'by_type_year' in e} for g in graphs]
    shared = indices[0].keys() & indices[1].keys()
    mismatches = 0
    for key in shared:
        # Public funding is retained separately by the drawing graph and excluded
        # by the uncapped donation projection, as its published contract requires.
        def cells(edge):
            return {(year, typ): [Decimal(str(cell[0])), cell[1]]
                    for year, types in edge['by_type_year'].items() for typ, cell in types.items()
                    if typ != 'public_funding'}
        mismatches += cells(indices[0][key]) != cells(indices[1][key])
    return {'available': True, 'shared_typed_edges_checked': len(shared), 'nonpublic_cell_mismatches': mismatches}


def audit(cache, public):
    return {'method': 'Read-only primary-source and published typed-cell audit. Identical source rows, '
                      'outliers and dates outside a return year require source review; they are not confirmed errors.',
            'archives': source_audit(cache),
            'shared_receipt_cells': shared_receipts_audit(public),
            'published_graphs': [graph_audit(p) for name in ('money.json', 'money-receipts.json', 'money.qld.json', 'money.nsw.json')
                                 if (p := public / 'graph' / name).exists()]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, required=True)
    parser.add_argument('--public', type=Path, default=Path('portal/public'))
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    args.out.write_text(json.dumps(audit(args.cache.expanduser(), args.public), indent=2) + '\n')


if __name__ == '__main__':
    main()
