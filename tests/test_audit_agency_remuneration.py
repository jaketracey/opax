"""Audit checks must distinguish separate published columns from duplicate facts."""
from scripts.audit_agency_remuneration import audit


def run(facts, public_changes=None):
    row = {"jurisdiction": "NSW", "reporting_year": "2025-26", "source_url": "https://example.gov.au/report.pdf"}
    published = {}
    for i, f in enumerate(facts):
        p = dict(f, id=f"report#{i + 1}", reporting_year="2025-26", label=f["label_as_published"],
                 column=f.get("column_as_published"))
        p.update(public_changes or {})
        published[p["id"]] = p
    return audit({"report": row}, {"report": {"facts": facts}}, published)


def band(**changes):
    return {"metric": "executive_band", "label_as_published": "Band 1", "column_as_published": "Female",
            "value": 2, "value_as_published": "2", "unit": "count", "period": "2025-26", "page": 80,
            "quote": "Band 1 2 2", "band": "Band 1", **changes}


def test_gender_split_is_not_a_duplicate_but_same_column_is():
    assert run([band(), band(column_as_published="Male")])["findings"] == []
    result = run([band(), band()])
    assert result["finding_counts"] == {"duplicate_fact": 1}


def test_audit_detects_corrupt_public_value_and_numeric_projection():
    result = run([band(value=22)], {"value": 222})
    assert result["finding_counts"] == {"numeric_projection": 1, "public_projection": 1}


def test_counts_in_money_tables_keep_count_units():
    assert run([band(metric="executive_count", column_as_published="2026 $'000")])["findings"] == []
    result = run([band(metric="executive_remuneration_total", column_as_published="2026 $'000", unit="dollars")])
    assert result["finding_counts"] == {"column_unit": 1}
