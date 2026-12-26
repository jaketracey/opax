#!/usr/bin/env python3
"""Bring portal/public/corpus.json in line with the live knowledge box.

    python3 scripts/update_corpus_manifest.py --dry-run          # show the diff, write nothing
    python3 scripts/update_corpus_manifest.py                    # write portal/public/corpus.json

This is the step that used to be done by hand after every refresh. Everything
it writes comes from one of three places, never from a guess:

  the live box    KbClient.counters()['resources'], and one POST /catalog per
                  label for the per-kind and per-source totals
  daily.log       the last refresh's per-step row deltas (raw_source_updates)
                  and its newest-date table for Hansard and committee hearings
  the repo/DB     portal/public/bills/index.json (bill counts), and the newest
                  NSW release date from parli.db (read-only; kept if absent)

What changes, and when
  The box changed since the manifest was written (total or any kind differs):
  version, expected_resources, expected_resources_breakdown (the old total plus
  what each kind gained, so it always sums to the new total), collected_speeches,
  sources[].docs, refresh.resource_counts, refresh.raw_source_updates and
  refresh.checked_at.
  Source access, retained dates and the Hansard coverage note can also change
  without a change in resource counts, as can bill and release dates.
  A night on which nothing moved writes nothing, so it makes no commit and no deploy.
  --always-stamp writes refresh.checked_at regardless;
  --stamp-after-hours N writes it when the existing stamp is older than N hours (the nightly
  uses 12, so every night leaves a fresh stamp that the freshness watchdog can see, while a
  second run on the same night changes nothing).

Accepted complete evidence/stats.json updates the matching enrichment coverage.
Source names and coverage are kept in plain wording (plain_coverage), with no box change.
Structured source totals follow the read-only DB and accepted supplier export.
Never touched: models, inclusion, known_defects, grants_research,
enrichment_queued and the other hand-kept fields.

Exit status: 0 done (see --result-json for what changed), 2 refused because the
box's answer looks wrong (fewer resources than the manifest by more than 1%, a
kind that would not answer); nothing is written in that case.
"""
from __future__ import annotations

import argparse
import copy
import difflib
import json
import os
import re
import sqlite3
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]

