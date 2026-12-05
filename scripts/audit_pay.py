#!/usr/bin/env python3
"""Check held pay projections for identity, current-rate dates and subtotals.

No source fetching. Office-spell salary is the rate at the spell's end, as the
builder documents; it must not be multiplied backwards over the whole spell.
"""
import argparse
from collections import Counter
import json
from pathlib import Path


def audit(directory):
    directory = Path(directory)
    pay = json.loads((directory / "pay.json").read_text())
    offices = json.loads((directory / "pay-offices.json").read_text())
    changes = [step["from"] for i, step in enumerate(pay["base"])
               if step["from"] <= pay["meta"]["as_of"] and
               (i == 0 or step["amount"] != pay["base"][i - 1]["amount"])]
    problems, rounding = [], 0
    pids = Counter(p["pid"] for p in pay["people"].values() if p["pid"])
    for pid, count in pids.items():
        if count > 1:
            problems.append({"class": "duplicate_pid", "pid": pid, "count": count})
    for phid, person in pay["people"].items():
        if person["sitting"] != (person["now"] is not None):
            problems.append({"class": "sitting_now", "id": phid})
        if person["now"] and person["now"]["since"] < max(changes[-1], person["spells"][-1][0]):
            problems.append({"class": "salary_since", "id": phid, "before": person["now"]["since"],
                             "after": max(changes[-1], person["spells"][-1][0])})
        delta = abs(sum(value for _, value in person["by_year"]) - person["total"])
        rounding += bool(delta)
        if delta > (len(person["by_year"]) + 1) / 2:
            problems.append({"class": "year_total", "id": phid, "delta": delta})
    for current in pay["current"]:
        person = pay["people"].get(current["id"])
        if not person or not person["now"] or any(current[k] != person["now"][k] for k in ("post", "pct", "salary")):
            problems.append({"class": "current_mirror", "id": current["id"]})
    for name, phid in pay["names"].items():
        if phid not in pay["people"]:
            problems.append({"class": "name_target", "name": name, "id": phid})
    office_ids = Counter(office["id"] for office in offices["offices"])
    for oid, count in office_ids.items():
        if count > 1:
            problems.append({"class": "duplicate_office", "id": oid, "count": count})
    return {"counts": {"people": len(pay["people"]), "current": len(pay["current"]),
                       "offices": len(offices["offices"]), "base_steps": len(pay["base"]),
                       "consistency_errors": len(problems), "independently_rounded_year_totals": rounding},
            "as_of": pay["meta"]["as_of"], "latest_base_change": changes[-1], "problems": problems}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--public", default="portal/public")
    args = parser.parse_args()
    print(json.dumps(audit(args.public), ensure_ascii=False, indent=2))
