#!/usr/bin/env python3
"""Audit state/territory remuneration facts and their public projection without fetching.

Findings are candidates for source review, not authority to edit a published figure.
The check preserves the distinction between heads, named people, aggregate totals,
band averages and counts, including the gender column on split band tables.
"""
from __future__ import annotations

import argparse
from collections import Counter
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from parli.ingest import agency_reports as ar  # noqa: E402

METRICS = {
    "head_remuneration", "named_remuneration", "executive_band", "executive_count",
    "executive_remuneration_total", "executive_average_remuneration",
}
PUBLIC_FIELDS = {
    "label": "label_as_published", "column": "column_as_published",
    **{k: k for k in ("metric", "value", "value_as_published", "unit", "period", "page", "quote",
                     "name", "position", "band", "note", "extraction")},
}


def audit(rows, documents, published):
    """Return measured coverage and reproducible candidates for primary-source review."""
    counts, metrics, findings = Counter(), Counter(), []
    for rid, doc in sorted(documents.items()):
        row = rows[rid]
        if row["jurisdiction"] == "Cth":
            continue
        seen = {}
        relevant = [(i, f) for i, f in enumerate(doc.get("facts", [])) if f.get("metric") in METRICS]
        if relevant:
            counts["documents"] += 1
        for i, fact in relevant:
            fact_id = f"{rid}#{i + 1}"
            counts["facts"] += 1
            metrics[fact["metric"]] += 1

            def flag(kind, **details):
                findings.append({"class": kind, "fact_id": fact_id,
                                 "source_url": row["source_url"], "page": fact["page"], **details})

            value = fact.get("value")
            parsed = ar.parse_number(fact.get("value_as_published"))
            if value is not None and (parsed is None or abs(float(parsed) - float(value)) > 1e-9):
                flag("numeric_projection", value=value, value_as_published=fact.get("value_as_published"))
            public = published.get(fact_id)
            different = [a for a, b in PUBLIC_FIELDS.items() if public is None or public.get(a) != fact.get(b)]
            if public and public.get("reporting_year") != row["reporting_year"]:
                different.append("reporting_year")
            if different:
                flag("public_projection", fields=different)

            # Identical gender rows are separate facts when their columns differ.
            key = tuple(json.dumps(fact.get(k), sort_keys=True) for k in
                        ("metric", "label_as_published", "column_as_published", "period", "page",
                         "value", "value_as_published", "unit", "name", "position", "band"))
            if key in seen:
                flag("duplicate_fact", same_as=seen[key])
            seen[key] = fact_id
            column = str(fact.get("column_as_published") or "")
            if fact["metric"] not in {"executive_count", "executive_band"}:
                expected = None
                if re.search(r"000|thousand", column, re.I):
                    expected = "thousands_of_dollars"
                elif re.search(r"\$\s*[Mm]\b|million", column):
                    expected = "millions_of_dollars"
                if expected and fact.get("unit") != expected:
                    flag("column_unit", unit=fact.get("unit"), column=column, expected=expected)
    return {"scope": "state and territory agency annual-report remuneration",
            "method": "Offline numeric parsing, source/public value parity, duplicate identity including column, monetary column/unit checks; candidates require primary-source review.",
            "checked": dict(counts), "by_metric": dict(sorted(metrics.items())),
            "finding_counts": dict(sorted(Counter(f["class"] for f in findings).items())), "findings": findings}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, help="write machine-readable audit results")
    args = ap.parse_args(argv)
    documents = {p.stem: json.loads(p.read_text()) for p in (ar.DATA / "facts").glob("*.json")}
    published = {f["id"]: f for p in (ROOT / "portal/public/agency-reports").glob("facts-*.json")
                 for f in json.loads(p.read_text())["facts"]}
    result = audit(ar.intake_rows(), documents, published)
    output = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
    if args.out:
        args.out.write_text(output)
    else:
        print(output, end="")
    return 1 if result["findings"] else 0


if __name__ == "__main__":
    sys.exit(main())