KINDS = [
    "speech", "press_release", "bill", "bill_text", "division", "grant_award",
    "grant_invitation", "parliamentary_profile", "election_baseline", "research_report",
]
# labelset "source" values the manifest reports on.
SOURCES = [
    "zenodo", "nsw_hansard", "committee_senate", "committee_house", "committee_joint",
    "vic_hansard", "sa_hansard", "openaustralia",
    "qld_hansard", "act_hansard", "pmtranscripts", "nsw", "qld", "vic", "treasury",
]
# sources[].name -> which live total it is. Only rows whose docs equal a whole
# kind or source total are here; rows that report a slice (GrantConnect awards
# from one window, MLCI award records, AEC donations, grant research notes) are
# hand-kept and left alone.
SOURCE_ROWS = {
    "Federal Hansard: House of Representatives (zenodo)": ("source", "zenodo"),
    "NSW Parliament": ("source", "nsw_hansard"),
    "Senate committee hearings": ("source", "committee_senate"),
    "House committee hearings": ("source", "committee_house"),
    "Joint committee hearings": ("source", "committee_joint"),
    "Victorian Parliament": ("source", "vic_hansard"),
    "SA Parliament": ("source", "sa_hansard"),
    "Federal Hansard: Senate + recent House (openaustralia)": ("source", "openaustralia"),
    "QLD Parliament": ("source", "qld_hansard"),
    "ACT Legislative Assembly": ("source", "act_hansard"),
    "Recorded divisions (TheyVoteForYou + state Hansard)": ("kind", "division"),
    "Prime Minister transcripts and releases (PM&C)": ("source", "pmtranscripts"),
    "NSW Government ministerial releases": ("source", "nsw"),
    "MLCI departmental invitation records": ("kind", "grant_invitation"),
    "AEC notional seat baselines": ("kind", "election_baseline"),
    "Recorded parliamentary representation": ("kind", "parliamentary_profile"),
    "Queensland Government ministerial statements": ("source", "qld"),
    "Victorian Premier releases": ("source", "vic"),
    "Australian Treasury ministerial releases": ("source", "treasury"),
    "Federal bill records": ("kind", "bill"),
    "Original federal bill text versions": ("kind", "bill_text"),
}
COMMITTEE_SOURCE_NAMES = {"committee_senate": "Senate", "committee_house": "House", "committee_joint": "Joint"}
# daily_refresh.sh step -> raw_source_updates key, in the order the manifest lists them.
RAW_STEPS = [
    ("fed_load", "federal_speeches"),
    ("nsw", "nsw_speeches"),
    ("vic", "vic_speeches"),
    ("qld", "qld_speeches"),
    ("act", "act_speeches"),
    ("releases_nsw", "nsw_releases"),
    ("austender", "austender_contracts"),
    ("tvfy_refresh", "new_federal_divisions"),
]
# Sources that join the manifest the first time the box holds any of them, instead of being
# hand-added: name -> (source label, first year). Move the first year back when a backfill
# reaches further (docs/DATA-ACT-HANSARD.md).
NEW_SOURCE_ROWS = {
    "ACT Legislative Assembly": ("act_hansard", "2024"),
    # House and Joint committee hearings are ingested from the start of the 48th Parliament (1 July 2025)
    "House committee hearings": ("committee_house", "2025"),
    "Joint committee hearings": ("committee_joint", "2025"),
}
INSERT_AFTER = "QLD Parliament"
DRAFT_STATUS = "exposure_draft"
# Match both the previous "is current to" line and the retained-date wording.
FED_LINE = "Federal Hansard "


class Refused(Exception):
    """The live numbers look wrong; write nothing."""


# --- the live box --------------------------------------------------------------


# These release series show day-level ranges. The daily log lists speeches
# only, and source database dates may include records that failed validation.
DATED_RELEASES = {"qld": "press-qld-", "vic": "press-vic-", "treasury": "press-tre-"}


def release_totals(kb, source: str, today: date) -> tuple[int, str | None]:
    """Use the existing count request to check the dates of newly indexed releases.

    Catalogue order is indexing time. A historical backfill must never move the
    published end date backwards, nor can we assume the first item is newest.
    """
    page = kb.catalog_post({
        "filter_expression": {"resource": {"prop": "label", "labelset": "source", "label": source}},
        "page_size": 50, "sort": {"field": "created", "order": "desc"}, "show": ["basic", "extra"],
    })
    dates = []
    for resource in (page.get("resources") or {}).values():
        if not (resource.get("slug") or "").startswith(DATED_RELEASES[source]):
            continue
        raw = ((resource.get("extra") or {}).get("metadata") or {}).get("date")
        try:
            day = date.fromisoformat(raw)
        except (ValueError, TypeError):
            continue
        if day <= today:
            dates.append(day.isoformat())
    return int(page["fulltext"]["total"]), max(dates, default=None)


def read_kb(settle: float = 0) -> dict:
    """{'resources': n, 'kinds': {kind: n}, 'sources': {source: n}} from the live box.

    With settle > 0, the resource counter is read until two reads `settle` seconds apart
    agree (at most six reads), so a push that has just finished is counted in full."""
    sys.path.insert(0, str(REPO))
    from parli.arag import AragConfig, KbClient, load_dotenv

    load_dotenv(str(REPO / ".env"))
    kb = KbClient(AragConfig.from_env())
    total = int(kb.counters()["resources"])
    for _ in range(5 if settle else 0):
        time.sleep(settle)
        again = int(kb.counters()["resources"])
        if again == total:
            break
        total = again
    releases = {s: release_totals(kb, s, date.today()) for s in DATED_RELEASES}
    return {
        "resources": total,
        "kinds": {k: kb.label_total("kind", k) for k in KINDS},
        "sources": {s: releases[s][0] if s in releases else kb.label_total("source", s) for s in SOURCES},
        "release_dates": {s: newest for s, (_, newest) in releases.items() if newest},
    }


