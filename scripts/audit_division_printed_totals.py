"""Read-only reproduction of the held Katz/Alexander numerical-heading check.
Run with OPAX's .venv/bin/python; no network or database access.
"""
import argparse
import collections
import hashlib
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET
import pyarrow.parquet as pq

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--parquet', type=Path, required=True)
parser.add_argument('--oa', type=Path, required=True, help='Held OpenAustralia cache')
parser.add_argument('--manifest', type=Path, default=Path(__file__).resolve().parent / 'evidence/division-tallies.json')
args = parser.parse_args()
source, oa = args.parquet, args.oa
manifest = json.loads(args.manifest.read_text())
proofs = [r for r in manifest['divisions'].values()
          if r['house'] == 'representatives' and '2006-01-01' <= r['date'] <= '2011-10-31']
dates = {r['date'] for r in proofs}
rows = collections.defaultdict(list)
offset = 0
pattern = re.compile(r'(\d+)\s*AYES.*?(\d+)\s*NOES', re.S | re.I)
for batch in pq.ParquetFile(source).iter_batches(batch_size=8192, columns=['date', 'body', 'div_flag', 'page.no', 'order']):
    data = batch.to_pydict()
    for i, day in enumerate(data['date']):
        if day.isoformat() not in dates:
            continue
        body = data['body'][i] or ''
        found = pattern.search(body)
        if data['div_flag'][i] != '1' and not found:
            continue
        rows[day.isoformat()].append({'row': offset + i, 'page': data['page.no'][i], 'order': data['order'][i],
                                     'body_sha256': hashlib.sha256(body.encode()).hexdigest(),
                                     'counts': [int(found[1]), int(found[2])] if found else None})
    offset += batch.num_rows
verified, unmatched = {}, []
source_days = {}
for proof in proofs:
    day = proof['date']
    if day not in source_days:
        source_days[day] = ET.parse(oa / proof['source_file']).getroot().findall('division')
    nodes = source_days[day]
    table_rows = rows.get(day, [])
    number = int(proof['source_url'].rsplit('/', 1)[1])
    row = table_rows[number - 1] if number <= len(table_rows) else None
    numbers = [int(n.attrib['divnumber']) for n in nodes]
    if numbers != list(range(1, len(nodes) + 1)) or len(table_rows) != len(nodes):
        reason = 'day-division-slot-count-mismatch'
    elif not row or row['counts'] is None:
        reason = 'printed-numerical-heading-unavailable'
    elif row['counts'] != proof['after']:
        reason = 'printed-count-differs'
    else:
        reason = None
    if reason:
        unmatched.append({'key': proof['key'], 'reason': reason})
    else:
        verified[proof['key']] = {'date': day, 'division_number': number, 'after': proof['after'], **row}
print(json.dumps({'candidate_count': len(proofs), 'verified_count': len(verified), 'unmatched_count': len(unmatched),
                  'verified_by_key': verified, 'unmatched': unmatched}, ensure_ascii=False, sort_keys=True))
