import csv
import importlib.util
import io
import zipfile
from pathlib import Path

spec = importlib.util.spec_from_file_location("epd", Path(__file__).parents[1] / "scripts/export_political_donations.py")
epd = importlib.util.module_from_spec(spec)
spec.loader.exec_module(epd)


def archive(tmp_path, receipts):
    path = tmp_path / "a.zip"
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("Party Returns.csv", "Financial Year,Name,Party Group\n2024-25,Liberal Party of Australia,Liberal\n"
                   "2024-25,\"Liberal Party of Australia, NSW Division\",Liberal\n2024-25,Australian Federation Party,\n")
        z.writestr("Associated Entity Returns.csv", "Financial Year,Name\n2024-25,Example Foundation Pty Ltd\n")
        out = io.StringIO()
        w = csv.writer(out)
        w.writerow(["Financial Year", "Return Type", "Recipient Name", "Received From", "Receipt Type", "Value"])
        w.writerows(receipts)
        z.writestr("Detailed Receipts.csv", out.getvalue())
    return path


P, D = "Political Party Return", "Donation Received"
FED, NSW = "Liberal Party of Australia", "Liberal Party of Australia, NSW Division"


def run(tmp_path, receipts, nodes=()):
    data, csvs, _ = epd.export(archive(tmp_path, receipts), {"nodes": list(nodes)})
    return data["years"], csvs


def test_counts_only_party_donations_and_joins_spellings_and_branches(tmp_path):
    years, _ = run(tmp_path, [
        ["2024-25", P, FED, "Example Pty Ltd", D, "100"], ["2024-25", P, NSW, "EXAMPLE PTY. LIMITED", D, "50"],
        ["2024-25", P, FED, "Example Pty Ltd", "Other Receipt", "999"],
        ["2024-25", "Associated Entity Return", "Example Club", "Example Pty Ltd", D, "999"],
        ["2004-2005", P, FED, "Example Pty Ltd", D, "999"]])
    assert [(y["year"], y["total"], y["donor_count"]) for y in years] == [("2024-25", 150, 1)]
    assert years[0]["donors"][0]["to"] == [["Liberal", 150]]


def test_a_party_the_money_map_omits_still_counts_under_its_known_name(tmp_path):
    years, _ = run(tmp_path, [["2024-25", P, "Australian Federation Party", "Miner Pty Ltd", D, "500"]])
    assert years[0]["parties"] == [{"name": "Trumpet of Patriots", "total": 500, "count": 1, "donors": 1,
                                    "lodged_as": "Australian Federation Party"}]


def test_transfers_refunds_and_public_money_are_left_out_but_party_funders_are_not(tmp_path):
    years, _ = run(tmp_path, [
        ["2024-25", P, FED, NSW, D, "10"], ["2024-25", P, FED, "VIC Branch ALP", D, "20"],
        ["2024-25", P, FED, "Donation returned", D, "5"], ["2024-25", P, FED, "Australian Electoral Commission", D, "7"],
        ["2024-25", P, FED, "Example Foundation Pty Ltd", D, "100"]])
    y = years[0]
    assert (y["total"], y["party_transfers"], y["returned"]) == (100, 30, 5)
    assert y["donors"][0]["associated"] is True


def test_a_donor_links_only_when_its_page_gives_the_same_figure(tmp_path):
    node = {"id": "d", "kind": "donor", "label": "Example Pty Ltd", "by_type_year": {"2024-25": {"donation_received": [100, 1]}}}
    same, _ = run(tmp_path, [["2024-25", P, FED, "Example", D, "100"]], [node])
    more, _ = run(tmp_path, [["2024-25", P, FED, "Example", D, "101"]], [node])
    assert same[0]["donors"][0]["href"] == "/subject/donor/Example%20Pty%20Ltd"
    assert "href" not in more[0]["donors"][0]


def test_download_adds_up_and_cannot_run_a_formula(tmp_path):
    years, csvs = run(tmp_path, [["2024-25", P, FED, "=HYPERLINK(1)", D, "40"], ["2024-25", P, NSW, "Other", D, "2"]])
    rows = list(csv.DictReader(io.StringIO(csvs["2024-25"])))
    assert sum(int(r["amount_aud"]) for r in rows) == years[0]["total"] == 42
    assert rows[0]["donor_name_on_return"].startswith("'=")
    assert [r["aec_detailed_receipts_line"] for r in rows] == ["2", "3"]
