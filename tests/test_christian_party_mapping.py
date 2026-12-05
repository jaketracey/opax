"""Concurrent Fred Nile and Australian Christians returns stay separate."""
import csv
from copy import deepcopy
import io
from pathlib import Path
import tempfile
import unittest
import zipfile

from parli.ingest.ext_common import canonical_party
from scripts.repair_christian_party_returns import repair, source_party_blocks


class ChristianPartyMappingTests(unittest.TestCase):
    def test_source_branch_spellings_and_national_suffix(self):
        for name in (
            'Christian Democratic Party (Fred Nile Group)',
            'Christian Democratic Party (Fred Nile Group) - NSW',
            'Christian Democratic Party (Fred Nile Group) QLD',
            'Christian Democratic Party (Fred Nile Group) - NATIONAL',
            'Christian Democratic Party (Fred Nile Group) Natio',
            'Christian Democratic Party (Fred Nile Group) WA Branch',
            'Christian Democratic Party (Fred Nile Group) WA Branch CDP-WA',
            'Christian Democratic Party - WA',
            'Christian Democratic Party (Western Australia)',
        ):
            with self.subTest(name=name):
                self.assertEqual(canonical_party(name), 'Christian Democratic Party (Fred Nile Group)')
        self.assertEqual(canonical_party('Australian Christians'), 'Australian Christians')
        self.assertEqual(canonical_party('National Party of Australia'), 'Nationals')

    def source_bundle(self):
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, 'w') as zf:
            # The remaining files carry no returns in this minimal source bundle.
            for name in ('Associated Entity Returns.csv', 'Significant Third Party Returns.csv',
                         'Third Party Returns.csv', 'Donor Returns.csv', 'MemberOfParliamentReturns.csv',
                         'Detailed Debts.csv', 'Detailed Discretionary Benefits.csv', 'Capital Contributions.csv'):
                zf.writestr(name, '')
            parties = io.StringIO()
            writer = csv.writer(parties)
            writer.writerow(['Financial Year', 'Name', 'Party Group', 'Total Receipts', 'Total Payments', 'Total Debts'])
            writer.writerow(['2021-22', 'Australian Christians', '', 291244, 302681, 0])
            writer.writerow(['2021-22', 'Christian Democratic Party (Fred Nile Group)', '', 991795, 888332, 410479])
            # Historical files can repeat one disclosed name for different
            # headline records. Also retain a genuinely distinct branch name.
            writer.writerow(['2021-22', 'CHRISTIAN DEMOCRATIC PARTY (FRED NILE GROUP)', '', 100, 50, 0])
            writer.writerow(['2021-22', 'Christian Democratic Party (Fred Nile Group) NSW', '', 200, 100, 0])
            writer.writerow(['2010-2011', 'Christian Democratic Party (Fred Nile Group) WA Branch',
                             'Christian Democratic Party (Fred Nile Group)', 200, 100, 0])
            writer.writerow(['2021-22', "Pauline Hanson's One Nation", '', 500, 200, 0])
            zf.writestr('Party Returns.csv', parties.getvalue())
            receipts = io.StringIO()
            writer = csv.writer(receipts)
            writer.writerow(['Financial Year', 'Return Type', 'Recipient Name', 'Received From', 'Receipt Type', 'Value'])
            writer.writerow(['2021-22', 'Political Party Return', 'Australian Christians', 'Example Donor', 'Donation Received', 20000])
            writer.writerow(['2021-22', 'Political Party Return', 'Christian Democratic Party (Fred Nile Group)', 'Example Donor', 'Other Receipt', 40000])
            writer.writerow(['2021-22', 'Political Party Return', 'Christian Democratic Party (Fred Nile Group) NSW', 'Example Donor', 'Donation Received', 50000])
            zf.writestr('Detailed Receipts.csv', receipts.getvalue())
        buffer.seek(0)
        return buffer

    def test_annual_builder_and_published_blocks_do_not_combine_concurrent_returns(self):
        blocks = source_party_blocks(self.source_bundle())
        self.assertEqual(blocks['Australian Christians']['returns'], [
            ['2021-22', 291244, 302681, 0, 1, 20000, None, None],
        ])
        self.assertEqual(blocks['Christian Democratic Party (Fred Nile Group)']['returns'], [
            ['2010-11', 200, 100, 0, 1, None, None, None],
            ['2021-22', 992095, 888482, 410479, 3, 50000, 40000, None],
        ])

    def test_repair_requires_exact_source_baseline_and_is_idempotent(self):
        with tempfile.TemporaryDirectory() as directory:
            archive = Path(directory) / 'AllAnnualData.zip'
            archive.write_bytes(self.source_bundle().getvalue())
            baseline = source_party_blocks(archive, ('Australian Christians', 'One Nation'), former_projection=True)
            published = {'parties': baseline, 'meta': {'counts': {'parties': 2}}}
            mismatched = deepcopy(published)
            mismatched['parties']['Australian Christians']['returns'][0][1] += 1
            untouched = deepcopy(mismatched)
            with self.assertRaisesRegex(ValueError, 'cached source baseline'):
                repair(mismatched, archive)
            self.assertEqual(mismatched, untouched)
            repair(published, archive)
            self.assertEqual(published['meta']['counts']['parties'], 3)
            first_repair = deepcopy(published)
            again = repair(published, archive)
            self.assertEqual(published, first_repair)
            self.assertEqual(again['itemised_changes'], [])
            self.assertEqual(again['before'], again['after'])

    def test_reviewed_wa_predecessor_projection_is_corrected_from_the_same_source(self):
        with tempfile.TemporaryDirectory() as directory:
            archive = Path(directory) / 'AllAnnualData.zip'
            archive.write_bytes(self.source_bundle().getvalue())
            reviewed = source_party_blocks(archive, ('Australian Christians', 'Christian Democratic Party (Fred Nile Group)',
                                                     'One Nation'), wa_predecessor_projection=True)
            published = {'parties': reviewed, 'meta': {'counts': {'parties': 3}}}
            repair(published, archive)
            self.assertEqual(published['parties']['Australian Christians']['returns'][0][0], '2021-22')
            self.assertEqual(published['parties']['Christian Democratic Party (Fred Nile Group)']['returns'][0],
                             ['2010-11', 200, 100, 0, 1, None, None, None])


if __name__ == '__main__':
    unittest.main()
