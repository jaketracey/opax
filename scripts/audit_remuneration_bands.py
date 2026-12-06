#!/usr/bin/env python3
"""Audit published Commonwealth remuneration bands, identity overlaps and coverage.

No requests or data edits. Endpoints are accepted only when the whole label has a
recognised grammar; suspicious labels are never repaired from their averages.
Run with --out FILE to retain every candidate and its published source location.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
# Space groups must be exactly thousands; punctuation inside a number is not a
# second range delimiter. Decimal-point thousands and footnote letters need review.
AMOUNT = r"\$?\s*(?:[0-9]{1,3}(?:[, ][0-9]{3})+|[0-9]+)"


def _amount(text):
    return int(re.sub(r"[$, ]", "", text))


def parse_band(label):
    """Return internal audit metadata; this does not alter any published row shape.

    low/high None mean no finite endpoint, or an endpoint not established. A lone
    amount is ambiguous, not a one-dollar-wide band. Totals have no endpoints and
    must not be included as a further head count alongside component bands.
    """
    text = re.sub(r"\s+", " ", str(label or "").strip().replace("\u00a0", " "))
    text = text.replace("–", "-").replace("—", "-").replace("−", "-")
    if re.fullmatch(r"(?:grand\s+)?total(?:s)?|all", text, re.I):
        return {"kind": "total", "low": None, "high": None}
    if not text or re.fullmatch(r"n/?a|nil|[-.]", text, re.I):
        return {"kind": "missing", "low": None, "high": None}
    match = re.fullmatch(fr"({AMOUNT})\s*(?:-|to)\s*({AMOUNT})", text, re.I)
    if match:
        low, high = map(_amount, match.groups())
        return {"kind": "range" if low <= high else "reversed", "low": low, "high": high}
    match = re.fullmatch(fr"({AMOUNT})\s*(?:(?:and|or)\s+(?:over|above|more)|\+|-\s*[.…]*)", text, re.I)
    if match:
        return {"kind": "floor", "low": _amount(match[1]), "high": None, "inclusive": True}
    match = re.fullmatch(fr"(?:more\s+than|over|above)\s*({AMOUNT})", text, re.I)
    if match:
        return {"kind": "floor", "low": _amount(match[1]), "high": None, "inclusive": False}
    match = re.fullmatch(fr"({AMOUNT})\s*(?:or\s+less|and\s+under|or\s+below)", text, re.I)
    if match:
        return {"kind": "ceiling", "low": 0, "high": _amount(match[1]), "inclusive": True}
    match = re.fullmatch(fr"(?:under|less\s+than|below)\s*({AMOUNT})", text, re.I)
    if match:
        return {"kind": "ceiling", "low": 0, "high": _amount(match[1]), "inclusive": False}
    if re.fullmatch(AMOUNT, text):
        return {"kind": "single_amount", "value": _amount(text), "low": None, "high": None}
    return {"kind": "malformed", "low": None, "high": None}


def outside_band(average, band, tolerance=0.05):
    """Whether the average falls more than 5% outside a confirmed endpoint.

    This is a review signal. Band and average may use different remuneration
    definitions, and partial-year observations can be legitimate.
    """
    if not isinstance(average, (int, float)) or isinstance(average, bool) or not math.isfinite(average):
        return False
    if band["kind"] not in {"range", "floor", "ceiling"}:
        return False
    low, high = band.get("low"), band.get("high")
    return (low is not None and average < low * (1 - tolerance)) or (high is not None and average > high * (1 + tolerance))


def audit(documents):
    kinds, years, candidates, overlaps = Counter(), defaultdict(Counter), [], []
    coverage = {}
    for doc in documents:
        year, tables = doc["year"], doc["tables"]
        names, bodies, any_bodies = defaultdict(list), {}, {}
        for row in doc["rows"]:
            table = tables[row["table_id"]]
            any_bodies[table["body_id"]] = table["body"]
            if row["kind"] == "kmp":
                bodies[table["body_id"]] = table["body"]
                if isinstance(row.get("total"), (int, float)):
                    names[(table["body_id"], row["total"])].append(row)
        coverage[year] = {"kmp": bodies, "any_remuneration": any_bodies}
        for row in doc["rows"]:
            if row["kind"] not in {"senior_executive_band", "highly_paid_band"}:
                continue
            table, parsed = tables[row["table_id"]], parse_band(row.get("band"))
            kind = parsed["kind"]
            kinds[kind] += 1
            years[year][kind] += 1
            context = {"record_id": row["record_id"], "year": year, "body_id": table["body_id"], "body": table["body"],
                       "table_id": row["table_id"], "kind": row["kind"], "band": row.get("band"), "count": row.get("count"),
                       "average_total": row.get("averages", {}).get("total"), "parsed": parsed,
                       "source_url": table.get("source_url") or table.get("report_url"),
                       "source_file": table.get("source_file"), "source_row": row.get("source_row"),
                       "source_column": row.get("source_column"), "order": row.get("order")}
            reasons = []
            if kind in {"total", "single_amount", "reversed", "malformed", "missing"}:
                reasons.append("aggregate_line" if kind == "total" else kind + "_label")
            if kind == "range" and 0 < parsed["high"] < 10_000:
                reasons.append("unusually_small_dollar_band_check_scale")
            if row.get("count", 0) and outside_band(context["average_total"], parsed):
                reasons.append("average_outside_band_over_5_percent")
            if reasons:
                candidates.append({**context, "reasons": reasons})
            if kind != "total" and row.get("count") == 1 and isinstance(context["average_total"], (int, float)):
                matches = names[(table["body_id"], context["average_total"])]
                if matches:
                    overlaps.append({**context, "named_matches": [{"record_id": n["record_id"], "name": n.get("name"),
                                                                  "position": n.get("position"), "total": n["total"]} for n in matches]})
    sorted_years = sorted(coverage)
    comparison = {}
    if len(sorted_years) >= 2:
        previous, latest = sorted_years[-2:]
        for metric in ["kmp", "any_remuneration"]:
            before, after = coverage[previous][metric], coverage[latest][metric]
            comparison[metric] = {"previous_year": previous, "latest_year": latest, "previous_bodies": len(before), "latest_bodies": len(after),
                                  "missing_latest": [{"body_id": b, "body": before[b]} for b in sorted(before.keys() - after.keys())],
                                  "new_latest": [{"body_id": b, "body": after[b]} for b in sorted(after.keys() - before.keys())],
                                  "note": "Missing from this projection does not establish that a report was not published; source acquisition and machinery-of-government changes need review."}
    reasons = Counter(reason for row in candidates for reason in row["reasons"])
    return {"counts": {"band_rows": sum(kinds.values()), "label_kinds": dict(kinds), "candidate_rows": len(candidates),
                       "candidate_reasons": dict(reasons), "singleton_named_overlap_candidates": len(overlaps)},
            "by_year": {year: dict(count) for year, count in sorted(years.items())}, "candidates": candidates,
            "singleton_named_overlap_candidates": overlaps, "coverage": comparison,
            "caveats": ["Candidates are not confirmed source errors. No corrected numbers are inferred.",
                        "A band of one with a named total is an identity candidate, not proof that it is the same person.",
                        "Totals are identified as aggregate lines and never treated as an additional head count.",
                        "The audit never multiplies band averages by counts or adds remuneration across tables."]}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--directory", type=Path, default=ROOT / "portal/public/annual-reports")
    ap.add_argument("--out", type=Path)
    args = ap.parse_args(argv)
    result = audit([json.loads(p.read_text()) for p in sorted(args.directory.glob("remuneration-*.json"))])
    if args.out:
        args.out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(result["counts"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
