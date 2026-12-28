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


def wrapper(ref, text, name=None, *, timed=True, member=None):
    byline = ""
    if name:
        member = member or ref.split("X")[0]
        data = f'data-speaker-name="{name}"' if timed else ""
        label = f"{name} (Example) (16:10)" if timed else name
        byline = f'<span class="HpsBy"><a href="/members/{member}" {data}>{label}:</a></span>'
    return (f'<div data-js-hook="speech-wrapper" id="{ref}">'
            f'<p><span class="HpsNormal">{byline} {text}</span></p></div>')


def parse(*parts):
    doc = vic.BeautifulSoup('<div class="HpsHansard">' + "".join(parts) + "</div>", "html.parser")
    return vic._extract_speeches_from_page(doc, "vic_la", DAY["date"])


QUESTION = "The first question is about the road that passes through the town."
ANSWER = "We have funded a design study and expect the results early next year."
FOLLOW_UP = "When will the government announce the preferred route for the bypass?"


def test_timed_supplementary_questions_and_replies_keep_their_own_words():
    rows = parse(wrapper("100", QUESTION, "Alex SMITH"), wrapper("1771", ANSWER, "Jo JONES"),
                 wrapper("100X1", FOLLOW_UP, "Alex SMITH"), wrapper("1771X1", ANSWER, "Jo JONES"))
    assert [(r["speaker_name"], r["text"]) for r in rows] == [
        ("Alex Smith", QUESTION), ("Jo Jones", ANSWER), ("Alex Smith", FOLLOW_UP), ("Jo Jones", ANSWER),
    ]
    assert all(r["electorate"] == "Example" and r["word_count"] == len(r["text"].split()) for r in rows)


def test_fresh_named_appearance_after_interjection_never_credits_the_interjector():
    rows = parse(wrapper("1727", QUESTION, "Alex SMITH"),
                 wrapper("88", '<span class="HpsBy">Jo Jones interjected.</span>'),
                 wrapper("1727X1", FOLLOW_UP, "Alex SMITH", timed=False),
                 wrapper("88X1", ANSWER, "Jo JONES", timed=False))
    assert [(r["speaker_name"], r["text"]) for r in rows] == [
        ("Alex Smith", QUESTION), ("Alex Smith", FOLLOW_UP), ("Jo Jones", ANSWER),
    ]
    assert rows[-1]["electorate"] == ""


def test_only_adjacent_fragments_extend_a_turn_and_each_is_collected_once():
    rows = parse(wrapper("99", "This is the opening", "Alex SMITH"),
                 wrapper("99X1", "of a long statement"), wrapper("99X2", "about the road."),
                 wrapper("99X3", FOLLOW_UP, "Alex SMITH"),
                 wrapper("99X4", ANSWER, "Alex SMITH", timed=False))
    assert len(rows) == 2
    assert rows[0]["text"] == "This is the opening of a long statement about the road."
    assert rows[1]["text"].startswith(FOLLOW_UP)
    assert rows[1]["text"].count(ANSWER) == 1


def test_no_inferred_credit_after_another_speaker_heading_or_unlinked_byline():
    rows = parse(wrapper("100", QUESTION, "Alex SMITH"), wrapper("80", ANSWER, "Jo JONES"),
                 wrapper("100X1", "Unknown words " * 7),
                 wrapper("100X2", FOLLOW_UP, "Alex SMITH"),
                 wrapper("100X3", '<span class="HpsBy">Someone else:</span>' + ANSWER),
                 '<p><span class="HpsSubjectHeading">Other matter</span></p>',
                 wrapper("100X4", "Unattributed " * 7))
    assert [r["text"] for r in rows] == [QUESTION, ANSWER, FOLLOW_UP]


def test_conflicting_member_link_holds_sitting_without_checkpoint(db, pages):
    pages[vic.BASE_URL + DETAIL + "2"] = SECOND.replace(
        "</div></div>", "</div>" + wrapper("11X1", FOLLOW_UP, "Alex SMITH", member="10") + "</div>")
    with pytest.raises(vic.IncompleteSitting):
        vic.ingest_house(db, vic.HOUSE_LA)
    assert records(db) == []
    assert not vic.is_day_ingested(db, DAY["date"], "vic_la")


