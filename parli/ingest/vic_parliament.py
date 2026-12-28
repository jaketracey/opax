"""
parli.ingest.vic_parliament -- Ingest Victorian Parliament Hansard transcripts.

Scrapes the Parliament of Victoria website for Legislative Assembly and
Legislative Council sitting day transcripts. Uses the undocumented JSON API
at /api/search/debate to discover sitting days, then scrapes each Hansard
detail page for structured speech data.

Data is stored in the shared `speeches` table with:
    source   = 'vic_hansard'
    chamber  = 'vic_la' (Legislative Assembly) or 'vic_lc' (Legislative Council)
    state    = 'vic'

Resume capability: tracks ingested sitting days in a progress table so
interrupted runs can be restarted without duplication.

Usage:
    python -m parli.ingest.vic_parliament                      # ingest all available
    python -m parli.ingest.vic_parliament --since 2024-01-01   # from date
    python -m parli.ingest.vic_parliament --house la           # assembly only
    python -m parli.ingest.vic_parliament --house lc           # council only
    python -m parli.ingest.vic_parliament --test               # one sitting day only
    python -m parli.ingest.vic_parliament --max-days 10        # limit days
"""

from parli.ingest import http as source_http

import argparse
from collections import Counter, defaultdict
import hashlib
import re
import sqlite3
import sys
import time
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

import requests
from bs4 import BeautifulSoup, Tag

from parli.schema import get_db, init_db

# --------------------------------------------------------------------------- #
# Constants
# --------------------------------------------------------------------------- #

BASE_URL = "https://www.parliament.vic.gov.au"
DEBATE_API = f"{BASE_URL}/api/search/debate"

# House IDs in the Parliament of Victoria API
HOUSE_LA = "10"  # Legislative Assembly
HOUSE_LC = "20"  # Legislative Council

CHAMBER_MAP = {
    HOUSE_LA: "vic_la",
    HOUSE_LC: "vic_lc",
}

HOUSE_LABEL = {
    HOUSE_LA: "Legislative Assembly",
    HOUSE_LC: "Legislative Council",
}

# Regex helpers
HTML_TAG_RE = re.compile(r"<[^>]+>")
MULTI_SPACE_RE = re.compile(r"[ \t]+")
SPEAKER_TIME_RE = re.compile(r"\((\d{1,2}:\d{2})\)\s*:?\s*$")
SPEAKER_ELECTORATE_RE = re.compile(r"^(.+?)\s*\(([^)]+)\)\s*(?:\((\d{1,2}:\d{2})\))?\s*:?\s*$")

REQUEST_DELAY = 0.15  # seconds between page fetches

SESSION = source_http.Session()
SESSION.headers.update({
    "User-Agent": source_http.USER_AGENT,
    "Accept": "text/html,application/json",
})


# --------------------------------------------------------------------------- #
# Database helpers
# --------------------------------------------------------------------------- #

def configure_db(db: sqlite3.Connection) -> None:
    """Set pragmas for reliable ingestion."""
    db.execute("PRAGMA busy_timeout = 120000")  # 2 minute wait for locks


def ensure_state_column(db: sqlite3.Connection) -> None:
    """Add 'state' column to key tables if not present."""
    for table in ("speeches", "divisions", "members", "donations"):
        try:
            cols = {row[1] for row in db.execute(f"PRAGMA table_info({table})").fetchall()}
        except Exception:
            continue
        if "state" not in cols:
            db.execute(f"ALTER TABLE {table} ADD COLUMN state TEXT DEFAULT 'federal'")
            db.commit()
            print(f"  Added 'state' column to {table}")


def ensure_progress_table(db: sqlite3.Connection) -> None:
    """Create ingestion progress table for resume capability."""
    db.execute("""
        CREATE TABLE IF NOT EXISTS vic_hansard_progress (
            sitting_date TEXT NOT NULL,
            chamber TEXT NOT NULL,
            entry_id TEXT NOT NULL,
            speeches_count INTEGER DEFAULT 0,
            ingested_at TEXT DEFAULT (datetime('now')),
            PRIMARY KEY (sitting_date, chamber)
        )
    """)
    db.commit()


