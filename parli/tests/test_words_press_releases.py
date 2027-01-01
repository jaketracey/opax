"""Publisher dates, attribution and title handling for government releases."""
import json
import sqlite3
from types import SimpleNamespace

import pytest

from parli.ingest import words_press_releases as words

PMT_XML = b"""<?xml version="1.0" encoding="UTF-8"?>
<response><item>
  <title><![CDATA[Doorstop - The Royal Children&#039;s Hospital, Melbourne]]></title>
  <prime-minister>Albanese, Anthony</prime-minister>
  <field_date>2026-03-04</field_date>
  <release-type>Doorstop</release-type>
  <content><![CDATA[<p>PRIME MINISTER: It&#039;s good to be here.</p>]]></content>
</item></response>"""


class FakeResponse:
    status_code = 200
    content = PMT_XML


class FakeSession:
    def get(self, url):
        assert url == words.PMT_QUERY.format(id=47226)
        return FakeResponse()


def test_fetch_decodes_the_cdata_title_the_api_returns_encoded():
    row = words.fetch_pm_transcript(FakeSession(), 47226)
    assert row["title"] == "Doorstop - The Royal Children's Hospital, Melbourne"
    assert row["speaker"] == "Anthony Albanese"


def stored(source, title, body="PRIME MINISTER: It's good to be here. " * 8):
    db = sqlite3.connect(":memory:")
    db.row_factory = sqlite3.Row
    db.execute("""CREATE TABLE r (source, source_id, url, date, title, body_text, speaker, role, party,
                  jurisdiction, release_type, government, subjects, document_url, licence, speaker_raw, extra_json)""")
    db.execute("INSERT INTO r VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
               (source, "47226", "https://pmtranscripts.pmc.gov.au/release/transcript-47226", "2026-03-04", title, body,
                "Anthony Albanese", "Prime Minister", "ALP", "federal", "Doorstop", None, None, None, "CC BY 4.0", None, None))
    return db.execute("SELECT * FROM r").fetchone()


def test_mapping_an_older_stored_title_publishes_it_decoded():
    body = words.map_press_release(stored("pmtranscripts", "International Women&#039;s Day &amp; &quot;Equal Pay&quot;"))
    assert body["title"] == 'Anthony Albanese — International Women\'s Day & "Equal Pay" — 2026-03-04'
    assert body["extra"]["metadata"]["headline"] == 'International Women\'s Day & "Equal Pay"'
    assert body["texts"]["body"]["body"].startswith('International Women\'s Day & "Equal Pay"\n\n')


def test_mapping_leaves_other_sources_and_clean_titles_alone():
    assert words.map_press_release(stored("pmtranscripts", "Doorstop - Canberra"))["extra"]["metadata"]["headline"] == "Doorstop - Canberra"
    row = stored("pmtranscripts", "Q&A")
    assert words.map_press_release(row)["extra"]["metadata"]["headline"] == "Q&A"


def test_qld_statement_day_agrees_with_the_publisher_and_mapped_resource():
    # https://statements.qld.gov.au/statements/106704 displays Tuesday 22 December at 08:00 AM.
    article = {"@type": "NewsArticle", "headline": "Silver project",
               "datePublished": "2026-12-21T22:00:00.0000000Z", "articleBody": "Project announcement."}
    page = f'<script type="application/ld+json">{json.dumps(article)}</script>'
    session = SimpleNamespace(get=lambda url, **kwargs: SimpleNamespace(status_code=200, text=page))
    row = words.fetch_qld_statement(session, 106704)
    assert row["date"] == "2026-12-22"
    resource = words.map_press_release(row)
    assert resource["origin"]["created"] == "2026-12-22T00:00:00Z"
    assert resource["extra"]["metadata"]["date"] == "2026-12-22"
    assert resource["title"].endswith("2026-12-22")