def test_new_stage_does_not_silently_rewrite_an_old_joined_proof(db):
    rows = parse('<p><span class="HpsSubjectHeading">Example Bill</span></p>',
                 wrapper("41", QUESTION, "Alex SMITH"),
                 '<p><span class="HpsSubproceedingHeading">Second reading</span></p>',
                 wrapper("41X1", FOLLOW_UP, "Alex SMITH"))
    assert [(r["topic"], r["text"]) for r in rows] == [
        ("Example Bill", QUESTION), ("Example Bill - Second reading", FOLLOW_UP)]
    db.execute("""INSERT INTO speeches (speech_id, speaker_name, topic, text, chamber, date, source)
                  VALUES (82, 'Alex Smith', 'Example Bill', ?, 'vic_la', ?, 'vic_hansard')""",
               (QUESTION + " Alex SMITH (Example) (16:10): " + FOLLOW_UP, DAY["date"]))
    db.commit()
    with pytest.raises(vic.IncompleteSitting, match="Existing rows differ"):
        vic._store_sitting(db, DAY, "vic_la", rows)
    assert records(db) == [(82, "Alex Smith")]
    assert not vic.is_day_ingested(db, DAY["date"], "vic_la")


def test_detail_fragment_is_local_and_survives_a_legacy_database_upgrade(db, pages):
    pages[vic.BASE_URL + DETAIL + "2"] = SECOND.replace(
        "</div></div>", "</div>" + wrapper("11X1", FOLLOW_UP, "Jo JONES") + "</div>")
    assert vic.ingest_house(db, vic.HOUSE_LA) == 3
    # The index uses 11X8 for the first contribution on page 2. Only 11 exists there.
    expected = [(1, vic.BASE_URL + DETAIL + "1#10"), (2, vic.BASE_URL + DETAIL + "2#11"),
                (3, vic.BASE_URL + DETAIL + "2#11X1")]
    assert db.execute("SELECT speech_id, source_url FROM speeches ORDER BY speech_id").fetchall() == expected
    assert vic.ingest_house(db, vic.HOUSE_LA) == 0
    assert db.execute("SELECT speech_id, source_url FROM speeches ORDER BY speech_id").fetchall() == expected


def test_uncheckpointed_row_keeps_existing_id_and_original_url(db, pages):
    db.execute("ALTER TABLE speeches ADD COLUMN source_url TEXT")
    rows = vic.scrape_sitting_day(DAY["online_href"], "vic_la", DAY["date"])
    old = rows[0]
    db.execute("""INSERT INTO speeches (speech_id, speaker_name, topic, text, chamber, date, source, source_url)
                  VALUES (72, ?, ?, ?, 'vic_la', ?, 'vic_hansard', ?)""",
               (old["speaker_name"], old["topic"], old["text"], DAY["date"], "https://example.org/original"))
    db.commit()
    assert vic._store_sitting(db, DAY, "vic_la", rows) == 1
    assert db.execute("SELECT speech_id, source_url FROM speeches ORDER BY speech_id").fetchall() == [
        (72, "https://example.org/original"), (73, vic.BASE_URL + DETAIL + "2#11")]


@pytest.mark.parametrize("ref,extra", [("not-a-member", ""), ("10", '<div id="10"></div>')])
def test_uncertain_or_duplicated_anchor_links_only_to_the_verified_entry(ref, extra):
    page = vic.BeautifulSoup(entry("Alex SMITH", ref) + extra, "html.parser")
    url = vic.BASE_URL + DETAIL + "1"
    rows = vic._extract_speeches_from_page(page, "vic_la", DAY["date"], entry_url=url)
    assert rows[0]["source_url"] == url


def test_later_committee_reply_uses_current_stage_and_preserves_primary_topic_key():
    rows = parse('<p><span class="HpsSubjectHeading">Example Bill</span></p>',
                 '<p><span class="HpsSubproceedingHeading">Second reading</span></p>',
                 wrapper("41", QUESTION, "Alex SMITH"),
                 '<p><span class="HpsSubproceedingHeading">Committee</span></p>',
                 wrapper("10", ANSWER, "Jo JONES"), wrapper("41X1", FOLLOW_UP, "Alex SMITH", timed=False))
    assert [r["topic"] for r in rows] == [
        "Example Bill - Second reading", "Example Bill - Second reading - Committee", "Example Bill - Committee",
    ]


