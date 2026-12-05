#!/usr/bin/env python3
"""Validate/import/export electorate reference data without touching legacy tables.

python scripts/export_electorates.py --bundle bundle.json --out-dir portal/public/electorates
python scripts/export_electorates.py --bundle bundle.json --db reference.db --out-dir portal/public/electorates
python scripts/export_electorates.py --republish --out-dir portal/public/electorates

Every export reads the reviewed dissolution records (scripts/hubs/electorate-dissolutions.json) into
the bundle: parli.electorates.dissolved_for then writes dissolved_for on each row of a dissolved house.

--republish needs no bundle, database or network. It reads the bundle the published release carries
(its reference.json), applies today's dissolution records, and publishes a new release only when a
row's dissolved_for or the records themselves changed; otherwise it leaves every file alone. The
nightly runs it (scripts/vm/nightly.sh), so the field appears on the day a house is dissolved and
clears on the night the post-result roster reload is in the published bundle, with no hand export.

Every export also applies the reviewed roster corrections (scripts/corrections/electorate-rosters.json,
read scripts/corrections/README.md): one member's party on one dated roster, each with its source.
A correction the bundle already carries is left alone, so a republish applies each one once and the
nightly after it changes nothing. One for a roster this bundle does not hold (a fresh roster export
has new roster ids) is not applied and is reported on a line of its own, never fatal to the nightly.
One whose roster is here but whose member is gone, or whose party is neither the reviewed `from` nor
`to`, stops the export. They exist for a party the members table has not caught up with: when the
database is corrected and a fresh roster exported, delete the entries.

Reviewed provisional member ids (scripts/corrections/member-ids.json) are also
canonicalised before every export, including republish: the people record and
its roster, service and candidacy references move to the same OpenAustralia id
the fresh snapshot builder uses. Existing immutable releases remain unchanged.
"""
from __future__ import annotations
import argparse
import json
import sqlite3
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import sys as _donor_sys
from pathlib import Path as _DonorPath
_donor_sys.path.insert(0, str(_DonorPath(__file__).resolve().parents[1]))
from parli.electorates import (TABLES, apply_vacancies, canonical_json, covered_by_dissolution, dissolved_for, export_bundle,
                               import_bundle, read_bundle)
from scripts.corrections import apply as corrections
from scripts.member_ids import electorate_bundle

ROSTER_CORRECTIONS = "electorate-rosters"

DISSOLUTIONS = Path(__file__).resolve().parent / "hubs" / "electorate-dissolutions.json"
VACANCIES = Path(__file__).resolve().parent / "hubs" / "electorate-vacancies.json"
# The Ask gold cases quote the release they were computed from (scripts/agentic_ask_electorates_gold.mjs);
# a republish changes no value they read, only that id, so it is carried forward with the release.
GOLD = Path(__file__).resolve().parents[1] / "portal" / "test" / "fixtures" / "agentic-ask-gold.json"


def load_dissolutions(path: Path) -> list[dict]:
    """The reviewed records, each with its election day and source link read from its election file."""
    records = []
    for row in json.loads(path.read_text())["dissolutions"]:
        election = json.loads((path.parent / row["election"]).read_text())
        record = {"jurisdiction": row["jurisdiction"], "chamber": row["chamber"],
                  "dissolved_on": row["dissolved_on"], "election_day": election["election_day"],
                  "source_url": election["sources"][row["source"]]}
        # Reviewed, set by hand after the declaration: the day the parliament's member list is the new
        # house. Carried only once set, so a record without it publishes exactly as before.
        if row.get("seated_on"):
            record["seated_on"] = row["seated_on"]
        records.append(record)
    return sorted(records, key=lambda r: (r["jurisdiction"], r["chamber"], r["election_day"]))


def load_vacancies(path: Path) -> list[dict]:
    """The reviewed vacancy records, as parli.electorates.apply_vacancies reads them."""
    return json.loads(path.read_text())["vacancies"]