def is_day_ingested(db: sqlite3.Connection, sitting_date: str, chamber: str) -> bool:
    """Check if a sitting day has already been ingested."""
    row = db.execute(
        "SELECT 1 FROM vic_hansard_progress WHERE sitting_date = ? AND chamber = ?",
        (sitting_date, chamber),
    ).fetchone()
    return row is not None


def mark_day_ingested(
    db: sqlite3.Connection, sitting_date: str, chamber: str,
    entry_id: str, count: int,
) -> None:
    """Mark a sitting day as successfully ingested."""
    db.execute(
        """INSERT INTO vic_hansard_progress
           (sitting_date, chamber, entry_id, speeches_count)
           VALUES (?, ?, ?, ?)""",
        (sitting_date, chamber, entry_id, count),
    )


# --------------------------------------------------------------------------- #
# API: discover sitting days
# --------------------------------------------------------------------------- #

def fetch_sitting_days(
    house_id: str,
    since: str | None = None,
    max_pages: int = 500,
) -> list[dict]:
    """
    Fetch sitting day metadata from the Parliament of Victoria API.

    Returns list of dicts with keys:
        id, date, title, category, status, online_href, chamber
    """
    days = []
    page = 1

    while page <= max_pages:
        params = {"page": page, "pageSize": 20, "hansard-house": house_id}
        try:
            r = SESSION.get(DEBATE_API, params=params, timeout=30)
            r.raise_for_status()
            data = r.json()
        except Exception as e:
            raise IncompleteSitting(f"Victorian Hansard index page {page} failed: {e}") from e

        hits = data.get("result", {}).get("hits", [])
        if not hits:
            break

        for hit in hits:
            if not hit:
                continue
            date_str = hit.get("date1", "")
            if date_str:
                # Parse ISO date to YYYY-MM-DD
                try:
                    dt = datetime.fromisoformat(date_str.replace("Z", "+00:00"))
                    date_ymd = dt.strftime("%Y-%m-%d")
                except (ValueError, TypeError):
                    date_ymd = date_str[:10]
            else:
                continue

            if since and date_ymd < since:
                # Results are in reverse chronological order; stop early
                return days

            online_btn = hit.get("onlineButton")
            online = online_btn.get("href", "") if online_btn else ""
            if not online:
                continue

            days.append({
                "id": hit.get("id", ""),
                "date": date_ymd,
                "title": hit.get("title", ""),
                "category": hit.get("category", ""),
                "status": hit.get("status", ""),
                "online_href": online,
                "chamber": CHAMBER_MAP.get(house_id, "vic_la"),
            })

        page += 1
        time.sleep(0.2)

    return days


# --------------------------------------------------------------------------- #
# Scraping: extract speeches from a sitting day
# --------------------------------------------------------------------------- #

def clean_text(text: str) -> str | None:
    """Strip HTML, collapse whitespace. Return None if too short."""
    text = HTML_TAG_RE.sub("", text)
    text = MULTI_SPACE_RE.sub(" ", text).strip()
    if len(text) < 50:
        return None
    return text


def text_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def _parse_speaker_attribution(text: str) -> tuple[str, str]:
    """
    Parse 'Speaker NAME (Electorate) (HH:MM):' into (name, electorate).
    Returns (name, electorate) or (text, '') if no match.
    """
    m = SPEAKER_ELECTORATE_RE.match(text.strip().rstrip(":").strip())
    if m:
        # Chair bylines can have only the time, e.g. The SPEAKER (11:33).
        electorate = m.group(2).strip()
        return m.group(1).strip(), "" if re.fullmatch(r"\d{1,2}:\d{2}", electorate) else electorate
    return text.strip().rstrip(":").strip(), ""


class IncompleteSitting(RuntimeError):
    """A partial sitting must remain eligible for the next nightly run."""


