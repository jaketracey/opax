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
CHAIR_REVIEW = ROOT / 'scripts/evidence/division-chair-review.json'
PRINTED_TOTALS = ROOT / 'scripts/evidence/division-printed-totals.json'
FINDING = 'divisions-2026-12-05-roll-tallies'
LEGACY_FINDING = 'divisions-2026-12-05-primary-tallies'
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


@lru_cache(maxsize=1)
def chair_review():
    return json.loads(CHAIR_REVIEW.read_text())


@lru_cache(maxsize=1)
def printed_totals():
    return json.loads(PRINTED_TOTALS.read_text())


def source_chair(nodes, node, office_people, terms, day):
    """Local chair evidence: explicit label or dated Speaker putting a question.

    A speech ID alone is insufficient. The fallback requires both a dated
    SPK office and procedural question wording in the immediately prior speech.
    Never cross another division; Deputy/Acting labels map to dated House MPs.
    """
    at = nodes.index(node)
    if not at or nodes[at - 1].tag != 'speech':
        return None
    previous = nodes[at - 1]
    text = ' '.join(' '.join(previous.itertext()).split())
    markers = list(re.finditer(r'The House divided', text, re.I))
    label_text = text[markers[-1].end():] if markers else ''
    match = re.search(r'\((?:The\s+)?((?:(?:Acting|Temporary)\s+)?(?:(?:Second\s+)?Deputy\s+)?Speaker|Chairman)'
                      r'\s*[—–,-]\s*([^\)]+)\)', label_text, re.I)
    if match:
        ids = {pid for pid, offices in terms.items() for office in offices
               if office.get('house') == 'representatives' and office.get('fromdate', '') <= day <= office.get('todate', '')
               and agrees(match[2], f"{office.get('firstname', '')} {office.get('lastname', '')}")}
        if len(ids) == 1:
            return {'person_ids': sorted(ids), 'role': match[1].strip(), 'basis': 'explicit-division-chair-label',
                    'source_gid': previous.get('id'), 'source_excerpt': text[-1200:]}
    pid = office_people.get(previous.get('speakerid'))
    dated_speaker = any(t.get('house') == 'representatives' and t.get('party') == 'SPK'
                        and t.get('fromdate', '') <= day <= t.get('todate', '') for t in terms.get(pid, []))
    putting = re.search(r'\b(?:the (?:immediate |original )?question (?:now )?(?:is (?:that|this)|before the House)|'
                        r'(?:original )?question (?:now )?put\b|I (?:shall now proceed to )?put the question)', text, re.I)
    if dated_speaker and putting:
        return {'person_ids': [pid], 'role': 'Speaker', 'basis': 'dated-speaker-put-question',
                'source_gid': previous.get('id'), 'source_excerpt': text[-1600:]}
    return None


def presiding_ids(record, speaker_periods=None, review=None):
    """Dated House Speakers plus explicitly sourced chair occupants.

    The three reviewed Jenkins votes follow his resignation on a handover
    day. That source evidence overrides the date-only inclusive interval.
    Never use a member's undated/current office label as chair evidence.
    """
    if record.get('house') != 'representatives' or not isinstance(record.get('date'), str):
        return set()
    speaker_periods = load()['speaker_periods'] if speaker_periods is None else speaker_periods
    review = chair_review() if review is None else review
    active = {str(p['person_id']).removeprefix('tvfy_') for p in speaker_periods
              if p['fromdate'] <= record.get('date', '') <= p['todate']}
    entry = review.get('divisions', {}).get(record.get('key'), {})
    if entry.get('date') == record.get('date'):
        active.difference_update(entry.get('ordinary_after_resignation', []))
        active.update(entry.get('chair_person_ids', []))
    scan = load().get('chairs', {}).get(record.get('key'), {})
    if scan.get('date') == record.get('date'):
        active.update(scan.get('person_ids', []))
    proof = load()['divisions'].get(record.get('key'), {})
    if proof.get('date') == record.get('date'):
        active.update(proof.get('chair', {}).get('person_ids', []))
    return active


