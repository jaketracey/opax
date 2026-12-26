"""No incomplete Victorian Hansard sitting may advance the nightly checkpoint."""
from contextlib import closing
import sqlite3

import pytest
import requests

from parli.ingest import vic_parliament as vic

DETAIL = "/parliamentary-activity/hansard/hansard-details/HANSARD-10-"
DAY = {"date": "2026-12-21", "id": "HANSARD-10-99", "status": "Proof", "online_href": DETAIL + "1"}


def entry(speaker, wrapper):
    return f"""<div class="HpsHansard">
      <div data-js-hook="speech-wrapper" id="{wrapper}">
        <a data-speaker-name="{speaker}">{speaker} (Example)</a>
        <p><span class="HpsNormal">A lengthy contribution from {speaker} about the matter before the house today.</span></p>
      </div></div>"""


INDEX = f"""
  <a class="memberAnchor" href="{DETAIL}1#10">First</a>
  <a class="memberAnchor" href="{DETAIL}2#11X8">Second</a>
  <a href="{DETAIL}2#wysiwyg">Second item</a>
  <a class="memberAnchor" href="{DETAIL}2#division-marker-1">Division</a>
  <a href="/globalassets/hansard-daily-pdfs/hansard-10-99.pdf">PDF</a>"""
FIRST = INDEX + entry("Alex SMITH", "10")
SECOND = entry("Jo JONES", "11")


@pytest.fixture
def db():
    with closing(sqlite3.connect(":memory:")) as connection:
        connection.execute("""CREATE TABLE speeches (
            speech_id INTEGER PRIMARY KEY AUTOINCREMENT, speaker_name TEXT, party TEXT, electorate TEXT,
            chamber TEXT, date TEXT, topic TEXT, text TEXT, word_count INTEGER, source TEXT, state TEXT)""")
        vic.ensure_progress_table(connection)
        yield connection


@pytest.fixture
def pages(monkeypatch):
    pages = {vic.BASE_URL + DETAIL + "1": FIRST, vic.BASE_URL + DETAIL + "2": SECOND}

    def get(url, timeout):
        body = pages[url]  # also guards against attempting to scrape the daily PDF as HTML
        if isinstance(body, Exception):
            raise body
        response = requests.Response()
        response.status_code = body if isinstance(body, int) else 200
        response._content = str(body).encode()
        return response

    monkeypatch.setattr(vic.SESSION, "get", get)
    monkeypatch.setattr(vic, "fetch_sitting_days", lambda *a, **kw: [DAY])
    monkeypatch.setattr(vic, "REQUEST_DELAY", 0)
    return pages


def records(db):
    return db.execute("SELECT speech_id, speaker_name FROM speeches ORDER BY speech_id").fetchall()


@pytest.mark.parametrize("page,problem", [
    ("1", requests.Timeout()), ("1", "<html>no transcript</html>"), ("1", entry("Alex SMITH", "10")),
    ("2", 404), ("2", 503), ("2", "<html>no transcript</html>"), ("2", entry("Jo JONES", "22")),
])
def test_partial_day_fails_then_retries_once(db, pages, page, problem):
    pages[vic.BASE_URL + DETAIL + page] = problem
    with pytest.raises(vic.IncompleteSitting, match=DAY["date"]):
        vic.ingest_house(db, vic.HOUSE_LA)
    assert records(db) == []
    assert not vic.is_day_ingested(db, DAY["date"], "vic_la")

    pages[vic.BASE_URL + DETAIL + page] = FIRST if page == "1" else SECOND
    assert vic.ingest_house(db, vic.HOUSE_LA) == 2
    pages.clear()
    assert vic.ingest_house(db, vic.HOUSE_LA) == 0
    assert records(db) == [(1, "Alex Smith"), (2, "Jo Jones")]


def test_multiple_appearances_require_all_wrappers_even_if_suffixes_restart(db, pages):
    pages[vic.BASE_URL + DETAIL + "1"] += f'<a class="memberAnchor" href="{DETAIL}2#11X9">Second</a>'
    with pytest.raises(vic.IncompleteSitting):
        vic.ingest_house(db, vic.HOUSE_LA)
    assert not vic.is_day_ingested(db, DAY["date"], "vic_la")
    pages[vic.BASE_URL + DETAIL + "2"] = SECOND.replace(
        "</div></div>", '</div><div data-js-hook="speech-wrapper" id="11X1"><p>Continuation</p></div></div>')
    assert vic.ingest_house(db, vic.HOUSE_LA) == 2


def test_empty_day_is_never_complete(db, pages):
    pages[vic.BASE_URL + DETAIL + "1"] = f'<a href="{DETAIL}1#wysiwyg">Opening</a><div class="HpsHansard"></div>'
    with pytest.raises(vic.IncompleteSitting):
        vic.ingest_house(db, vic.HOUSE_LA)
    assert not vic.is_day_ingested(db, DAY["date"], "vic_la")


def test_checkpoint_failure_rolls_back_the_speeches(db, pages):
    db.execute("""CREATE TRIGGER stop BEFORE INSERT ON vic_hansard_progress
                  BEGIN SELECT raise(ABORT, 'failed progress'); END""")
    with pytest.raises(sqlite3.IntegrityError, match="failed progress"):
        vic.ingest_house(db, vic.HOUSE_LA)
    assert records(db) == []
    assert not vic.is_day_ingested(db, DAY["date"], "vic_la")


def test_uncheckpointed_legacy_rows_keep_ids_and_repeated_turns(db, pages):
    rows = vic.scrape_sitting_day(DAY["online_href"], "vic_la", DAY["date"])
    db.execute("""INSERT INTO speeches (speech_id, speaker_name, topic, text, chamber, date, source)
                  VALUES (82, ?, ?, ?, 'vic_la', ?, 'vic_hansard')""",
               (rows[0]["speaker_name"], rows[0]["topic"], rows[0]["text"], DAY["date"]))
    db.commit()
    with pytest.raises(vic.IncompleteSitting, match="Existing rows differ"):
        vic._store_sitting(db, DAY, "vic_la", rows[1:])
    assert records(db) == [(82, "Alex Smith")]
    assert not vic.is_day_ingested(db, DAY["date"], "vic_la")
    # An exact repeated turn is legitimate. The earlier copy covers one occurrence only.
    assert vic._store_sitting(db, DAY, "vic_la", rows + rows[:1]) == 2
    assert records(db) == [(82, "Alex Smith"), (83, "Jo Jones"), (84, "Alex Smith")]
    assert db.execute("SELECT speeches_count FROM vic_hansard_progress").fetchone() == (3,)
