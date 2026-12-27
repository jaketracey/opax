import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from parli.ingest import austender, austender_full
from scripts.audit_contract_periods import audit
from scripts.export_suppliers import replay_period_evidence


class ContractPeriodTests(unittest.TestCase):
    def test_canberra_midnight_recovers_summer_winter_and_year_boundaries(self):
        for raw, expected in [
            ('2016-06-30T14:00:00Z', '2016-07-01'),
            ('2026-03-12T13:00:00Z', '2026-03-13'),
            ('2025-12-31T13:00:00Z', '2026-01-01'),
            ('2026-04-04T13:00:00Z', '2026-04-05'),
            ('2026-04-05T14:00:00Z', '2026-04-06'),
            ('2026-10-03T14:00:00Z', '2026-10-04'),
            ('2026-10-04T13:00:00Z', '2026-10-05'),
        ]:
            with self.subTest(raw=raw):
                self.assertEqual(austender_full.period_date(raw), expected)

    def test_date_only_non_midnight_invalid_and_missing_inputs_are_preserved(self):
        for raw in ('2026-01-01', '2026-01-01T00:00:00Z', '2026-01-01T13:20:00Z',
                    '1900-01-01', 'not-a-date', None):
            with self.subTest(raw=raw):
                self.assertEqual(austender_full.period_date(raw), raw[:10] if raw else None)

    def test_both_ingesters_use_period_normalizer_and_keep_publication_utc_day(self):
        release = {'id': 'release', 'date': '2025-12-31T23:00:00Z', 'contracts': [
            {'id': 'CN1', 'value': {'amount': 10}, 'period': {
                'startDate': '2025-12-31T13:00:00Z', 'endDate': '2026-12-30T13:00:00Z'}}]}
        row = austender_full.rows_of(release, 'stamp')[0]
        self.assertEqual((row[4], row[18], row[19]), ('2025-12-31', '2026-01-01', '2026-12-31'))
        with patch.object(austender.SESSION, 'get') as get:
            get.return_value.json.return_value = {'releases': [release]}
            legacy = austender.fetch_contracts_by_date_range('2025-12-31', '2025-12-31', min_amount=0)[0]
        self.assertEqual((legacy['start_date'], legacy['end_date']), ('2026-01-01', '2026-12-31'))

    def test_evidence_replay_is_exact_idempotent_and_updates_years_and_agency(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'suppliers').mkdir()
            contract = {'id': 'CN1', 'base_id': 'CN1', 'published': '2025-12-31', 'amount': 10,
                        'start_date': '2025-12-31', 'end_date': '2026-12-30', 'agency': 'Agency'}
            profile = {'id': 's-1', 'name': 'Acme', 'abn': None, 'contracts': [contract],
                       'total': 10, 'count': 1, 'years': [{'year': 2025, 'total': 10, 'count': 1}],
                       'first_year': 2025, 'last_year': 2025}
            row = {k: profile[k] for k in ('id', 'total', 'count', 'abn', 'first_year', 'last_year')}
            row['profile_path'] = '/suppliers/aa.json'
            (root / 'suppliers.json').write_text(json.dumps({'meta': {}, 'suppliers': [row]}))
            (root / 'suppliers/aa.json').write_text(json.dumps({'profiles': {'s-1': profile}}))
            source = {'retrieved': '2026-12-05', 'pages': [{'url': 'https://api.tenders.gov.au/source',
                'releases': [{'id': 'release', 'date': '2025-12-31T23:00:00Z', 'contracts': [
                    {'id': 'CN1', 'value': {'amount': '11'}, 'period': {
                        'startDate': '2025-12-31T13:00:00Z', 'endDate': '2026-12-30T13:00:00Z'}}]}]}]}
            evidence = root / 'evidence.json'
            evidence.write_text(json.dumps(source))
            self.assertEqual(audit(root, [evidence])['period_date_field_fixes'], 0)
            source['pages'][0]['releases'][0]['contracts'][0]['value']['amount'] = '10'
            evidence.write_text(json.dumps(source))
            # Production export runs this after writing rows from a read-only,
            # possibly pre-fix DB, including when that DB is exported over SSH.
            result = replay_period_evidence(root, [evidence])
            self.assertEqual((result['period_date_field_fixes'], result['period_date_contract_fixes']), (2, 1))
            self.assertEqual(result['fixes'][0]['before'], '2025-12-31')
            p = json.loads((root / 'suppliers/aa.json').read_text())['profiles']['s-1']
            self.assertEqual((p['first_year'], p['years'][0]['year'], p['total']), (2026, 2026, 10))
            agencies = json.loads((root / 'agencies.json').read_text())['agencies']
            a = json.loads((root / agencies[0]['profile_path'].lstrip('/')).read_text())
            self.assertEqual((a['first_year'], a['contracts'][0]['start_date']), (2026, '2026-01-01'))
            self.assertEqual(audit(root, [evidence], apply=True)['period_date_field_fixes'], 0)
            # A subsequent stale export cannot permanently restore the UTC day.
            p['contracts'][0]['start_date'] = '2025-12-31'
            p['contracts'][0]['end_date'] = '2026-12-30'
            (root / 'suppliers/aa.json').write_text(json.dumps({'profiles': {'s-1': p}}))
            self.assertEqual(replay_period_evidence(root, [evidence])['period_date_field_fixes'], 2)


class ContractAuditTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.contract = {'id': 'CN1', 'amount': 10, 'published': '2026-03-23',
                         'start_date': None, 'end_date': '2026-11-18', 'agency': 'Agency'}
        row = {'id': 's-1', 'profile_path': '/shard.json', 'total': 10, 'count': 1}
        self.shard = self.root / 'shard.json'
        (self.root / 'suppliers.json').write_text(json.dumps({'suppliers': [row]}))
        self.shard.write_text(json.dumps({'profiles': {'s-1': {**row, 'contracts': [self.contract]}}}))

    def test_review_unexplained_dates_without_writing_or_flagging_placeholders(self):
        source = {'id': 'CN1', 'value': {'amount': '10.00'}, 'period': {
            'startDate': '1900-01-01', 'endDate': '2027-05-30T14:00:00Z'}}
        release = {'id': 'one', 'date': '2026-03-23T21:30:00Z', 'contracts': [source]}
        evidence = self.root / 'evidence.json'

        def replay(releases):
            evidence.write_text(json.dumps({'pages': [{'url': 'https://api.tenders.gov.au/source',
                                                       'releases': releases}]}))
            result = audit(self.root, [evidence], apply=True)
            self.assertEqual(result['fixes'], [])
            return result['period_date_reviews']

        before = self.shard.read_bytes()
        self.assertEqual(replay([{**release, 'date': '2026-03-24'}]), [])
        review, = replay([release])
        self.assertEqual((review['contract'], review['field'], review['published']),
                         ('CN1', 'end_date', '2026-11-18'))
        self.assertEqual(review['sources'][0]['date'], '2027-05-31')
        self.assertIn('releases[id=one]', review['sources'][0]['source_cell'])
        # Even an apparent UTC truncation cannot be applied if another source disagrees.
        second = {**source, 'period': {**source['period'], 'endDate': '2026-11-18T13:00:00Z'}}
        review, = replay([release, {**release, 'id': 'two', 'contracts': [second]}])
        self.assertEqual([s['date'] for s in review['sources']], ['2027-05-31', '2026-11-19'])
        self.assertEqual(self.shard.read_bytes(), before)

    def test_agency_must_list_the_same_contract_once_for_the_same_supplier_and_bucket(self):
        row = {'id': 'a-1', 'name': 'Agency', 'profile_path': '/agency.json', 'total': 10, 'count': 1}
        (self.root / 'agencies.json').write_text(json.dumps({'agencies': [row]}))
        contract = {**self.contract, 'supplier_id': 's-1'}

        def check(counted, withheld):
            (self.root / 'agency.json').write_text(json.dumps({**row, 'contracts': counted, 'withheld': withheld}))
            return [m['contract'] for m in audit(self.root)['agency_mismatches']]

        self.assertEqual(check([contract], []), [])
        self.assertEqual(check([], []), ['CN1'])
        self.assertEqual(check([contract, contract], []), ['CN1'])
        self.assertEqual(check([], [contract]), ['CN1'])
        self.assertEqual(check([{**contract, 'supplier_id': 's-2'}], []), ['CN1'])
        self.assertEqual(check([{**contract, 'url': 'https://example.org/another'}], []), ['CN1'])
        row['name'] = 'Other agency'
        self.assertEqual(check([contract], []), ['CN1'])
