#!/usr/bin/env python3
"""Offline consistency audit of published grant indexes, shards and program files.

Optionally inspect a read-only source database with --db. Findings are candidates
for primary-source review, never instructions to delete or rewrite an award.
"""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import sqlite3


def audit_public(public, jurisdiction):
    root = public / "grants" / jurisdiction
    index = json.loads((public / "graph" / f"grants.{jurisdiction}.json").read_text())
    details = {}
    awards = Counter()
    abns = defaultdict(list)
    issues = []
    for path in sorted(root.glob("shard-*.json")):
        for detail in json.loads(path.read_text()).values():
            rid = detail["id"]
            if rid in details:
                issues.append({"class": "duplicate_recipient", "id": rid})
            details[rid] = detail
            if detail.get("abn"):
                abns[detail["abn"]].append(rid)
            pairs = list(detail.get("by", {}).values())
            if (sum(p[1] for p in pairs) != detail["c"] or
                    abs(sum(p[0] for p in pairs) - detail["t"]) > (len(pairs) + 1) * .5):
                issues.append({"class": "recipient_year_total", "id": rid})
            for award in detail.get("grants", []):
                awards[award["id"]] += 1
                if award.get("s") and award.get("e") and award["s"] > award["e"]:
                    issues.append({"class": "reversed_dates", "id": award["id"]})
    for rid, count in awards.items():
        if count > 1:
            issues.append({"class": "duplicate_award", "id": rid, "count": count})
    for abn, ids in abns.items():
        if len(ids) > 1:
            issues.append({"class": "split_abn", "abn": abn, "ids": ids})
    for recipient in index["recipients"]:
        detail = details.get(recipient["id"])
        if detail is None or any(recipient[k] != detail[k] for k in ("n", "k", "t", "c")):
            issues.append({"class": "index_detail_mismatch", "id": recipient["id"]})
    program_files = 0
    for entry in index["programs"]:
        if not entry.get("key"):
            continue
        path = root / "programs" / f"{entry['key']}.json"
        if not path.exists():
            issues.append({"class": "missing_program", "id": entry["id"]})
            continue
        program_files += 1
        program = json.loads(path.read_text())
        if any(program[k] != entry[k] for k in ("t", "c")):
            issues.append({"class": "index_program_mismatch", "id": entry["id"]})
    return {"recipients": len(details), "displayed_awards": len(awards),
            "program_files": program_files, "issues": issues,
            "issue_counts": dict(Counter(i["class"] for i in issues))}


def audit_database(path):
    con = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    try:
        federal = dict(con.execute("SELECT count(*) records, min(publish_date) publication_from, "
            "max(publish_date) publication_to, min(start_date) start_from, max(start_date) start_to, "
            "sum(value < 0) negative_values, sum(end_date < start_date) reversed_dates FROM ext_grants").fetchone())
        federal["detail_comparison"] = dict(con.execute("SELECT count(*) compared, "
            "sum(abs(g.value-d.value)>0.01) differing_values FROM ext_grants g JOIN ext_grant_details d "
            "USING(ga_id) WHERE d.http_status=200").fetchone())
        qld = dict(con.execute("SELECT count(*) records, sum(amount < 0) negative_values, "
            "sum(end_date < start_date) reversed_dates FROM government_grants WHERE source='qld_expenditure'").fetchone())
        qld["possible_duplicate_groups"] = con.execute("SELECT count(*) FROM (SELECT count(*) n "
            "FROM government_grants WHERE source='qld_expenditure' GROUP BY title,description,recipient,recipient_abn,"
            "amount,agency,program,start_date,end_date,financial_year,suburb,postcode HAVING n>1)").fetchone()[0]
        qld["replacement_character_recipient_rows"] = con.execute(
            "SELECT count(*) FROM government_grants WHERE source='qld_expenditure' "
            "AND instr(recipient, char(65533)) > 0").fetchone()[0]
        return {"federal": federal, "qld": qld}
    finally:
        con.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--public", type=Path, default=Path(__file__).resolve().parents[1] / "portal/public")
    parser.add_argument("--db", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    result = {"published": {j: audit_public(args.public, j) for j in ("federal", "qld")}}
    if args.db:
        result["database"] = audit_database(args.db)
    payload = json.dumps(result, indent=2) + "\n"
    if args.output:
        args.output.write_text(payload)
    else:
        print(payload, end="")


if __name__ == "__main__":
    main()