def test_same_member_taking_the_chair_is_a_distinct_turn_without_a_time_as_seat():
    chair = wrapper("3X1", ANSWER, "The SPEAKER").replace(" (Example) (16:10)", " (11:33)")
    rows = parse(wrapper("3", QUESTION, "Alex SMITH"), chair)
    assert [(r["speaker_name"], r["electorate"], r["text"]) for r in rows] == [
        ("Alex Smith", "Example", QUESTION), ("The Speaker", "", ANSWER)]


CONTINUED = ('<p><span class="HpsContinued"><span>[This </span><span>Hansard</span>'
             '<span> report will be completed after 4 January 2027.]</span></span></p>')
PROGRESSIVE = '<p><span class="HpsPps">[The Legislative Council report is being published progressively.]</span></p>'


def test_procedural_material_never_pads_short_speech_or_becomes_a_quote():
    decision = ('<p><span class="NormalBold">New clause negatived; clauses 14 to 19 agreed to.</span></p>'
                '<p><span class="HpsContinued">Amendment negatived; clause agreed to; clauses 3 to 13 agreed to.</span></p>')
    ref = wrapper("1796X10", ANSWER, "Jo JONES", timed=False)
    row, = parse(ref.replace("</div>", decision + CONTINUED + PROGRESSIVE + "</div>"))
    assert row["text"] == ANSWER
    assert row["word_count"] == len(ANSWER.split())
    assert not parse(ref.replace(ANSWER, "Too short.").replace("</div>", decision + PROGRESSIVE + "</div>"))
    genuine = f'<p><span class="HpsContinued">{FOLLOW_UP}</span></p>'
    row, = parse(ref.replace("</div>", genuine + "</div>"))
    assert row["text"] == ANSWER + " " + FOLLOW_UP


@pytest.mark.parametrize("notice", [CONTINUED, PROGRESSIVE])
def test_progressive_edition_saves_rows_retries_and_completes_without_changing_ids(db, pages, notice):
    url = vic.BASE_URL + DETAIL + "2"
    pages[url] = SECOND.replace("</div></div>", notice + "</div></div>")
    assert vic.ingest_house(db, vic.HOUSE_LA) == 2
    assert vic.ingest_house(db, vic.HOUSE_LA) == 0
    assert not vic.is_day_ingested(db, DAY["date"], "vic_la")
    assert all("report" not in row[0] for row in db.execute("SELECT text FROM speeches"))
    pages[url] = SECOND.replace("</div></div>", "</div>" + wrapper("11X1", FOLLOW_UP, "Jo JONES") + "</div>")
    assert vic.ingest_house(db, vic.HOUSE_LA) == 1
    assert records(db) == [(1, "Alex Smith"), (2, "Jo Jones"), (3, "Jo Jones")]
    assert vic.is_day_ingested(db, DAY["date"], "vic_la")


def test_original_body_with_procedural_tail_matches_only_on_exact_retry(db, pages):
    pages[vic.BASE_URL + DETAIL + "2"] = SECOND.replace(
        "</div></div>", '<p><span class="NormalBold">Leave refused.</span></p></div></div>')
    rows = vic.scrape_sitting_day(DAY["online_href"], "vic_la", DAY["date"])
    legacy = rows[1]["text"] + " Leave refused."
    db.execute("""INSERT INTO speeches (speech_id, speaker_name, topic, text, chamber, date, source)
                  VALUES (81, 'Jo Jones', '', ?, 'vic_la', ?, 'vic_hansard')""", (legacy, DAY["date"]))
    db.commit()
    assert vic._store_sitting(db, DAY, "vic_la", rows) == 1
    assert db.execute("SELECT text FROM speeches WHERE speech_id=81").fetchone() == (legacy,)
    assert len(records(db)) == 2


