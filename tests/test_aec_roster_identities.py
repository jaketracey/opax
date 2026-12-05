import unittest
from unittest.mock import patch

from scripts import export_aec_extras as exporter
from scripts.repair_aec_roster_identities import repair


def entity(name, years, peak):
    return {'name': name, 'kind': 'associated_entity', 'years': years, 'peak': peak}


class RosterIdentityTests(unittest.TestCase):
    def test_company_and_separately_lodged_trust_have_distinct_roster_keys(self):
        self.assertNotEqual(exporter.roster_key('Example Ltd'), exporter.roster_key('Example Trust'))
        self.assertNotEqual(exporter.roster_key('Example Ltd'), exporter.roster_key('Example Holdings Ltd'))
        self.assertEqual(exporter.roster_key('Example Pty Ltd'), exporter.roster_key('EXAMPLE LIMITED'))

    def test_roster_assigns_each_return_to_its_own_entity(self):
        def row(name, amount):
            return {'entity_name': name, 'kind': 'associated_entity', 'fy': '1998-99',
                    'return_type': 'Associated Entity Return', 'apc': None, 'abn': None,
                    'total_receipts': amount, 'total_payments': 0, 'total_debts': 0,
                    'electoral_expenditure': None, 'total_donations_received': None}
        roster = exporter.roster_entities(lambda *args: [row('Example Ltd', 120_000), row('Example Trust', 100_000)])
        self.assertEqual(len(roster), 2)
        self.assertEqual(roster['example']['years'][0][1], 120_000)
        self.assertEqual(roster['example trust']['years'][0][1], 100_000)

    def test_repair_splits_years_without_adding_them_to_each_identity(self):
        first, second = ['1998-99', 100, 80, 20, None, None], ['1998-99', 40, 30, 10, None, None]
        old = entity('Example Trust', [first, second], 100_000)
        one, two = entity('Example Ltd', [first], 100_000), entity('Example Trust', [second], 100_000)
        split = {'old_key': exporter.norm_key(old['name']), 'entities': [one, two]}
        published = {'entities': [old], 'meta': {'counts': {'entities': 1, 'by_kind': {'associated_entity': 1}, 'entities_before_floor': 1}}}
        repair(published, [split], capped=False)
        self.assertEqual(published['entities'], [one, two])
        self.assertEqual(published['meta']['counts']['entities_before_floor'], 2)
        repair(published, [split], capped=False)
        self.assertEqual(published['entities'], [one, two])
        self.assertEqual(published['meta']['counts']['entities_before_floor'], 2)

    def test_split_keeps_the_existing_roster_cap(self):
        old = entity('Example Trust', [['1998-99'], ['1998-99']], 300_000)
        low = entity('Other Ltd', [['1998-99']], 110_000)
        split = {'old_key': exporter.norm_key(old['name']), 'entities': [
            entity('Example Ltd', [['1998-99']], 300_000),
            entity('Example Trust', [['1998-99']], 200_000)]}
        published = {'entities': [old, low], 'meta': {'counts': {'entities': 2,
            'roster_by_kind': {'associated_entity': 2}, 'entities_before_cap': 2}}}
        with patch.dict(exporter.ROSTER_CAPS, {'associated_entity': 2}):
            changes = repair(published, [split], capped=True)
        self.assertEqual(len(published['entities']), 2)
        self.assertEqual(changes['removed_by_cap'], ['Other Ltd'])
        self.assertEqual(published['meta']['counts']['entities_before_cap'], 3)

    def test_repair_refuses_changed_values_even_with_the_same_row_count(self):
        split = {'old_key': 'example', 'entities': [
            entity('Example Ltd', [['1998-99', 100_000]], 100_000),
            entity('Example Trust', [['1998-99', 200_000]], 200_000)]}
        published = {'entities': [entity('Example Trust', [['1998-99', 100_001], ['1998-99', 200_000]], 200_000)]}
        with self.assertRaisesRegex(ValueError, 'differs from the source'):
            repair(published, [split], capped=False)


if __name__ == '__main__':
    unittest.main()
