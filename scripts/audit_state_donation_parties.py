"""Audit QLD recipient-party assignments against the cached primary ECQ CSV.

The source's recipient names are authoritative. The former singular-Green
matcher incorrectly bucketed Green Shirts Movement Australia LTD as Greens;
ECQ's register identifies it as a third party (2020 register, ref 032):
https://www.ecq.qld.gov.au/donations-and-expenditure-disclosure/registers

--fix repairs only the affected published values. The cache predates the
published graph, so its newer cells are preserved. Whole-dollar corrections
use the builder's before/after rounded deltas. A full temporary projection
checks that no capped donor, edge, reference or other metadata changes.
The source DB is opened read-only; only three small tables are copied into RAM.
"""
from __future__ import annotations

import argparse
import contextlib
import copy
import csv
import hashlib
import io
import json
import sqlite3
from collections import Counter
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch

from parli.ingest.ext_common import au_financial_year, canonical_party, parse_date
from scripts import export_state_money as exporter

RECIPIENT = "Green Shirts Movement Australia LTD"
SOURCE_URL = "https://disclosures.ecq.qld.gov.au/Map/ExportCsv"
REGISTER_URL = "https://www.ecq.qld.gov.au/donations-and-expenditure-disclosure/registers"
DONOR_REMOVALS = {'Queensland Seafood Industry Association': (Decimal('6699.43'), 3),
                  'Grand Hotel Clermont': (Decimal('7000'), 2)}


def repair_donor_catalog(catalog, rows):
    """Remove the reviewed QLD catalogue entries whose only gifts are third-party gifts."""
    removed = []
    result = copy.deepcopy(catalog)
    for node in catalog['donors']:
        if node.get('jurisdiction') != 'qld' or node.get('label') not in DONOR_REMOVALS:
            continue
        expected_amount, expected_count = DONOR_REMOVALS[node['label']]
        names = {node['label'], node.get('source_name'), *node.get('lookup_names', []), *node.get('aliases', [])}
        source = [(line, row) for line, row in enumerate(rows, 2) if row['Donor'] in names]
        if (Decimal(str(node.get('total'))) != expected_amount or node.get('count') != expected_count
                or len(source) != expected_count
                or sum((Decimal(row['Gift value']) for _, row in source), Decimal(0)) != expected_amount
                or any(row['Recipient'] != RECIPIENT for _, row in source)):
            raise ValueError(f"Donor baseline differs from reviewed third-party gifts: {node['label']}")
        removed.append({'before': node, 'after': None, 'source_url': SOURCE_URL,
                        'source_rows': [{'row': line, 'value': row} for line, row in source]})
    ids = {change['before']['id'] for change in removed}
    result['donors'] = [node for node in result['donors'] if node['id'] not in ids]
    return result, removed


def project(db_path, corrected):
    db = sqlite3.connect(":memory:")
    try:
        db.execute("ATTACH DATABASE ? AS cached", (f"file:{db_path}?mode=ro",))
        for name in ("ext_donations", "ext_donor_entities", "ext_donor_aliases"):
            db.execute(f'CREATE TABLE "{name}" AS SELECT * FROM cached."{name}"')
        if corrected:
            db.execute("UPDATE ext_donations SET recipient_party=NULL WHERE source='qld_ecq' AND recipient=?", (RECIPIENT,))
        out = io.StringIO()
        # The before projection deliberately reproduces the stale mapping; the
        # normal exporter refuses it rather than reverting the published repair.
        with patch.object(exporter.sqlite3, "connect", return_value=db), \
                patch.object(exporter, "require_current_qld_party_mapping", return_value=None), \
                patch.object(exporter, "grants_layer", return_value=None), \
                patch.object(exporter, "contracts_layer", return_value=None), \
                patch("sys.argv", ["export_state_money", "qld"]), contextlib.redirect_stdout(out):
            exporter.main()
        return json.loads(out.getvalue())
    finally:
        db.close()


