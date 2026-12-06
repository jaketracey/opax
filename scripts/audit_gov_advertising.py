"""Offline advertising audit; no fetching, staging, promotion or value changes.

Run ``python3 scripts/audit_gov_advertising.py``. Source-total disagreements
are review candidates, not corrections: tables and report vintages can differ.
"""
from collections import Counter, defaultdict
from decimal import Decimal, InvalidOperation
import argparse
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
MARKER = re.compile(r"(?:N/A(?:\s*\(.*\))?|-|Withheld source annotation|Incl(?:uded| in).*|\(Costs included in campaign production spend\))")
NUMBER = re.compile(r"\$?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?")


def amount_cell(row):
    """Independently decode printed amounts in cents, preserving unknown markers."""
    raw = row['source_value']
    if row['record_kind'] == 'campaign cost':
        if MARKER.fullmatch(raw):
            return None, None
        raw = re.sub(r' \(print costs included\)$', '', raw)
    raw = raw.replace(', ', ',')
    if not NUMBER.fullmatch(raw):
        raise ValueError('Unknown or malformed source amount')
    multiplier = {'AUD': 100, 'AUD million': 100_000_000}[row['unit']]
    number = Decimal(raw.replace('$', '').replace(',', '')) * multiplier
    if not number.is_finite() or number != number.to_integral_value():
        raise ValueError('Amount is not whole cents')
    precision = len(raw.partition('.')[2])
    return int(number), Decimal(multiplier) * Decimal(10) ** -precision


def audit(hub, staged=None):
    errors = []
    coordinates, ids, totals = Counter(), Counter(), defaultdict(list)
    for row in hub['rows']:
        ids[row['id']] += 1
        coordinates[row['source_url'], row['source_locator']] += 1
        try:
            value, quantum = amount_cell(row)
            if value != row['total_cents']:
                errors.append({'class': 'numeric_projection', 'id': row['id'],
                               'published_cents': row['total_cents'], 'expected_cents': value})
            if row['record_kind'] == 'published total' and value is not None:
                totals[row['financial_year']].append((row, value, quantum))
        except (ValueError, KeyError, InvalidOperation) as exc:
            errors.append({'class': 'amount_parse', 'id': row['id'], 'reason': str(exc)})
        year = row['financial_year']
        if not re.fullmatch(r'20\d{2}-\d{2}', year) or int(year[-2:]) != (int(year[:4])+1) % 100:
            errors.append({'class': 'financial_year', 'id': row['id'], 'value': year})
    for kind, counts in [('duplicate_id', ids), ('duplicate_coordinate', coordinates)]:
        errors.extend({'class': kind, 'key': key, 'count': n} for key, n in counts.items() if n > 1)
    if staged is not None:
        left = {r['id']: r for r in hub['rows']}
        right = {r['id']: r for r in staged['rows']}
        errors.extend({'class': 'cross_surface', 'id': key}
                      for key in sorted(left.keys() | right.keys()) if left.get(key) != right.get(key))
    conflicts = []
    for year, observations in sorted(totals.items()):
        if len(observations) < 2:
            continue
        lower = max(Decimal(value)-quantum/2 for _, value, quantum in observations)
        upper = min(Decimal(value)+quantum/2 for _, value, quantum in observations)
        if lower > upper:
            conflicts.append({'class': 'source_total_disagreement', 'financial_year': year,
                              'status': 'review; source values unchanged',
                              'cells': [{'id': row['id'], 'source_url': row['source_url'],
                                         'source_locator': row['source_locator'],
                                         'source_value': row['source_value'], 'unit': row['unit'],
                                         'before_cents': value, 'after_cents': value}
                                        for row, value, _ in observations]})
    return {'rows_checked': len(hub['rows']), 'documents_checked': len(hub['documents']),
            'reconciliation_checks': len(hub['reconciliation']),
            'error_counts': dict(Counter(e['class'] for e in errors)), 'errors': errors,
            'source_total_disagreement_years': len(conflicts), 'open_items': conflicts}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--public', type=Path, default=ROOT/'portal/public/gov-advertising/data.json')
    parser.add_argument('--staged', type=Path, default=ROOT/'data/staged/vic-advertising/hub.json')
    args = parser.parse_args()
    result = audit(json.loads(args.public.read_text()), json.loads(args.staged.read_text()))
    print(json.dumps(result, indent=2))
    raise SystemExit(bool(result['errors']))
