"""Provisional member ids that a reviewed correction ties to the person's OpenAustralia id.

A senator or member who arrives before OpenAustralia lists them gets a provisional id from their
APH Handbook PHID ('aph_25813'). Once OpenAustralia assigns the person id ('11065') the members
table can hold both rows for one person, and every export keyed on the id splits them: the
electorate release and the interests register filed Vanessa Bleyer under aph_25813 while the
roster has 11065 (members-electorates-012, registers-008). scripts/corrections/member-ids.json
holds the reviewed pairs, each with its source; nothing here guesses one from a name.

Readers: parli/ingest/electorates.py (the federal roster snapshot),
scripts/export_electorates.py (previously published bundles), and scripts/export_interests.py.
"""
import copy
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scripts.corrections import apply as corrections  # noqa: E402

DATASET = "member-ids"


def aliases(entries=None):
    """{provisional id: OpenAustralia id} from the reviewed corrections."""
    entries = corrections.load(DATASET) if entries is None else entries
    return {e["id"]: e["to"] for e in entries if e["field"] == "person_id"}


def canonical(person_id, entries=None):
    """The OpenAustralia id for a reviewed provisional id; any other id unchanged."""
    return aliases(entries).get(str(person_id), person_id) if person_id is not None else None


def members(rows, entries=None):
    """members-table rows with reviewed provisional ids re-keyed, and the twin rows this makes merged.

    Two rows merge only when the re-keyed id, name, chamber and electorate all agree; the merged row
    keeps the first non-empty value of each field in input order (so a provisional row's entry date
    survives). Rows the corrections do not name pass through untouched."""
    entries = corrections.load(DATASET) if entries is None else entries
    present = {str(r.get("person_id")) for r in rows}
    rows = [dict(r) for r in rows]
    for r in rows:
        r["person_id"] = str(r.get("person_id"))
    corrections.apply(DATASET, rows, key="person_id", entries=[e for e in entries if e["id"] in present])
    reviewed = set(aliases(entries).values())
    out, seen = [], {}
    for r in rows:
        key = (r["person_id"], r.get("full_name"), r.get("chamber"), r.get("electorate"))
        if r["person_id"] in reviewed and key in seen:
            kept = seen[key]
            for field, value in r.items():
                if kept.get(field) in (None, "") and value not in (None, ""):
                    kept[field] = value
            continue
        seen[key] = r
        out.append(r)
    return out


def electorate_bundle(bundle, entries=None):
    """Re-key a previously published bundle with the same reviewed ids as a fresh build.

    Republish reads reference.json rather than Builder.legacy(), so it must apply
    these pairs too. All person foreign keys move together. A canonical twin may
    merge only when its name, jurisdiction and other scalar values agree; an
    unexpected collision stops publication without changing the input bundle.
    """
    from parli.electorates import fold, stable_id

    out = copy.deepcopy(bundle)
    rekeys = {}
    by_id = {p["person_id"]: p for p in out.get("people", [])}
    for before, after in aliases(entries).items():
        for old_id, person in list(by_id.items()):
            if person.get("legacy_person_id") != before:
                continue
            new_id = stable_id("person", "opax:" + after)
            updated = dict(person, person_id=new_id, legacy_person_id=after)
            twin = by_id.get(new_id)
            if twin and twin is not person:
                if (fold(twin["name"]), twin.get("jurisdiction")) != (fold(person["name"]), person.get("jurisdiction")):
                    raise ValueError(f"Reviewed member id {before} conflicts with {after}'s identity")
                for key, value in updated.items():
                    if key in ("aliases", "sources"):
                        twin[key] = sorted(set(twin.get(key, [])) | set(value))
                    elif twin.get(key) in (None, ""):
                        twin[key] = value
                    elif twin[key] != value:
                        raise ValueError(f"Reviewed member id {before} conflicts with {after}'s {key}")
            else:
                by_id[new_id] = updated
            if old_id != new_id:
                del by_id[old_id]
            rekeys[old_id] = new_id
    if not rekeys:
        return out
    out["people"] = sorted(by_id.values(), key=lambda p: p["person_id"])
    for row in out.get("terms", []):
        row["person_id"] = rekeys.get(row["person_id"], row["person_id"])
    for contest in out.get("contests", []):
        for candidate in contest.get("candidates", []):
            if candidate.get("person_id") in rekeys:
                candidate["person_id"] = rekeys[candidate["person_id"]]
    for roster in out.get("rosters", []):
        seen = {}
        for member in roster.get("members", []):
            member["person_id"] = rekeys.get(member["person_id"], member["person_id"])
            pid = member["person_id"]
            if pid in seen and seen[pid] != member:
                raise ValueError(f"Reviewed member id has conflicting roster entries: {pid}")
            seen[pid] = member
        roster["members"] = list(seen.values())
    return out
