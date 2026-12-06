"""Approved source decisions that must survive remuneration rebuilds and replay."""
import json
from pathlib import Path

import pytest

from parli.ingest.remuneration_values import REGISTRY, component_checks, normalize_values

ROOT = Path(__file__).resolve().parents[1]
RAVIER = "tp-2020-21-f6747b9639ba6a8b40ae4cfe5e55e014"
MAHER = "tp-2019-20-e28bf140f3ef5d5f5ba51d3b09d484cd"
BASSI = "tp-2022-23-262165f0504c4d0fa76135c3074e1328"
APVMA_LOGAN = "tp-2021-22-b23007d1579b0fbbbb024d73249015e2"
NFSA_SOURCE = (
    "https://previewapi.transparency.gov.au/delivery/items?"
    "system.codename=our_management_structure_f3c165c&depth=2"
)


def published(year, record_id):
    data = json.loads((ROOT / f"portal/public/annual-reports/remuneration-{year}.json").read_text())
    return next(row for row in data["rows"] if row["record_id"] == record_id)


def test_ravier_superannuation_is_recovered_from_the_displaced_source_column():
    # The primary Portal chapter's Table 9 explicitly prints 26,111, whereas
    # the CSV puts that amount in other_long_term and leaves super blank.
    row = dict(record_id=RAVIER, kind="kmp", base_salary=None, bonuses=None,
               other_benefits=180318, superannuation=None, long_service_leave=None,
               other_long_term=26111, termination=3658, total=None,
               as_published={"base_salary": "Full year"})
    normalize_values(row)
    component_checks(row)
    assert (row["base_salary"], row["superannuation"], row["long_service_leave"], row["total"]) == (
        180318, 26111, 3658, 210088)
    assert "components_do_not_sum_to_total" not in row.get("checks", [])
    assert sum(row[field] for field in ("base_salary", "superannuation", "long_service_leave")) == 210087
    assert published("2020-21", RAVIER)["superannuation"] == 26111


def test_maher_bonus_footnote_removal_reconciles_the_published_total():
    row = dict(record_id=MAHER, kind="kmp", base_salary=81262, bonuses=509001,
               other_benefits=0, superannuation=4443, long_service_leave=1927,
               other_long_term=0, termination=0, total=138532,
               as_published={"bonuses": "$50900 1"})
    normalize_values(row)
    component_checks(row)
    assert row["bonuses"] == 50900
    assert row["as_published"]["bonuses"] == "$50900 1"
    assert row["base_salary"] + row["bonuses"] + row["superannuation"] + row["long_service_leave"] == row["total"]
    assert "components_do_not_sum_to_total" not in row.get("checks", [])
    assert published("2019-20", MAHER)["bonuses"] == 50900


@pytest.mark.parametrize("record_id,field,amount", [
    (BASSI, "superannuation", 59755),
    (BASSI, "long_service_leave", 3658),
    ("tp-2022-23-903881a1d3e24aa68754ad8bbd913ee0", "superannuation", 439),
    ("tp-2022-23-607d8f1503b747af9cbd2b100065582d", "superannuation", 264),
    ("tp-2022-23-c589473182f0473aacec0c56ac34362b", "superannuation", 351),
    ("tp-2022-23-ad6e0d5e54f14896ab8f8ee1b49b11bf", "superannuation", 351),
    ("tp-2022-23-2ded56f6d2084ed685f86b64f4cd9ff0", "superannuation", 351),
    ("tp-2022-23-2d83d7da8b114eda84c1eb81a7a724f1", "superannuation", 263),
    ("tp-2022-23-248b21cddf404b589853ee2d8949c812", "superannuation", 351),
    ("tp-2022-23-2824d20b217c4cf88b741594bec409a9", "superannuation", 175),
    ("tp-2022-23-15bfed59ca9041d7826b1027aef24b6c", "superannuation", 341),
])
def test_aspi_correct_portal_rounding_is_preserved(record_id, field, amount):
    # Fixing misplaced decimals and wrong totals must not rewrite otherwise
    # correct rounded Portal components to the PDF's cents.
    assert published("2022-23", record_id)[field] == amount
    entries = json.loads(REGISTRY.read_text())["corrections"]
    assert not any(entry["record_id"] == record_id and entry["field"] == field for entry in entries)


def test_aspi_material_errors_remain_corrected():
    row = published("2022-23", BASSI)
    assert (row["base_salary"], row["other_benefits"], row["total"]) == (288679.51, 29650.74, 381744)
    assert published("2022-23", "tp-2022-23-903881a1d3e24aa68754ad8bbd913ee0")["total"] == 4099.2


def test_apvma_base_salary_stays_published_while_missing_annual_leave_is_explicit():
    # APVMA PDF p28 prints base 198,609 and a separate annual leave column
    # of 15,219 that the CSV omits. Do not alter the base to hide that gap.
    row = published("2021-22", APVMA_LOGAN)
    assert row["base_salary"] == 198609
    assert row["as_published"]["base_salary"] == "198 609 1"
    fields = ("base_salary", "bonuses", "other_benefits", "superannuation",
              "long_service_leave", "other_long_term", "termination")
    assert row["total"] - sum(row[field] for field in fields) == 15219
    assert "components_do_not_sum_to_total" in row["checks"]
    entry = next(entry for entry in json.loads(REGISTRY.read_text())["corrections"]
                 if entry["record_id"] == APVMA_LOGAN and entry["field"] == "base_salary")
    assert "PDF page 28" in entry["source_location"]
    assert "annual leave" in entry["reason"] and "15,219" in entry["reason"]


def test_nfsa_corrections_link_to_the_published_primary_chapter():
    entries = [entry for entry in json.loads(REGISTRY.read_text())["corrections"]
               if entry["body"] == "National Film and Sound Archive of Australia"]
    assert entries
    assert all(entry["source_url"] == NFSA_SOURCE and "Table 9" in entry["source_location"] for entry in entries)
    assert all("uncertain" not in entry["reason"] and "hub2" not in entry["reason"] for entry in entries)
