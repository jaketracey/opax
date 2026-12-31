"""Keep each Portal contract figure in its stated unit and year."""
import pytest

from scripts.export_annual_reports import contract_figures, scale_flags


def table(new="84", ongoing="31", total="1"):
    return {
        "new_contracts_number": ["New contracts | Number", "17"],
        "ongoing_contracts_number": ["Ongoing contracts | Number", "4"],
        "total_number": ["Total | Number", "21"],
        "new_contracts_expenditure": ["New contracts | Expenditure $'000 (GST inc)", new],
        "ongoing_contracts_expenditure": ["Ongoing contracts | Expenditure $'000 (GST inc)", ongoing],
        "total_expenditure": ["Total | Expenditure $'000 (GST inc)", total],
    }


def test_published_contract_total_stays_separate_from_both_components():
    assert contract_figures(table()) == {
        "contracts": 21, "new_contracts": 17, "ongoing_contracts": 4,
        "expenditure_thousands": 1, "new_expenditure_thousands": 84, "ongoing_expenditure_thousands": 31,
    }


@pytest.mark.parametrize("label", ["Total | Expenditure $ (GST inc)", "Total | Expenditure $'000 (GST exc)"])
def test_contract_amounts_require_the_exact_published_unit(label):
    fields = table()
    fields["total_expenditure"][0] = label
    row = contract_figures(fields)
    assert row["expenditure_thousands"] is None
    assert row["new_expenditure_thousands"] == 84


def test_blanks_and_ambiguous_spending_do_not_become_zero():
    row = contract_figures(table("0", "12 3", None))
    assert row["new_expenditure_thousands"] == 0
    assert row["ongoing_expenditure_thousands"] is None
    assert row["as_published"]["ongoing_expenditure_thousands"] == "12 3"
    assert row["expenditure_thousands"] is None


def test_scale_flag_prevents_clients_from_applying_the_default_multiplier_to_components():
    flagged = contract_figures(table("1245", "155", "1401291"))
    ordinary = contract_figures(table("84", "31", "115"))
    scale_flags([{"body_id": "body", "consultancy": flagged, "non_consultancy": ordinary}])
    assert flagged["scale_check"]
    assert "scale uncertain" in flagged["unit"]
    assert flagged["new_expenditure_thousands"] == 1245
    assert "unit" not in ordinary and "scale_check" not in ordinary
