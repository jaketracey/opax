"""Whole-label band interpretation must not invent endpoints or identity links."""
import pytest

from scripts.audit_remuneration_bands import audit, outside_band, parse_band


@pytest.mark.parametrize("label,kind,low,high", [
    ("$0 – $220,000", "range", 0, 220000),
    ("0 – 220 000", "range", 0, 220000),
    ("$220,001 to $245,000", "range", 220001, 245000),
    ("520,001 and over", "floor", 520001, None),
    ("270000 and above", "floor", 270000, None),
    ("$495,001- ….", "floor", 495001, None),
    ("495001 +", "floor", 495001, None),
    ("$220,000 or less", "ceiling", 0, 220000),
    ("Under $220,000", "ceiling", 0, 220000),
    ("More than $220,000", "floor", 220000, None),
    ("$300,000 - $250,000", "reversed", 300000, 250000),
    ("$2,220,001", "single_amount", None, None),
    ("Total", "total", None, None),
    ("All", "total", None, None),
    ("520,001–545.000", "malformed", None, None),
    ("$250,000 - $270-000", "malformed", None, None),
    ("495,001–520,000a", "malformed", None, None),
    ("N/A", "missing", None, None),
])
def test_endpoint_grammar(label, kind, low, high):
    parsed = parse_band(label)
    assert (parsed["kind"], parsed["low"], parsed["high"]) == (kind, low, high)


def test_outside_average_tolerance_does_not_flag_nil_or_ambiguous_labels():
    band = parse_band("$100,000-$200,000")
    assert not outside_band(95000, band)
    assert outside_band(94999, band)
    assert not outside_band(210000, band)
    assert outside_band(210001, band)
    assert not outside_band(None, band)
    assert not outside_band(500000, parse_band("$2,220,001"))


def test_aggregate_and_overlap_are_review_candidates_not_added_headcounts():
    table = {"body_id": "body", "body": "Body", "report_url": "https://example.gov.au/report"}
    row = {"table_id": "t", "kind": "highly_paid_band", "record_id": "band", "band": "Total", "count": 1,
           "averages": {"total": 1000000}}
    doc = {"year": "2025-26", "tables": {"t": table}, "rows": [row,
           {**row, "record_id": "real-band", "band": "$990,001-$1,015,000"},
           {"table_id": "t", "kind": "kmp", "record_id": "named", "name": "Name", "position": "CEO", "total": 1000000}]}
    result = audit([doc])
    assert result["counts"]["candidate_reasons"] == {"aggregate_line": 1}
    assert result["counts"]["singleton_named_overlap_candidates"] == 1
    assert result["singleton_named_overlap_candidates"][0]["record_id"] == "real-band"
    assert result["candidates"][0]["average_total"] == 1000000


def test_coverage_only_calls_absence_missing_from_projection():
    old = {"year": "2024-25", "tables": {"t": {"body_id": "old", "body": "Old"}},
           "rows": [{"table_id": "t", "kind": "kmp", "record_id": "n", "total": 1}]}
    new = {"year": "2025-26", "tables": {}, "rows": []}
    result = audit([old, new])
    assert result["coverage"]["kmp"]["missing_latest"] == [{"body_id": "old", "body": "Old"}]
    assert "does not establish" in result["coverage"]["kmp"]["note"]


def test_small_dollar_band_flags_scale_review_without_changing_values():
    doc = {"year": "2024-25", "tables": {"t": {"body_id": "body", "body": "Body"}},
           "rows": [{"table_id": "t", "record_id": "small", "kind": "senior_executive_band",
                     "band": "$0 - $220", "count": 1, "averages": {"total": 195}}]}
    result = audit([doc])
    assert result["counts"]["candidate_reasons"] == {"unusually_small_dollar_band_check_scale": 1}
    assert result["candidates"][0]["average_total"] == 195
