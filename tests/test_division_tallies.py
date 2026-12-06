"""Primary tally repairs require the exact complete, dated source roll."""
from copy import deepcopy
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from scripts import division_tallies as T


class TallyEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.cache = self.root / 'cache'
        self.records = self.root / 'divisions'
        self.records.mkdir()
        (self.cache / 'raw/senate_debates').mkdir(parents=True)
        self.key = 'federal-senate-999999'
        self.record = {'key': self.key, 'slug': 'division-' + self.key, 'house': 'senate', 'date': '2009-03-11',
                       'jurisdiction': 'federal', 'source_url': 'https://theyvoteforyou.org.au/divisions/senate/2009-03-11/2',
                       'ayes': 1, 'noes': 3, 'result': 'negative',
                       'members': [{'person_id': 'tvfy_1', 'name': 'Alex Example', 'vote': 'aye'},
                                   {'person_id': 'tvfy_2', 'name': 'Bo Sample', 'vote': 'aye'},
                                   *[{'person_id': f'tvfy_{i}', 'name': f'Example Member {i}', 'vote': 'no'}
                                     for i in (3, 4, 5)]],
                       '_meta': {'member_coverage': 'partial'}}
        self.xml = '''<debates><division divdate="2009-03-11" divnumber="2" id="example-gid">
          <divisioncount ayes="2" noes="3" tellerayes="1"/>
          <memberlist vote="aye"><member id="office1">Alex Example</member>
          <member id="office2">Bo Sample</member></memberlist>
          <memberlist vote="no"><member id="office3">Example Member 3</member>
          <member id="office4">Example Member 4</member><member id="office5">Example Member 5</member>
          </memberlist></division></debates>'''
        (self.cache / 'people.xml').write_text('''<people>
          <person id="person/1"><office id="office1"/></person>
          <person id="person/2"><office id="office2"/></person>
          <person id="person/3"><office id="office3"/></person>
          <person id="person/4"><office id="office4"/></person>
          <person id="person/5"><office id="office5"/></person></people>''')
        (self.cache / 'senators.xml').write_text('''<members>
          <member id="office1" house="senate" fromdate="2008-01-01" todate="2010-01-01"/>
          <member id="office2" house="senate" fromdate="2008-01-01" todate="2010-01-01"/>
          <member id="office3" house="senate" fromdate="2008-01-01" todate="2010-01-01"/>
          <member id="office4" house="senate" fromdate="2008-01-01" todate="2010-01-01"/>
          <member id="office5" house="senate" fromdate="2008-01-01" todate="2010-01-01"/>
          </members>''')
        (self.cache / 'representatives.xml').write_text('<members/>')

    def build(self, xml=None, record=None):
        (self.cache / 'raw/senate_debates/2009-03-11.xml').write_text(self.xml if xml is None else xml)
        (self.records / ('division-' + self.key + '.json')).write_text(json.dumps(self.record if record is None else record))
        return T.build(self.records, self.cache, '2026-12-05')

    def test_openaustralia_roll_includes_teller_and_provenance_is_reproducible(self):
        doc = self.build()
        self.assertEqual(doc, self.build())
        self.assertEqual(len(doc['divisions']), 1)
        proof = doc['divisions'][self.key]
        self.assertEqual(proof['before'], [1, 3])
        self.assertEqual(proof['after'], [2, 3])
        self.assertEqual(proof['source_gid'], 'example-gid')
        self.assertEqual(len(doc['source_sha256'][proof['source_file']]), 64)
        record = deepcopy(self.record)
        changes = T.apply({self.key: record}, doc)
        self.assertEqual([(c['field'], c['from'], c['to']) for c in changes], [('ayes', 1, 2)])
        self.assertEqual(record['result'], 'negative')
        self.assertTrue(T.reviewed_change(record, 'ayes', 1, 2, doc))
        self.assertFalse(T.reviewed_change(record, 'ayes', 0, 2, doc))
        self.assertEqual(T.apply({self.key: record}, doc), [])
        self.assertEqual(len(record['_meta']['corrections']), 1)

    def test_incomplete_changed_or_conflicting_source_roll_is_never_repaired(self):
        for xml in [self.xml.replace('ayes="2"', 'ayes="3"'),
                    self.xml.replace('office2', 'unmapped'),
                    self.xml.replace('office2', 'office1'),
                    self.xml.replace('Bo Sample', 'A Different Person'),
                    self.xml.replace('divdate="2009-03-11"', 'divdate="2009-03-12"')]:
            with self.subTest(xml=xml):
                doc = self.build(xml=xml)
                self.assertFalse(doc['divisions'])
                self.assertEqual(len(doc['open_items']), 1)

    def test_dated_chamber_membership_is_required(self):
        p = self.cache / 'senators.xml'
        p.write_text(p.read_text().replace('fromdate="2008-01-01"', 'fromdate="2010-01-01"'))
        doc = self.build()
        self.assertFalse(doc['divisions'])
        self.assertIn('source-dated-chamber-unavailable', doc['open_items'][0]['reason'])

    def test_reviewed_manifest_cannot_authorize_unrelated_facts_or_changed_members(self):
        doc = self.build()
        for field, value in [('date', '2009-03-12'), ('house', 'representatives'),
                             ('source_url', 'https://example.test/other'), ('ayes', 9)]:
            with self.subTest(field=field):
                record = deepcopy(self.record)
                record[field] = value
                self.assertEqual(T.apply({self.key: record}, doc), [])
                self.assertFalse(T.reviewed_change(record, 'ayes', 1, 2, doc))
        record = deepcopy(self.record)
        record['members'][1]['person_id'] = 'tvfy_3'
        self.assertEqual(T.apply({self.key: record}, doc), [])

    def test_exporter_guard_accepts_only_the_reviewed_tally_for_the_exact_roll(self):
        from scripts import export_division_pages as D
        doc = self.build()
        previous = deepcopy(self.record)
        candidate = deepcopy(self.record)
        with patch.object(D.division_tallies, 'load', return_value=doc):
            T.apply({self.key: candidate}, doc)
            self.assertIsNone(D.degradation_reason(candidate, previous))
            candidate['noes'] = 1
            self.assertEqual(D.degradation_reason(candidate, previous), 'source-facts-changed')

    def test_normal_builder_accepts_reviewed_counts_and_reruns_without_retention_churn(self):
        from scripts import export_division_pages as D
        doc = self.build()
        target = self.root / 'published'
        target.mkdir()
        old = deepcopy(self.record)
        old['_meta'].update({'refresh_retained': False, 'refresh_retained_reason': None})
        path = target / (old['slug'] + '.json')
        path.write_text(json.dumps(old))
        with patch.object(D.division_tallies, 'load', return_value=doc):
            result = D.write_projection({self.key: deepcopy(self.record)}, target)
            self.assertEqual(result[self.key]['ayes'], 2)
            self.assertEqual(result[self.key]['_meta']['member_coverage'], 'recorded')
            self.assertFalse(result[self.key]['_meta']['refresh_retained'])
            once = {p.name: p.read_bytes() for p in target.glob('*.json')}
            D.write_projection({self.key: deepcopy(self.record)}, target)
            self.assertEqual(once, {p.name: p.read_bytes() for p in target.glob('*.json')})

    def test_member_refresh_preserves_hold_and_party_refresh_never_changes_tallies(self):
        from scripts import export_division_pages as D
        doc = self.build()
        target = self.root / 'published'
        target.mkdir()
        old = deepcopy(self.record)
        old['_meta'].update({'refresh_retained': True, 'refresh_retained_reason': 'source-facts-changed'})
        path = target / (old['slug'] + '.json')
        path.write_text(json.dumps(old))
        with patch.object(D.division_tallies, 'load', return_value=doc):
            held = D.read_previous_projection(target)
            unchanged = D.write_projection(held, target, party_refresh=True)
            self.assertEqual(unchanged[self.key]['ayes'], 1)
            held = D.read_previous_projection(target)
            repaired = D.write_projection(held, target, member_refresh=True)
            self.assertEqual(repaired[self.key]['ayes'], 2)
            self.assertTrue(repaired[self.key]['_meta']['refresh_retained'])
            self.assertEqual(repaired[self.key]['_meta']['refresh_retained_reason'], 'source-facts-changed')
            once = {p.name: p.read_bytes() for p in target.glob('*.json')}
            D.write_projection(D.read_previous_projection(target), target, member_refresh=True)
            self.assertEqual(once, {p.name: p.read_bytes() for p in target.glob('*.json')})


