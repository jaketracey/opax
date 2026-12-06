"""Regression coverage for monetary cell grammar and source-backed repairs."""
import hashlib
import json
from pathlib import Path

import pytest

from parli.ingest.remuneration_values import REGISTRY, component_checks, normalize_values, note_fields
from parli.ingest.remuneration_values import table_relationship_checks
from parli.ingest.transparency_legacy import parse_kmp, KMP_HEADER
from parli.ingest.transparency_portal import number
from scripts.audit_remuneration import audit
from scripts.export_annual_reports import replay_export

ROOT = Path(__file__).resolve().parents[1]


@pytest.mark.parametrize("raw,expected", [
    ("615 429", 615429), ("2 369 264", 2369264), ("$43\u00a0515", 43515),
    ("395614*", 395614), ("95812.42*", 95812.42), ("397†", 397),
    ("$176477 *", 176477), ("(3567)**", -3567), ("12,345[1]", 12345),
    ("12,345¹", 12345), ("70544&nbsp;", 70544), ("&nbsp;18633&nbsp;", 18633),
    ("−$3482", -3482), ("–$11193", -11193), ("−21093", -21093),
    ("($16241)", -16241), ("$(13410)", -13410), ("(12)", -12),
    ("-", 0), ("-&nbsp;", 0), ("&nbsp;-&nbsp;", 0), ("0-", 0), ("0 -", 0),
    ("$-1,000", -1000), ("-$1,000", -1000), ("(0)", 0), ("0", 0),
])
def test_complete_monetary_cells(raw, expected):
    assert number(raw) == expected


@pytest.mark.parametrize("raw", [
    "68 310806", "268912 2", "-8394 1", "198 609 1", "$38179 6", "0 3",
    "12 34", "1,23", "244217-", "(3635", "3635)",
    "340213.41 a", "1 Jul - 20 Dec", "12 million", "9" * 400, "", None,
])
def test_ambiguous_or_incomplete_cells_are_not_invented_numbers(raw):
    assert number(raw) is None


def test_source_row_repair_keeps_raw_text_and_guard_rejects_source_changes():
    record = "tp-2021-22-a81b08db015551c7aef0c4c0b58809e2"
    row = {"record_id": record, "base_salary": 2689122, "long_service_leave": -43841,
           "as_published": {"base_salary": "268912 2", "long_service_leave": "-4384 1"}}
    normalize_values(row)
    assert row["base_salary"] == 268912
    assert row["as_published"]["base_salary"] == "268912 2"
    normalize_values(row)
    assert row["base_salary"] == 268912
    row["as_published"]["base_salary"] = "268912 9"
    with pytest.warns(RuntimeWarning, match="Source changed"):
        normalize_values(row)
    assert row["base_salary"] is None
    assert row["long_service_leave"] == -4384
    assert "source_correction_held" in row["checks"]


def test_generic_footnote_parser_cannot_resolve_sbs_extra_digit_without_provenance():
    # The CSV duplicates footnote 4: removing only (4) would still be wrong.
    assert number("714824(4)") == 714824
    entry = next(e for e in json.loads(REGISTRY.read_text())["corrections"] if e["raw"] == "714824(4)")
    row = {"record_id": entry["record_id"], "bonuses": None, "as_published": {"bonuses": entry["raw"]}}
    assert normalize_values(row)["bonuses"] == 71482


def test_source_shifted_csc_columns_are_reconciled_before_component_check():
    # CSC 2020-21 Table 15: board fees are salary, not a duplicated bonus;
    # the CSV also displaced superannuation into long-service leave.
    entry = next(e for e in json.loads(REGISTRY.read_text())["corrections"] if e["name"] == "Ariane Barker")
    row = dict(record_id=entry["record_id"], kind="kmp", base_salary=67485, bonuses=67485,
               other_benefits=0, superannuation=0, long_service_leave=6411,
               other_long_term=0, termination=0, total=73896,
               as_published={"bonuses": "$67485", "superannuation": "$0", "long_service_leave": "$6411"})
    normalize_values(row)
    component_checks(row)
    assert (row["bonuses"], row["superannuation"], row["long_service_leave"]) == (0, 6411, 0)
    assert "components_do_not_sum_to_total" not in row.get("checks", [])