DETAIL_LINK = re.compile(r"/hansard-details/(HANSARD-\d+-\d+)(?:#(.*))?$", re.I)


def _detail_page(url: str) -> BeautifulSoup:
    response = SESSION.get(url, timeout=30)
    response.raise_for_status()
    soup = BeautifulSoup(response.text, "html.parser")
    if not soup.select_one("div.HpsHansard"):
        raise IncompleteSitting(f"Missing Hansard content at {url}")
    return soup


# HpsContinued is also used for genuine continuations of a speech. Only
# recognise the publisher's notices and stand-alone procedural decisions.
_PROGRESSIVE = re.compile(
    r"^\[?(?:This Hansard report will be completed|"
    r"The Legislative (?:Council|Assembly) report is being published progressively)\b", re.I,
)
_DECISION = re.compile(
    r"(?:Further notice given|(?:Motion|Amendment|Clause|New clause) (?:agreed to|negatived)"
    r"(?:; clauses?(?: \d+(?: to \d+)?)? (?:agreed to|negatived))*)\.", re.I,
)


# The proof also prints some editorial notices inside ordinary paragraphs.
# Only remove an entire separately styled notice, never inline emphasis.
_CHAMBER_NOTICE = re.compile(
    r"(?:Council divided on (?:amendment|motion):"
    r"|Sitting suspended \d{1,2}:\d{2} [ap]m until \d{1,2}:\d{2} [ap]m\."
    r"|Business interrupted pursuant to standing orders\."
    r"|(?:Amended )?[Mm]otion agreed to and debate adjourned(?: until later this day)?\."
    r"|Ordered that debate be adjourned until later this day\."
    r"|The Clerk declared the member for [^.!?]+ duly elected as Speaker\."
    r"|[^.!?]+ conducted to the chair by proposer and seconder\.)"
)


def _progressive_notice(span: Tag) -> bool:
    return bool(_PROGRESSIVE.match(" ".join(span.get_text(" ", strip=True).split())))


def _procedural_paragraph(p: Tag, *, nested: bool = True) -> bool:
    """Keep lists, genuine continuations and inline emphasis in a member's text."""
    span = p.find("span", recursive=False)
    if not span or p.get_text(strip=True) != span.get_text(strip=True):
        return False
    classes = span.get("class", [])
    if "HpsPps" in classes or "NormalBold" in classes:
        return True
    if nested and ("HpsNormal" in classes or "HpsContinued" in classes):
        emphasis = span.find("span", recursive=False)
        if emphasis and emphasis.get_text(strip=True) == span.get_text(strip=True):
            text = " ".join(emphasis.get_text().split())
            if "HpsBold" in emphasis.get("class", []) and _CHAMBER_NOTICE.fullmatch(text):
                return True
            if "HpsTerm" in emphasis.get("class", []) and text == "Members applauded.":
                return True
    return "HpsContinued" in classes and (
        _progressive_notice(span) or bool(_DECISION.fullmatch(" ".join(span.get_text().split())))
    )


