"""Reference marks fused onto pay figures in the 2020-21 Transparency Portal data file."""
from parli.ingest.transparency_legacy import KMP_FIELDS, defuse, parse_kmp
from parli.ingest.transparency_portal import number
from scripts.export_annual_reports import kmp_kind

HEADER = ["", "Entity", "Position title", "Base salary", "Bonuses", "Other benefits and allowances", "Superannuation contributions",
          "Long service leave", "Other long-term benefits", "Termination benefits", "Total remuneration"]


def fixed(cells):
    return defuse({k: number(v) for k, v in zip(KMP_FIELDS, cells)}, cells)


def test_a_reference_number_before_the_total_is_dropped():
    # Indigenous Business Australia 2020-21, as the file prints it: the total is $310,806.
    assert fixed(["244217-", "0", "6743", "25000", "8568", "-", "-", "68 310806"]) == {"total": 310806}


def test_a_footnote_digit_on_the_end_is_dropped_where_the_row_adds_up_one_way():
    # Department of Parliamentary Services 2020-21: "$33042" is $3,304 and "$4557653" is $455,765.
    assert fixed(["$420040", "0", "$33042", "$21788", "$10633", "0", "0", "$4557653"]) == {"other_benefits": 3304, "total": 455765}
    assert fixed(["$146184", "0", "$20092", "$29600", "-$7017", "0", "0", "$1707763"]) == {"other_benefits": 2009, "total": 170776}


def test_rows_that_do_not_prove_a_fused_mark_are_left_as_published():
    assert fixed(["420040", "0", "33042", "21788", "10633", "0", "0", "485503"]) == {}          # adds up as printed
    assert fixed(["100000", "0", "0", "10000", "0", "0", "0", "445040"]) == {}                  # a gap, but not a fused digit
    assert fixed(["420040", "0", "33042", "21788", "10633", "0", "0", "4557000"]) == {}         # ten times, and no way to add up
    assert fixed(["1 234 567", "0", "0", "0", "0", "0", "0", "1 234 567"]) == {}                # spaces as thousands separators
    assert fixed(["77372", "0", "-", "11915", "0", "0", "-", "89287"]) == {}
    # A space inside a total is a reference number only where the cell read whole is far more than the components.
    assert fixed(["400000", "0", "0", "50000", "0", "0", "0", "1 234567"]) == {}
    assert fixed(["1000000", "0", "0", "200000", "34567", "0", "0", "1 234567"]) == {}


def test_a_mistyped_total_line_is_a_total_only_as_the_whole_cell():
    assert [kmp_kind(n) for n in ["Toal", " toal ", "Totla", "Total", "Grand Total", "Total1", "Sub-total"]] == ["kmp_total"] * 7
    assert [kmp_kind(n) for n in ["Toal, Jane", "TOAL Jane", "Jane Toal", "Totla Citizen", "Tony Totalis", "Jane Citizen"]] == ["kmp"] * 6


def test_the_repaired_row_keeps_the_cells_as_published():
    rows = [["Information about remuneration for key management personnel"], HEADER,
            ["Jane Citizen", "Example Agency", "Chief Executive", "244217-", "0", "6743", "25000", "8568", "-", "-", "68 310806"],
            ["John Citizen", "Example Agency", "Secretary", "$420040", "0", "$33042", "$21788", "$10633", "0", "0", "$4557653"]]
    out, _, _ = parse_kmp("2020-21", "file.csv", "https://example.test/file.csv", rows)
    first, second = out
    assert first["total"] == 310806 and first["as_published"]["total"] == "68 310806" and first["repaired"] == ["total"]
    assert second["total"] == 455765 and second["other_benefits"] == 3304 and second["repaired"] == ["other_benefits", "total"]
    assert second["as_published"]["total"] == "$4557653" and second["as_published"]["other_benefits"] == "$33042"