def comparison_members(record):
    active = presiding_ids(record)
    return [m for m in record.get('members', [])
            if str(m.get('person_id') or '').removeprefix('tvfy_') not in active]


def coverage_hold(record):
    """Source roll/tally equality cannot establish an ordinary voting roll."""
    active = presiding_ids(record)
    return any(str(m.get('person_id') or '').removeprefix('tvfy_') in active
               for m in record.get('members', []))


def safety_reasons(record, before, after, speaker_periods, chair=None, printed=None):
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
        active = presiding_ids(record, speaker_periods)
        if not active:
            reasons.append('dated-speaker-evidence-unavailable')
        if any(str(m.get('person_id') or '').removeprefix('tvfy_') in active
               for m in record.get('members', [])):
            reasons.append('house-roll-contains-dated-speaker')
        chair_ids = set((chair or {}).get('person_ids', []))
        if any(str(m.get('person_id') or '').removeprefix('tvfy_') in chair_ids
               for m in record.get('members', [])):
            reasons.append('house-roll-contains-source-chair')
        if after[0] == after[1] and not chair_ids:
            reasons.append('house-tie-chair-unidentified')
        # A folded casting vote can look like an ordinary one-vote majority.
        # Without a known chair absent from the roll, require independently
        # held printed totals; OA divisioncount alone cannot settle it.
        supported = printed and printed.get('key') == record.get('key') \
            and printed.get('date') == record.get('date') and printed.get('totals') == after
        if abs(after[0] - after[1]) == 1 and not chair_ids and not supported:
            reasons.append('house-one-vote-margin-without-printed-total-or-chair')
    return reasons


def matches(record, proof, speaker_periods=()):
    return record.get('jurisdiction') == 'federal' and all(record.get(k) == proof[k] for k in ('key', 'house', 'date', 'source_url')) \
        and roll_hash(record) == proof['roll_sha256'] \
        and [sum(m.get('vote') == vote for m in record.get('members', [])) for vote in ('aye', 'no')] == proof['after'] \
        and not safety_reasons(record, proof['before'], proof['after'], speaker_periods,
                               proof.get('chair'), proof.get('printed_total'))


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
            # A values-only id migration; do not duplicate old provenance.
            legacy = {**entry, 'finding': LEGACY_FINDING}
            carried[:] = [entry if c == legacy else c for c in carried]
            if entry not in carried:
                carried.append(entry)
            if record[field] != proof['after'][i]:
                changed.append({'key': key, **entry})
                record[field] = proof['after'][i]
    return changed


def reviewed_correction(record, carried, doc=None):
    """Authenticate one carried entry, not just its finding or field name.

    Publication and nightly validation share the canonical metadata and the
    exact dated recount/roll/chair checks. The published headlines must hold
    the complete reviewed recount, and an unchanged field is not a repair.
    """
    if not isinstance(carried, dict) or carried.get('field') not in FIELDS:
        return False
    doc = load() if doc is None else doc
    proof = doc['divisions'].get(record.get('key'))
    if not proof or not matches(record, proof, doc.get('speaker_periods', [])):
        return False
    field = carried['field']
    at = FIELDS.index(field)
    return proof['before'][at] != proof['after'][at] \
        and all(type(record.get(f)) is int and record[f] == proof['after'][i] for i, f in enumerate(FIELDS)) \
        and type(carried.get('from')) is int and type(carried.get('to')) is int \
        and carried == correction(proof, field, doc)