# --- daily.log -----------------------------------------------------------------

STEP_RE = re.compile(
    r"^(?P<ts>\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) \[(?P<step>[\w+]+)\] (?P<status>OK|FAIL\(.*?\)) in (?P<dur>\d+)s; "
    r"(?:rows (?P<before>\d+) -> (?P<after>\d+) \((?P<delta>[+-]\d+)\)|\(no row count\))"
)
NEWEST_RE = re.compile(r"^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\s+(?P<src>\w+)\s+newest (?P<date>\d{4}-\d\d-\d\d)\s+rows")


def parse_daily_log(text: str) -> dict:
    """The last refresh block of daily.log: per-step deltas and the newest-date table."""
    lines = text.splitlines()
    starts = [i for i, ln in enumerate(lines) if "===== daily refresh start" in ln]
    if not starts:
        return {"complete": False, "steps": {}, "newest": {}}
    block = lines[starts[-1]:]
    complete = any("===== daily refresh end" in ln for ln in block)
    steps: dict[str, dict] = {}
    newest: dict[str, str] = {}
    for ln in block:
        m = STEP_RE.match(ln)
        if m:
            steps[m["step"]] = {
                "ok": m["status"] == "OK",
                "delta": int(m["delta"]) if m["delta"] is not None else None,
                "after": int(m["after"]) if m["after"] is not None else None,
            }
            continue
        m = NEWEST_RE.match(ln)
        if m:
            newest[m["src"]] = m["date"]
    m = re.search(r"\(since=(\d{4}-\d\d-\d\d)", block[0])
    return {"complete": complete, "steps": steps, "newest": newest, "since": m[1] if m else None,
            "started": block[0][:19]}


# --- repo / database -------------------------------------------------------------


def bill_facts(index: dict) -> dict:
    """Counts the manifest reports, from the projection the site serves."""
    bills = [b for b in index.get("bills", []) if b.get("status") != DRAFT_STATUS]
    parliaments = [b["parliament"] for b in bills if b.get("parliament")]
    current = max(parliaments) if parliaments else None
    introduced = [b["introduced"] for b in bills if b.get("introduced")]
    return {
        "bills_registry": len(bills),
        "current_parliament_bills": sum(1 for b in bills if b.get("parliament") == current),
        "latest_bill_introduced": max(introduced) if introduced else None,
    }


def latest_nsw_release(db_path: str | None) -> str | None:
    if not db_path or not os.path.exists(db_path):
        return None
    try:
        db = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, timeout=30)
        try:
            row = db.execute("SELECT MAX(date) FROM ext_press_releases WHERE source='nsw'").fetchone()
        finally:
            db.close()
    except sqlite3.Error:
        return None
    value = row[0] if row else None
    return value if value and re.fullmatch(r"\d{4}-\d\d-\d\d", value) else None


def structured_source_facts(db_path: str | None, suppliers_path: Path) -> dict:
    """Collected rows and published profile rows remain distinct measures."""
    result = {}
    queries = {
        "grantconnect_awards": "SELECT count(*) FROM ext_grants WHERE source='grantconnect'",
        "austender_latest_contracts": "SELECT count(*) FROM ext_contracts_current",
        "lobbyist_firms": "SELECT count(*) FROM ext_lobbyists",
        "lobbyist_client_links": "SELECT count(*) FROM ext_lobbyist_clients",
        "lobbyist_people": "SELECT count(*) FROM ext_lobbyist_people",
        "lobbyist_contact_disclosures": "SELECT count(*) FROM ext_lobbyist_contacts",
    }
    if db_path and Path(db_path).is_file():
        try:
            db = sqlite3.connect(Path(db_path).resolve().as_uri() + '?mode=ro', uri=True, timeout=30)
            try:
                db.execute('PRAGMA query_only=ON')
                db.execute('BEGIN')
                for key, sql in queries.items():
                    try:
                        count = db.execute(sql).fetchone()[0]
                        if type(count) is int and count > 0:
                            result[key] = count
                    except sqlite3.Error:
                        pass
            finally:
                db.close()
        except sqlite3.Error:
            pass
    try:
        count = json.loads(suppliers_path.read_text())['meta']['contract_count']
        if type(count) is int and count > 0:
            result['published_supplier_contracts'] = count
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return result