@pytest.mark.parametrize("flag,expected", [("true", True), ("false", False), ("other", None)])
def test_proof_flag_is_page_specific_and_survives_sync_only_for_victoria(db, pages, flag, expected):
    from parli.ingest.arag_sync import map_speech

    pages[vic.BASE_URL + DETAIL + "2"] = f'<main id="page-start" data-is-proof="{flag}"></main>' + SECOND
    assert vic.ingest_house(db, vic.HOUSE_LA) == 2
    db.row_factory = sqlite3.Row
    first, second = db.execute("SELECT *, NULL AS person_id FROM speeches ORDER BY speech_id").fetchall()
    assert "proof" not in map_speech(first)["extra"]["metadata"]
    metadata = map_speech(second)["extra"]["metadata"]
    assert metadata.get("proof") is expected
    assert ("proof" in metadata) == (expected is not None)
    assert "proof" not in map_speech({**dict(second), "source": "nsw_hansard"})["extra"]["metadata"]
    legacy = dict(second)
    del legacy["vic_proof"]
    assert "proof" not in map_speech(legacy)["extra"]["metadata"]


@pytest.mark.parametrize("style,emphasis,notice", [
    ("HpsNormal", "HpsBold", "Council divided on amendment:"),
    ("HpsNormal", "HpsBold", "Council divided on motion:"),
    ("HpsContinued", "HpsBold", "Sitting suspended 12:59\u00a0pm until 2:01 pm."),
    ("HpsContinued", "HpsBold", "Business interrupted pursuant to standing orders."),
    ("HpsNormal", "HpsTerm", "Members applauded."),
    ("HpsNormal", "HpsBold", "Motion agreed to and debate adjourned."),
    ("HpsNormal", "HpsBold", "Ordered that debate be adjourned until later this day."),
    ("HpsNormal", "HpsBold", "The Clerk declared the member for Example duly elected as Speaker."),
    ("HpsNormal", "HpsBold", "Alex Smith conducted to the chair by proposer and seconder."),
])
def test_separately_typeset_procedure_does_not_extend_the_speech(style, emphasis, notice):
    fragment = f'<span class="{emphasis}">{notice}</span>'
    p = f'<p><span class="{style}">{fragment}</span></p>'
    turn = wrapper("1796", ANSWER, "Jo JONES")
    row, = parse(turn.replace("</div>", p + "</div>"))
    assert row["text"] == ANSWER
    assert row["_previous_text"] == ANSWER + " " + notice
    assert row["word_count"] == len(ANSWER.split())
    assert not parse(turn.replace(ANSWER, "Short remark.").replace("</div>", p + "</div>"))
    # Plain words, quoted notices and unrelated emphasis remain in the speech.
    for text in (notice, "The record says " + fragment, fragment + " Here is why.", fragment.replace(notice, FOLLOW_UP)):
        row, = parse(turn.replace("</div>", p.replace(fragment, text) + "</div>"))
        assert row["text"].startswith(ANSWER + " ")
        assert (notice if FOLLOW_UP not in text else FOLLOW_UP) in row["text"]


@pytest.mark.parametrize("legacy_tail", [
    " Members applauded.",
    " Members applauded. Sitting suspended 5:46 pm until 5:58 pm.",
])
def test_mixed_notice_retry_preserves_either_preceding_representation(db, legacy_tail):
    notices = ('<p><span class="HpsNormal"><span class="HpsTerm">Members applauded.</span></span></p>'
               '<p><span class="NormalBold">Sitting suspended 5:46 pm until 5:58 pm.</span></p>')
    turn = wrapper("1893", ANSWER, "Jo JONES").replace("</div>", notices + "</div>")
    first, = parse(turn)
    assert first["text"] == ANSWER
    db.execute("""INSERT INTO speeches (speech_id, speaker_name, topic, text, chamber, date, source)
                  VALUES (81, 'Jo Jones', '', ?, 'vic_la', ?, 'vic_hansard')""", (ANSWER + legacy_tail, DAY["date"]))
    db.commit()
    assert vic._store_sitting(db, DAY, "vic_la", [first]) == 0
    assert db.execute("SELECT speech_id, text FROM speeches").fetchall() == [(81, ANSWER + legacy_tail)]
