"""Offline checks for the reviewed GrantConnect venue sample."""
from copy import deepcopy
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from scripts import validate_grants_history as history


class GrantHistoryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = json.loads((history.PUBLIC / 'research/grants-history.json').read_text())
        cls.rows = {r['id']: r for r in cls.data['records']}
        cls.matches = history.federal_awards(cls.rows)

    def test_reviewed_sample_preserves_coverage_and_classifies_public_projects(self):
        summary = history.validate(self.data)
        self.assertEqual(summary['awards'], 11)
        self.assertEqual(summary['current_recorded_value'], 84307200)
        self.assertTrue(all(r.get('entity_type') for r in self.rows.values()))
        for ga, kind in [('GA34203', 'trust'), ('GA227405', 'council'), ('GA302956', 'government')]:
            self.assertEqual(self.rows[ga]['entity_type'], kind)
        museums = [r for r in self.rows.values() if r['state'] == 'QLD' and
                   r['publish_date'] < '2020-01-01' and 'museum' in r['title'].casefold()]
        self.assertEqual({r['id'] for r in museums}, {'GA34203', 'GA39469'})
        self.assertEqual(sum(r['value'] for r in museums), 21300000)

    def test_notice_and_profile_must_agree_even_with_a_matching_alias(self):
        row = self.rows['GA302956']
        key, profile, grant = self.matches[row['id']]
        notice = dict(ga_id='GA302956', recipient_abn='81213956472',
                      guid='04cfc857-7d5f-44e0-aaa0-f04d9c7f10f5',
                      recipient_name='Office for Recreation Sport and Racing',
                      confidential_contract=0, confidential_outputs=0)
        match = key, profile, grant
        self.assertEqual(history.organisation_type(row, match, notice), 'government')
        for change in [dict(recipient_abn='97694995462'), dict(ga_id='GA34203'), dict(guid='other'),
                       dict(recipient_name='Other'), dict(confidential_contract=1),
                       dict(confidential_outputs=1), dict(aggregate=True)]:
            with self.subTest(change=change):
                self.assertIsNone(history.organisation_type(row, match, {**notice, **change}))
        for change in [dict(id='GA34203'), dict(guid='other'), dict(v=1), dict(s='2020-01-01'), dict(pr='Other')]:
            with self.subTest(change=change):
                self.assertIsNone(history.organisation_type(row, (key, profile, {**grant, **change}), notice))

    def test_unknown_or_private_recipients_cannot_acquire_an_organisation_type(self):
        row = self.rows['GA34203']
        key, profile, grant = self.matches[row['id']]
        self.assertIsNone(history.organisation_type(row, None))
        bad = dict(profile, abn='97694995463', id='abn:97694995463')
        self.assertIsNone(history.organisation_type(row, ('abn-97694995463', bad, grant)))
        for change in [dict(k='unknown'), dict(k='individual'), dict(abr=None),
                       dict(abr=dict(status='ACT', etype='IND')), dict(abn_method='name'),
                       dict(abn=None), dict(id='person:1'), dict(n='Other', aliases=[])]:
            with self.subTest(change=change):
                self.assertIsNone(history.organisation_type(row, (key, {**profile, **change}, grant)))

    def test_missing_or_duplicate_award_sources_stop_regeneration(self):
        with TemporaryDirectory() as directory, patch.object(history, 'PUBLIC', Path(directory)):
            path = Path(directory) / 'grants/federal'
            path.mkdir(parents=True)
            with self.assertRaisesRegex(ValueError, 'Missing federal'):
                history.federal_awards(self.rows)
            for n in [1, 2]:
                (path / f'shard-{n}.json').write_text(json.dumps({'profile': {'grants': [{'id': 'GA34203'}]}}))
            with self.assertRaisesRegex(ValueError, 'GA34203: ambiguous'):
                history.federal_awards(self.rows)

    def test_regeneration_requires_notices_and_removes_unverified_types(self):
        data = deepcopy(self.data)
        with self.assertRaisesRegex(ValueError, 'Original GrantConnect notices'):
            history.validate(data, update_types=True)
        # In-memory notice fixtures exercise the writer without distributing the archive.
        notices = {}
        for row in data['records']:
            _, profile, grant = self.matches[row['id']]
            notices[row['id']] = dict(row, ga_id=row['id'], guid=grant['guid'], recipient_abn=profile['abn'],
                                      recipient_name=row['recipient'], detail_activity=row['activity'],
                                      confidential_contract=0, confidential_outputs=0)
            del row['entity_type']
        with patch.object(history, 'federal_awards', return_value=self.matches):
            with self.assertRaisesRegex(ValueError, 'entity type'):
                history.validate(data)
            history.validate(data, notices, update_types=True)
            self.assertEqual(data, self.data)
            notices['GA34203']['recipient_abn'] = None
            history.validate(data, notices, update_types=True)
            self.assertNotIn('entity_type', next(r for r in data['records'] if r['id'] == 'GA34203'))
