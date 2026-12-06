#!/usr/bin/env python3
"""Export Worker-only recent votes from OPAX's unified parli.db snapshot.

Never changes the schema-1 mobile votes.json. Uses that published file only to
resolve identities; dates, questions and raw votes come from ext_divisions and
ext_votes. No network calls or reconstruction from bill for/against samples.
"""

import argparse
from contextlib import closing
import json
import os
import re
import sqlite3
from pathlib import Path

from export_votes import slugify
import vote_member_evidence
from corrections.apply import apply as apply_corrections, load as load_corrections

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = os.environ.get("OPAX_DB") or str(Path.home() / ".cache/autoresearch/parli.db")
LIMIT = 10


def title_corrections(entries=None):
    return {e['id']: e for e in (load_corrections('divisions') if entries is None else entries)
            if e['field'] == 'name'}


def correct_titles(data, entries=None):
    """Project the same reviewed division names as the division pages.

    Also works on a held recent-vote snapshot, without rebuilding its window
    from an older database. An unexpected title requires another review.
    """
    corrections = title_corrections(entries)
    changed = 0
    for person in data.get('people', {}).values():
        for row in person['recent']:
            entry = corrections.get(row['division_id'])
            if not entry or row['title'] == entry['to']:
                continue
            facts = {entry['id']: {'name': row['title']}}
            apply_corrections('divisions', facts, entries=[entry])
            row['title'] = facts[entry['id']]['name']
            changed += 1
    return changed


def same_reviewed_row(current, previous, corrections):
    """Only the exact reviewed name correction may change an existing row."""
    if current == previous:
        return True
    entry = corrections.get(previous.get('division_id'))
    return bool(entry and previous.get('title') == entry['from'] and current.get('title') == entry['to']
                and {k: v for k, v in current.items() if k != 'title'} ==
                    {k: v for k, v in previous.items() if k != 'title'})


def vote_order(row):
    return row["date"], re.sub(r"\d+", lambda m: m[0].zfill(20), row["division_id"])


def vic_hansard_asset(url):
    """Recognize the official PDF path after Victoria's rotating asset prefix."""
    match = re.fullmatch(
        r"https://www\.parliament\.vic\.gov\.au/[0-9a-f]{6}"
        r"(/globalassets/hansard-daily-pdfs/(hansard-\d+-\d+)/\2\.pdf)", url or "")
    return match[1] if match else None


def retain_source_urls(data, previous, corrections=None):
    """Keep published citations for otherwise identical Victorian vote rows.

    The Hansard site's asset prefix can move while the division facts stay the
    same. Do not assert that the new PDF is equivalent or replace the citation:
    retain the previously published URL and explicitly report the hold instead.
    Other URL changes and every non-URL difference still reach the loss guard.
    """
    retained = set()
    for key, person in previous.get("people", {}).items():
        current = data["people"].get(key)
        if not current or any(current.get(field) != person.get(field) for field in ("name", "jurisdiction")):
            continue
        rows = {row["division_id"]: row for row in current["recent"]}
        for old in person["recent"]:
            row = rows.get(old["division_id"])
            if not row or row.get("jur") != "vic" or row == old:
                continue
            old_asset = vic_hansard_asset(old.get("source_url"))
            if not old_asset or old_asset != vic_hansard_asset(row.get("source_url")):
                continue
            if not same_reviewed_row(
                    {k: v for k, v in row.items() if k != "source_url"},
                    {k: v for k, v in old.items() if k != "source_url"}, corrections or {}):
                continue
            row["source_url"] = old["source_url"]
            retained.add((key, row["division_id"]))
    data["_meta"].update({
        "retained_source_url_count": len(retained),
        "retained_source_division_count": len({did for _, did in retained}),
        "retained_source_url_reasons": {"vic-hansard-asset-path-changed": len(retained)} if retained else {},
    })