# --- the update ----------------------------------------------------------------


def _label(kind: str) -> str:
    return f"new_{kind}_resources"


def federal_line(newest: dict, source_access: dict) -> str | None:
    """Describe the latest records held. Zero new rows say nothing about sittings."""
    needed = ("openaustralia", "nsw_hansard", "vic_hansard", "qld_hansard")
    if not all(newest.get(key) for key in needed):
        return None
    committees = [f"{name} ({newest[key]})" for key, name in COMMITTEE_SOURCE_NAMES.items() if newest.get(key)]
    states = [f"NSW ({newest['nsw_hansard']})", f"Victoria ({newest['vic_hansard']})",
              f"Queensland ({newest['qld_hansard']})"]
    if newest.get("act_hansard"):
        states.append(f"ACT ({newest['act_hansard']})")
    line = (f"{FED_LINE}records in OPAX extend to {newest['openaustralia']}. "
            f"The latest state and territory Hansard records include {', '.join(states)}.")
    if committees:
        line += f" The latest federal committee hearing records include {', '.join(committees)}."
    if source_access.get("committees", {}).get("status") == "paused":
        line += " Automated access to ParlInfo committee transcripts is paused."
    return line


# Visitors read sources[].name and .coverage on /stats and /llms.txt, so they describe the record,
# not the pipeline (no "refresh" or "import"). Hand-kept rows written the old way are rewritten here.
PLAIN_SOURCE_NAMES = {
    "GrantConnect award notices (recent refresh)": "GrantConnect award notices (recent window)",
}
PLAIN_COVERAGE = [
    (re.compile(r"^(\d{1,2}(?:–\d{1,2})? \w{3} \d{4}) refresh$"), r"\1"),
    (re.compile(r"historical import verified"), "checked against the originals"),
    (re.compile(r"^Complete source versions; checked against the originals$"),
     "Complete source versions, checked against the originals"),
]


def plain_coverage(coverage: str) -> str:
    """'7–21 Sep 2026 refresh' -> '7–21 Sep 2026'. Plain text passes through unchanged."""
    for pattern, plain in PLAIN_COVERAGE:
        coverage = pattern.sub(plain, coverage)
    return coverage


def extend_coverage(coverage: str, newest: str) -> str:
    """'2015–2026' + newest 2027-01-05 -> '2015–2027'. Never shortens."""
    start, sep, end = coverage.partition(" – ")
    if sep:
        try:
            day = date.fromisoformat(newest)
            previous = datetime.strptime(end, "%d %b %Y").date()
        except ValueError:
            return coverage
        return f"{start}{sep}{day.day} {day:%b %Y}" if day > previous else coverage
    m = re.fullmatch(r"(\d{4})–(\d{4})", coverage)
    if not m or int(newest[:4]) <= int(m[2]):
        return coverage
    return f"{m[1]}–{newest[:4]}"


def stamp_is_stale(checked_at: str | None, now: datetime, hours: float) -> bool:
    """True if the manifest's refresh.checked_at is missing, unreadable or older than `hours`."""
    try:
        then = datetime.fromisoformat(str(checked_at))
    except ValueError:
        return True
    if then.tzinfo is None:
        then = then.replace(tzinfo=timezone.utc)
    return now - then >= timedelta(hours=hours)


