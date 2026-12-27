"""Period and template variants of the Portal's staff disclosures."""
import json
from types import SimpleNamespace

import pytest

from parli.ingest import transparency_portal as portal
from scripts import export_annual_reports as export


def test_staff_table_reused_in_next_report_keeps_its_own_year(tmp_path, monkeypatch):
    # Hearing Australia's later report references both years of each table.
    def item(code, year=None, **elements):
        if year:
            elements["reporting_period"] = [{"name": year}]
        return {"system": {"codename": code, "name": code, "id": code, "type": "test",
                           "workflow_step": "published"},
                "elements": {key: {"value": v, "type": "text", "name": key} for key, v in elements.items()}}

    raw = {
        "government_body": [item("hearing", body_name="Hearing Australia", annual_reports=["a", "b"])],
        "annual_report": [item("a", "2024-25", performance_data=["old", "old_temp", "unknown"]),
                          item("b", "2025-26", performance_data=["old", "old_temp", "new", "new_temp", "unknown"])],
        "ongoing": [item("old", "2024-25", total_total="1217"), item("new", "2025-26", total_total="1240"),
                    item("unknown", total_total="1200")],
        "non_ongoing": [item("old_temp", "2024-25", total__total="108"), item("new_temp", "2025-26", total__total="98")],
    }
    (tmp_path / "manifest.json").write_text('{"fetched_at":"2026-12-24"}')
    monkeypatch.setattr(portal, "CACHE", tmp_path)
    monkeypatch.setattr(portal, "load", lambda _, name: (raw.get(name, []), {}))
    portal.build(SimpleNamespace(run=tmp_path, min_bodies=1))
    snapshot = tmp_path / "snapshot.json"
    result = json.loads(snapshot.read_text())
    assert result["counts"]["unlinked_tables"] == 1
    monkeypatch.setattr(export, "report_agencies", lambda _: {"agencies": []})
    export.main(["--snapshot", str(snapshot), "--out", str(tmp_path), "--no-legacy"])
    rows = json.loads((tmp_path / "index.json").read_text())["headline"]
    assert [(r["year"], r["ongoing_staff"]["headcount"], r["non_ongoing_staff"]["headcount"]) for r in rows] == [
        ("2024-25", 1217, 108), ("2025-26", 1240, 98)]
    assert [r["non_ongoing_staff"]["source_item_id"] for r in rows] == ["old_temp", "new_temp"]
    assert all("duplicate_tables" not in r for r in rows)


@pytest.mark.parametrize("fields,expected", [
    ({"total__total": ["Total | Total", "98"]}, "98"),
    ({"total_total": ["Total | Total", "114"]}, "114"),
    ({"total__total": ["Total | Total", "0"]}, "0"),
    ({"total_nsw": ["Total | NSW", "43"]}, None),
    ({"total_total": ["Total | Total", None], "total__total": ["Total | Total", "9"]}, None),
])
def test_staff_total_uses_the_grand_total_cell(fields, expected):
    assert export.staff_total(fields) == expected
