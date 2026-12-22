"""Review exact Hansard rolls for omitted names or page headers in names.

The NSW TOC identifies its President by id but prints only ``The PRESIDENT``.
The name normalizer correctly withholds that office, so the ordinary export
loses those votes. The held review pairs the fragment's named division table
with the TOC (or a hashed held Hansard speech) and the dated official roster.
It is additional member evidence, not an override of a source fact or a rule
that the current President must have voted. Each exact reviewed division must
still have its reviewed date, source, service bounds and one-vote tally gap.
No party is inferred here. Later dates need their own reviewed evidence.
"""
from __future__ import annotations

from collections import Counter
from copy import deepcopy
import json
import hashlib
from pathlib import Path
import re
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / "scripts/division_member_evidence.json"


def load_evidence(path: Path = EVIDENCE) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8"))["recovered"]


def load_question_evidence(path: Path = EVIDENCE) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8")).get("questions", [])


def question_evidence_matches(record: dict, entry: dict) -> bool:
    return all(record.get(field) == entry[field] for field in ("date", "house", "jurisdiction", "source_url")) \
        and record.get("ayes") == entry["expected_ayes"] and record.get("noes") == entry["expected_noes"] \
        and member_roll_hash(record) == entry["expected_members_sha256"]


def authorize_question_change(record: dict, old, new) -> bool:
    """A source extraction repair for precisely the reviewed underlying roll."""
    return any(record.get("key") == e["division"] and old == e["from"] and new == e["to"]
               and question_evidence_matches(record, e) for e in load_question_evidence())


def apply_questions(records: dict, entries: list[dict] | None = None) -> list[dict]:
    """Replace a misread speech only with the question its primary chair put."""
    applied = []
    for entry in load_question_evidence() if entries is None else entries:
        record = records.get(entry["division"])
        if record and record.get("question") == entry["from"] and question_evidence_matches(record, entry):
            record["question"] = entry["to"]
            applied.append(deepcopy(entry))
    return applied