def compute(prev: dict, kb: dict, log: dict, bills: dict, nsw_release: str | None,
            run_date: date, now: datetime, *, always_stamp: bool = False,
            allow_shrink: bool = False, stamp_after_hours: float | None = None,
            interests_status: dict | None = None, source_access: dict | None = None,
            evidence_stats: dict | None = None, structured_stats: dict | None = None,
            federal_coverage: dict | None = None) -> tuple[dict, dict]:
    """Return (new manifest, result). Pure: no I/O."""
    new = copy.deepcopy(prev)
    refresh = new.setdefault("refresh", {})
    prev_counts = dict(prev.get("refresh", {}).get("resource_counts", {}))
    prev_total = int(prev["expected_resources"])
    live_total = int(kb["resources"])

    missing = [k for k in KINDS if kb["kinds"].get(k) is None]
    if missing:
        raise Refused(f"the box gave no total for kinds {missing}")
    if not allow_shrink and live_total < prev_total * 0.99:
        raise Refused(f"the box reports {live_total:,} resources, {prev_total - live_total:,} fewer than "
                      f"the manifest's {prev_total:,}; refusing (--allow-shrink to override)")

    kinds = {k: int(kb["kinds"][k]) for k in KINDS}
    deltas = {k: kinds[k] - int(prev_counts.get(k, 0)) for k in KINDS}
    kb_changed = live_total != prev_total or any(deltas.values())
    changed_fields: list[str] = []

    def put(container: dict, key: str, value, label: str) -> None:
        if container.get(key) != value:
            container[key] = value
            changed_fields.append(label)

    if kb_changed:
        breakdown = {"live_index_before_refresh": prev_total}
        for k in sorted(KINDS, key=_label):
            if deltas[k] > 0:
                breakdown[_label(k)] = deltas[k]
            elif deltas[k] < 0:
                breakdown[f"removed_{k}_resources"] = deltas[k]
        other = (live_total - prev_total) - sum(deltas.values())
        if other:
            breakdown["other_resource_change"] = other
        put(new, "version", run_date.isoformat(), "version")
        put(new, "expected_resources", live_total, "expected_resources")
        put(new, "expected_resources_breakdown", breakdown, "expected_resources_breakdown")
        put(new, "collected_speeches", kinds["speech"], "collected_speeches")
        put(refresh, "resource_counts", dict(sorted(kinds.items())), "resource_counts")

        for row in new.get("sources", []):
            spec = SOURCE_ROWS.get(row.get("name"))
            if not spec:
                continue
            table = kb["kinds"] if spec[0] == "kind" else kb["sources"]
            docs = table.get(spec[1])
            if docs is not None:
                put(row, "docs", int(docs), f"sources[{row['name']}].docs")
            if spec[0] == "source" and spec[1] in log.get("newest", {}):
                put(row, "coverage", extend_coverage(row.get("coverage", ""), log["newest"][spec[1]]),
                    f"sources[{row['name']}].coverage")

        sources = new.setdefault("sources", [])
        for name, (label, first_year) in NEW_SOURCE_ROWS.items():
            docs = kb["sources"].get(label)
            if docs and not any(r.get("name") == name for r in sources):
                last_year = int(log.get("newest", {}).get(label, str(run_date))[:4])
                idx = next((i for i, r in enumerate(sources) if r.get("name") == INSERT_AFTER), len(sources) - 1)
                sources.insert(idx + 1, {"name": name, "docs": int(docs),
                                         "coverage": first_year if last_year <= int(first_year) else f"{first_year}–{last_year}"})
                changed_fields.append(f"sources[{name}]")

        if log.get("complete"):
            raw = {key: log["steps"][step]["delta"] for step, key in RAW_STEPS
                   if step in log["steps"] and log["steps"][step]["delta"] is not None}
            if raw:
                put(refresh, "raw_source_updates", raw, "raw_source_updates")

    # Persist the latest interests outcome on daily manifests, even if the KB did not
    # change. Absence/corruption must never clear the old preservation warning.
    if (isinstance(interests_status, dict) and isinstance(interests_status.get("limitations"), list)
            and all(isinstance(line, str) for line in interests_status["limitations"])
            and isinstance(interests_status.get("complete"), bool)):
        limits = [line for line in refresh.get("source_limitations", [])
                  if not line.startswith("Federal interests ")
                  and not line.startswith("source paused: honest agent refused")]
        limits.extend(line if line.startswith("Federal interests ") else "Federal interests " + line
                      for line in interests_status["limitations"])
        limits = list(dict.fromkeys(limits))
        put(refresh, "source_limitations", limits, "source_limitations")

    # Source checks and retained dates are separate from the index resource count.
    # A successful no-change night must not conceal an inaccessible source.
    if source_access is not None:
        put(refresh, "source_access", source_access, "source_access")
    if kb_changed or source_access is not None:
        if log.get("complete"):
            put(refresh, "latest_source_dates", dict(sorted(log.get("newest", {}).items())),
                "latest_source_dates")
        line = federal_line(refresh.get("latest_source_dates", {}), refresh.get("source_access", {}))
        if line:
            limits = list(refresh.get("source_limitations", []))
            idx = next((i for i, item in enumerate(limits) if item.startswith(FED_LINE)), None)
            if idx is None:
                limits.insert(min(1, len(limits)), line)
            else:
                limits[idx] = line
            put(refresh, "source_limitations", limits, "source_limitations")

    # Wording only: never counts as a box change, so it bumps no CACHE_EPOCH.
    for row in new.get("sources", []):
        name = row.get("name")
        if name in PLAIN_SOURCE_NAMES:
            put(row, "name", PLAIN_SOURCE_NAMES[name], f"sources[{name}].name")
        if isinstance(row.get("coverage"), str):
            coverage = plain_coverage(row["coverage"])
            spec = SOURCE_ROWS.get(row["name"])
            if spec and spec[0] == "source" and (latest := kb.get("release_dates", {}).get(spec[1])):
                coverage = extend_coverage(coverage, latest)
            put(row, "coverage", coverage, f"sources[{row['name']}].coverage")

    # These files have already passed the evidence exporter/audit/retention
    # gate. Incomplete or malformed stats never advance the advertised coverage.
    if valid_evidence_stats(evidence_stats):
        enrichment = dict(new.get("enrichment", {}))
        allowed = ("generated_at", "complete", "source_records", "processed_records", "relationships",
                   "programme_links_complete", "identity_review_complete", "additional_mentions_complete",
                   "additional_processed_records", "entities_with_connections", "rejected_candidate_record_matches",
                   "published_record_matches", "identity_candidates", "identity_decisions", "quarantined_identities",
                   "method", "coverage_note")
        enrichment.update({key: evidence_stats[key] for key in allowed if key in evidence_stats})
        put(new, "enrichment", enrichment, "enrichment")

    if structured_stats:
        facts = dict(refresh.get('structured_sources', {}))
        facts.update(structured_stats)
        put(refresh, 'structured_sources', facts, 'structured_sources')

    if federal_coverage is not None:
        put(refresh, 'federal_hansard_coverage', federal_coverage, 'federal_hansard_coverage')
    put(refresh, 'senate_backfill_enabled', os.environ.get('OPAX_SENATE_BACKFILL', '1') != '0',
        'senate_backfill_enabled')

    # Fields that can move without the box changing.
    for key in ("bills_registry", "current_parliament_bills", "latest_bill_introduced"):
        if bills.get(key) is not None:
            put(refresh, key, bills[key], key)
    if nsw_release:
        put(refresh, "latest_nsw_release", nsw_release, "latest_nsw_release")

    if (changed_fields or always_stamp
            or (stamp_after_hours is not None and stamp_is_stale(refresh.get("checked_at"), now, stamp_after_hours))):
        refresh["checked_at"] = now.replace(microsecond=0).isoformat()
        changed_fields.append("checked_at")

    result = {
        "kb_changed": kb_changed,
        "changed": bool(changed_fields),
        "changed_fields": changed_fields,
        "resources": live_total,
        "previous_resources": prev_total,
        "new_resources": live_total - prev_total,
        "kind_deltas": {k: v for k, v in deltas.items() if v},
        "version": new.get("version"),
    }
    return new, result


