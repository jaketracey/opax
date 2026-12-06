"""Independent-review regressions: source dashes, local holds and fresh CSVs."""
import copy
import json
from pathlib import Path

import pytest

from parli.ingest.remuneration_values import MONEY_FIELDS, normalize_values
from parli.ingest.transparency_legacy import parse_orgs
from scripts.export_annual_reports import replay_export

ROOT = Path(__file__).resolve().parents[1]


def test_b1_penny_mckay_total_dash_is_unknown_not_a_false_zero():
    row = dict(kind="kmp", name="Penny McKay", record_id="tp-2021-22-d63b4f80aba2f3b59079a96019e84294",
               base_salary=433365, bonuses=0, other_benefits=5336, superannuation=50708,
               long_service_leave=9108, other_long_term=0, termination=498517, total=0,
               as_published={"total": "-"})
    normalize_values(row)
    assert row["total"] is None
    assert row["termination"] == 498517  # Do not guess a full column repair.
    assert "total_dash_not_stated" in row["checks"]
    assert any(c.startswith("Correction [total]:") and "column shift" in c.lower() for c in row["checks"])


@pytest.mark.parametrize("band", [False, True])
@pytest.mark.parametrize("dash", ["-", "–", "-&nbsp;", "&nbsp;-&nbsp;"])
def test_b1_nil_total_requires_all_other_money_to_be_nil(band, dash):
    values = dict.fromkeys(MONEY_FIELDS, 0)
    values["as_published"] = {"total": dash}
    row = {"kind": "senior_executive_band", "averages": values} if band else values
    normalize_values(row)
    assert values["total"] == 0
    assert any(c.startswith("Correction [total]: Normalised a published nil marker") for c in row["checks"])
    values["other_long_term"] = 400474.51
    normalize_values(row)
    assert values["total"] is None
    assert values["as_published"]["total"] == dash
    # A malformed component containing digits is not evidence of a nil row.
    values["other_long_term"] = 0
    values["as_published"]["base_salary"] = "244217-"
    normalize_values(row)
    assert values["base_salary"] is None and values["total"] is None


def test_b1_all_shifted_total_dash_rows_are_protected_in_published_data():
    protected = []
    nil = {"-", "–", "—", "-&nbsp;", "&nbsp;-&nbsp;"}
    for file in (ROOT / "portal/public/annual-reports").glob("remuneration-*.json"):
        doc = json.loads(file.read_text())
        for row in doc["rows"]:
            values = row.get("averages", row)
            raw = values.get("as_published", row.get("as_published", {})).get("total")
            if raw in nil and any(values.get(k) not in (None, 0) for k in MONEY_FIELDS[:-1]):
                assert values["total"] is None, row["record_id"]
                assert "total_dash_not_stated" in row["checks"]
                protected.append(row["record_id"])
    assert len(protected) == 35


def test_changed_registry_cell_holds_only_itself_and_replay_stays_successful(tmp_path):
    source = ROOT / "portal/public/annual-reports"
    copied = tmp_path / "source"
    copied.mkdir()
    manifest = json.loads((source / "manifest.json").read_text())
    for name in ["manifest.json", *manifest["files"]]:
        (copied / name).write_bytes((source / name).read_bytes())
    file = copied / "remuneration-2021-22.json"
    doc = json.loads(file.read_text())
    row = next(r for r in doc["rows"] if r["record_id"] == "tp-2021-22-a81b08db015551c7aef0c4c0b58809e2")
    row["as_published"]["base_salary"] = "270000"
    file.write_text(json.dumps(doc))
    with pytest.warns(RuntimeWarning, match="Source changed"):
        replay_export(copied, tmp_path / "out")
    result = json.loads((tmp_path / "out/remuneration-2021-22.json").read_text())
    row = next(r for r in result["rows"] if r["record_id"] == row["record_id"])
    assert row["base_salary"] == 270000
    assert row["long_service_leave"] == -4384
    assert "source_correction_held" in row["checks"]
    assert not any(c.startswith("Correction [base_salary]:") for c in row["checks"])


def test_supplier_dash_placeholders_do_not_acquire_stated_zero_spend():
    rows = [[], ["Organisation", "Entity", "Expenditure ($'000)"],
            ["Organisation name (ABN)", "Australian Security Intelligence Organisation", "-"]]
    got, _ = parse_orgs("2021-22", "consultancy_orgs", "source.csv", "https://example.gov.au/source.csv", rows)
    assert got[0]["expenditure_thousands"] is None
    assert got[0]["expenditure_as_published"] == "-"


def test_raw_csv_metadata_and_held_projection_have_identical_canonical_output():
    # Ingestion may attach checks before monetary columns; full/replay export
    # must converge to the same bytes and hash, not just equal dictionaries.
    first = dict(kind="kmp", checks=["components_do_not_sum_to_total"], base_salary=None,
                 total=10, as_published={"base_salary": "10&nbsp;"})
    second = {k: copy.deepcopy(v) for k, v in reversed(list(first.items()))}
    normalize_values(first)
    normalize_values(second)
    assert list(first)[-1] == list(second)[-1] == "checks"
    assert first["checks"] == second["checks"]
    assert first["as_published"] == second["as_published"]


def test_full_export_and_fresh_csv_replay_produce_identical_bytes(tmp_path, monkeypatch):
    from scripts import export_annual_reports as exporter
    root = tmp_path / "root"
    (root / "portal/public").mkdir(parents=True)
    (root / "portal/public/agencies.json").write_text('{"agencies": []}')
    monkeypatch.setattr(exporter, "ROOT", root)
    stamp = "2026-12-06T00:00:00Z"
    snap = tmp_path / "snapshot.json"
    snap.write_text(json.dumps(dict(bodies={}, tables=[], built_at=stamp, fetched_at=stamp,
                                   source={"api": "https://previewapi.transparency.gov.au/delivery/items"})))
    context = dict(year="2021-22", entity="Test Commonwealth body", source_row=3,
                   source_file="source.csv", source_url="https://example.gov.au/source.csv")
    legacy = dict(built_at=stamp, files=[], kmp=[dict(context, id="1" * 32, name="Published Person",
                  position="Agency head", **dict.fromkeys(MONEY_FIELDS, 0),
                  as_published={"base_salary": "10&nbsp;", "total": "-"})],
                  bands=[dict(context, id="2" * 32, kind="senior_executive_band", band="$0-$220,000",
                              source_column=2, count=1, averages=dict.fromkeys(MONEY_FIELDS, 0),
                              as_published={"base_salary": "10&nbsp;", "total": "-"})],
                  suppliers=[dict(context, id="3" * 32, kind="consultancy", organisation="Placeholder",
                                  abn=None, expenditure_thousands=None, expenditure_as_published="-",
                                  unit_as_published="$'000")])
    legacy_path = tmp_path / "legacy.json"
    legacy_path.write_text(json.dumps(legacy))
    full, replay = tmp_path / "full", tmp_path / "replay"
    exporter.main(["--snapshot", str(snap), "--legacy", str(legacy_path), "--out", str(full)])
    exporter.replay_export(full, replay, legacy=copy.deepcopy(legacy))
    assert sorted(p.name for p in full.iterdir()) == sorted(p.name for p in replay.iterdir())
    for file in full.iterdir():
        assert file.read_bytes() == (replay / file.name).read_bytes(), file.name