def member_roll_hash(record: dict) -> str:
    rows = sorted((m.get("name"), str(m.get("person_id") or ""), m.get("vote"))
                  for m in record.get("members", []))
    return hashlib.sha256(json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def verify_primary(record: dict, entry: dict, fragment: bytes) -> dict:
    """Check the entire held roll, plus recovered voter, against primary XML.

    The reviewed roster supplies the full name; the division source supplies
    each side's surname table. Every recorded surname, including pairs, must
    match. Multiple identical blocks support the same named vote, and are
    reported without guessing which identical question was intended.
    """
    from parli.ingest.votes_state import nsw_fragment_blocks

    def surname(name):
        return re.sub(r"[^a-z]", "", re.sub(r"\s*\([Tt]eller\)", "", name).split()[-1].lower())

    member = entry["member"]
    expected = {side: Counter(surname(m["name"]) for m in [*record["members"], member]
                              if m["vote"] == side) for side in ("aye", "no", "paired")}
    matching = []
    for number, block in enumerate(nsw_fragment_blocks(ET.fromstring(fragment)), 1):
        actual = {side: Counter(surname(name) for name in block["names"][side])
                  for side in ("aye", "no", "paired")}
        if actual == expected and sum(actual["aye"].values()) == record["ayes"] \
                and sum(actual["no"].values()) == record["noes"]:
            matching.append(number)
    if not matching:
        raise ValueError(f"Primary member roll does not support {record['key']}")
    return {"source_sha256": hashlib.sha256(fragment).hexdigest(), "matching_blocks": matching}


def recover_members(records: dict, entries: list[dict] | None = None) -> list[dict]:
    """Enrich matching records in place; return provenance for applied names.

    Already named votes are untouched. A name recorded on the other side, a
    changed source, a date outside the held service record, or any gap other
    than exactly the reviewed vote prevents recovery.
    """
    applied = []
    for entry in load_evidence() if entries is None else entries:
        record = records.get(entry["division"])
        member = entry["member"]
        source = member["member_source"]
        if not record or record.get("date") != entry["date"] \
                or record.get("house") != source["chamber"] \
                or record.get("jurisdiction") != "nsw" \
                or record.get("source_url") != source["url"] \
                or not source["service_from"] <= entry["date"] <= source["service_through"] \
                or record.get("ayes") != entry["expected_ayes"] or record.get("noes") != entry["expected_noes"] \
                or member_roll_hash(record) != entry["expected_members_sha256"]:
            continue
        members = record.get("members", [])
        if any(m.get("person_slug") == member["person_slug"]
               or m.get("name") == member["name"] for m in members):
            continue
        before = Counter(m.get("vote") for m in members)
        after = before + Counter([member["vote"]])
        if member["vote"] not in ("aye", "no") \
                or after["aye"] != record.get("ayes") or after["no"] != record.get("noes"):
            continue
        members.append(deepcopy(member))
        members.sort(key=lambda m: (m.get("name") or "", str(m.get("person_id") or "")))
        applied.append({"division": entry["division"], "date": entry["date"],
                        "source_url": source["url"], "source_cell": source["table"] + "/" + source["printed"],
                        "identity_source_url": source["seat_source_url"],
                        "primary_check": entry["primary_check"],
                        "before": {"name": None, "recorded_ayes": before["aye"], "recorded_noes": before["no"]},
                        "after": {"name": member["name"], "vote": member["vote"],
                                  "recorded_ayes": after["aye"], "recorded_noes": after["no"]}})
    return applied


def _database_rolls(db, entries):
    required = {"id", "date", "house", "jurisdiction", "source_url", "ayes_count", "noes_count"}
    if not required <= {r[1] for r in db.execute("PRAGMA table_info(ext_divisions)")} \
            or not {"division_id", "person_id", "person_name", "vote"} <= \
            {r[1] for r in db.execute("PRAGMA table_info(ext_votes)")}:
        return {}
    records = {}
    for item in entries:
        row = db.execute("SELECT id,date,house,jurisdiction,source_url,ayes_count,noes_count "
                         "FROM ext_divisions WHERE id=?", (item["division"],)).fetchone()
        if not row:
            continue
        record = dict(zip(("key", "date", "house", "jurisdiction", "source_url", "ayes", "noes"), row))
        record["members"] = [{"name": r[0], "person_id": r[1], "vote": r[2]}
                             for r in db.execute("SELECT person_name,person_id,vote FROM ext_votes "
                                                 "WHERE division_id=? AND person_name IS NOT NULL "
                                                 "AND person_name!=''", (row[0],))]
        records[row[0]] = record
    return records


def vic_hansard_asset(url):
    """Recognize the official PDF path after Victoria's rotating asset prefix."""
    match = re.fullmatch(
        r"https://www\.parliament\.vic\.gov\.au/[0-9a-f]{6}"
        r"(/globalassets/hansard-daily-pdfs/(hansard-\d+-\d+)/\2\.pdf)", url or "")
    return match[1] if match else None


def vic_name_corrections(db) -> dict[tuple[str, str], str]:
    """Repair old PDF parses across all three exports until those days are reloaded.

    Match the original complete roll including sides and IDs. A fresh parse
    already has the clean name and never needs a second correction.
    """
    path = ROOT / "scripts/evidence/vic-division-headers.json"
    entries = json.loads(path.read_text(encoding="utf-8"))["corrections"]
    records = _database_rolls(db, entries)
    changes = {}
    for entry in entries:
        did, old = entry["division"], entry["old_name"]
        record = records.get(did)
        if not record or not any(m["name"] == old for m in record["members"]):
            continue
        asset = vic_hansard_asset(record["source_url"])
        chamber_day = f"{record['house']}-{record['date']}".replace("_", "-")
        counts = Counter(m["vote"] for m in record["members"])
        if (record["jurisdiction"] != "vic" or chamber_day != did.rsplit("-", 1)[0]
                or not asset or not asset.endswith("/" + entry["source_pdf"])
                or counts["aye"] != record["ayes"] or counts["no"] != record["noes"]
                or member_roll_hash(record) != entry["roll_sha256"]):
            raise ValueError(f"Victorian roll changed for {did}; review the page header again")
        changes[did, old] = entry["name"]
    return changes


def database_recoveries(db, entries: list[dict] | None = None) -> list[tuple[dict, dict]]:
    """The same reviewed votes for person/recent exports, without DB writes.

    Older minimal schemas have no source/tally evidence to validate and supply
    no recoveries. A now-resolved source name changes the roll hash, so a vote
    cannot be counted twice after the ingestion source is repaired.
    """
    entries = load_evidence() if entries is None else entries
    records = _database_rolls(db, entries)
    applied = {r["division"] for r in recover_members(records, entries)}
    return [(records[e["division"]], deepcopy(e["member"])) for e in entries if e["division"] in applied]


def refresh_profiles(records: dict, votes: dict, recent: dict, entries: list[dict] | None = None) -> list[str]:
    """Add absent person profiles from the exact reviewed published members.

    This bounded held-snapshot repair never rebuilds existing profiles from an
    older DB. It refuses any existing profile with a different total/window,
    and requires all reviewed records and their exact underlying rolls.
    Reviewed votes on substantive bill questions need a separate stance review.
    """
    from export_votes import state_polarity
    from export_recent_votes import vote_order, LIMIT

    entries = load_evidence() if entries is None else entries
    groups = {}
    for entry in entries:
        record = records[entry["division"]]
        member = entry["member"]
        named = [m for m in record["members"] if m.get("name") == member["name"]]
        if len(named) != 1 or named[0].get("vote") != member["vote"] \
                or named[0].get("member_source") != member["member_source"]:
            raise ValueError(f"Reviewed published member missing for {entry['division']}")
        before = deepcopy(record)
        before["members"] = [m for m in before["members"] if m.get("name") != member["name"]]
        if not recover_members({entry["division"]: before}, [entry]):
            raise ValueError(f"Reviewed published roll changed for {entry['division']}")
        if state_polarity(record.get("question"), record.get("name"), "")[0]:
            raise ValueError(f"Bill stance review needed for {entry['division']}")
        key = record["jurisdiction"] + ":" + member["person_slug"]
        groups.setdefault(key, []).append((record, member))
    additions = []
    pending = []
    for key, rows in groups.items():
        houses = {r["house"] for r, _ in rows}
        if len(houses) != 1:
            raise ValueError(f"Reviewed member has multiple chambers: {key}")
        dates = [r["date"] for r, _ in rows]
        counts = Counter(m["vote"] for _, m in rows)
        profile = {"name": rows[0][1]["name"], "party": None, "jurisdiction": rows[0][0]["jurisdiction"],
                   "house": next(iter(houses)), "ayes": counts["aye"], "noes": counts["no"],
                   "divisions_total": len(rows), "years": [int(min(dates)[:4]), int(max(dates)[:4])],
                   "for": [], "against": []}
        events = [{"division_id": r["key"], "division_slug": r["slug"], "title": r["name"], "date": r["date"],
                   "vote": m["vote"], "jur": r["jurisdiction"], "source_url": r["source_url"]} for r, m in rows]
        window = {"name": profile["name"], "jurisdiction": profile["jurisdiction"],
                  "recent": sorted(events, key=vote_order, reverse=True)[:LIMIT]}
        if key in votes and votes[key] != profile:
            raise ValueError(f"Existing voting profile needs review: {key}")
        if key in recent["people"] and recent["people"][key] != window:
            raise ValueError(f"Existing recent-vote profile needs review: {key}")
        pending.append((key, profile, window))
    for key, profile, window in pending:
        if key not in votes or key not in recent["people"]:
            additions.append(key)
        votes[key] = profile
        keys = votes["_names"].setdefault(profile["name"].casefold(), [])
        if key not in keys:
            keys.append(key)
        recent["people"][key] = window
    recent["_meta"]["person_count"] = len(recent["people"])
    return additions


if __name__ == "__main__":
    import argparse
    import sys

    sys.path.insert(0, str(ROOT))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--public", type=Path, default=ROOT / "portal/public/divisions")
    parser.add_argument("--verify-cache", type=Path,
                        help="Recheck primary XML held in this NSW fragment cache; never fetch")
    parser.add_argument("--refresh-profiles", action="store_true",
                        help="Add reviewed members' absent voting/recent profiles from the published shards")
    parser.add_argument("--votes", type=Path, default=ROOT / "portal/public/votes.json")
    parser.add_argument("--recent", type=Path, default=ROOT / "portal/public/seo/recent-votes.json")
    args = parser.parse_args()
    records = {d["key"]: d for p in args.public.glob("division-*.json")
               for d in [json.loads(p.read_text(encoding="utf-8"))]}
    if args.refresh_profiles:
        from datetime import datetime, timezone
        votes = json.loads(args.votes.read_text(encoding="utf-8"))
        recent = json.loads(args.recent.read_text(encoding="utf-8"))
        added = refresh_profiles(records, votes, recent)
        if added:
            votes["_meta"]["content_changed_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            args.votes.write_text(json.dumps(votes, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
            args.recent.write_text(json.dumps(recent, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n",
                                   encoding="utf-8")
        print(json.dumps({"profiles_added": added}))
    elif args.verify_cache:
        checked = []
        for entry in load_evidence():
            record = deepcopy(records[entry["division"]])
            # A published recovery is removed solely for this source audit.
            record["members"] = [m for m in record["members"] if m["name"] != entry["member"]["name"]]
            path = args.verify_cache / (entry["member"]["member_source"]["url"].rsplit("/", 1)[-1] + ".xml")
            check = verify_primary(record, entry, path.read_bytes())
            if check != entry["primary_check"]:
                raise ValueError(f"Primary snapshot changed for {entry['division']}")
            checked.append({"division": entry["division"], **check})
        questions = []
        from parli.ingest.votes_state import nsw_fragment_blocks
        for entry in load_question_evidence():
            path = args.verify_cache / (entry["source_url"].rsplit("/", 1)[-1] + ".xml")
            fragment = path.read_bytes()
            if hashlib.sha256(fragment).hexdigest() != entry["primary_check"]["source_sha256"]:
                raise ValueError(f"Primary question snapshot changed for {entry['division']}")
            blocks = nsw_fragment_blocks(ET.fromstring(fragment))
            if any(blocks[i - 1]["question"] != entry["to"] for i in entry["primary_check"]["matching_blocks"]):
                raise ValueError(f"Primary chair question does not match for {entry['division']}")
            questions.append(entry["division"])
        print(json.dumps({"primary_verified": len(checked), "checks": checked, "questions_verified": questions}, indent=2))
    else:
        print(json.dumps({"recovered": recover_members(records)}, indent=2))
