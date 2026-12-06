"""Anomalies are source-review flags; reconciliation drift is a separate error."""
import unittest

from scripts.audit_act_invoices import audit
from scripts.act_invoices.parse import FIELDS


def row(position, payment, received, amount='25000.00'):
    return dict.fromkeys(FIELDS) | {
        'source_row_position': position, 'socrata_id': f'synthetic-{position}',
        'payment_date': payment, 'date_invoice_received': received, 'payment_amount': amount}


class AuditACTInvoices(unittest.TestCase):
    def test_source_anomalies_stay_unmodified_and_do_not_count_as_reconciliation_errors(self):
        rows = [row(1, '2023-01-24T00:00:00', '2003-01-17T00:00:00'),
                row(2, '2022-06-10T00:00:00', '2022-09-21T00:00:00', '-500.00')]
        result = audit(rows, {'rows': 2, 'negative_payments': 1})
        self.assertEqual(result['reconciliation_mismatches'], {})
        self.assertEqual(result['source_review_counts'], {
            'received_before_catalogued_period': 1, 'received_over_ten_years_before_payment': 1,
            'received_after_payment': 1, 'negative_payment': 1})
        self.assertEqual(rows[0]['date_invoice_received'], '2003-01-17T00:00:00')
        self.assertEqual(result['fixed_values'], 0)

    def test_duplicate_records_are_retained_and_stale_reconciliation_fails(self):
        first = row(1, '2015-07-10T00:00:00', None)
        rows = [first, first | {'source_row_position': 2, 'socrata_id': 'synthetic-2'}]
        result = audit(rows, {'rows': 1, 'extra_duplicate_rows': 0})
        self.assertEqual(result['rows'], 2)
        self.assertEqual(result['reconciliation_mismatches']['rows'], {'stored': 1, 'measured': 2})
        self.assertEqual(result['reconciliation_mismatches']['extra_duplicate_rows']['measured'], 1)

    def test_invalid_numeric_cells_fail_instead_of_concatenating_digits(self):
        with self.assertRaisesRegex(ValueError, 'Invalid published payment amount'):
            audit([row(1, '2015-07-10T00:00:00', None, '68 310806')], {})


if __name__ == '__main__':
    unittest.main()