def scrape_sitting_day(online_href: str, chamber: str, sitting_date: str) -> list[dict]:
    """Stage every advertised HTML entry before writing any of the day's rows."""
    first = DETAIL_LINK.search(online_href)
    if not first:
        raise IncompleteSitting(f"Unrecognised Victorian Hansard link: {online_href}")
    first_id = first.group(1).upper()
    soup = _detail_page(BASE_URL + online_href)

    # A separate daily PDF also has a HANSARD id. Only HTML detail links are
    # fetchable as entries. A 404 on one of those is a real missing page.
    entries = defaultdict(set)
    for anchor in soup.select("a[href]"):
        match = DETAIL_LINK.search(anchor["href"])
        if match:
            fragments = entries[match.group(1).upper()]
            # Division markers share the memberAnchor class but are not turns.
            if "memberAnchor" in anchor.get("class", []) and re.fullmatch(r"\d+(?:X\d+)?", match.group(2) or ""):
                fragments.add(match.group(2))
    if not entries:
        raise IncompleteSitting(f"No Hansard entry links for {chamber} {sitting_date}")
    entries.setdefault(first_id, set())

    speeches = []
    progressive = False
    for entry_id in sorted(entries, key=lambda key: int(key.rsplit("-", 1)[1])):
        entry_url = f"{BASE_URL}/parliamentary-activity/hansard/hansard-details/{entry_id}"
        if entry_id == first_id:
            page = soup
        else:
            time.sleep(REQUEST_DELAY)
            page = _detail_page(entry_url)
        # A valid entry may be procedural. Check the linked speaker anchors
        # before the text cleaner removes interjections and short passages.
        # The index numbers repeat appearances across the whole sitting (100X8),
        # whereas each detail page restarts at 100. Compare counts by base ID.
        expected = Counter(re.sub(r"X\d+$", "", ref) for ref in entries[entry_id])
        wrappers = Counter(re.sub(r"X\d+$", "", el["id"])
                           for el in page.select('.HpsHansard [data-js-hook="speech-wrapper"][id]'))
        if expected - wrappers:
            raise IncompleteSitting(f"Missing linked speech wrappers in {entry_id}")
        progressive |= any(_progressive_notice(span) for span in page.select(
            ".HpsHansard .HpsPps, .HpsHansard .HpsContinued"))
        speeches.extend(_extract_speeches_from_page(page, chamber, sitting_date, entry_url=entry_url))
    if progressive:
        # A notice can occur in an otherwise empty final entry.
        for row in speeches:
            row["progressive"] = True
    return speeches


@dataclass
class _Turn:
    member_id: str
    speaker_name: str
    electorate: str
    topic: str
    wrappers: list[Tag]


def _extract_speeches_from_page(
    soup: BeautifulSoup, chamber: str, sitting_date: str, *, entry_url: str | None = None,
) -> list[dict]:
    """Extract speech records from a single Hansard detail page."""
    hansard_div = soup.find("div", class_="HpsHansard")
    if not hansard_div:
        return []

    turns = []
    active = None
    current_topic = subject = repeat_topic = ""
    current_proceeding = ""

    # Track proceeding and topic headings as we traverse
    for el in hansard_div.children:
        if not hasattr(el, "name") or not el.name:
            continue

        # A heading, division or other block ends the preceding turn.
        is_wrapper = el.name == "div" and el.get("data-js-hook") == "speech-wrapper"
        if not is_wrapper:
            active = None

        # Check for heading spans in <p> tags
        if el.name == "p":
            proc_span = el.find("span", class_="HpsProceedingHeading")
            if proc_span:
                current_proceeding = proc_span.text.strip()
                continue

            subj_span = el.find("span", class_="HpsSubjectHeading")
            if subj_span:
                current_topic = subject = repeat_topic = subj_span.text.strip()
                continue

            subproc_span = el.find("span", class_="HpsSubproceedingHeading")
            if subproc_span:
                # Sub-proceeding (e.g. "Second reading") -- append to topic
                sub = subproc_span.text.strip()
                # Keep the existing topic key on primary rows for retry matching.
                # A newly recovered turn belongs to the current stage alone.
                if sub and subject:
                    repeat_topic = f"{subject} - {sub}" if sub not in subject else subject
                if sub and current_topic and sub not in current_topic:
                    current_topic = f"{current_topic} - {sub}"
                continue

        if is_wrapper:
            # X counts appearances, not continuations. A member can speak again
            # in question time or in committee, sometimes without a timestamp.
            ref = el.get("id", "")
            repeat = re.fullmatch(r"(\d+)X\d+", ref)
            base = repeat.group(1) if repeat else ref
            link = el.select_one("a[data-speaker-name], .HpsBy a")
            if repeat and link and link.get("href", "").rstrip("/") != f"/members/{base}":
                raise IncompleteSitting(f"Conflicting Victorian Hansard member link in {ref}")

            # Only adjacent fragments can extend the same turn. The shorter
            # byline after an interruption must stand on its own, never become
            # part of the intervening speaker's words.
            if repeat and active and base == active.member_id:
                bare = not link and not el.select_one(".HpsBy")
                same_byline = (link and not link.has_attr("data-speaker-name")
                               and link.get_text(strip=True).rstrip(":") == active.speaker_name)
                if bare or same_byline:
                    active.wrappers.append(el)
                    continue

            active = None
            if ref and link:
                name = link.get("data-speaker-name") or link.get_text(strip=True).rstrip(":")
                if name:
                    _, electorate = _parse_speaker_attribution(link.get_text(strip=True))
                    topic = repeat_topic if repeat else current_topic
                    active = _Turn(base, name, electorate, topic or current_proceeding, [el])
                    turns.append(active)

    # The sitting index can point to 100X8 where the detail page has 100.
    # Cite only a unique anchor on the page actually parsed.
    ids = Counter(el["id"] for el in soup.find_all(id=True))
    start = soup.select_one("#page-start[data-is-proof]")
    proof = start["data-is-proof"] if start and ids["page-start"] == 1 else None
    speeches = []
    for turn in turns:
        speech = _extract_single_speech(turn, chamber, sitting_date)
        if speech:
            if proof in ("true", "false"):
                speech["vic_proof"] = proof == "true"
            if entry_url:
                ref = turn.wrappers[0]["id"]
                fragment = f"#{ref}" if ids[ref] == 1 and re.fullmatch(r"[0-9]+(?:X[0-9]+)?", ref) else ""
                speech["source_url"] = entry_url + fragment
            speeches.append(speech)
    return speeches


