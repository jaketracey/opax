"""Checks for the agency annual report facts: whole-figure matching and the Portal guard."""
import json

from parli.ingest import agency_reports as ar


def test_as_token_matches_whole_figures_only():
    assert ar.as_token("254.9", "Total 250.1 254.9")
    assert ar.as_token("$1,234", "Total expenses $1,234 in 2026")
    assert not ar.as_token("25", "Total 254.9")
    assert not ar.as_token("1,23", "Total 1,234")
    assert not ar.as_token("4", "Band 1 5 3 7 4.5")


def test_portal_linked_body_rejects_pay_and_finance():
    pages = ["Secretary remuneration 867,707 Applications received 109"]
    row = {"portal_body_id": "department_of_finance"}
    base = {"unit": "dollars", "page": 1, "quote": "Secretary remuneration 867,707", "value_as_published": "867,707", "value": 867707,
            "label_as_published": "Secretary remuneration"}
    assert any("Transparency Portal" in e for e in ar.check_fact({**base, "metric": "head_remuneration"}, pages, row))
    ok = {"metric": "matters_received", "unit": "count", "page": 1, "quote": "Applications received 109", "value_as_published": "109",
          "value": 109, "label_as_published": "Applications received"}
    assert ar.check_fact(ok, pages, row) == []


def test_every_facts_file_names_an_intake_document():
    rows = ar.intake_rows()
    for path in (ar.DATA / "facts").glob("*.json"):
        doc = json.loads(path.read_text())
        assert doc["report_id"] == path.stem and doc["report_id"] in rows
        assert all(f["metric"] in ar.METRICS and f["unit"] in ar.UNITS for f in doc["facts"])


def test_separate_papers_and_volumes_are_preserved():
    from parli.ingest.agency_catalogue import held_keys

    rows = ar.intake_rows()
    prefix = "vic-australian-criminal-intelligence-commission-2025-26-tabled-paper-"
    for pid in (10503, 10501, 10499):
        assert rows[prefix + str(pid)]["tabled"]["paper_id"] == pid
    assert ("VIC", "australian-criminal-intelligence-commission", "2025-26") not in held_keys()
    prefix = "act-chief-minister-treasury-and-economic-development-directorate-2025-26-annual-report-volume-"
    volumes = [rows[prefix + x] for x in ("1", "2-1", "2-2")]
    assert len({v["sha256"] for v in volumes}) == 3
    assert [v["document_kind"] for v in volumes] == ["Annual report volume " + x for x in ("1", "2.1", "2.2")]


def test_vic_catalogue_matches_paper_despite_parent_body_name(tmp_path, monkeypatch):
    from types import SimpleNamespace
    from parli.ingest import agency_catalogue as catalogue

    class Client:
        count = 1

        def get(self, url, kind):
            def paper(pid, agency, suffix=""):
                return {"id": f"paper_{pid}", "content": {"title": "Report 2025-26" + suffix,
                        "context": "Released: 23 December 2026", "subtitle": agency}}
            return json.dumps({"result": {"totalMatching": 4, "hits": [
                paper(10904, "Office of the Public Advocate"),
                paper(20003, "Community Visitors"),
                paper(20001, "Legacy Agency"), paper(20002, "Legacy Agency", " under s 30L")]}})

    monkeypatch.setattr(catalogue.common, "Client", lambda *a, **kw: Client())
    monkeypatch.setattr(ar, "intake_rows", lambda: {
        "a": dict(jurisdiction="VIC", agency="Community Visitors", reporting_year="2025-26",
                  edition="current", tabled={"paper_id": 10904}),
        "b": dict(jurisdiction="VIC", agency="Legacy Agency", reporting_year="2025-26", edition="current")})
    args = SimpleNamespace(max_pages=1, year="2025-26", since="2026-07-01", until="2026-12-24", out=tmp_path / "vic.json")
    catalogue.vic(args)
    assert {r["paper_id"]: r["held"] for r in json.loads(args.out.read_text())["rows"]} == {
        10904: True, 20001: True, 20002: False, 20003: False}


def test_sa_catalogue_skips_existing_pdfs_and_keeps_distinct_papers():
    from parli.ingest.agency_catalogue import sa_listings
    import pytest

    data = json.loads((ar.DATA / "catalogue-sa-2026-12-18.json").read_text())
    listings = list(sa_listings(data, ar.intake_rows()))
    assert len(data["records"]) == 272
    assert len(listings) == len({r["id"] for r in listings}) == 268
    assert all(r["status"] == "catalogue_only" and not r["facts"] for r in listings)
    assert sum(not r["tabled"]["attachments"] for r in listings) == 1
    assert "blob.core" not in json.dumps(data)
    data["records"].append(data["records"][0])
    with pytest.raises(ValueError, match="repeated"):
        list(sa_listings(data, ar.intake_rows()))


def test_page_text_reads_control_characters_as_spaces(tmp_path, monkeypatch):
    import json as _json
    from parli.ingest import agency_reports as ar
    (tmp_path / "text").mkdir()
    (tmp_path / "text" / "abc.json").write_text(_json.dumps(["\u0007Fatalities\u00073"]))
    monkeypatch.setattr(ar, "CACHE", tmp_path)
    assert ar.page_text({"sha256": "abc"}) == [" Fatalities 3"]