def reviewed_change(record, field, old, new, doc=None):
    if field not in FIELDS:
        return False
    doc = load() if doc is None else doc
    proof = doc['divisions'].get(record.get('key'))
    if not proof:
        return False
    entry = correction(proof, field, doc)
    return old == entry['from'] and new == entry['to'] \
        and entry in record.get('_meta', {}).get('corrections', []) \
        and reviewed_correction(record, entry, doc)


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
    open_items, fixes, chairs = [], {}, {}
    scan = Counter()
    for path in sorted(directory.glob('division-federal-*.json')):
        record = json.loads(path.read_text())
        if record.get('house') == 'representatives':
            scan['published_house_records'] += 1
        counts = [sum(m.get('vote') == vote for m in record.get('members', [])) for vote in ('aye', 'no')]
        if record.get('house') != 'representatives' and counts == [record.get(f) for f in FIELDS]:
            continue
        slot = SLOT.fullmatch(record.get('source_url') or '')
        if not slot or (record.get('house'), record.get('date')) != slot.groups()[:2]:
            if record.get('house') == 'representatives':
                scan['source_slot_unavailable'] += 1
            open_items.append({'key': record['key'], 'reason': 'source-slot-unavailable'})
            continue
        grouped[slot.groups()[:2]].append((record, int(slot[3])))
    for (house, day), records in sorted(grouped.items()):
        relative = f'raw/{house}_debates/{day}.xml'
        path = cache / relative
        if not path.is_file():
            if house == 'representatives':
                scan['cached_source_unavailable'] += len(records)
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
                if house == 'representatives':
                    scan['source_slot_not_unique'] += 1
                open_items.append({'key': key, 'reason': 'source-slot-not-unique'})
                continue
            node = source[0]
            chair = source_chair(list(root), node, office_people, terms, day) if house == 'representatives' else None
            if house == 'representatives':
                scan['published_house_slots_checked'] += 1
                if chair:
                    scan['chair_identified'] += 1
                    in_roll = sorted({str(m.get('person_id') or '').removeprefix('tvfy_')
                                      for m in record.get('members', [])} & set(chair['person_ids']))
                    if in_roll:
                        scan['sourced_chair_in_published_roll'] += 1
                        chairs[key] = {**chair, 'date': day, 'source_file': relative,
                                       'division_gid': node.get('id'), 'in_roll': in_roll}
                # Check even already matching/recorded rolls. Matching counts
                # establish roll length, not whether a casting vote was folded in.
                before = [record[f] for f in FIELDS]
                listed_counts = [sum(m.get('vote') == v for m in record.get('members', [])) for v in ('aye', 'no')]
                if before == listed_counts:
                    active = presiding_ids(record, speaker_periods) | set((chair or {}).get('person_ids', []))
                    if any(str(m.get('person_id') or '').removeprefix('tvfy_') in active for m in record.get('members', [])):
                        open_items.append({'key': key, 'reason': 'matching-house-roll-contains-presiding-member',
                                           'before': before, 'source': listed_counts})
                    continue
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
            printed = printed_totals().get('divisions', {}).get(key)
            if [listed['aye'], listed['no']] != after:
                problems.append('source-count-and-list-differ')
            if len({pid for pid, _ in source_roll}) != len(source_roll) or set(source_roll) != set(pub) or not roll_hash(record):
                problems.append('source-and-published-roll-differ')
            problems.extend(safety_reasons(record, before, after, speaker_periods, chair, printed))
            if problems:
                open_items.append({'key': key, 'reason': ','.join(sorted(set(problems))), 'before': before, 'source': after})
                continue
            if before == after:
                continue
            fixes[key] = {k: record[k] for k in ('key', 'house', 'date', 'source_url')}
            fixes[key].update({'before': before, 'after': after, 'roll_sha256': roll_hash(record),
                              'evidence_url': f'https://data.openaustralia.org.au/scrapedxml/{house}_debates/{day}.xml',
                              'source_file': relative, 'source_gid': node.get('id')})
            if chair:
                fixes[key]['chair'] = chair
            if printed:
                fixes[key]['printed_total'] = printed
    return {'schema': 1, 'reviewed': reviewed, 'finding': FINDING, 'source_sha256': source_hashes,
            'count_basis': COUNT_BASIS, 'speaker_periods': speaker_periods,
            'divisions': fixes, 'open_items': open_items, 'chairs': chairs, 'chair_scan': dict(sorted(scan.items()))}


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