_NoticeMode = Literal["clean", "legacy", "all"]


def _turn_text(turn: _Turn, *, notices: _NoticeMode = "clean") -> str | None:
    text_parts = [part for wrapper in turn.wrappers
                  for part in _collect_speech_text(wrapper, notices=notices)]
    full_text = " ".join(text_parts)

    # Clean the speaker name prefix from text
    # The text often starts with "Speaker NAME (Electorate) (HH:MM): ..."
    full_text = re.sub(
        r"^" + re.escape(turn.speaker_name) + r"\s*(?:\([^)]*\)\s*)*:?\s*",
        "",
        full_text,
    )

    return clean_text(full_text)


def _extract_single_speech(turn: _Turn, chamber: str, sitting_date: str) -> dict | None:
    """Apply the length filter only to the member's own contribution."""
    cleaned = _turn_text(turn)
    if not cleaned:
        return None

    # Normalize speaker name: "Matthew GUY" -> "Matthew Guy"
    normalized_name = _normalize_name(turn.speaker_name)

    word_count = len(cleaned.split())

    # Exact retry key only. Never insert old procedural material as speech.
    previous = legacy = None
    if any(w.select_one(".HpsPps, .HpsContinued, .NormalBold, .HpsBold, .HpsTerm") for w in turn.wrappers):
        previous = _turn_text(turn, notices="all")
        if previous != cleaned:
            # Some proofs put styled applause immediately before a suspension.
            # The intervening importer dropped only the latter.
            legacy = _turn_text(turn, notices="legacy")

    return {
        **({"_previous_text": previous} if previous and previous != cleaned else {}),
        **({"_legacy_text": legacy} if legacy and legacy not in (cleaned, previous) else {}),
        "speaker_name": normalized_name,
        "electorate": turn.electorate,
        "chamber": chamber,
        "date": sitting_date,
        "topic": turn.topic,
        "text": cleaned,
        "word_count": word_count,
    }