def test_scanned_figures_need_ocr_provenance(monkeypatch):
    from parli.ingest import agency_reports as ar
    fact = {"metric": "operational_other", "label_as_published": "contacts", "value_as_published": "494", "unit": "count",
            "page": 1, "quote": "received 494 contacts", "value": 494}
    monkeypatch.setattr(ar, "scanned", lambda row: True)
    errs = ar.check_fact(dict(fact), ["the unit received 494 contacts"], {"sha256": "x"})
    assert any("extraction" in e for e in errs)
    ok = dict(fact, extraction={"method": "ocr", "engine": "Apple Vision (on device)", "check": "page_image_checked"})
    assert ar.check_fact(ok, ["the unit received 494 contacts"], {"sha256": "x"}) == []
    bad = dict(fact, extraction={"method": "ocr", "engine": "x", "check": "looked fine"})
    assert any("extraction needs" in e for e in ar.check_fact(bad, ["the unit received 494 contacts"], {"sha256": "x"}))


def test_ocr_text_backs_scanned_documents():
    from parli.ingest import agency_reports as ar
    rows = ar.intake_rows()
    for rid in ("nt-integrity-nt-northern-territory-government-2025-26-annual-report",
                "nsw-independent-commission-against-corruption-2025-26-assumed-identities-return"):
        doc = ar.load_facts(rid)
        assert doc and doc["facts"], rid
        assert all(f.get("extraction", {}).get("method") == "ocr" for f in doc["facts"]), rid
        ocr = json.loads((ar.DATA / "ocr" / f"{rid}.json").read_text())
        assert ocr["sha256"] == rows[rid]["sha256"]


def test_ocr_fills_only_pages_without_a_text_layer(tmp_path, monkeypatch):
    from parli.ingest import agency_reports as ar
    (tmp_path / "cache" / "text").mkdir(parents=True)
    (tmp_path / "data" / "ocr").mkdir(parents=True)
    (tmp_path / "cache" / "text" / "abc.json").write_text(json.dumps(["", "Independent Auditor's Report", " "]))
    ocr = {"sha256": "abc", "pages": [{"page": 1, "text": "Total expenses 4,512", "rows": "Total expenses 4,512"},
                                      {"page": 2, "text": "ignored", "rows": ""}, {"page": 3, "text": "Staff 12", "rows": ""}]}
    (tmp_path / "data" / "ocr" / "r.json").write_text(json.dumps(ocr))
    monkeypatch.setattr(ar, "CACHE", tmp_path / "cache")
    monkeypatch.setattr(ar, "DATA", tmp_path / "data")
    row = {"sha256": "abc", "report_id": "r"}
    assert ar.ocr_pages(row) == {1, 3}
    pages = ar.page_text(row)
    assert pages[1] == "Independent Auditor's Report" and "Total expenses 4,512" in pages[0] and "Staff 12" in pages[2]
    fact = {"metric": "total_expenses", "label_as_published": "Total expenses", "value_as_published": "4,512", "unit": "thousands_of_dollars",
            "period": "2025-26", "page": 1, "quote": "Total expenses 4,512", "value": 4512}
    assert any("extraction" in e for e in ar.check_fact(dict(fact), pages, row)), "an OCR page needs provenance"
    ok = dict(fact, extraction={"method": "ocr", "engine": "Apple Vision (on device)", "check": "page_image_checked"})
    assert ar.check_fact(ok, pages, row) == []
    assert ar.ocr_pages({"sha256": "abc", "report_id": "other"}) == set()


def test_funding_requires_a_monetary_basis_and_published_counterparty():
    row = {"sha256": "fixture"}
    pages = ["Grant Example Organisation 125,000"]
    base = {"unit": "dollars", "label_as_published": "Grant", "value_as_published": "125,000", "value": 125000,
            "page": 1, "quote": pages[0], "note": "Reporting year", "counterparty": "Example Organisation"}
    for metric in ["grant_expenditure", "funding_approved", "funding_approved_total", "funding_received"]:
        f = dict(base, metric=metric)
        assert ar.check_fact(f, pages, row) == []
        for bad in ({"unit": "people"}, {"note": ""}, {"counterparty": "Someone else"}):
            assert ar.check_fact(f | bad, pages, row)
        assert ar.check_fact(f, pages, row | {"portal_body_id": "cth"})
    assert ar.check_fact(dict(base, metric="funding_approved", counterparty=""), pages, row)


def test_export_describes_ocr_checks_per_figure():
    from scripts import export_agency_reports as export

    caveat, = [s for s in export.CAVEATS if "OCR" in s]
    assert "extraction" in caveat and "engine" in caveat and "check" in caveat
    assert "Apple Vision" not in caveat and "Tesseract" not in caveat
    published = json.loads((export.OUT / "index.json").read_text())
    assert caveat in published["meta"]["caveats"]