def test_qld_midnight_boundary_and_already_local_values():
    day = words._qld_publication_date
    assert day("2026-12-31T13:59:59Z") == "2026-12-31"
    assert day("2026-12-31T14:00:00+00:00") == "2027-01-01"
    assert day("2026-12-31T23:59:59+10:00") == "2026-12-31"
    assert day("2026-12-31T23:59:59") == "2026-12-31"
    assert day("2026-12-31") == "2026-12-31"
    assert day(None) is None


# premier.vic.gov.au (speeches-press-014): a title that names the Premier as author takes the
# Premier in office on the date; other unattributed releases stay unattributed.
class VicResponse:
    status_code = 200

    def __init__(self, payload):
        self.payload = payload

    def json(self):
        return self.payload


class VicSession:
    def __init__(self, title, date, body="<p>The Victorian Government will build the line.</p>"):
        self.payload = {"type": "news", "title": title, "published": date, "body": {"content": body}}

    def get(self, url):
        return VicResponse(self.payload)


def vic(title, date, body=None):
    session = VicSession(title, date) if body is None else VicSession(title, date, body)
    return words.fetch_vic_page(session, "statement-premier-179")


def test_vic_title_naming_the_premier_takes_the_premier_in_office():
    # The four records the verifier confirmed, with the Premier Victorian Hansard lists for the date.
    for title, date, premier in [
        ("Statement From The Premier", "2019-06-17", "Daniel Andrews"),
        ("Statement From The Premier On Western Renewables Link", "2026-09-15", "Ben Carroll"),
        ("Premier’s Speech to Police Association of Victoria", "2026-09-17", "Ben Carroll"),
        ("Statement From The Premier", "2026-09-19", "Ben Carroll"),
    ]:
        row = vic(title, date)
        assert (row["speaker"], row["role"], row["party"]) == (premier, "Premier", "Labor"), title
        assert row["speaker_raw"] is None
        assert '"speaker_from": "title"' in row["extra_json"]


def test_vic_government_changes_to_carroll_on_28_july_2026():
    assert words.government_for("vic", "2026-07-27") == ("Allan (Labor)", "Labor")
    assert words.government_for("vic", "2026-07-28") == ("Carroll (Labor)", "Labor")
    assert words.government_for("vic", "2023-09-26") == ("Andrews (Labor)", "Labor")


def test_vic_new_premier_from_swearing_in_and_no_inferred_coalition_party():
    assert words.government_for("vic", "2026-11-29") == ("Carroll (Labor)", "Labor")
    assert words.government_for("vic", "2026-11-30") == ("Wilson (Coalition)", None)
    row = vic("Statement from the Premier", "2026-12-18")
    assert (row["speaker"], row["role"], row["party"]) == ("Jess Wilson", "Premier", None)
    mapped = words.map_press_release(row)
    assert mapped["origin"]["collaborators"] == ["Jess Wilson"]
    labels = {r["labelset"]: r["label"] for r in mapped["usermetadata"]["classifications"]}
    assert labels["government"] == "Wilson (Coalition)"
    assert "party" not in labels
    named = vic("Statement from the Premier", "2026-12-18",
                "<p>Quotes attributable to Minister for Education Brad Rowswell</p>")
    assert (named["speaker"], named["party"]) == ("Brad Rowswell", None)


def test_vic_titles_that_name_no_author_stay_unattributed():
    for title in ["Statement On The North Richmond Housing Estate", "Statement On Bob Hawke",
                  "Taking More Trucks Off Busy Local Roads", "Premier Opens New School",
                  "Statement on the Hon. Matthew Guy", "Statement from the Hon. A Person and others"]:
        row = vic(title, "2026-09-18")
        assert (row["speaker"], row["role"], row["party"]) == (None, None, None), title


