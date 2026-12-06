"""Reviewed repair of federal headlines against cached primary Hansard XML.

The TVFY headline sometimes excludes tellers or retains a stale count. The
reviewed manifest records primary XML hashes and exact, dated source rolls.
It changes counts only while the full named roll and all source facts still
match. OpenAustralia's divisioncount is derived from its roll, not independent
evidence of the total printed in Hansard. Speaker-containing House rolls,
empty sides, tie transitions and disputed extracts stay partial for review.

Regenerate for review (no network or database access):
  python3 scripts/division_tallies.py --cache /path/to/oa-feed --output /tmp/tallies.json
The output is evidence to review, not an instruction to publish automatically.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from functools import lru_cache
import hashlib
import json
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
from scripts.roster_identity import agrees

MANIFEST = ROOT / 'scripts/evidence/division-tallies.json'
FINDING = 'divisions-2026-12-05-primary-tallies'
FIELDS = ('ayes', 'noes')
SLOT = re.compile(r'https://theyvoteforyou\.org\.au/divisions/(senate|representatives)/(\d{4}-\d\d-\d\d)/(\d+)')
# The independent review reports a printed total that disagrees with the OA
# roll. No printed source is held to settle it: withhold, never infer a total.
REVIEW_HOLDS = {'federal-representatives-536': 'independent-review-printed-total-unverified'}
COUNT_BASIS = ('OpenAustralia divisioncount and memberlist roll length, including tellers; '
               'not an independently verified printed Hansard total')


def encoded(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()


def roll_hash(record):
    rows = [(str(m.get('person_id') or '').removeprefix('tvfy_'), m.get('vote'), m.get('name'))
            for m in record.get('members', []) if m.get('vote') in ('aye', 'no')]
    if not rows or any(not pid or not name for pid, _, name in rows) or len({pid for pid, _, _ in rows}) != len(rows):
        return None
    return hashlib.sha256(encoded(sorted(rows))).hexdigest()


@lru_cache(maxsize=1)
def load():
    doc = json.loads(MANIFEST.read_text())
    if doc.get('schema') != 1:
        raise ValueError('Unknown division tally evidence schema')
    return doc


def safety_reasons(record, before, after, speaker_periods):
    """The same conservative gate for discovery, application and guard review.

    Dates in OA's SPK office records are inclusive. On a transition day both
    Speakers are held back. A later office label on a published member is not
    dated evidence, so it cannot identify who presided on this division date.
    """
    reasons = []
    if record.get('key') in REVIEW_HOLDS:
        reasons.append(REVIEW_HOLDS[record['key']])
    if min(*before, *after) <= 0:
        reasons.append('empty-side')
    if (before[0] == before[1]) != (after[0] == after[1]):
        reasons.append('tie-status-changes')
    elif (before[0] > before[1]) != (after[0] > after[1]):
        reasons.append('tally-majority-direction-changes')
    if record.get('house') == 'representatives':
        active = {str(p['person_id']).removeprefix('tvfy_') for p in speaker_periods
                  if p['fromdate'] <= record['date'] <= p['todate']}
        if not active:
            reasons.append('dated-speaker-evidence-unavailable')
        if any(str(m.get('person_id') or '').removeprefix('tvfy_') in active
               for m in record.get('members', [])):
            reasons.append('house-roll-contains-dated-speaker')
    return reasons


def matches(record, proof, speaker_periods=()):
    return record.get('jurisdiction') == 'federal' and all(record.get(k) == proof[k] for k in ('key', 'house', 'date', 'source_url')) \
        and roll_hash(record) == proof['roll_sha256'] \
        and [sum(m.get('vote') == vote for m in record.get('members', [])) for vote in ('aye', 'no')] == proof['after'] \
        and not safety_reasons(record, proof['before'], proof['after'], speaker_periods)


def correction(proof, field, doc):
    at = FIELDS.index(field)
    return {'field': field, 'from': proof['before'][at], 'to': proof['after'][at],
            'finding': FINDING, 'evidence_url': proof['evidence_url'], 'reviewed': doc['reviewed']}


def apply(records, doc=None):
    """Apply only reviewed source counts to their exact complete published roll.

    Already repaired snapshots are idempotent. Different facts or rolls are
    left for the existing retention guard rather than coerced to the review.
    """
    doc = load() if doc is None else doc
    changed = []
    for key, record in records.items():
        proof = doc['divisions'].get(key)
        if not proof or not matches(record, proof, doc.get('speaker_periods', [])):
            continue
        values = [record.get(f) for f in FIELDS]
        if values not in (proof['before'], proof['after']):
            continue
        for i, field in enumerate(FIELDS):
            if proof['before'][i] == proof['after'][i]:
                continue
            entry = correction(proof, field, doc)
            carried = record.setdefault('_meta', {}).setdefault('corrections', [])
            if entry not in carried:
                carried.append(entry)
            if record[field] != proof['after'][i]:
                changed.append({'key': key, **entry})
                record[field] = proof['after'][i]
    return changed


def reviewed_change(record, field, old, new, doc=None):
    if field not in FIELDS:
        return False
    doc = load() if doc is None else doc
    proof = doc['divisions'].get(record.get('key'))
    if not proof or not matches(record, proof, doc.get('speaker_periods', [])):
        return False
    entry = correction(proof, field, doc)
    return old == entry['from'] and new == entry['to'] and entry in record.get('_meta', {}).get('corrections', [])


def build(directory, cache, reviewed):
    """Discover repairs only where primary XML and the entire named roll agree."""
    cache, directory = Path(cache), Path(directory)
    source_hashes = {}
    speaker_periods = []
    office_people = {}
    terms = defaultdict(list)
    for name in ('people.xml', 'representatives.xml', 'senators.xml'):
        body = (cache / name).read_bytes()
        source_hashes[name] = hashlib.sha256(body).hexdigest()
        root = ET.fromstring(body)
        if name == 'people.xml':
            for person in root:
                for office in person.findall('office'):
                    pid = person.attrib['id'].rsplit('/', 1)[-1]
                    previous = office_people.setdefault(office.attrib['id'], pid)
                    if previous != pid:
                        raise ValueError('Source office belongs to two people')
        else:
            for office in root:
                pid = office_people.get(office.get('id'))
                if pid:
                    terms[pid].append(dict(office.attrib))
                    if name == 'representatives.xml' and office.get('party') == 'SPK':
                        speaker_periods.append({**office.attrib, 'person_id': pid})
    grouped = defaultdict(list)
    open_items, fixes = [], {}
    for path in sorted(directory.glob('division-federal-*.json')):
        record = json.loads(path.read_text())
        counts = [sum(m.get('vote') == vote for m in record.get('members', [])) for vote in ('aye', 'no')]
        if counts == [record.get(f) for f in FIELDS]:
            continue
        slot = SLOT.fullmatch(record.get('source_url') or '')
        if not slot or (record.get('house'), record.get('date')) != slot.groups()[:2]:
            open_items.append({'key': record['key'], 'reason': 'source-slot-unavailable'})
            continue
        grouped[slot.groups()[:2]].append((record, int(slot[3])))
    for (house, day), records in sorted(grouped.items()):
        relative = f'raw/{house}_debates/{day}.xml'
        path = cache / relative
        if not path.is_file():
            open_items.extend({'key': r['key'], 'reason': 'cached-source-unavailable'} for r, _ in records)
            continue
        body = path.read_bytes()
        root = ET.fromstring(body)
        if root.tag != 'debates':
            raise ValueError(f'Expected debates XML: {relative}')
        source_hashes[relative] = hashlib.sha256(body).hexdigest()
        divisions = defaultdict(list)
        for division in root.findall('division'):
            divisions[(division.get('divdate'), int(division.attrib['divnumber']))].append(division)
        for record, number in records:
            key = record['key']
            source = divisions.get((day, number), [])
            if len(source) != 1:
                open_items.append({'key': key, 'reason': 'source-slot-not-unique'})
                continue
            node = source[0]
            counts = node.find('divisioncount')
            if counts is None:
                open_items.append({'key': key, 'reason': 'source-counts-unavailable'})
                continue
            after = [int(counts.attrib[f]) for f in FIELDS]
            source_roll, problems = [], []
            pub = {(str(m.get('person_id') or '').removeprefix('tvfy_'), m.get('vote')): m
                   for m in record.get('members', []) if m.get('vote') in ('aye', 'no')}
            for group in node.findall('memberlist'):
                for voter in group.findall('member'):
                    vote = voter.get('vote') or group.get('vote')
                    if vote not in ('aye', 'no'):
                        continue
                    pid = office_people.get(voter.get('id'))
                    source_roll.append((pid, vote))
                    member = pub.get((pid, vote))
                    if not pid or not member or not agrees(''.join(voter.itertext()).strip(), member.get('name')):
                        problems.append('source-identity-or-name-differs')
                    elif not any(t.get('house') == house and t.get('fromdate', '0000') <= day <= t.get('todate', '9999')
                                 for t in terms[pid]):
                        problems.append('source-dated-chamber-unavailable')
            listed = Counter(v for _, v in source_roll)
            before = [record[f] for f in FIELDS]
            if [listed['aye'], listed['no']] != after:
                problems.append('source-count-and-list-differ')
            if len({pid for pid, _ in source_roll}) != len(source_roll) or set(source_roll) != set(pub) or not roll_hash(record):
                problems.append('source-and-published-roll-differ')
            problems.extend(safety_reasons(record, before, after, speaker_periods))
            if problems:
                open_items.append({'key': key, 'reason': ','.join(sorted(set(problems))), 'before': before, 'source': after})
                continue
            if before == after:
                continue
            fixes[key] = {k: record[k] for k in ('key', 'house', 'date', 'source_url')}
            fixes[key].update({'before': before, 'after': after, 'roll_sha256': roll_hash(record),
                              'evidence_url': f'https://data.openaustralia.org.au/scrapedxml/{house}_debates/{day}.xml',
                              'source_file': relative, 'source_gid': node.get('id')})
    return {'schema': 1, 'reviewed': reviewed, 'finding': FINDING, 'source_sha256': source_hashes,
            'count_basis': COUNT_BASIS, 'speaker_periods': speaker_periods,
            'divisions': fixes, 'open_items': open_items}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, required=True)
    parser.add_argument('--divisions', type=Path, default=ROOT / 'portal/public/divisions')
    parser.add_argument('--reviewed', default='2026-12-05')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    doc = build(args.divisions, args.cache, args.reviewed)
    args.output.write_text(json.dumps(doc, ensure_ascii=False, sort_keys=True, indent=1) + '\n')
    print(f"Verified {len(doc['divisions'])} divisions; {len(doc['open_items'])} left open")