class ReviewSafetyGatesTests(unittest.TestCase):
    """Independent review regressions: source roll equality is insufficient."""

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.cache = self.root / 'cache'
        self.records = self.root / 'divisions'
        self.records.mkdir()

    def fixture(self, house='senate', before=(3, 2), after=(4, 2), speaker=False):
        day = '2009-03-11'
        key = f'federal-{house}-999998'
        members, people, offices, lists = [], [], [], []
        for vote, count in zip(('aye', 'no'), after):
            cells = []
            for _ in range(count):
                pid = str(len(members) + 1)
                name = f'Example Member {pid}'
                members.append({'person_id': 'tvfy_' + pid, 'name': name, 'vote': vote})
                people.append(f'<person id="person/{pid}"><office id="office{pid}"/></person>')
                party = 'SPK' if speaker and pid == '1' else 'Labor'
                offices.append(f'<member id="office{pid}" house="{house}" party="{party}" '
                               'fromdate="2008-01-01" todate="2010-01-01"/>')
                cells.append(f'<member id="office{pid}">{name}</member>')
            lists.append(f'<memberlist vote="{vote}">{"".join(cells)}</memberlist>')
        periods = ([{'person_id': '1', 'fromdate': '2008-01-01', 'todate': '2010-01-01'}]
                   if speaker else [])
        if house == 'representatives' and not speaker:
            people.append('<person id="person/900"><office id="speaker-office"/></person>')
            offices.append('<member id="speaker-office" house="representatives" party="SPK" '
                           'fromdate="2008-01-01" todate="2010-01-01"/>')
            periods = [{'person_id': '900', 'fromdate': '2008-01-01', 'todate': '2010-01-01'}]
        xml = (f'<debates><division divdate="{day}" divnumber="1" id="review-gid">'
               f'<divisioncount ayes="{after[0]}" noes="{after[1]}"/>{"".join(lists)}</division></debates>')
        record = {'key': key, 'slug': 'division-' + key, 'house': house, 'date': day,
                  'jurisdiction': 'federal', 'source_url': f'https://theyvoteforyou.org.au/divisions/{house}/{day}/1',
                  'ayes': before[0], 'noes': before[1], 'result': 'affirmative', 'members': members,
                  '_meta': {'member_coverage': 'partial'}}
        (self.cache / f'raw/{house}_debates').mkdir(parents=True, exist_ok=True)
        (self.cache / f'raw/{house}_debates/{day}.xml').write_text(xml)
        (self.cache / 'people.xml').write_text('<people>' + ''.join(people) + '</people>')
        for chamber, file in [('senate', 'senators.xml'), ('representatives', 'representatives.xml')]:
            (self.cache / file).write_text('<members>' + (''.join(offices) if house == chamber else '') + '</members>')
        (self.records / ('division-' + key + '.json')).write_text(json.dumps(record))
        proof = {k: record[k] for k in ('key', 'house', 'date', 'source_url')}
        proof.update(before=list(before), after=list(after), roll_sha256=T.roll_hash(record),
                     evidence_url='https://example.test/source.xml', source_gid='review-gid')
        doc = {'schema': 1, 'reviewed': '2026-12-06', 'divisions': {key: proof},
               'speaker_periods': periods, 'open_items': []}
        return record, doc

    def assert_held(self, record, doc):
        built = T.build(self.records, self.cache, '2026-12-06')
        self.assertFalse(built['divisions'], 'unsafe source roll must not generate a correction')
        self.assertTrue(built['open_items'])
        old = deepcopy(record)
        self.assertEqual(T.apply({record['key']: record}, doc), [])
        self.assertEqual(record, old, 'a stale reviewed proof must not bypass the gate')
        repaired = deepcopy(record)
        repaired['ayes'], repaired['noes'] = doc['divisions'][record['key']]['after']
        for field in ('ayes', 'noes'):
            proof = doc['divisions'][record['key']]
            if proof['before'][T.FIELDS.index(field)] != proof['after'][T.FIELDS.index(field)]:
                repaired['_meta']['corrections'] = [T.correction(proof, field, doc)]
                self.assertFalse(T.reviewed_change(repaired, field, record[field], repaired[field], doc))

    def test_house_roll_with_dated_speaker_is_refused_even_without_a_tie_or_office_label(self):
        self.assert_held(*self.fixture(house='representatives', speaker=True))

    def test_empty_side_roll_is_refused_for_generation_and_stale_manifest_application(self):
        for before, after in [((3, 0), (4, 0)), ((0, 3), (0, 4))]:
            with self.subTest(before=before, after=after):
                self.assert_held(*self.fixture(before=before, after=after))

    def test_transitions_into_and_out_of_a_tie_are_refused_in_both_chambers(self):
        for house in ('senate', 'representatives'):
            for before, after in [((3, 4), (4, 4)), ((4, 4), (3, 4))]:
                with self.subTest(house=house, before=before, after=after):
                    self.assert_held(*self.fixture(house=house, before=before, after=after))

    def test_speaker_transition_dates_are_inclusive_and_later_office_labels_are_not_evidence(self):
        record, doc = self.fixture(house='representatives', speaker=True)
        proof = doc['divisions'][record['key']]
        for boundary in ('fromdate', 'todate'):
            with self.subTest(boundary=boundary):
                periods = deepcopy(doc['speaker_periods'])
                periods[0][boundary] = record['date']
                self.assertIn('house-roll-contains-dated-speaker',
                              T.safety_reasons(record, proof['before'], proof['after'], periods))
        record['members'][0]['vote'] = 'paired'
        self.assertIn('house-roll-contains-dated-speaker',
                      T.safety_reasons(record, proof['before'], proof['after'], doc['speaker_periods']))
        # A historical ordinary vote by a person labelled SPK in a later
        # source is not a vote by that day's Speaker.
        record, doc = self.fixture(house='representatives')
        record['members'][0]['office'] = 'SPK'
        proof = doc['divisions'][record['key']]
        self.assertTrue(T.matches(record, proof, doc['speaker_periods']))
        self.assertFalse(T.matches(record, proof, []), 'House corrections require dated Speaker evidence')

    def test_disputed_printed_total_stays_open_and_existing_ties_are_allowed(self):
        record, doc = self.fixture()
        record['key'] = 'federal-representatives-536'
        self.assertIn(T.REVIEW_HOLDS[record['key']],
                      T.safety_reasons(record, [73, 57], [75, 59], []))
        record, doc = self.fixture(before=(3, 3), after=(4, 4))
        self.assertEqual(T.safety_reasons(record, [3, 3], [4, 4], []), [])

    def test_finding_id_migration_preserves_exact_provenance_without_duplicates(self):
        record, doc = self.fixture()
        proof = doc['divisions'][record['key']]
        entry = T.correction(proof, 'ayes', doc)
        record['_meta']['corrections'] = [{**entry, 'finding': T.LEGACY_FINDING}]
        T.apply({record['key']: record}, doc)
        self.assertEqual(record['_meta']['corrections'], [entry])
        T.apply({record['key']: record}, doc)
        self.assertEqual(record['_meta']['corrections'], [entry])

    def test_shared_chair_module_is_generated_from_reviewed_roles(self):
        from scripts.build_division_chairs import render
        self.assertEqual((T.ROOT / 'portal/public/division-chairs.js').read_text(), render())

    def test_bill_snapshots_exclude_chairs_and_reconciliation_is_idempotent(self):
        from scripts import export_bills as B
        directory = T.ROOT / 'portal/public/bills'
        docs, _ = B.retained_bills(directory)
        before = deepcopy(docs)
        B.reconcile_divisions(docs, T.ROOT / 'portal/public/divisions')
        self.assertEqual(docs, before)
        proofs = json.loads((T.ROOT / 'scripts/evidence/division-chair-bill-splits.json').read_text())['divisions']
        seen = set()
        for doc in docs:
            for d in doc.get('divisions', []):
                if d['key'] in proofs:
                    seen.add(d['key'])
                    self.assertEqual(d['party_splits'], proofs[d['key']]['after'])
                    self.assertEqual(d['party_coverage'], proofs[d['key']]['coverage_after'])
        self.assertEqual(seen, set(proofs))

    def test_all_fourteen_recorded_speaker_reviews_use_source_chronology(self):
        from scripts import export_division_pages as D
        review = T.chair_review()['divisions']
        self.assertEqual(len(review), 24)
        former = {f'federal-representatives-{n}' for n in (956, 957, 958)}
        for key, evidence in review.items():
            with self.subTest(key=key):
                record = json.loads((T.ROOT / f'portal/public/divisions/division-{key}.json').read_text())
                self.assertEqual(T.roll_hash(record), evidence['published_roll_sha256'])
                self.assertEqual([record[f] for f in T.FIELDS], evidence['published_counts'])
                D.label_coverage({key: record})
                self.assertEqual(record['_meta']['member_coverage'], 'recorded' if key in former else 'partial')
                if key in former:
                    self.assertNotIn('10335', T.presiding_ids(record))
                    self.assertLess(evidence['former_speaker_exception']['resignation_node_index'],
                                    evidence['former_speaker_exception']['division_node_index'])
                else:
                    self.assertTrue(T.coverage_hold(record))
                    record['_meta']['member_coverage'] = 'recorded'
                    self.assertEqual(D.coverage_rank(record), 1)

    def test_recorded_rolls_are_scanned_before_matching_counts_can_skip_chair_discovery(self):
        import xml.etree.ElementTree as ET
        record, doc = self.fixture(house='representatives', before=(4, 2), after=(4, 2))
        record['_meta']['member_coverage'] = 'recorded'
        path = self.cache / 'raw/representatives_debates/2009-03-11.xml'
        root = ET.fromstring(path.read_text())
        root.insert(0, ET.fromstring('<speech id="chair-context"><p>The House divided. '
            '(The Deputy Speaker—Example Member 1)</p></speech>'))
        path.write_text(ET.tostring(root, encoding='unicode'))
        offices = self.cache / 'representatives.xml'
        offices.write_text(offices.read_text().replace('id="office1"', 'id="office1" firstname="Example Member" lastname="1"'))
        (self.records / ('division-' + record['key'] + '.json')).write_text(json.dumps(record))
        built = T.build(self.records, self.cache, '2026-12-06')
        self.assertEqual(built['chair_scan']['published_house_slots_checked'], 1)
        self.assertEqual(built['chairs'][record['key']]['person_ids'], ['1'])
        self.assertEqual(built['chairs'][record['key']]['basis'], 'explicit-division-chair-label')
        self.assertIn('matching-house-roll-contains-presiding-member', built['open_items'][0]['reason'])
        from scripts import export_division_pages as D
        with patch.object(D.division_tallies, 'load', return_value=built):
            D.label_coverage({record['key']: record})
        self.assertEqual(record['_meta']['member_coverage'], 'partial')

    def test_adjacent_dated_speaker_putting_question_restores_one_vote_correction(self):
        import xml.etree.ElementTree as ET
        record, doc = self.fixture(house='representatives', before=(3, 2), after=(4, 3))
        path = self.cache / 'raw/representatives_debates/2009-03-11.xml'
        root = ET.fromstring(path.read_text())
        speech = ET.fromstring('<speech id="speaker-question" speakerid="speaker-office"><p>'
                              'The question is that the motion be agreed to.</p></speech>')
        root.insert(0, speech)
        path.write_text(ET.tostring(root, encoding='unicode'))
        built = T.build(self.records, self.cache, '2026-12-06')
        proof = built['divisions'][record['key']]
        self.assertEqual(proof['chair']['person_ids'], ['900'])
        self.assertEqual(proof['chair']['basis'], 'dated-speaker-put-question')
        self.assertNotIn('printed_total', proof)
        self.assertTrue(T.apply({record['key']: record}, built))
        self.assertEqual([record['ayes'], record['noes']], [4, 3])
        for text, speaker in [('An ordinary speech about the question is important.', 'speaker-office'),
                              ('The question is that the motion be agreed to.', 'office1')]:
            with self.subTest(text=text, speaker=speaker):
                speech.find('p').text = text
                speech.set('speakerid', speaker)
                path.write_text(ET.tostring(root, encoding='unicode'))
                rejected = T.build(self.records, self.cache, '2026-12-06')
                self.assertNotIn(record['key'], rejected['divisions'])
        # Neither a preceding ordinary MP's motion nor an unidentified
        # question-putter can establish a presiding Speaker absent from a roll.

    def test_restored_source_proofs_name_a_dated_speaker_absent_from_each_roll(self):
        restored = (4273,4274,4275,4276,4277,4471,4490,4491,4492,4734,4799,4800,4801,
                    5021,5022,5023,5024,5025,5376,5441,5456,5540,5602,5603,6083,6732,
                    6733,6784,7017,7166,7209,7619)
        doc = T.load()
        for n in restored:
            with self.subTest(division=n):
                key = f'federal-representatives-{n}'
                proof = doc['divisions'][key]
                record = json.loads((T.ROOT / f'portal/public/divisions/division-{key}.json').read_text())
                self.assertEqual(proof['chair']['basis'], 'dated-speaker-put-question')
                self.assertTrue(T.matches(record, proof, doc['speaker_periods']))
                self.assertEqual(record['_meta']['member_coverage'], 'recorded')
                self.assertFalse(set(proof['chair']['person_ids']) & {str(m.get('person_id') or '').removeprefix('tvfy_') for m in record['members']})
        self.assertNotIn('federal-representatives-806', doc['divisions'])

    def test_deputy_or_acting_chair_in_roll_is_refused_even_with_printed_totals(self):
        record, doc = self.fixture(house='representatives')
        proof = doc['divisions'][record['key']]
        printed = {'key': record['key'], 'date': record['date'], 'totals': proof['after']}
        for role in ('Deputy Speaker', 'Acting Speaker', 'Temporary Speaker', 'Acting Deputy Speaker', 'Second Deputy Speaker'):
            with self.subTest(role=role):
                proof['chair'] = {'person_ids': ['1'], 'role': role}
                proof['printed_total'] = printed
                self.assertIn('house-roll-contains-source-chair', T.safety_reasons(
                    record, proof['before'], proof['after'], doc['speaker_periods'], proof['chair'], printed))
                self.assertFalse(T.matches(record, proof, doc['speaker_periods']))
                self.assertEqual(T.apply({record['key']: deepcopy(record)}, doc), [])

    def test_unknown_house_chair_holds_ties_and_one_vote_margins(self):
        for before, after, reason in [((3, 3), (4, 4), 'house-tie-chair-unidentified'),
                                      ((3, 2), (4, 3), 'house-one-vote-margin-without-printed-total-or-chair')]:
            with self.subTest(after=after):
                record, doc = self.fixture(house='representatives', before=before, after=after)
                proof = doc['divisions'][record['key']]
                self.assertIn(reason, T.safety_reasons(record, list(before), list(after), doc['speaker_periods']))
                self.assert_held(record, doc)
                if after[0] != after[1]:
                    proof['printed_total'] = {'key': record['key'], 'date': record['date'], 'totals': list(after)}
                    self.assertTrue(T.matches(record, proof, doc['speaker_periods']))
                    proof['printed_total']['date'] = '2009-03-12'
                    self.assertFalse(T.matches(record, proof, doc['speaker_periods']))

    def test_explicit_deputy_chair_label_is_local_and_dated(self):
        import xml.etree.ElementTree as ET
        nodes = list(ET.fromstring('<debates><speech id="chair-context"><p>The House divided. '
            '(The Deputy Speaker—Ms Example Member)</p></speech><division/></debates>'))
        terms = {'22': [{'house': 'representatives', 'firstname': 'Example', 'lastname': 'Member',
                         'fromdate': '2008-01-01', 'todate': '2010-01-01'}]}
        for role in ('Deputy Speaker', 'Acting Speaker', 'Acting Deputy Speaker', 'Temporary Deputy Speaker', 'Second Deputy Speaker', 'Chairman'):
            nodes[0].find('p').text = f'The House divided. (The {role}—Ms Example Member)'
            self.assertEqual(T.source_chair(nodes, nodes[1], {}, terms, '2009-03-11')['person_ids'], ['22'])
        chair = T.source_chair(nodes, nodes[1], {}, terms, '2009-03-11')
        self.assertEqual(chair['person_ids'], ['22'])
        self.assertEqual(chair['source_gid'], 'chair-context')
        self.assertIsNone(T.source_chair(nodes, nodes[1], {}, terms, '2011-03-11'))
        nodes.insert(1, ET.Element('division'))
        self.assertIsNone(T.source_chair(nodes, nodes[2], {}, terms, '2009-03-11'))

    def test_reviewed_blockers_are_not_published_as_complete_or_eligible_for_party_comparison(self):
        root = Path(__file__).resolve().parents[1]
        doc = T.load()
        required = {f'federal-representatives-{n}' for n in (
            800, 784, 5708, 7618, 7222, 5468, 4272, 4707, 5064, 5416, 5601, 5704,
            4565, 5107, 9007, 7511, 675, 676, 4682, 4689, 5101, 5267, 5419, 5707, 5773,
            4269, 396, 502, 536)}
        required.update(f'federal-senate-{n}' for n in (
            1656, 1672, 1678, 1882, 1894, 1911, 3301, 3332, 3432, 3440, 5238, 5302, 5354))
        open_keys = {item['key'] for item in doc['open_items']}
        self.assertTrue(required <= open_keys)
        for key in required:
            with self.subTest(key=key):
                self.assertNotIn(key, doc['divisions'])
                record = json.loads((root / f'portal/public/divisions/division-{key}.json').read_text())
                self.assertEqual(record['_meta']['member_coverage'], 'partial')
                self.assertFalse(any(c.get('finding') == T.FINDING for c in record['_meta'].get('corrections', [])))
        for key, proof in doc['divisions'].items():
            record = json.loads((root / f'portal/public/divisions/division-{key}.json').read_text())
            self.assertTrue(T.matches(record, proof, doc['speaker_periods']), key)


if __name__ == '__main__':
    unittest.main()