def test_vic_named_statement_title_credits_only_the_printed_issuer():
    title = "Statement from the Hon. Matthew Guy"
    row = vic(title, "2026-12-08")
    assert (row["speaker_raw"], row["speaker"], row["role"], row["party"]) == (
        "Matthew Guy", "Matthew Guy", None, None)
    resource = words.map_press_release(row)
    assert resource["origin"]["collaborators"] == ["Matthew Guy"]
    assert resource["title"] == "Matthew Guy — Statement from the Hon. Matthew Guy — 2026-12-08"
    assert resource["extra"]["metadata"]["speaker_from"] == "title"
    assert resource["extra"]["metadata"]["headline"] == title
    assert vic(title, "2026-09-18")["party"] is None


def test_vic_direct_quotes_do_not_assign_the_release_to_a_speaker():
    body = ('<p>Premier, Jess Wilson, said: “A statement.”</p>'
            '<p>Deputy Premier, Danny O’Brien, said “Another.”</p>'
            '<p>Premier, Jess Wilson, said: "More."</p>'
            '<p>Minister for Planning, Richard Riordan, said: “One more.”</p>'
            '<p>A resident said Premier, Jess Wilson, said: “Reported.”</p>'
            '<p>Attorney-General, James Newbury, said the project continued.</p>')
    row = vic("An announcement", "2026-12-22", body)
    assert (row["speaker"], row["speaker_raw"], row["party"], row["role"]) == (None,) * 4
    resource = words.map_press_release(row)
    assert resource["origin"]["collaborators"] == []
    meta = resource["extra"]["metadata"]
    assert meta["speaker_from"] is None and meta["speakers"] == []
    assert meta["quoted_speakers"] == [
        {"role": "Premier", "name": "Jess Wilson"},
        {"role": "Deputy Premier", "name": "Danny O’Brien"},
        {"role": "Minister for Planning", "name": "Richard Riordan"},
    ]
    named = vic("Statement from the Hon. Matthew Guy", "2026-12-08", body)
    assert named["speaker"] == "Matthew Guy"
    assert json.loads(named["extra_json"])["quoted_speakers"] == meta["quoted_speakers"]


def test_vic_direct_quote_keeps_the_comma_in_a_portfolio_without_assigning_the_release():
    # premier.vic.gov.au/celebrate-new-year-safely, 30 December 2026.
    office = "Minister for Melbourne and Minister for Sport, Tourism and Major Events"
    body = ('<p>Minister for Police and Emergency Services, Brad Battin, said: “First.”</p>'
            f'<p>{office}, David Southwick, said: “Second.”</p>'
            f'<p>{office}, David Southwick, said "Third."</p>'
            f'<p>{office}, Someone Else, said the event would proceed.</p>'
            f'<p>A reporter wrote that {office}, Someone Else, said: “Reported.”</p>'
            '<p>Minister for Planning, Jane Smith, Alex Jones, said: “Ambiguous.”</p>')
    row = vic("Celebrate the New Year safely", "2026-12-30", body)
    assert (row["speaker"], row["speaker_raw"], row["role"], row["party"]) == (None,) * 4
    resource = words.map_press_release(row)
    assert resource["origin"]["collaborators"] == []
    meta = resource["extra"]["metadata"]
    assert meta["speaker_from"] is None and meta["speakers"] == []
    assert meta["quoted_speakers"] == [
        {"role": "Minister for Police and Emergency Services", "name": "Brad Battin"},
        {"role": office, "name": "David Southwick"},
    ]


def test_vic_attributable_line_still_wins_and_old_premiers_get_the_office_only():
    row = vic("Statement From The Premier", "2026-09-19",
              "<p>Text.</p><p>Quotes attributable to Minister for Health Ingrid Stitt</p>")
    assert (row["speaker"], row["role"]) == ("Ingrid Stitt", "Minister for Health")
    # Brumby is not in the checked full-name table, so only the office is set.
    row = vic("Statement From The Premier", "2009-05-01")
    assert (row["speaker"], row["role"], row["party"]) == (None, "Premier", None)


def _qld_card(sid, stamp="2026-09-21T22:00:00Z"):
    data = {"@type": "NewsArticle", "datePublished": stamp, "mainEntityOfPage": f"/statements/{sid}"}
    return f'<script type="application/ld+json">{json.dumps(data)}</script>'