def test_nfsa_term_dates_are_not_salary_and_blank_source_cells_stay_text_free():
    # NFSA Table 9 has a terms column absent from the CSV header. The salary
    # was incorrectly projected into bonuses, with super and leave displaced.
    row = dict(record_id="tp-2020-21-2f5594e92c56b46b7ba5d6acb59ba6c0", kind="kmp",
               base_salary=None, bonuses=149327, other_benefits=None,
               superannuation=None, long_service_leave=12514, other_long_term=6186,
               termination=None, total=168027,
               as_published={"base_salary": "20 Dec - 30 Jun"})
    normalize_values(row)
    assert (row["base_salary"], row["bonuses"], row["superannuation"], row["long_service_leave"]) == (149327, 0, 12514, 6186)
    assert row["as_published"]["base_salary"] == "20 Dec - 30 Jun"
    assert row["as_published"]["superannuation"] == ""  # exact empty source cell is retained
    normalize_values(row)
    assert row["total"] == 168027


def test_legacy_ingestion_uses_same_repair_as_export():
    # Stable source row identity, without a network request or a local cache.
    file = "Information about remuneration for key management personnel -  2020-21.csv"
    rows = [[], KMP_HEADER] + [[] for _ in range(1108)] + [[
        "Kirsty Moore", "Indigenous Business Australia", "Executive Director Products & Markets *acting CEO for 1 month",
        "244217-", "0", "6743", "25000", "8568", "-", "-", "68 310806",
    ]]
    got, _, _ = parse_kmp("2020-21", file, "https://example.test/source.zip", rows)
    assert len(got) == 1
    assert got[0]["total"] == 310806
    assert got[0]["base_salary"] is None
    assert got[0]["as_published"]["total"] == "68 310806"


def test_components_respect_cents_rounding_negative_balances_and_unknown_parts():
    row = dict(kind="kmp", base_salary=288679.51, bonuses=0, other_benefits=29650.74,
               superannuation=59755.03, long_service_leave=3658.72, other_long_term=0, termination=0,
               total=381744, checks=["components_do_not_sum_to_total"])
    component_checks(row)
    assert "checks" not in row
    row["total"] = 93063
    component_checks(row)
    assert row["checks"] == ["components_do_not_sum_to_total"]
    row["base_salary"] = None
    component_checks(row)
    assert "checks" not in row


def test_legacy_band_raw_layout_is_preserved():
    row = {"kind": "senior_executive_band", "count": 1, "averages": {"base_salary": None},
           "as_published": {"base_salary": "70544&nbsp;"}}
    normalize_values(row)
    assert row["averages"] == {"base_salary": 70544}
    assert row["as_published"] == {"base_salary": "70544&nbsp;"}


def test_stricter_number_parser_preserves_upstream_repairs_and_provenance():
    source = ROOT / "portal/public/annual-reports/remuneration-2020-21.json"
    rows = json.loads(source.read_text())["rows"]
    repaired = [r for r in rows if r.get("repaired")]
    assert len(repaired) == 6
    for row in repaired:
        before = {k: row[k] for k in row["repaired"]}
        normalize_values(row)
        component_checks(row)
        assert {k: row[k] for k in row["repaired"]} == before
        assert "reference_mark_removed" in row["checks"]


def test_defuse_does_not_expand_to_newly_parseable_nil_cells_without_source_review():
    from parli.ingest.transparency_legacy import defuse, KMP_FIELDS
    cells = ["420040", "-", "33042", "21788", "10633", "0", "0", "4557653"]
    assert defuse(dict(zip(KMP_FIELDS, map(number, cells))), cells) == {}


def test_sammy_wilson_missing_salary_digit_is_not_a_reference_mark_on_valid_cells():
    row = {"record_id": "tp-2020-21-52f08f01d7386a1762706f05cd38dde7", "base_salary": 19223,
           "superannuation": 23800, "total": 216031}
    normalize_values(row)
    assert (row["base_salary"], row["superannuation"], row["total"]) == (192231, 23800, 216031)


def test_band_source_correction_keeps_raw_total_and_is_idempotent_with_label():
    row = {"record_id": "tp-2024-25-dea7e124f8ab45bb9afdb16c4508b899", "kind": "highly_paid_band",
           "band": "260000 - 270000", "averages": {"total": 501700}}
    normalize_values(row)
    before = json.loads(json.dumps(row))
    normalize_values(row)
    assert row == before
    assert row["averages"]["total"] == 269648
    assert row["averages"]["as_published"]["total"] == "501700"
    assert row["band"] == "$260,001 - $270,000"


def test_combined_averages_are_unknown_not_divided_or_presented_as_source_values():
    row = {"record_id": "tp-2022-23-7f9f06e0389946c2aa0d1982ec893433", "kind": "highly_paid_band",
           "averages": {"base_salary": 323733, "bonuses": 0, "other_benefits": 180820,
                        "superannuation": 67583, "long_service_leave": 3830,
                        "other_long_term": 0, "termination": 0, "total": 1066647}}
    # Exercise just the source-verified field without assuming the other raw cells.
    source = json.loads((ROOT / "portal/public/annual-reports/remuneration-2022-23.json").read_text())
    row = next(r for r in source["rows"] if r["record_id"] == row["record_id"])
    normalize_values(row)
    assert row["averages"]["base_salary"] is None
    assert "combined_population_average_not_published" in row["checks"]