def expected_dissolved_for(bundle: dict, on: str) -> dict[str, str | None]:
    """dissolved_for for every seat the bundle's dissolution records speak for, as an export on `on` writes it."""
    elections = {e["election_id"]: e for e in bundle.get("elections", [])}
    out = {}
    for e in bundle["electorates"]:
        if not covered_by_dissolution(e, bundle.get("dissolutions", [])):
            continue
        eid = e["electorate_id"]
        contests = [dict(c, election=elections[c["election_id"]]) for c in bundle.get("contests", []) if c["electorate_id"] == eid]
        rosters = sorted((r for r in bundle.get("rosters", []) if r["electorate_id"] == eid),
                         key=lambda r: (r["as_of"], r.get("priority", 0)), reverse=True)
        out[eid] = dissolved_for(e, bundle["dissolutions"], contests, rosters[0] if rosters else None, on)
    return out


def correct_rosters(bundle: dict, entries: list[dict] | None = None) -> tuple[list[dict], list[dict]]:
    """Apply the reviewed roster corrections to the bundle's rosters: (entries applied, entries with no roster here).

    An entry whose field already holds `to` is done (a republish reads a bundle that carries it) and is
    skipped. An entry for a roster the bundle does not hold is returned apart, unapplied. Every other
    entry goes through scripts/corrections/apply.py, all or none: a member that is gone, or a party
    that is neither `from` nor `to`, raises CorrectionError."""
    entries = corrections.load(ROSTER_CORRECTIONS) if entries is None else entries
    rosters = {r["roster_id"]: r for r in bundle.get("rosters", [])}
    absent = [e for e in entries if e["id"] not in rosters]
    pending = [e for e in entries if e["id"] in rosters and corrections._get(rosters[e["id"]], e["field"]) != e["to"]]
    applied = corrections.apply(ROSTER_CORRECTIONS, rosters, entries=pending) if pending else []
    return applied, absent


def report_corrections(applied: list[dict], absent: list[dict]) -> None:
    for entry in applied:
        print(f"Roster correction applied: {entry['id']} {entry['field']} ({entry['finding']})")
    for entry in absent:
        print(f"Roster correction not applied, its roster is not in this bundle: {entry['id']} ({entry['finding']}); "
              f"review scripts/corrections/{ROSTER_CORRECTIONS}.json")


OVERDUE_DAYS = 28


def overdue_dissolutions(out_dir: Path, as_of: str, days: int = OVERDUE_DAYS) -> list[str]:
    """Houses still published as dissolved more than `days` after their election day: one line each.

    A reminder, never a failure. A state house clears only when a person records `seated_on` and the
    post-result roster is exported (parli.electorates.dissolved_for), so a forgotten record would
    leave the app drawing "Assembly dissolved" for good."""
    manifest = json.loads((out_dir / "manifest.json").read_text())
    # The index is read by the pointer every release carries, so a release with no bundle of its own
    # (republish leaves those alone too) is read the same way: it has no dissolved rows to report.
    # index_url is a site path (/electorates/releases/<id>/index.json); its part from "releases/" on is
    # the file under out_dir, whatever out_dir is called.
    index = out_dir / "releases" / manifest["index_url"].split("/releases/", 1)[1]
    rows = json.loads(index.read_text())["electorates"]
    today = date.fromisoformat(as_of)
    lines = []
    for day in sorted({row["dissolved_for"] for row in rows if row.get("dissolved_for")}):
        late = (today - date.fromisoformat(day)).days
        if late <= days:
            continue
        seats = [row for row in rows if row.get("dissolved_for") == day]
        houses = sorted({row["chamber"] for row in seats})
        lines.append(f"{len(seats)} seats of {', '.join(houses)} are still published as dissolved {late} days after the "
                     f"{day} election: record seated_on in scripts/hubs/electorate-dissolutions.json and export the "
                     "post-result roster")
    return lines


