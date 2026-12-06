"""Signs remain negative across currency spacing and accounting wrappers."""
import pytest

from parli.ingest.transparency_portal import number


@pytest.mark.parametrize("raw,expected", [
    ("- $1,234", -1234), ("$ -1,234", -1234),
    ("(-1,234)", -1234), ("-(1,234)", -1234),
    ("(-42)", -42), ("-(42)", -42),
    ("− $1,234", -1234), ("$ –1,234", -1234),
    ("- $1,234.56", -1234.56), ("($ -1,234.56)", -1234.56),
    ("( - $1 234 )", -1234), ("- ($1 234)", -1234),
    ("$ -(1,234)", -1234), ("-$ (1,234)", -1234),
    ("$ (1,234)", -1234), ("($1,234)", -1234),
    ("- $1,234[1]", -1234), ("(-1,234)†", -1234),
    ("-&nbsp;$1,234", -1234), ("$&nbsp;-1,234", -1234),
    ("(-0)", 0), ("-(0)", 0), ("- $0", 0),
])
def test_complete_negative_forms(raw, expected):
    assert number(raw) == expected


@pytest.mark.parametrize("raw", [
    "--1,234", "$--1,234", "- -$1,234", "(- -1,234)",
    "-(-1,234)", "-$(-1,234)", "$$1,234", "$($1,234)",
    "($$1,234)", "(-$$1,234)", "((1,234))", "-((1,234))",
    "-(1,234", "-1,234)", "(1,234)-", "1,234-", "1,234 $",
    "- $1,23", "$ -12 34", "(-68 310806)", "-(268912 2)",
    "-(1,234 or 2,345)", "- $1 million", "- $", "$ -", "(-)",
    "(- $)", "-()", "+$1,234", "(1,234) (1,234)",
])
def test_extra_signs_partial_wrappers_and_ambiguous_digits_stay_unknown(raw):
    assert number(raw) is None


@pytest.mark.parametrize("raw", ["-", "–", "—", "-&nbsp;", "&nbsp;-&nbsp;", "0-", "0 -", "0"])
def test_existing_standalone_nil_forms_are_unchanged(raw):
    assert number(raw) == 0


@pytest.mark.parametrize("raw", ["", None, "N/A", "Not applicable", "- -"])
def test_missing_cells_do_not_become_zero(raw):
    assert number(raw) is None