def projection(db, identities, corrections=None):
    division_columns = {r[1] for r in db.execute("PRAGMA table_info(ext_divisions)")}
    vote_columns = {r[1] for r in db.execute("PRAGMA table_info(ext_votes)")}
    if not {"id", "name", "question", "date", "source_url", "jurisdiction"} <= division_columns \
            or not {"person_id", "person_key", "person_name", "division_id", "vote", "jurisdiction"} <= vote_columns:
        raise ValueError("Unified recorded-vote tables unavailable; prior SEO export kept")
    people = {k: p for k, p in identities.items() if not k.startswith("_") and isinstance(p, dict) and p.get("name")}
    by_name = {}
    for key, person in people.items():
        by_name.setdefault((person["jurisdiction"], person["name"].casefold()), []).append(key)
    divisions = {r[0]: r for r in db.execute(
        "SELECT id, name, question, date, source_url, jurisdiction FROM ext_divisions")}
    recent, conflicts = {}, set()
    vote_rows = list(db.execute(
            "SELECT jurisdiction, person_id, person_key, person_name, division_id, vote FROM ext_votes "
            "WHERE vote IN ('aye','no','paired','abstain','abstention')"))
    vote_rows.extend((r["jurisdiction"], m.get("person_id"), m["name"].casefold(), m["name"], r["key"], m["vote"])
                     for r, m in vote_member_evidence.database_recoveries(db))
    for jur, pid, pkey, name, did, vote in vote_rows:
        division = divisions.get(did)
        if not division or not re.fullmatch(r"[a-zA-Z0-9_-]{1,180}", did or "") \
                or jur != division[5] or not re.fullmatch(r"\d{4}-\d\d-\d\d", (division[3] or "")[:10]) \
                or not re.match(r"https?://", division[4] or ""):
            continue
        # Unified federal votes scope the legacy TVFY person ID as tvfy_<id>;
        # mobile schema 1 retains the original numeric-string key.
        key = str(pid).removeprefix("tvfy_") if jur == "federal" and pid is not None else f"{jur}:{slugify(pkey)}"
        person = people.get(key)
        if not person or person["jurisdiction"] != jur or person["name"].casefold() != (name or "").casefold():
            candidates = by_name.get((jur, (name or "").casefold()), [])
            key = candidates[0] if len(candidates) == 1 else None
        if key is None:
            continue
        row = {"division_id": did, "division_slug": f"division-{did}",
               "title": division[1] or division[2] or "Recorded division", "date": division[3][:10],
               "vote": vote, "jur": jur, "source_url": division[4]}
        previous = recent.setdefault(key, {}).get(did)
        if previous and previous != row:
            conflicts.add((key, did))
        recent[key][did] = row
    out = {}
    for key, rows in sorted(recent.items()):
        votes = sorted((r for did, r in rows.items() if (key, did) not in conflicts), key=vote_order, reverse=True)[:LIMIT]
        if votes:
            out[key] = {"name": people[key]["name"], "jurisdiction": people[key]["jurisdiction"], "recent": votes}
    data = {"_meta": {"schema": 1, "source": "opax-parli-db", "coverage": "recorded" if out else "unavailable",
                      "person_count": len(out), "limit": LIMIT}, "people": out}
    correct_titles(data, corrections)
    return data


def write_projection(data, output, corrections=None):
    # Refuse a truncated DB or lost identities rather than wipe a previous export.
    previous = json.loads(output.read_text(encoding="utf-8")) if output.exists() else None
    reviewed = title_corrections(corrections)
    retain_source_urls(data, previous or {}, reviewed)
    if previous is not None:
        regressions = []
        for key, person in previous.get("people", {}).items():
            current = data["people"].get(key)
            rows = current["recent"] if current else []
            cutoff = min(map(vote_order, rows)) if rows else None
            # Old events may leave only through the bottom of a legitimately
            # newer rolling window; equal-count, same-day loss is still loss.
            if not rows:
                regressions.append(f"{key}: person missing")
            elif len(rows) < len(person["recent"]):
                regressions.append(f"{key}: {len(person['recent'])} -> {len(rows)} rows")
            elif max(map(vote_order, rows)) < max(map(vote_order, person["recent"])):
                regressions.append(f"{key}: newest row is older")
            else:
                by_division = {row['division_id']: row for row in rows}
                lost = [row for row in person["recent"] if vote_order(row) >= cutoff
                        and not same_reviewed_row(by_division.get(row['division_id'], {}), row, reviewed)]
                if lost:
                    now = {r["division_id"]: r for r in rows}.get(lost[0]["division_id"])
                    changed = sorted(k for k in lost[0] if now and lost[0].get(k) != now.get(k))
                    regressions.append(f"{key}: {lost[0]['division_id']} "
                                       + (f"changed {','.join(changed)}" if now else "gone"))
        if regressions:
            # The reason travels in the message so the nightly status can carry it.
            raise ValueError(f"Recorded-vote coverage regressed for {len(regressions)} people "
                             f"(first: {regressions[0]}); prior SEO export kept")
    save_projection(data, output)


def save_projection(data, output):
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = output.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    os.replace(temporary, output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default=DEFAULT_DB)
    parser.add_argument("--votes", type=Path, default=ROOT / "portal/public/votes.json")
    parser.add_argument("--out", type=Path, default=ROOT / "portal/public/seo/recent-votes.json")
    parser.add_argument("--refresh-titles", action="store_true",
                        help="Apply reviewed division names to the held export without reading the database")
    args = parser.parse_args()
    if args.refresh_titles:
        data = json.loads(args.out.read_text(encoding='utf-8'))
        changed = correct_titles(data)
        # correct_titles changes only the exact reviewed strings. Keep the
        # held window and its citation-retention metadata byte-for-byte in value.
        save_projection(data, args.out)
        print(f'SEO recent votes: corrected {changed} titles from reviewed division names')
        return
    identities = json.loads(args.votes.read_text(encoding="utf-8"))
    with closing(sqlite3.connect(f"file:{Path(args.db).resolve()}?mode=ro", uri=True)) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        data = projection(db, identities)
    write_projection(data, args.out)
    print(f"SEO recent votes: {data['_meta']['person_count']} people; coverage={data['_meta']['coverage']}")
    if data["_meta"].get("retained_source_url_count"):
        print(f"SEO recent votes retained {data['_meta']['retained_source_url_count']} published source URLs "
              f"across {data['_meta']['retained_source_division_count']} divisions: "
              "Victorian Hansard asset paths changed; unchanged recorded votes kept their prior citations")


if __name__ == "__main__":
    main()
