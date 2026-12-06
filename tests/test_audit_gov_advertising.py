import unittest

from scripts.audit_gov_advertising import audit


def cell(key='a', raw='$1.2', value=120_000_000, unit='AUD million'):
    return {'id': key, 'source_value': raw, 'total_cents': value, 'unit': unit,
            'record_kind': 'published total', 'financial_year': '2024-25',
            'source_url': 'https://www.vic.gov.au/example', 'source_locator': key}


def hub(*rows):
    return {'rows': list(rows), 'documents': [{}], 'reconciliation': []}


class AdvertisingAuditTests(unittest.TestCase):
    def test_scale_error_and_malformed_numeric_cell_are_detected(self):
        result = audit(hub(cell(value=120), cell('b', raw='68 310806')))
        self.assertEqual(result['error_counts'], {'numeric_projection': 1, 'amount_parse': 1})

    def test_included_and_missing_costs_remain_null(self):
        row = cell(raw='N/A (completed in house)', value=None, unit='AUD')
        row['record_kind'] = 'campaign cost'
        self.assertEqual(audit(hub(row))['errors'], [])

    def test_source_precision_conflicts_are_review_items_and_never_repairs(self):
        result = audit(hub(cell(raw='$103.3', value=10_330_000_000),
                           cell('b', '$103,239,222', 10_323_922_200, 'AUD')))
        self.assertEqual(result['errors'], [])
        self.assertEqual(result['source_total_disagreement_years'], 1)
        for item in result['open_items'][0]['cells']:
            self.assertEqual(item['before_cents'], item['after_cents'])
        compatible = audit(hub(cell(raw='$103.2', value=10_320_000_000),
                               cell('b', '$103,239,222', 10_323_922_200, 'AUD')))
        self.assertEqual(compatible['source_total_disagreement_years'], 0)

    def test_duplicate_coordinates_and_cross_surface_drift_are_detected(self):
        a, b = cell(), cell('b')
        b['source_locator'] = a['source_locator']
        result = audit(hub(a, b), hub(a))
        self.assertEqual(result['error_counts'], {'duplicate_coordinate': 1, 'cross_surface': 1})


if __name__ == '__main__':
    unittest.main()
