"""Audit findings distinguish suspicious inputs from confirmed duplicated gifts."""
import json
import zipfile

import pytest

from scripts.audit_donation_data import graph_audit, number, source_audit


def test_numeric_audit_flags_digit_concatenation_and_nonfinite_values():
    assert number('$1,234.50') == 1234.5
    assert number(' - ') is None
    for value in ('68 310806', '310806 [68]', '1,23', 'NaN', 'inf', '310806 dollars'):
        with pytest.raises(ValueError):
            number(value)


def test_source_audit_retains_repeated_gifts_and_records_source_coordinates(tmp_path):
    with zipfile.ZipFile(tmp_path / 'AllAnnualData.zip', 'w') as z:
        z.writestr('Donations Made.csv',
                   'Financial Year,Donor Name,Donation Made To,Date,Value\n'
                   '2020-21,Example Ltd,Example Party,01/07/2020,100\n'
                   '2020-21,Example Ltd,Example Party,01/07/2020,100\n'
                   '2020-21,Example Ltd,Example Party,30/06/2020,68 310806\n')
    result = source_audit(tmp_path)[0]
    file = result['files'][0]
    assert result['source_url'].endswith('/AllAnnualData')
    assert file['counts']['rows'] == 3
    assert file['counts']['identical_source_row_excess'] == 1
    assert file['amounts_by_side_aud'] == {'cross_check': 200}
    assert file['numeric_issues_sample'] == [{'row': 4, 'column': 'Value', 'value': '68 310806'}]
    assert file['counts']['gift_date_outside_return_year_rows'] == 1
    assert 'Example Ltd' not in json.dumps(result)


def test_graph_audit_finds_amount_disagreement_and_dangling_edge(tmp_path):
    graph = {'nodes': [{'id': 'donor:a', 'by_type': {'donation_received': 100},
                       'by_type_year': {'2020-21': {'donation_received': [10, 1]}}}],
             'edges': [{'source': 'donor:a', 'target': 'party:missing'}]}
    path = tmp_path / 'money.json'
    path.write_text(json.dumps(graph))
    result = graph_audit(path)
    assert result['counts']['typed_sum_mismatches'] == 1
    assert result['counts']['dangling_edges'] == 1
