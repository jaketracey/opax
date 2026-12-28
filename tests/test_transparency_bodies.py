"""Keep the regulator and attach historical disclosures only to reviewed Portal reports."""
import json
from types import SimpleNamespace

import pytest

from parli.ingest import transparency_portal as portal
from scripts import export_annual_reports as export


ASQA = "australian_skills_quality_authority__national_voca_cea5e1c"
ASQA_NAME = "Australian Skills Quality Authority (National Vocational Education and Training Regulator)"


def test_training_regulator_is_a_real_publisher(tmp_path, monkeypatch):
    def body(code, name, uid):
        return {"system": {"codename": code, "name": name, "id": uid, "workflow_step": "published"},
                "elements": {"body_name": {"value": name}}}

    bodies = [body(ASQA, ASQA_NAME, "cea5e1ce-242d-42a3-bdc5-a3349e0afbd0"),
              body("test", "Test body", "1"), body("training", "Training entity", "2"),
              body("duplicate", ASQA_NAME, "3")]
    (tmp_path / "manifest.json").write_text('{"fetched_at":"2026-12-24"}')
    monkeypatch.setattr(portal, "CACHE", tmp_path)
    monkeypatch.setattr(portal, "load", lambda _, k: (bodies if k == "government_body" else [], {}))
    portal.build(SimpleNamespace(run=tmp_path, min_bodies=1))
    snap = json.loads((tmp_path / "snapshot.json").read_bytes())
    assert list(snap["bodies"]) == [ASQA]
    assert snap["counts"]["excluded_test_bodies"] == 3


def report():
    return {"codename": "professional_services_review_scheme_annual_report_",
            "year": "2018-19", "title": "Professional Services Review Scheme Annual Report 2018–19"}


def test_verified_report_links_use_the_published_entity_and_period():
    bodies = {"professional_services_review": {"reports": [report()]}}
    links = export.legacy_report_links(bodies)
    assert links == {("Professional Services Review Scheme", "2018-19"): "professional_services_review"}


@pytest.mark.parametrize("change", [
    {"codename": "another_report"},
    {"year": "2019-20"},
    {"title": "Professional Services Review Annual Report 2018-19"},
    {"title": "Professional Services Review Scheme Annual Report 2018-19 (draft)"},
])
def test_changed_source_does_not_inherit_reviewed_link(change):
    changed = {**report(), **change}
    assert not export.legacy_report_links({"professional_services_review": {"reports": [changed]}})


def test_shared_or_unexpected_parent_is_ambiguous():
    bodies = {"other": {"reports": [report()]}}
    assert not export.legacy_report_links(bodies)
    bodies["professional_services_review"] = {"reports": [report()]}
    assert not export.legacy_report_links(bodies)


@pytest.mark.parametrize("source_matches", [True, False])
def test_legacy_reparenting_preserves_csv_ids_and_rejects_the_old_alias(tmp_path, monkeypatch, source_matches):
    label, year = "Creative Partnerships Australia", "2021-22"
    report_item = {"title": f"{label} Annual Report {year}", "year": year, "published_on": None,
                   "codename": "creative_partnerships_australia_annual_report_2021" if source_matches else "other"}
    body = {"type_as_published": ["Commonwealth Company"], "status": None}
    bodies = {
        "australia_business_arts_foundation_ltd": {**body, "name": "Australia Business Arts Foundation Ltd",
                                                   "acronyms": label, "reports": []},
        "creative_partnerships_australia_ltd": {**body, "name": f"{label} Ltd", "acronyms": None, "reports": [report_item]},
    }
    snapshot = {"bodies": bodies, "tables": [], "fetched_at": "2026-12-24", "built_at": "2026-12-24",
                "source": {"api": "https://example.org/"}}
    row = {"entity": label, "year": year, "name": "Example Person", "position": "Chair", "id": "source-row",
           "source_row": 3, "source_url": "https://example.org/source.csv",
           "source_file": "Information about remuneration for key management personnel -  2021-22.csv"}
    legacy = {"kmp": [row], "bands": [], "suppliers": [], "built_at": "2026-12-24", "files": {}}
    (tmp_path / "snapshot.json").write_text(json.dumps(snapshot))
    (tmp_path / "legacy.json").write_text(json.dumps(legacy))
    monkeypatch.setattr(export, "report_agencies", lambda _: {"agencies": []})
    export.main(["--snapshot", str(tmp_path / "snapshot.json"), "--legacy", str(tmp_path / "legacy.json"),
                 "--out", str(tmp_path)])
    data = json.loads((tmp_path / "remuneration-2021-22.json").read_bytes())
    assert data["rows"][0]["record_id"] == "tp-2021-22-source-row"
    assert data["rows"][0]["table_id"] == "lg-6fe91a16000f7baa"
    table = data["tables"]["lg-6fe91a16000f7baa"]
    assert table["entity_as_published"] == label
    assert table["body_id"] == ("creative_partnerships_australia_ltd" if source_matches else "legacy_creative_partnerships_australia")


def test_two_different_reports_for_one_parent_period_block_reassignment():
    # The Portal can publish two differently titled reports under a single
    # government_body in a single year. Matching one title alone is insufficient.
    another = {**report(), "codename": "another", "title": "Another body Annual Report 2018-19"}
    for pair in ([report(), another], [another, report()]):
        assert not export.legacy_report_links({"professional_services_review": {"reports": pair}})