def test_qld_refresh_finds_delayed_ids_and_validates_the_actual_statement(monkeypatch, tmp_path):
    # 106041 was published after 106095. Starting at max-50 misses it.
    calls = []
    page = (_qld_card("106041") * 2 + _qld_card("106095") + _qld_card("106045")
            + _qld_card("106039") + _qld_card("106038", "2026-09-21T13:59:59Z")
            + _qld_card("106037", "invalid") + _qld_card("123/other"))

    def get(url, **kwargs):
        assert kwargs["allow_redirects"] is False
        calls.append(url)
        if url == "https://statements.qld.gov.au/":
            return SimpleNamespace(status_code=200, text=page)
        stamp = "2026-09-21" if url.endswith(("/106039", "/106095")) else "2026-09-22"
        data = {"@type": "NewsArticle", "headline": url, "datePublished": stamp, "articleBody": "Announcement"}
        detail = f'<script type="application/ld+json">{json.dumps(data)}</script>'
        return SimpleNamespace(status_code=200, text=detail)

    session = SimpleNamespace(get=get, requests_made=0)
    monkeypatch.setattr(words, "PoliteSession", lambda **kw: session)
    args = SimpleNamespace(db=tmp_path / "test.db", ids="106095", workers=1, rps=1,
                           since=None, include_listing=False)
    words.run_qld(args)  # Manual --ids does not scan the listing.
    assert calls == [words.QLD_URL.format(id=106095)]
    args.include_listing = True
    args.since = "2026-09-22"
    args.ids = "106045"
    words.run_qld(args)
    assert sorted(calls) == sorted(["https://statements.qld.gov.au/"] + [
        words.QLD_URL.format(id=sid) for sid in (106095, 106045, 106041, 106039)])
    with sqlite3.connect(args.db) as db:
        assert sorted(r[0] for r in db.execute("SELECT source_id FROM ext_press_releases")) == [
            "106041", "106045", "106095"]
    calls.clear()
    page = _qld_card("106041") + _qld_card("106095", "2026-09-21T01:30:00Z")
    words.run_qld(args)
    assert calls == ["https://statements.qld.gov.au/"]  # No duplicate detail requests on a rerun.


def test_qld_listing_stops_at_page_limit_and_repeated_page():
    calls = []

    def get(url, **kwargs):
        calls.append(url)
        return SimpleNamespace(status_code=200, text=_qld_card(len(calls)))

    session = SimpleNamespace(get=get)
    assert words.qld_recent_ids(session, "2026-09-22") == set(range(1, 17))
    assert len(calls) == 16
    assert calls[1] == "https://statements.qld.gov.au/?pageIndex=2"
    calls.clear()

    def repeated(url, **kwargs):
        calls.append(url)
        return SimpleNamespace(status_code=200, text=_qld_card(9))

    session.get = repeated
    assert words.qld_recent_ids(session, "2026-09-22") == {9}
    assert len(calls) == 2

    session.get = lambda url, **kw: SimpleNamespace(
        status_code=200, text="".join(_qld_card(i) for i in range(1, 194)))
    with pytest.raises(RuntimeError, match="192-statement"):
        words.qld_recent_ids(session, "2026-09-22")


def test_qld_listing_propagates_pause_and_timeout(monkeypatch, tmp_path):
    from parli.ingest.http import SourceRefused

    monkeypatch.setenv("OPAX_SOURCE_STATUS_FILE", str(tmp_path / "pause.json"))
    monkeypatch.setenv("OPAX_SOURCE_NAME", "test_qld_listing")
    for error in (TimeoutError(), SourceRefused("https://statements.qld.gov.au/", "test refusal")):
        def get(url, **kwargs):
            assert kwargs == {"allow_redirects": False, "timeout": 12}
            raise error

        with pytest.raises(type(error)) as raised:
            words.qld_recent_ids(SimpleNamespace(get=get), "2026-09-22")
        assert raised.value is error