def repair_graph(graph, before, after, rows):
    """Apply a source-checked projection delta, retaining newer published cells."""
    changed = {n["id"] for n in before["nodes"] if n != next((x for x in after["nodes"] if x["id"] == n["id"]), None)}
    if changed != {"party:Greens"} or before["edges"] != after["edges"]:
        raise ValueError("repair requires review: donor/edge membership or another party changed")
    old = next(n for n in before["nodes"] if n["id"] == "party:Greens")
    new = next(n for n in after["nodes"] if n["id"] == "party:Greens")
    result = copy.deepcopy(graph)
    party = next(n for n in result["nodes"] if n["id"] == "party:Greens")
    bad = [r for r in rows if r["Recipient"] == RECIPIENT]
    affected_years = {au_financial_year(parse_date(r["Date Gift Made"], ["dmy_dash"]))[:4] for r in bad}
    old_cells = {y: old["byYear"][y] for y in affected_years}
    new_cells = {y: new["byYear"][y] for y in affected_years}
    if all(party["byYear"].get(y) == cell for y, cell in new_cells.items()):
        return result, False
    if any(party["byYear"].get(y) != cell for y, cell in old_cells.items()):
        raise ValueError("published affected-year cells differ from source: review required")
    # Confirm the historical baseline independently of the projection/parser.
    for y, cell in old_cells.items():
        eligible = [r for r in rows if r["Recipient"] in (RECIPIENT, "Queensland Greens") and
                    au_financial_year(parse_date(r["Date Gift Made"], ["dmy_dash"])) == f"{y}-{str(int(y)+1)[2:]}"]
        raw = [Decimal(r["Gift value"]) for r in eligible]
        if cell != [round(sum(raw)), len(raw)]:
            raise ValueError("historical Greens source cell does not reproduce published baseline")
    for key in ("total", "count"):
        party[key] += new[key] - old[key]
    for y, cell in new_cells.items():
        party["byYear"][y] = cell
    old_meta, new_meta = before["meta"], after["meta"]
    changed_meta = {k for k in old_meta if old_meta[k] != new_meta[k]}
    if changed_meta != {"rows_considered", "rows_used", "political_donation_flag"}:
        raise ValueError(f"unexpected metadata changes: {changed_meta}")
    for key in ("rows_considered", "rows_used"):
        result["meta"][key] += new_meta[key] - old_meta[key]
    for key in old_meta["political_donation_flag"]:
        result["meta"]["political_donation_flag"][key] += new_meta["political_donation_flag"][key] - old_meta["political_donation_flag"][key]
    return result, True


def audit(csv_path, db_path, graph):
    with csv_path.open(encoding="utf-8-sig") as source:
        rows = list(csv.DictReader(source))
    counts = Counter(tuple(sorted(r.items())) for r in rows)
    fixes = []
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as db:
        for line, r in enumerate(rows, 2):
            if r["Recipient"] != RECIPIENT:
                continue
            fixes.append({"source_url": SOURCE_URL, "csv_line": line, "cell": "Recipient", "source_recipient": r["Recipient"],
                          "source_amount_aud": str(Decimal(r["Gift value"])), "source_date": r["Date Gift Made"],
                          "before_recipient_party": "Greens", "after_recipient_party": canonical_party(r["Recipient"])})
        collision = db.execute("SELECT count(*),sum(n-1) FROM (SELECT count(*) n FROM ext_donations WHERE source='qld_ecq' GROUP BY source_record_id HAVING count(*)>1)").fetchone()
    before, after = project(db_path, False), project(db_path, True)
    corrected, changed = repair_graph(graph, before, after, rows)
    old_party = next(n for n in graph["nodes"] if n["id"] == "party:Greens")
    new_party = next(n for n in corrected["nodes"] if n["id"] == "party:Greens")
    report = {"source_url": SOURCE_URL, "register_url": REGISTER_URL,
              "register_cell": "Register of third parties for the 2020 State general election, ref 032",
              "source_csv": csv_path.name, "source_sha256": hashlib.sha256(csv_path.read_bytes()).hexdigest(),
              "source_rows_checked": len(rows), "recipient_mapping_errors": len(fixes),
              "misassigned_aud": str(sum(Decimal(x["source_amount_aud"]) for x in fixes)),
              "published_values": {key: {"before": old_party[key], "after": new_party[key]} for key in ("total", "count", "byYear")},
              "fixes": fixes,
              "open_items": {"qld_identical_source_row_groups": sum(n > 1 for n in counts.values()),
                             "qld_identical_source_rows_beyond_first": sum(n-1 for n in counts.values() if n>1),
                             "qld_content_hash_collision_groups": collision[0], "qld_content_hash_rows_beyond_first": collision[1],
                             "note": "Repeated source rows/content hashes lack transaction IDs: separate gifts cannot safely be deduplicated."},
              "repair_required": changed}
    return report, corrected


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--qld-csv", type=Path, required=True)
    p.add_argument("--db", type=Path, required=True)
    p.add_argument("--graph", type=Path, default=Path("portal/public/graph/money.qld.json"))
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--donor-disclosures", type=Path, help="also check/remove the two reviewed off-map QLD donor records")
    p.add_argument("--fix", action="store_true")
    args = p.parse_args()
    report, corrected = audit(args.qld_csv, args.db, json.loads(args.graph.read_text()))
    if args.donor_disclosures:
        with args.qld_csv.open(encoding='utf-8-sig') as source:
            catalog, removed = repair_donor_catalog(json.loads(args.donor_disclosures.read_text()), list(csv.DictReader(source)))
        report['donor_catalog_removals'] = removed
        if args.fix and removed:
            args.donor_disclosures.write_text(json.dumps(catalog, ensure_ascii=False, separators=(',', ':')) + '\n')
    report["repair_applied"] = args.fix and report["repair_required"]
    if report["repair_applied"]:
        args.graph.write_text(json.dumps(corrected, ensure_ascii=False, separators=(",", ":")) + "\n")
    args.out.write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
