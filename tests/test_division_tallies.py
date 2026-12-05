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
                       'ayes': 1, 'noes': 0, 'result': 'affirmative',
                       'members': [{'person_id': 'tvfy_1', 'name': 'Alex Example', 'vote': 'aye'},
                                   {'person_id': 'tvfy_2', 'name': 'Bo Sample', 'vote': 'aye'}],
                       '_meta': {'member_coverage': 'partial'}}
        self.xml = '''<debates><division divdate="2009-03-11" divnumber="2" id="example-gid">
          <divisioncount ayes="2" noes="0" tellerayes="1"/>
          <memberlist vote="aye"><member id="office1">Alex Example</member>
          <member id="office2">Bo Sample</member></memberlist></division></debates>'''
        (self.cache / 'people.xml').write_text('''<people>
          <person id="person/1"><office id="office1"/></person>
          <person id="person/2"><office id="office2"/></person></people>''')
        (self.cache / 'senators.xml').write_text('''<members>
          <member id="office1" house="senate" fromdate="2008-01-01" todate="2010-01-01"/>
          <member id="office2" house="senate" fromdate="2008-01-01" todate="2010-01-01"/>
          </members>''')
        (self.cache / 'representatives.xml').write_text('<members/>')

    def build(self, xml=None, record=None):
        (self.cache / 'raw/senate_debates/2009-03-11.xml').write_text(self.xml if xml is None else xml)
        (self.records / ('division-' + self.key + '.json')).write_text(json.dumps(self.record if record is None else record))
        return T.build(self.records, self.cache, '2026-12-05')

    def test_primary_printed_tally_includes_teller_and_provenance_is_reproducible(self):
        doc = self.build()
        self.assertEqual(doc, self.build())
        self.assertEqual(len(doc['divisions']), 1)
        proof = doc['divisions'][self.key]
        self.assertEqual(proof['before'], [1, 0])
        self.assertEqual(proof['after'], [2, 0])
        self.assertEqual(proof['source_gid'], 'example-gid')
        self.assertEqual(len(doc['source_sha256'][proof['source_file']]), 64)
        record = deepcopy(self.record)
        changes = T.apply({self.key: record}, doc)
        self.assertEqual([(c['field'], c['from'], c['to']) for c in changes], [('ayes', 1, 2)])
        self.assertEqual(record['result'], 'affirmative')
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


if __name__ == '__main__':
    unittest.main()