def _collect_speech_text(wrapper, *, notices: _NoticeMode = "clean") -> list[str]:
    """Collect readable text from all <p> elements in a speech wrapper."""
    parts = []
    for p in wrapper.find_all("p"):
        # Only the newest parser recognises notices inside normal paragraphs.
        normals = p.find_all("span", class_="HpsNormal")
        if notices == "clean" and _procedural_paragraph(p):
            continue
        if notices == "legacy" and not normals and _procedural_paragraph(p, nested=False):
            continue
        if normals:
            for span in normals:
                # Remove the speaker image/menu elements
                for img in span.find_all("span", attrs={"data-js-hook": "speaker-info"}):
                    img.decompose()
                text = span.get_text(separator=" ").strip()
                if text:
                    parts.append(text)
        else:
            # Fallback: get direct text from <p>
            text = p.get_text(separator=" ").strip()
            if text and not text.startswith("Members interjecting"):
                parts.append(text)
    return parts


def _normalize_name(name: str) -> str:
    """
    Normalize Victorian Hansard speaker names.
    E.g. 'Matthew GUY' -> 'Matthew Guy', 'The SPEAKER' -> 'The Speaker'
    """
    words = name.split()
    result = []
    for w in words:
        if w.isupper() and len(w) > 1:
            result.append(w.capitalize())
        else:
            result.append(w)
    return " ".join(result)


# --------------------------------------------------------------------------- #
# Main ingestion loop
# --------------------------------------------------------------------------- #

def _store_sitting(db: sqlite3.Connection, day: dict, chamber: str, speeches: list[dict]) -> int:
    """Commit rows and progress together. Preserve existing citation IDs on retry."""
    if not speeches:
        raise IncompleteSitting(f"No speeches parsed for {chamber} {day['date']}")
    with db:
        db.execute("BEGIN IMMEDIATE")
        if is_day_ingested(db, day["date"], chamber):
            return 0
        # Older databases (and the base schema) predate per-turn citations.
        columns = {row[1] for row in db.execute("PRAGMA table_info(speeches)")}
        if "source_url" not in columns:
            db.execute("ALTER TABLE speeches ADD COLUMN source_url TEXT")
        if "vic_proof" not in columns:
            db.execute("ALTER TABLE speeches ADD COLUMN vic_proof INTEGER")
        # The old batch loader could commit rows before writing progress.
        # Match occurrences, not just distinct texts. An edited proof needs
        # review rather than a second copy under a new citation ID.
        stored = Counter(tuple(row) for row in db.execute(
            """SELECT speaker_name, topic, text FROM speeches
               WHERE source='vic_hansard' AND date=? AND chamber=?""", (day["date"], chamber)))
        added = 0
        for speech in speeches:
            key = speech["speaker_name"], speech["topic"], speech["text"]
            for alias in ("_previous_text", "_legacy_text"):
                if not stored[key] and speech.get(alias):
                    key = speech["speaker_name"], speech["topic"], speech[alias]
            if stored[key]:
                stored[key] -= 1
                continue
            db.execute(
                """INSERT INTO speeches (speaker_name, party, electorate, chamber, date, topic,
                                         text, word_count, source, state, source_url, vic_proof)
                   VALUES (?, '', ?, ?, ?, ?, ?, ?, 'vic_hansard', 'vic', ?, ?)""",
                (speech["speaker_name"], speech["electorate"], chamber, day["date"],
                 speech["topic"], speech["text"], speech["word_count"],
                 speech.get("source_url"), speech.get("vic_proof")),
            )
            added += 1
        if any(stored.values()):
            raise IncompleteSitting(f"Existing rows differ from {chamber} {day['date']}, review required")
        # Keep the available records and revisit progressive editions within
        # the usual source window. A proof without this notice can complete.
        if not any(row.get("progressive") for row in speeches):
            mark_day_ingested(db, day["date"], chamber, day["id"], len(speeches))
    return added


