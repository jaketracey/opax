#!/usr/bin/env python3
"""Read-only, repeatable audit of published divisions and their projections.

Findings are candidates for source review, not automatic corrections. Partial
roll calls and withheld questions are coverage facts, not proof of bad tallies.
No database, network, or production writes; --output writes only the report.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import date
import json
from pathlib import Path
import re

import division_rules as rules
import division_tallies
from export_division_pages import party_tallies, member_counts
from vm.mobile_votes_contract import validate_votes


def audit(public: Path) -> dict:
    records = {}
    issues = defaultdict(list)
    counts = Counter()
    jurisdictions = Counter()
    slots = defaultdict(list)

    def finding(kind, key, **details):
        issues[kind].append({"key": key, **details})

    for path in sorted((public / "divisions").glob("division-*.json")):
        row = json.loads(path.read_text())
        key = row["key"]
        records[key] = row
        counts["divisions"] += 1
        jurisdictions[row["jurisdiction"]] += 1
        members = row.get("members", [])
        if row.get('_meta', {}).get('member_coverage') == 'recorded' and division_tallies.coverage_hold(row):
            finding('recorded_house_roll_contains_presiding_member', key)
        counts["member_rows"] += len(members)
        for member in members:
            if row["jurisdiction"] == "vic" and re.search(r"\d|Legislative (Assembly|Council)", member.get("name") or ""):
                finding("possible_vic_page_header", key, name=member["name"])
            party = member.get("party")
            if rules.office_code(party):
                finding("office_as_party", key, name=member.get("name"), party=party)
            elif party and rules.party_label(party) != party:
                finding("noncanonical_party_labels", key, name=member.get("name"), party=party)
        if row.get("question") is None:
            finding("null_questions", key)
        elif not isinstance(row["question"], str) or not row["question"].strip():
            finding("invalid_questions", key)
        elif rules.publishable_question(row["question"]) is None:
            finding("published_placeholder_questions", key)
        if row["jurisdiction"] != "federal":
            question = row.get("question") or ""
            if re.match(r"^(Assembly|Council) divided on ", question):
                finding("generic_question_labels", key)
            if re.match(r"^That .*?\. [A-Z]", question):
                finding("possible_question_speech", key)
        tallies = Counter(m.get("vote") for m in members)
        counts["aye_no_rows"] += tallies["aye"] + tallies["no"]
        mismatch = any(tallies[v] != row.get(f) for v, f in (("aye", "ayes"), ("no", "noes")))
        if mismatch:
            finding("tally_member_mismatches", key, ayes=row.get("ayes"), noes=row.get("noes"),
                    recorded_ayes=tallies["aye"], recorded_noes=tallies["no"],
                    coverage=row.get("_meta", {}).get("member_coverage"))
            if row.get("_meta", {}).get("member_coverage") == "recorded":
                finding("incorrect_complete_coverage", key)
        if any(type(row.get(f)) is not int or row[f] < 0 for f in ("ayes", "noes")):
            finding("invalid_tallies", key)
        else:
            if tallies["aye"] > row["ayes"] or tallies["no"] > row["noes"]:
                finding("member_overcounts", key)
            if row["ayes"] != row["noes"] and row.get("result") in ("affirmative", "negative"):
                expected = "affirmative" if row["ayes"] > row["noes"] else "negative"
                if row["result"] != expected:
                    finding("result_direction_mismatches", key, before=row["result"], candidate=expected)
        for label, identities in (
            ("duplicate_member_ids", [rules.canonical_person_id(m.get("person_id")) for m in members]),
            ("duplicate_member_names", [m.get("person_slug") or m.get("name", "").casefold() for m in members]),
        ):
            repeated = {pid: n for pid, n in Counter(identities).items() if pid and n > 1}
            if repeated:
                finding(label, key, identities=repeated)
        try:
            date.fromisoformat(row.get("date", ""))
        except (TypeError, ValueError):
            finding("invalid_dates", key, value=row.get("date"))
        slot = rules.tvfy_slot(row.get("source_url"))
        if slot:
            if slot[:2] != (row.get("house"), row.get("date")):
                finding("source_date_chamber_mismatches", key, source_slot=slot)
            slots[slot].append(key)
        house = row.get("house")
        jur = row.get("jurisdiction")
        if (jur == "federal" and house not in ("senate", "representatives")) or (
                jur != "federal" and not str(house).startswith(jur + "_")):
            finding("jurisdiction_chamber_mismatches", key, jurisdiction=jur, house=house)
        duplicate = row.get("_meta", {}).get("duplicate_of")
        counts["flagged_duplicate_divisions"] += bool(duplicate)

    for slot, keys in slots.items():
        if len(keys) > 1:
            finding("duplicate_source_slots", keys[0], keys=keys, slot=slot)
    federal = {k: (*(rules.tvfy_slot(r.get("source_url")) or (r["house"], r["date"], None)),
                   r.get("name"), r.get("question")) for k, r in records.items() if r["jurisdiction"] == "federal"}
    expected_duplicates = rules.find_duplicates(federal, {
        k: rules.vote_set((m.get("person_id"), m["vote"]) for m in records[k]["members"]) for k in federal})
    for key, row in records.items():
        if row.get("_meta", {}).get("duplicate_of") != expected_duplicates.get(key):
            finding("duplicate_flag_mismatches", key, published=row.get("_meta", {}).get("duplicate_of"),
                    expected=expected_duplicates.get(key))
    index = json.loads((public / "divisions/index.json").read_text())
    indexed = {r["key"]: r for r in index["divisions"]}
    if index["count"] != len(index["divisions"]) or len(indexed) != len(index["divisions"]):
        finding("index_count_mismatch", "index")
    for key in sorted(records.keys() ^ indexed.keys()):
        finding("index_shard_missing", key)
    for key in sorted(records.keys() & indexed.keys()):
        row, summary = records[key], indexed[key]
        expected = {"date": row["date"], "slug": row["slug"], "bills": row["bills"],
                    **party_tallies(row), **member_counts(row),
                    "member_coverage": row["_meta"]["member_coverage"]}
        differences = {f: {"shard": value, "index": summary.get(f)} for f, value in expected.items()
                       if value != summary.get(f)}
        if differences:
            finding("index_shard_mismatches", key, fields=differences)

    bill_links = set()
    for path in sorted((public / "bills").glob("*.json")):
        if path.name == "index.json":
            continue
        bill = json.loads(path.read_text())
        counts["bills"] += 1
        for linked in bill.get("divisions", []):
            counts["bill_division_links"] += 1
            key = linked.get("key")
            bill_links.add((bill["key"], key))
            row = records.get(key)
            if row is None:
                finding("bill_missing_divisions", key, bill=bill.get("key"))
                continue
            for bf, df in (("date", "date"), ("house", "house"), ("ayes", "ayes"),
                           ("noes", "noes"), ("outcome", "result"), ("url", "source_url")):
                if linked.get(bf) != row.get(df):
                    finding("bill_division_fact_mismatches", key, bill=bill["key"], field=df,
                            bill_value=linked.get(bf), division_value=row.get(df))
            if bill["key"] not in {b["key"] for b in row["bills"]}:
                finding("missing_reverse_bill_links", key, bill=bill["key"])
    for key, row in records.items():
        for bill in row["bills"]:
            if (bill["key"], key) not in bill_links:
                finding("missing_forward_bill_links", key, bill=bill["key"])
    votes = json.loads((public / "votes.json").read_text())
    people = validate_votes(votes)
    counts["vote_profiles"] = len(people)
    counts["vote_profile_name_keys"] = len(votes["_names"])
    for key, person in people.items():
        if person["ayes"] + person["noes"] != person["divisions_total"]:
            finding("profile_tally_mismatches", key)
    recent = json.loads((public / "seo/recent-votes.json").read_text())
    counts["recent_vote_profiles"] = len(recent["people"])
    for pid, person in recent["people"].items():
        for vote in person["recent"]:
            counts["recent_vote_rows"] += 1
            row = records.get(vote["division_id"])
            if not row:
                finding("recent_missing_divisions", vote["division_id"], person=pid)
                continue
            for field, rf in (("date", "date"), ("jur", "jurisdiction")):
                if vote[field] != row[rf]:
                    finding("recent_division_fact_mismatches", row["key"], person=pid, field=field)
            if vote.get("title") != (row.get("name") or row.get("question") or "Recorded division"):
                finding("recent_title_mismatches", row["key"], person=pid,
                        before=vote.get("title"), division_title=row.get("name"))
            # State recent-vote keys use names while source IDs use a different namespace.
            candidates = [m for m in row["members"] if (
                rules.canonical_person_id(m.get("person_id")) == rules.canonical_person_id(pid)
                if row["jurisdiction"] == "federal" else m.get("name", "").casefold() == person["name"].casefold())]
            if len(candidates) != 1 or candidates[0]["vote"] != vote["vote"]:
                finding("recent_member_vote_mismatches", row["key"], person=pid, vote=vote["vote"],
                        recorded=[m["vote"] for m in candidates])
    return {"counts": dict(sorted(counts.items())), "jurisdictions": dict(sorted(jurisdictions.items())),
            "candidate_counts": {k: len(v) for k, v in sorted(issues.items())},
            "candidates": dict(sorted(issues.items()))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--public", type=Path, default=Path(__file__).resolve().parents[1] / "portal/public")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    result = audit(args.public)
    if args.output:
        args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({k: v for k, v in result.items() if k != "candidates"}, indent=2))


if __name__ == "__main__":
    main()