def republish(out_dir: Path, dissolutions: list[dict], as_of: str, gold: Path | None = None,
              vacancies: list[dict] | None = None) -> dict | None:
    """Publish a new release from the published bundle when the dissolution state changed, a reviewed
    roster correction applies or a vacancy record changed the bundle; None when none did."""
    manifest = json.loads((out_dir / "manifest.json").read_text())
    if not manifest.get("reference_url"):
        return None  # a release with no bundle to republish from
    release = out_dir / "releases" / manifest["release_id"]
    bundle = json.loads((release / "reference.json").read_text())
    published = {row["electorate_id"]: row["dissolved_for"]
                 for row in json.loads((release / "index.json").read_text())["electorates"] if "dissolved_for" in row}
    current = electorate_bundle({**bundle, "dissolutions": dissolutions})
    if not dissolutions:
        current.pop("dissolutions")
    corrected, absent = correct_rosters(current)
    report_corrections(corrected, absent)
    current = apply_vacancies(current, vacancies or [])
    rows = lambda b: canonical_json({name: sorted(b.get(name, []), key=lambda r: r[key]) for name, (key, _) in TABLES.items()}  # noqa: E731
                                    | {"coverage": b.get("coverage")})
    if (not corrected and bundle.get("dissolutions", []) == dissolutions and published == expected_dissolved_for(current, as_of)
            and rows(bundle) == rows(current)):
        return None
    new = export_bundle(current, out_dir, generated=as_of)
    if gold and gold.is_file():
        text = gold.read_text()
        gold.write_text(text.replace(f'"release_id": "{manifest["release_id"]}"', f'"release_id": "{new["release_id"]}"'))
    return new


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--bundle", type=Path)
    p.add_argument("--db", type=Path)
    p.add_argument("--republish", action="store_true")
    p.add_argument("--overdue", action="store_true",
                   help="print a line for each house still published as dissolved four weeks after its election day")
    p.add_argument("--dissolutions", type=Path, default=DISSOLUTIONS)
    p.add_argument("--vacancies", type=Path, default=VACANCIES)
    p.add_argument("--out-dir", type=Path, default=Path("portal/public/electorates"))
    p.add_argument("--as-of", default=date.today().isoformat())
    args = p.parse_args()
    dissolutions = load_dissolutions(args.dissolutions) if args.dissolutions.is_file() else []
    vacancies = load_vacancies(args.vacancies) if args.vacancies.is_file() else []
    if args.overdue:
        for line in overdue_dissolutions(args.out_dir, args.as_of):
            print(line)
        return
    if args.republish:
        if args.bundle or args.db:
            p.error("--republish reads the published release; it takes no --bundle or --db")
        manifest = republish(args.out_dir, dissolutions, args.as_of, GOLD, vacancies)
        print(f"Republished electorate references: {manifest['release_id']}" if manifest
              else "Electorate references unchanged: no dissolution began or cleared, no roster or member-id correction to apply, no vacancy record changed")
        return
    if not args.bundle and not args.db:
        p.error("--bundle, --db or --republish is required")
    bundle = json.loads(args.bundle.read_text()) if args.bundle else None
    if bundle is not None and dissolutions:
        bundle["dissolutions"] = dissolutions
    if args.db:
        with sqlite3.connect(args.db) as db:
            if bundle:
                import_bundle(db, bundle, imported_at=args.as_of, source=str(args.bundle))
            bundle = read_bundle(db)
            if dissolutions:
                bundle["dissolutions"] = dissolutions
    bundle = electorate_bundle(bundle)
    report_corrections(*correct_rosters(bundle))
    bundle = apply_vacancies(bundle, vacancies)
    manifest = export_bundle(bundle, args.out_dir, generated=args.as_of)
    print(f"Published {len(bundle['electorates'])} electorate references: {manifest['release_id']}")


if __name__ == "__main__":
    main()