def dump(manifest: dict) -> str:
    return json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"


def valid_evidence_stats(stats: dict | None) -> bool:
    if not isinstance(stats, dict) or any(stats.get(key) is not True for key in
            ("complete", "programme_links_complete", "identity_review_complete", "additional_mentions_complete")):
        return False
    source = stats.get("source_records")
    if (not isinstance(source, dict) or set(source) != {"speeches", "ext_press_releases", "government_grants"}
            or any(type(value) is not int or value < 0 for value in source.values())
            or stats.get("processed_records") != source
            or stats.get("additional_processed_records") != {key: source[key] for key in ("speeches", "ext_press_releases")}):
        return False
    try:
        datetime.fromisoformat(stats["generated_at"].replace("Z", "+00:00"))
    except (KeyError, TypeError, ValueError, AttributeError):
        return False
    return True


def read_source_access(directory: Path) -> dict | None:
    """Read public fields only; an unreadable receipt never clears an old pause."""
    if not directory.is_dir():
        return None
    sources = {}
    try:
        for path in sorted(directory.glob("*.json")):
            receipt = json.loads(path.read_text())
            if not isinstance(receipt, dict) or not receipt:
                return None
            for name, state in receipt.items():
                if not isinstance(state, dict) or not re.fullmatch(r"[a-zA-Z0-9_-]+", name):
                    return None
                if state.get("status") != "paused":
                    return None
                sources[name] = {key: state[key] for key in ("status", "host", "checked_at", "reason")
                                 if isinstance(state.get(key), str)}
    except (OSError, ValueError):
        return None
    return dict(sorted(sources.items()))


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--corpus", default=str(REPO / "portal" / "public" / "corpus.json"))
    ap.add_argument("--bills-index", default=str(REPO / "portal" / "public" / "bills" / "index.json"))
    ap.add_argument("--daily-log", default=os.path.expanduser("~/.cache/autoresearch/pipeline/daily.log"))
    ap.add_argument("--interests-status", default=os.path.expanduser("~/.cache/autoresearch/pipeline/interests-status.json"),
                    help="last federal interests outcome (preservation/access-pause warnings)")
    ap.add_argument("--source-access-dir", default=os.path.expanduser("~/.cache/autoresearch/pipeline/source-access"),
                    help="per-source access receipts; named pauses are independent of index freshness")
    ap.add_argument('--federal-coverage', default=os.path.expanduser('~/.cache/autoresearch/pipeline/federal-hansard-coverage.json'))
    ap.add_argument("--evidence-stats", default=str(REPO / "portal/public/evidence/stats.json"),
                    help="accepted public evidence coverage; incomplete stats leave the prior manifest untouched")
    ap.add_argument("--suppliers-index", default=str(REPO / "portal/public/suppliers.json"),
                    help="accepted supplier profile export, for its published contract count")
    ap.add_argument("--db", default=os.environ.get("OPAX_DB") or os.path.expanduser("~/.cache/autoresearch/parli.db"),
                    help="parli.db, opened read-only, for the newest NSW release date")
    ap.add_argument("--date", help="version date, YYYY-MM-DD (default: today in Australia/Sydney)")
    ap.add_argument("--dry-run", action="store_true", help="print the diff, write nothing")
    ap.add_argument("--always-stamp", action="store_true", help="write refresh.checked_at even if nothing else moved")
    ap.add_argument("--stamp-after-hours", type=float, default=None, metavar="N",
                    help="also write refresh.checked_at when the existing stamp is older than N hours")
    ap.add_argument("--allow-shrink", action="store_true", help="accept a box with >1%% fewer resources than the manifest")
    ap.add_argument("--kb-snapshot", default=os.environ.get("OPAX_KB_SNAPSHOT"),
                    help="read the box's numbers from this JSON instead of the network (env OPAX_KB_SNAPSHOT)")
    ap.add_argument("--settle", type=float, default=0,
                    help="seconds to wait between counter reads until the total stops moving (after a push)")
    ap.add_argument("--save-kb-snapshot", help="write the box's numbers to this JSON (for tests and audits)")
    ap.add_argument("--result-json", help="write what happened to this JSON file")
    args = ap.parse_args(argv)

    corpus_path = Path(args.corpus)
    prev = json.loads(corpus_path.read_text(encoding="utf-8"))
    kb = json.loads(Path(args.kb_snapshot).read_text()) if args.kb_snapshot else read_kb(args.settle)
    if args.save_kb_snapshot:
        Path(args.save_kb_snapshot).write_text(json.dumps(kb, indent=1))
    log_path = Path(args.daily_log)
    log = parse_daily_log(log_path.read_text(errors="replace")) if log_path.exists() else \
        {"complete": False, "steps": {}, "newest": {}}
    if not log["complete"]:
        print(f"warning: no complete refresh block in {log_path}; raw_source_updates and the "
              f"newest-date line are left as they were", file=sys.stderr)
    index_path = Path(args.bills_index)
    bills = bill_facts(json.loads(index_path.read_text(encoding="utf-8"))) if index_path.exists() else {}
    if args.date:
        run_date = date.fromisoformat(args.date)
    else:
        try:
            from zoneinfo import ZoneInfo
            run_date = datetime.now(ZoneInfo("Australia/Sydney")).date()
        except Exception:  # noqa: BLE001 - no tzdata: fall back to UTC+10
            run_date = (datetime.now(timezone.utc) + timedelta(hours=10)).date()
    now = datetime.now(timezone.utc)
    try:
        interests_status = json.loads(Path(args.interests_status).read_text())
    except (OSError, ValueError):
        interests_status = None
    try:
        evidence_stats = json.loads(Path(args.evidence_stats).read_text())
    except (OSError, ValueError):
        evidence_stats = None

    try:
        new, result = compute(prev, kb, log, bills, latest_nsw_release(args.db), run_date, now,
                              always_stamp=args.always_stamp, allow_shrink=args.allow_shrink,
                              stamp_after_hours=args.stamp_after_hours, interests_status=interests_status,
                              source_access=read_source_access(Path(args.source_access_dir)), evidence_stats=evidence_stats,
                              structured_stats=structured_source_facts(args.db, Path(args.suppliers_index)),
                              federal_coverage=json.loads(Path(args.federal_coverage).read_text())
                              if Path(args.federal_coverage).exists() else None)
    except Refused as e:
        print(f"REFUSED: {e}", file=sys.stderr)
        if args.result_json:
            Path(args.result_json).write_text(json.dumps({"refused": str(e), "changed": False, "kb_changed": False}))
        return 2

    before, after = dump(prev), dump(new)
    if result["changed"]:
        sys.stdout.writelines(difflib.unified_diff(before.splitlines(True), after.splitlines(True),
                                                   "corpus.json (current)", "corpus.json (updated)", n=1))
    print(f"corpus manifest: {'CHANGED' if result['changed'] else 'unchanged'} "
          f"(box {'changed' if result['kb_changed'] else 'unchanged'}: {result['resources']:,} resources, "
          f"{result['new_resources']:+,} since the manifest); fields: {', '.join(result['changed_fields']) or '-'}",
          file=sys.stderr)
    if args.result_json:
        Path(args.result_json).write_text(json.dumps(result))
    if result["changed"] and not args.dry_run:
        tmp = corpus_path.with_name(corpus_path.name + ".tmp")
        tmp.write_text(after, encoding="utf-8")
        os.replace(tmp, corpus_path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