def ingest_house(
    db: sqlite3.Connection,
    house_id: str,
    since: str | None = None,
    max_days: int | None = None,
    test_mode: bool = False,
) -> int:
    """Ingest all sitting days for one house. Returns speech count."""
    chamber = CHAMBER_MAP[house_id]
    label = HOUSE_LABEL[house_id]
    db.execute("PRAGMA busy_timeout = 300000")  # 5 min wait for locks
    print(f"\n{'='*60}")
    print(f"Fetching sitting day index for {label}...")

    days = fetch_sitting_days(house_id, since=since)
    print(f"  Found {len(days)} sitting days")

    if test_mode:
        days = days[:1]
        print("  TEST MODE: processing only the most recent day")
    elif max_days:
        days = days[:max_days]
        print(f"  Limited to {max_days} days")

    total_speeches = 0
    failures = []
    skipped = 0

    for i, day in enumerate(days):
        sitting_date = day["date"]

        # Resume: skip already ingested days
        if is_day_ingested(db, sitting_date, chamber):
            skipped += 1
            continue

        print(f"  [{i+1}/{len(days)}] {sitting_date} ({day['status']})...", end="", flush=True)

        try:
            speeches = scrape_sitting_day(day["online_href"], chamber, sitting_date)
            day_count = _store_sitting(db, day, chamber, speeches)
        except (requests.RequestException, IncompleteSitting) as exc:
            failures.append(sitting_date)
            print(f" incomplete: {exc}")
            continue
        total_speeches += day_count
        print(f" {day_count} speeches")

    if skipped:
        print(f"  Skipped {skipped} already-ingested days")

    if failures:
        raise IncompleteSitting(f"{chamber} sitting days incomplete: {', '.join(failures)}")
    return total_speeches


def main():
    parser = argparse.ArgumentParser(
        description="Ingest Victorian Parliament Hansard into the OPAX database.",
    )
    parser.add_argument(
        "--since", type=str, default=None,
        help="Only ingest sitting days after this date (YYYY-MM-DD)",
    )
    parser.add_argument(
        "--house", type=str, default=None, choices=["la", "lc"],
        help="Only ingest one house: 'la' (Assembly) or 'lc' (Council)",
    )
    parser.add_argument(
        "--test", action="store_true",
        help="Test mode: process only the most recent sitting day per house",
    )
    parser.add_argument(
        "--max-days", type=int, default=None,
        help="Maximum number of sitting days to process per house",
    )
    parser.add_argument(
        "--reset", action="store_true",
        help="Clear progress tracking and re-ingest all days",
    )
    parser.add_argument(
        "--db", type=str, default=None,
        help="Path to SQLite database (default: shared parli.db)",
    )
    args = parser.parse_args()

    db = get_db(args.db)
    init_db(db)
    configure_db(db)
    ensure_state_column(db)
    ensure_progress_table(db)

    if args.reset:
        db.execute("DELETE FROM vic_hansard_progress")
        db.commit()
        print("Progress tracking cleared.")

    houses = []
    if args.house == "la":
        houses = [HOUSE_LA]
    elif args.house == "lc":
        houses = [HOUSE_LC]
    else:
        houses = [HOUSE_LA, HOUSE_LC]

    grand_total = 0
    failures = []
    for house_id in houses:
        try:
            grand_total += ingest_house(
                db, house_id, since=args.since, max_days=args.max_days, test_mode=args.test,
            )
        except IncompleteSitting as exc:
            failures.append(str(exc))
    if failures:
        raise SystemExit("\n".join(failures))

    # Summary
    print(f"\n{'='*60}")
    print(f"Ingestion complete. {grand_total} new speeches added.")

    vic_total = db.execute(
        "SELECT COUNT(*) FROM speeches WHERE source = 'vic_hansard'"
    ).fetchone()[0]
    print(f"Total VIC Hansard speeches in DB: {vic_total}")

    # (per-chamber counts used to follow: SELECT COUNT(*) FROM speeches WHERE chamber = ? is a full
    #  scan of the whole table, minutes on a network disk, for two informational lines)

    progress = db.execute(
        "SELECT COUNT(*) FROM vic_hansard_progress"
    ).fetchone()[0]
    print(f"Sitting days tracked: {progress}")


if __name__ == "__main__":
    main()
