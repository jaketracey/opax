#!/usr/bin/env python3
"""Audit published contract identities/totals and replay primary OCDS period evidence.

PYTHONPATH=. python3 scripts/audit_contract_periods.py --output portal/public \
    --evidence data/staged/austender-date-audit/*.json [--apply]

Only exact notice ID/publication day/value matches can change. A date changes
only from the raw UTC day to the Canberra midnight day, never by guessing a
day offset for an already truncated historical row. Emits field-level source
provenance and flags unexplained dates for review. No fetching or shared
database mutation.
"""
import argparse
from collections import Counter, defaultdict
from decimal import Decimal
import json
from pathlib import Path

from parli.ingest.austender_full import period_date
from scripts.export_suppliers import source_date


def mirror(contract, agency, supplier_id, bucket):
    return (agency, supplier_id, bucket, contract.get('amount'), contract.get('start_date'),
            contract.get('end_date'), contract.get('published'), contract.get('url'))


def audit(output, evidence=(), apply=False):
    output = Path(output)
    index = json.loads((output / 'suppliers.json').read_text())
    shards = {path: json.loads((output / path.lstrip('/')).read_text())
              for path in sorted({row['profile_path'] for row in index['suppliers']})}
    sources = defaultdict(list)
    for path in evidence:
        for page in json.loads(Path(path).read_text())['pages']:
            for release in page['releases']:
                for contract in release['contracts']:
                    key = (contract['id'], (release.get('date') or '')[:10],
                           Decimal(str(contract['value']['amount'])))
                    sources[key].append((contract, page['url'], release['id']))
    fixes, totals, seen, abns = [], [], Counter(), Counter()
    reviews = []
    supplier_contracts = {}
    changed_shards = set()
    for row in index['suppliers']:
        profile = shards[row['profile_path']]['profiles'][row['id']]
        if row.get('abn'):
            abns[row['abn']] += 1
        if (row['total'], row['count']) != (profile['total'], profile['count']):
            totals.append({'id': row['id'], 'issue': 'index_profile_disagreement'})
        if (sum(Decimal(str(c['amount'])) for c in profile['contracts']) != Decimal(str(profile['total']))
                or len(profile['contracts']) != profile['count']):
            totals.append({'id': row['id'], 'issue': 'contract_total_disagreement'})
        changed = False
        for bucket in ('contracts', 'withheld'):
            for c in profile.get(bucket, []):
                seen[c.get('base_id', c['id'])] += 1
                supplier_contracts[c['id']] = mirror(c, c.get('agency') or 'Unspecified agency', profile['id'], bucket)
                candidates = sources.get((c['id'], c.get('published'), Decimal(str(c['amount']))), [])
                if not candidates:
                    continue
                for field, source_field in (('start_date', 'startDate'), ('end_date', 'endDate')):
                    # Retain provenance for every exact release. Never select a
                    # winner among competing timestamps or infer a missing date.
                    evidence_rows = []
                    for contract, url, release_id in candidates:
                        raw = (contract.get('period') or {}).get(source_field)
                        evidence_rows.append({
                            'raw': raw, 'date': source_date(period_date(raw)), 'source_url': url,
                            'source_cell': f'releases[id={release_id}].contracts[id={c["id"]}].period.{source_field}',
                        })
                    if all(item['date'] == c.get(field) for item in evidence_rows):
                        continue
                    first = evidence_rows[0]
                    raw = first['raw']
                    detail = {'contract': c['id'], 'supplier_id': profile['id'], 'bucket': bucket, 'field': field}
                    if (raw and first['date'] and c.get(field) == raw[:10]
                            and all(item['raw'] == raw for item in evidence_rows)):
                        fixes.append({**detail, 'before': c[field], 'after': first['date'],
                                      'source_url': first['source_url'], 'source_cell': first['source_cell'],
                                      'raw': raw})
                        c[field] = first['date']
                        changed = True
                    else:
                        reviews.append({**detail, 'published': c.get(field), 'sources': evidence_rows})
        if changed:
            years = {}
            for c in profile['contracts']:
                start = c.get('start_date') or ''
                if len(start) == 10 and start[:4].isdigit() and 1901 <= int(start[:4]) <= 2099:
                    y = int(start[:4])
                    item = years.setdefault(y, {'year': y, 'total': Decimal(0), 'count': 0})
                    item['total'] += Decimal(str(c['amount']))
                    item['count'] += 1
            profile['years'] = [item | {'total': float(item['total'])} for _, item in sorted(years.items())]
            profile['first_year'] = row['first_year'] = min(years, default=None)
            profile['last_year'] = row['last_year'] = max(years, default=None)
            changed_shards.add(row['profile_path'])
    agency_mismatches = []
    agency_count = 0
    agency_index = output / 'agencies.json'
    if agency_index.exists():
        for agency in json.loads(agency_index.read_text())['agencies']:
            agency_count += 1
            profile = json.loads((output / agency['profile_path'].lstrip('/')).read_text())
            if (agency['total'], agency['count']) != (profile['total'], profile['count']):
                agency_mismatches.append({'agency': agency['id'], 'issue': 'index_profile_disagreement'})
            for bucket in ('contracts', 'withheld'):
                for contract in profile.get(bucket, []):
                    expected = supplier_contracts.pop(contract['id'], None)
                    actual = mirror(contract, profile['name'], contract.get('supplier_id'), bucket)
                    if actual != expected:
                        agency_mismatches.append({'agency': agency['id'], 'contract': contract['id'],
                                                  'issue': 'supplier_agency_disagreement'})
        for cid in supplier_contracts:
            agency_mismatches.append({'contract': cid, 'issue': 'missing_agency_contract'})
    result = {'supplier_count': len(index['suppliers']), 'contract_count_including_withheld': sum(seen.values()),
              'agency_count': agency_count, 'agency_mismatches': agency_mismatches,
              'duplicate_abns': {k: v for k, v in abns.items() if v > 1},
              'duplicate_contracts': {k: v for k, v in seen.items() if v > 1},
              'period_date_reviews': reviews,
              'total_mismatches': totals, 'period_date_field_fixes': len(fixes),
              'period_date_contract_fixes': len({f['contract'] for f in fixes}), 'fixes': fixes}
    if apply and fixes:
        for path in changed_shards:
            (output / path.lstrip('/')).write_text(json.dumps(shards[path], ensure_ascii=False, allow_nan=False, separators=(',', ':')) + '\n')
        (output / 'suppliers.json').write_text(json.dumps(index, ensure_ascii=False, allow_nan=False, separators=(',', ':')) + '\n')
        from scripts.export_agencies import export_agencies
        # The exporter prints a progress line; keep this command's JSON clean.
        import contextlib
        import io
        with contextlib.redirect_stdout(io.StringIO()):
            export_agencies(output)
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=Path('portal/public'))
    parser.add_argument('--evidence', type=Path, nargs='*', default=[])
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    print(json.dumps(audit(args.output, args.evidence, args.apply), indent=2))