def test_table_sum_and_named_band_overlap_do_not_erase_people_or_add_population():
    rows = [{"table_id": "people", "kind": "kmp", "total": n, "name": name} for n, name in [(400, "Chief"), (200, "Deputy A"), (200, "Deputy B")]]
    rows += [{"table_id": "bands", "kind": "senior_executive_band", "band": "Total", "count": 3, "averages": {"total": 800}},
             {"table_id": "bands", "kind": "senior_executive_band", "band": "300-500", "count": 1, "averages": {"total": 400}}]
    table_relationship_checks(rows, {"people": {"body_id": "a"}, "bands": {"body_id": "a"}})
    assert rows[0]["kind"] == "kmp"  # Arithmetic equality alone is not proof of a total line.
    assert "total_matches_other_table_rows" in rows[0]["checks"]
    assert "band_aggregate_row" in rows[3]["checks"]
    assert "band_matches_named_kmp_total" in rows[4]["checks"]
    assert sum(r["kind"] == "kmp" for r in rows) == 3


def test_every_documented_source_repair_is_published_with_provenance():
    docs = {}
    for entry in json.loads(REGISTRY.read_text())["corrections"]:
        year = entry["year"]
        if year not in docs:
            docs[year] = {r["record_id"]: r for r in json.loads(
                (ROOT / f"portal/public/annual-reports/remuneration-{year}.json").read_text())["rows"]}
        row = docs[year][entry["record_id"]]
        field = entry["field"]
        target = row if field in ("position", "band", "count") else row.get("averages", row)
        assert target[field] == entry["after"], entry
        assert entry["source_url"].startswith("https://") and entry["source_location"] and entry["reason"]
        if entry["record_id"] == "tp-2018-19-66cb922b1e220cf2701e83cf0c10247f" and field == "bonuses":
            assert entry["after"] == 0
            assert "row then sums to the published total" in entry["reason"]
            assert "paused agency PDF was not independently verified" in entry["reason"]
        notes = [c for c in row.get("checks", []) if field in note_fields(c)]
        location = entry["source_location"]
        assert any(entry["reason"] in note and entry["source_url"] in note and (
            location in note or (", " in location and all(part in note for part in location.rsplit(", ", 1)))
        ) for note in notes), entry
        if entry["raw"] is None:
            assert any("Blank source cells:" in note for note in notes), entry
        if entry["field"] != "position" and entry["raw"] is not None:
            raw = row.get("as_published", {}) if field in ("band", "count") else target.get("as_published", row.get("as_published", {}))
            assert raw[field] == entry["raw"]


def test_replay_is_idempotent_and_rebuilds_manifest_hashes(tmp_path):
    source = ROOT / "portal/public/annual-reports"
    replay_export(source, tmp_path)
    manifest = json.loads((tmp_path / "manifest.json").read_text())
    for name, meta in manifest["files"].items():
        assert (tmp_path / name).read_bytes() == (source / name).read_bytes()
        if "sha256" in meta:
            data = (tmp_path / name).read_bytes()
            assert meta["sha256"] == hashlib.sha256(data).hexdigest()
            assert meta["bytes"] == len(data)
    assert (tmp_path / "manifest.json").read_bytes() == (source / "manifest.json").read_bytes()


def test_replay_hashes_unchanged_bytes_when_a_refresh_manifest_is_stale(tmp_path):
    source = tmp_path / "source"
    source.mkdir()
    name = "remuneration-2000-01.json"
    data = b'{"year":"2000-01","tables":{},"rows":[]}\n'
    (source / name).write_bytes(data)
    (source / "index.json").write_text(json.dumps({"meta": {"caveats": ["old"], "counts": {}}, "bodies": [], "headline": []}))
    (source / "manifest.json").write_text(json.dumps({"counts": {}, "files": {"index.json": {}, name: {"sha256": "stale", "bytes": 1}}}))
    replay_export(source, tmp_path / "out")
    meta = json.loads((tmp_path / "out/manifest.json").read_text())["files"][name]
    assert meta == {"sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)}


def test_audit_keeps_withheld_identity_candidates_for_review():
    result = audit(ROOT / "portal/public/annual-reports")
    assert result["counts"]["rows"] > 23000
    withheld = [g for g in result["duplicate_candidates"] if all("withheld" in r["name"].lower() for r in g)]
    assert len(withheld) >= 2
