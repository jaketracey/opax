#!/usr/bin/env python3
"""Sanity-check the data files the nightly refresh is about to commit.

    python3 scripts/vm/validate_data.py bills votes corpus wrangler
    python3 scripts/vm/validate_data.py money grants suppliers access expenses interests
    python3 scripts/vm/validate_data.py fits speakers people pay discovery

Each named group is checked independently; exit status is the number of failing
groups (0 = all good) and each failure prints one line beginning "FAIL <group>".
The nightly script reverts a failing group to HEAD and carries on with the rest,
so a bad export never reaches the site but a good one is not held up by it.

  bills     index.json parses, count matches its array, every listed bill has a file
            whose key matches its name, no bill file is unparseable, and the index has
            not lost more than 2% of HEAD's bills
  votes     schema-1 mobile contract, allowed person fields, non-empty, and at least half HEAD's size
  divisions no missing pinned files, explicit refresh/member coverage, no member regression
  seovotes  separate OPAX-only schema, bounded recent records, no coverage shrink
  evidence  complete static export, retained entity/excerpt IDs, 98% counts, fixed byte budget
  corpus    corpus.json parses; its breakdown sums to expected_resources; the version is a date
  wrangler  portal/wrangler.jsonc carries exactly two CACHE_EPOCH values, both non-empty

The groups below share one shape: every file parses, is non-empty and carries its required
keys; each count named for it (an array or object length, or a meta count) is positive and
not under a fraction of HEAD's (the *_MIN_RATIO constants below; growth always passes); a file
that HEAD has and the working tree lacks is an error ("deleted"). Where HEAD lacks a file only
the absolute checks apply. For a directory of shards, the file count is held to HEAD's the same
way and every file that `git status` shows as changed or added must parse.

  money      graph/money.json, plus money.qld/vic/tas.json where they exist: meta, nodes, edges
  grants     graph/grants.federal.json: meta, agencies, programs, recipients; grants/federal
             shard-NN.json files match meta.shards, every listed program has its programs/ file,
             each electorate has a positive grant count and complete seats/ pages matching its total/count and index metadata,
             and every federal id in grants/program-notes.json is still in programs[] (the rule
             portal/test/program-notes.test.mjs enforces)
  suppliers  suppliers.json and agencies.json; the suppliers/ and agencies/ shard directories
  access     access.json: meta, donors, ministers, aliases; a new export dates no meeting
             after its own generated date
  expenses   expenses.json: meta, names, people, and meta.rows; in a new export each person's
             by_category plus net_adjustments reconciles with their total within rounding
  interests  interests/index.json (_meta, _by_name, people), a file for every person it lists,
             and the per-person files; a changed person file publishes no nil answer ("No", ".")
             or lone share fragment ("100%") as an interest
  fits       fits.json: meta, by_entity, people; in a new export an inverted from/to carries date_note
  speakers   speakers.json: a non-empty array
  people     parliamentarians.json: meta, people
  firsts     people/firsts.json: schema, people in the roster, no fact marked first without an entry date in the record
  pay        pay.json: meta, base, offices, current, names, people
  discovery  discovery.json: signals, coverage, methodology, generated_at
  taxcharity entities/tax-charity: index.json (meta.counts, sources, caveats; the ABN counts held), names.json
             (by_name), and the <dd>.json shards by the last two digits of the ABN

  electorates electorates/manifest.json: every release file it lists exists with its sha256; no OPAX
             person id is held by two people; every elected candidacy names its person; dissolved_for on
             the index and detail rows is exactly what the release's own bundle and its reviewed
             dissolution records give (the nightly republishes it: export_electorates.py --republish)
"""
import datetime
import importlib.util
import json
import math
import os
import re
import subprocess
import sys
import tarfile
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
BILLS = ROOT / "portal" / "public" / "bills"
PUBLIC = "portal/public"  # repo-relative, for git and for the helpers below

# Smallest acceptable new/HEAD ratio for the counts each group checks: under ratio * HEAD's
# figure the group fails and the nightly reverts it. Tune here.
MONEY_MIN_RATIO = 0.80         # nodes and edges in each graph/money*.json
GRANTS_MIN_RATIO = 0.80        # programs, recipients, agencies in graph/grants.federal.json
GRANTS_FILES_MIN_RATIO = 0.90  # shards and programs; seat pages reconcile exactly with the index
SUPPLIERS_MIN_RATIO = 0.95     # suppliers in suppliers.json (supplier_count too)
AGENCIES_MIN_RATIO = 0.90      # agencies in agencies.json
SHARDS_MIN_RATIO = 0.90        # files under suppliers/ and agencies/
ACCESS_MIN_RATIO = 0.80        # donors, ministers, aliases
EXPENSES_MIN_RATIO = 0.95      # people, names, rows: expenses only grow
INTERESTS_MIN_RATIO = 0.90     # people in the index, and files in interests/
FITS_MIN_RATIO = 0.80          # by_entity, people
SPEAKERS_MIN_RATIO = 0.95      # speakers
PEOPLE_MIN_RATIO = 0.95        # people in parliamentarians.json
FIRSTS_MIN_RATIO = 0.90        # people in people/firsts.json
FIRSTS_MIN_PEOPLE = 500        # ... and never fewer than this in an export (the roster holds about 1,560)
PAY_MIN_RATIO = 0.80           # base, offices, current, names, people
DISCOVERY_MIN_RATIO = 0.80     # signals, methodology
TAXCHARITY_MIN_RATIO = 0.90    # ABNs written, charity/AIS/ATO matches, by_name keys, and the shard files


def head_bytes(rel: str) -> bytes | None:
    r = subprocess.run(["git", "show", f"HEAD:{rel}"], cwd=ROOT, capture_output=True)
    return r.stdout if r.returncode == 0 else None


_MISSING = object()


def _get(doc, path: str):
    """The value at a dotted path through nested objects ("" is the document itself), or _MISSING."""
    for part in filter(None, path.split(".")):
        if not isinstance(doc, dict) or part not in doc:
            return _MISSING
        doc = doc[part]
    return doc


def _count(doc, path: str) -> int | None:
    """len() of the array or object at path, or the integer itself (a meta count); None if it is neither."""
    v = _get(doc, path)
    if isinstance(v, (list, dict)):
        return len(v)
    return v if isinstance(v, int) and not isinstance(v, bool) else None


def _tolerance(errs: list[str], name: str, new: int, old: int | None, ratio: float) -> None:
    """Flag new when it is under ratio * old. No HEAD figure (or a zero one) leaves nothing to compare with."""
    if old and new < old * ratio:
        errs.append(f"{name} fell from {old:,} to {new:,}, under {ratio:.0%} of HEAD")


def _load_json(rel: str):
    """(document, None) for a JSON file that parses and is non-empty; (None, error) otherwise."""
    p = ROOT / rel
    if not p.is_file():
        return None, (f"{rel} deleted (HEAD has it)" if head_bytes(rel) is not None else f"{rel} missing")
    try:
        doc = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        return None, f"{rel} unreadable: {e}"
    return (doc, None) if doc else (None, f"{rel} is empty")


def _check_json(rel: str, keys=(), counts=(), ratio: float = 0.8, optional: bool = False) -> list[str]:
    """One data file: parses, non-empty, every dotted path in keys present, and every path in counts a
    positive count that is not under ratio * HEAD's. optional forgives a file that is neither on disk
    nor in HEAD; one that HEAD has must still be there."""
    if optional and not (ROOT / rel).exists() and head_bytes(rel) is None:
        return []
    doc, err = _load_json(rel)
    if err:
        return [err]
    errs = [f"{rel} lacks {k!r}" for k in keys if _get(doc, k) is _MISSING]
    old_raw = head_bytes(rel)
    try:
        old = json.loads(old_raw) if old_raw else None
    except ValueError:
        old = None
    for path in counts:
        label = f"{rel} {path or 'rows'}"
        n = _count(doc, path)
        if n is None:
            errs.append(f"{label} is not an array, object or count")
        elif n == 0:
            errs.append(f"{label} is empty")
        elif old is not None:
            _tolerance(errs, label, n, _count(old, path), ratio)
    return errs


def _head_names(rel_dir: str, pattern: str) -> list[str] | None:
    """Names of the files directly under rel_dir in HEAD that fully match pattern; None if HEAD lacks the dir."""
    r = subprocess.run(["git", "ls-tree", "-z", "--name-only", "HEAD", f"{rel_dir}/"], cwd=ROOT,
                       capture_output=True, text=True)
    names = [Path(n).name for n in r.stdout.split("\0") if n]
    return [n for n in names if re.fullmatch(pattern, n)] if r.returncode == 0 and names else None


def _changed(rel_dir: str, pattern: str) -> list[str]:
    """Files under rel_dir that the working tree changed or added (not deleted), as paths relative to
    rel_dir, whose relative path fully matches pattern."""
    out = subprocess.run(["git", "status", "--porcelain", "-z", "--untracked-files=all", "--", rel_dir], cwd=ROOT,
                         capture_output=True, text=True).stdout
    entries, found, i = out.split("\0"), [], 0
    while i < len(entries):
        entry, i = entries[i], i + 1
        if len(entry) < 4:
            continue
        code, path = entry[:2], entry[3:]
        if code[0] in "RC":
            i += 1  # a rename or copy is followed by its source path
        rel = path[len(rel_dir) + 1:]
        if "D" not in code and re.fullmatch(pattern, rel) and (ROOT / path).is_file():
            found.append(rel)
    return found


def _check_dir(rel_dir: str, pattern: str, ratio: float) -> list[str]:
    """A directory of shard files: some match pattern, no fewer than ratio * HEAD's count, and every one
    the working tree changed or added parses and is non-empty."""
    errs: list[str] = []
    d = ROOT / rel_dir
    now = [f.name for f in d.iterdir() if f.is_file() and re.fullmatch(pattern, f.name)] if d.is_dir() else []
    if not now:
        errs.append(f"{rel_dir}/ has no files matching {pattern}")
    else:
        was = _head_names(rel_dir, pattern)
        _tolerance(errs, f"{rel_dir}/ file count", len(now), len(was) if was else None, ratio)
    for name in _changed(rel_dir, pattern):
        _, err = _load_json(f"{rel_dir}/{name}")
        if err:
            errs.append(err)
            if len(errs) > 10:
                break
    return errs


BILL_STATUSES = {"before_parliament", "passed", "lapsed", "negatived", "exposure_draft"}
BILL_HOUSES = {"representatives", "senate", None}
_ENTITY = re.compile(r"&(#\d+|#x[0-9a-f]+|[a-z]+);", re.I)


def bill_doc_errors(doc: dict, parties: frozenset | set | None = None) -> list[str]:
    """Shape rules for one published bill (bills-001/002/004/007/012)."""
    if parties is None:
        from scripts.export_bills import PUBLISHED_PARTIES as parties
    key, errs = doc.get("key"), []
    if doc.get("status") not in BILL_STATUSES:
        errs.append(f"{key}: status {doc.get('status')!r} is not in the published vocabulary")
    labels = [("sponsor_party", doc.get("sponsor_party"))] + [
        (f"sponsors[{i}].party", s.get("party")) for i, s in enumerate(doc.get("sponsors") or [])
        if isinstance(s, dict)]
    for field, party in labels:
        if party is not None and party not in parties:
            errs.append(f"{key}: {field} {party!r} is not a known party")
    texts = [doc.get("sponsor")] + [s.get("name") for s in doc.get("sponsors") or [] if isinstance(s, dict)]
    if any(isinstance(t, str) and _ENTITY.search(t) for t in texts + [p for _, p in labels]):
        errs.append(f"{key}: HTML entity in a sponsor name or party")
    if isinstance(doc.get("portfolio"), str) and doc["portfolio"].lstrip().startswith("(s)"):
        errs.append(f"{key}: private member's sponsors published as the portfolio")
    houses = {d.get("house") for d in doc.get("key_dates") or [] if isinstance(d, dict)}
    if houses - BILL_HOUSES:
        errs.append(f"{key}: key_dates house {sorted(map(str, houses - BILL_HOUSES))} is not a chamber")
    return errs


def check_bills() -> list[str]:
    errs: list[str] = []
    try:
        index = json.loads((BILLS / "index.json").read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        return [f"index.json unreadable: {e}"]
    rows = index.get("bills")
    if not isinstance(rows, list) or not rows:
        return ["index.json has no bills"]
    if index.get("count") != len(rows):
        errs.append(f"index count {index.get('count')} != {len(rows)} rows")
    old = head_bytes("portal/public/bills/index.json")
    if old:
        try:
            was = len(json.loads(old).get("bills", []))
            if was and len(rows) < was * 0.98:
                errs.append(f"index shrank from {was} to {len(rows)} bills")
        except ValueError:
            pass
    keys = [r.get("key") for r in rows]
    if len(set(keys)) != len(keys):
        errs.append("duplicate keys in index.json")
    for key in keys:
        if not (BILLS / f"{key}.json").exists():
            errs.append(f"index lists {key} but {key}.json is missing")
            if len(errs) > 10:
                break
    changed = subprocess.run(["git", "status", "--porcelain", "--", "portal/public/bills"], cwd=ROOT,
                             capture_output=True, text=True).stdout.splitlines()
    for line in changed:
        path = line[3:].strip().strip('"')
        if not path.endswith(".json") or path.endswith("/index.json") or line.startswith(" D") or line.startswith("D"):
            continue
        p = ROOT / path
        try:
            doc = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError) as e:
            errs.append(f"{p.name} unreadable: {e}")
            continue
        if doc.get("key") != p.stem:
            errs.append(f"{p.name} carries key {doc.get('key')!r}")
        errs.extend(bill_doc_errors(doc))
        if len(errs) > 10:
            break
    return errs


def check_votes() -> list[str]:
    p = ROOT / "portal" / "public" / "votes.json"
    try:
        raw = p.read_bytes()
        data = json.loads(raw)
    except (OSError, ValueError) as e:
        return [f"votes.json unreadable: {e}"]
    if not data:
        return ["votes.json is empty"]
    if type(data.get("_meta", {}).get("schema")) is not int or data['_meta']['schema'] != 1:
        return ["votes.json must retain mobile schema 1"]
    allowed = {"name", "party", "jurisdiction", "house", "ayes", "noes", "divisions_total", "years", "for", "against"}
    for key, person in data.items():
        if key.startswith("_"):
            continue
        if not isinstance(person, dict) or set(person) - allowed or not person.get("name") \
                or not isinstance(person.get("for"), list) or not isinstance(person.get("against"), list):
            return [f"votes.json record {key} violates the shipped person shape"]
    old = head_bytes("portal/public/votes.json")
    if old and len(raw) < len(old) * 0.5:
        return [f"votes.json is {len(raw):,} bytes, under half of HEAD's {len(old):,}"]
    return []


def check_seovotes() -> list[str]:
    rel = f"{PUBLIC}/seo/recent-votes.json"
    data, error = _load_json(rel)
    if error:
        return [error]
    meta, people = data.get("_meta", {}), data.get("people")
    if meta.get("schema") != 1 or meta.get("source") != "opax-parli-db" or meta.get("limit") != 10 \
            or not isinstance(people, dict) or meta.get("person_count") != len(people) \
            or meta.get("coverage") != ("recorded" if people else "unavailable"):
        return ["separate recent-vote export lacks its explicit OPAX schema/coverage"]
    previous = head_bytes(rel)
    old = json.loads(previous).get("people", {}) if previous else {}
    for key in old:
        if key not in people:
            return [f"SEO recorded-vote identity {key} lost"]
    for key, person in people.items():
        rows = person.get("recent", [])
        if not person.get("name") or not person.get("jurisdiction") or not 1 <= len(rows) <= 10 \
                or len({r.get('division_id') for r in rows}) != len(rows):
            return [f"SEO recorded-vote person {key} invalid"]
        for row in rows:
            if not re.fullmatch(r"[a-zA-Z0-9_-]{1,180}", row.get("division_id", "")) \
                    or row.get("division_slug") != f"division-{row['division_id']}" \
                    or not row.get("title") or not re.fullmatch(r"\d{4}-\d\d-\d\d", row.get("date", "")) \
                    or row.get("vote") not in ("aye", "no", "paired", "abstain", "abstention") \
                    or not re.match(r"https?://", row.get("source_url") or ""):
                return [f"SEO recorded-vote row for {key} invalid"]
        old_rows = old.get(key, {}).get("recent", [])
        if len(rows) < len(old_rows) or old_rows and max(r['date'] for r in rows) < max(r['date'] for r in old_rows):
            return [f"SEO recorded-vote coverage for {key} regressed"]
    return []


def division_record_rules(record: dict, keys: set, reviewed: dict, office_codes, placeholders) -> list[str]:
    """Publication rules every division shard keeps (scripts/division_rules.py):
    no presiding-officer code as a party, no TVFY placeholder as the question, a
    result that agrees with the tally where the tally settles it (a Senate tie
    is negative, Constitution s 23; House and state ties need the casting vote
    and are not checked), duplicate_of naming a published division, and every
    carried correction matching scripts/corrections/divisions.json or an
    exact recount proof in scripts/evidence/division-tallies.json."""
    from scripts import division_tallies
    key, errs = record.get("key"), []
    if any(str(m.get("party") or "").strip().casefold() in office_codes for m in record.get("members", [])):
        errs.append(f"division {key} publishes an office code as a party")
    if isinstance(record.get("question"), str) and record["question"].strip() in placeholders:
        errs.append(f"division {key} publishes a placeholder question")
    meta = record.get("_meta", {})
    ayes, noes, result = record.get("ayes"), record.get("noes"), record.get("result")
    # A refresh-retained shard keeps the previously published body, so its tally is
    # re-ingested in wave 2 rather than failing (and reverting) the whole group here.
    if type(ayes) is int and type(noes) is int and result in ("affirmative", "negative") \
            and not meta.get("refresh_retained"):
        senate = record.get("jurisdiction") == "federal" and record.get("house") == "senate"
        expected = "affirmative" if ayes > noes else "negative" if ayes < noes or senate else None
        if expected and result != expected:
            errs.append(f"division {key} result {result} disagrees with its tally {ayes}-{noes}")
    if meta.get("duplicate_of") and (meta["duplicate_of"] == key or meta["duplicate_of"] not in keys):
        errs.append(f"division {key} duplicate_of does not name another published division")
    for c in meta.get("corrections", []):
        entry = reviewed.get((key, c.get("field")))
        legacy = entry and all(entry.get(f) == c.get(f) for f in ("from", "to", "evidence_url", "finding", "reviewed"))
        if not legacy and not division_tallies.reviewed_correction(record, c):
            errs.append(f"division {key} carries a {c.get('field')} correction not in scripts/corrections/divisions.json "
                        "and not proved by scripts/evidence/division-tallies.json")
    return errs


def check_divisions() -> list[str]:
    directory = f"{PUBLIC}/divisions"
    data, error = _load_json(f"{directory}/index.json")
    if error:
        return [error]
    rows = data.get("divisions", [])
    coverage = data.get("coverage", {})
    if data.get("schema") != 2 or not rows or data.get("count") != len(rows) \
            or "retained_count" not in coverage or "retained_by_reason" not in coverage:
        return ["division index lacks explicit refresh coverage/counts"]
    retained = sum(bool(row.get("refresh_retained")) for row in rows)
    if retained != coverage["retained_count"]:
        return ["division refresh coverage flag/count mismatch"]
    filenames = {f"{row.get('slug')}.json" for row in rows}
    previous = set(_head_names(directory, r"division-[a-zA-Z0-9_-]+\.json") or [])
    if previous - filenames:
        return ["division index lost pinned records"]
    errs = []
    spec = importlib.util.spec_from_file_location('seo_division_guard', ROOT / 'scripts/export_division_pages.py')
    guard = importlib.util.module_from_spec(spec); spec.loader.exec_module(guard)
    reviewed = {(e["id"], e["field"]): e for e in guard.load_corrections(guard.CORRECTIONS)}
    office_codes = {code.casefold() for code in guard.rules.OFFICE_MARKERS}
    if any(str(t.get("party") or "").strip().casefold() in office_codes
           for row in rows for t in row.get("party_tallies", [])):
        return ["division index publishes an office code as a party"]
    keys = {row.get("key") for row in rows}
    changed = set(_changed(directory, r"division-[a-zA-Z0-9_-]+\.json"))
    for row in rows:
        slug = row.get("slug", "")
        if not re.fullmatch(r"division-[a-zA-Z0-9_-]{1,180}", slug):
            return ["invalid division slug"]
        rel = f"{directory}/{slug}.json"
        record, error = _load_json(rel)
        if error:
            errs.append(error); continue
        meta = record.get("_meta", {})
        if record.get("slug") != slug or record.get("key") != row.get("key") \
                or meta.get("member_coverage") not in ("recorded", "partial", "unavailable") \
                or row.get("member_coverage") != meta.get("member_coverage") \
                or row.get("member_count") != len(record.get("members", [])) \
                or bool(row.get("refresh_retained")) != bool(meta.get("refresh_retained")):
            errs.append(f"division {slug} identity/member coverage mismatch")
        errs.extend(division_record_rules(record, keys, reviewed, office_codes, guard.rules.PLACEHOLDER_QUESTIONS))
        if slug + '.json' in changed:
            raw = head_bytes(rel)
            old = json.loads(raw) if raw else {}
            if old and guard.degradation_reason(record, old):
                errs.append(f"division {slug} regressed pinned evidence")
        if len(errs) >= 10:
            break
    return errs


def check_corpus() -> list[str]:
    try:
        c = json.loads((ROOT / "portal" / "public" / "corpus.json").read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        return [f"corpus.json unreadable: {e}"]
    errs = []
    if not re.fullmatch(r"\d{4}-\d\d-\d\d", str(c.get("version", ""))):
        errs.append(f"version {c.get('version')!r} is not a date")
    if sum(c.get("expected_resources_breakdown", {}).values()) != c.get("expected_resources"):
        errs.append("expected_resources_breakdown does not sum to expected_resources")
    if c.get("collected_speeches") != c.get("refresh", {}).get("resource_counts", {}).get("speech"):
        errs.append("collected_speeches disagrees with resource_counts.speech")
    return errs


def check_wrangler() -> list[str]:
    text = (ROOT / "portal" / "wrangler.jsonc").read_text(encoding="utf-8")
    vals = re.findall(r'"CACHE_EPOCH"\s*:\s*"([^"]*)"', text)
    if len(vals) != 2 or not all(vals):
        return [f"expected two non-empty CACHE_EPOCH values, found {vals}"]
    return []


AEC_RETURN_TYPES = {"AEC annual return", "AEC election return", "AEC referendum return"}


def _money_faults(doc, federal: bool) -> dict[str, int]:
    """Counts of the faults findings money-donations-001/-004/-012 and state-datasets-008 fixed: node ids
    published twice, and on a federal file a donor reference that is not an AEC return (a third-party copy
    or a Queensland ECQ row cited as the AEC) or has no year."""
    nodes = doc.get("nodes") if isinstance(doc, dict) else None
    nodes = nodes if isinstance(nodes, list) else (doc.get("donors") or []) if isinstance(doc, dict) else []
    ids = [n.get("id") for n in nodes if isinstance(n, dict)]
    faults = {"duplicate node ids": len(ids) - len(set(ids))}
    if federal:
        refs = [r for n in nodes if isinstance(n, dict) and n.get("jurisdiction", "federal") == "federal"
                for r in n.get("returnReferences") or [] if isinstance(r, dict)]
        faults["non-AEC return references"] = sum(r.get("return_type") not in AEC_RETURN_TYPES for r in refs)
        faults["return references without a year"] = sum(not r.get("year") for r in refs)
    return faults


def _check_money_faults(rel: str, federal: bool) -> list[str]:
    """No fault count may rise above HEAD's (HEAD may predate the fix; once it is clean, any return fails)."""
    doc, err = _load_json(rel)
    if err:
        return []  # _check_json reports it
    old_raw = head_bytes(rel)
    try:
        old = _money_faults(json.loads(old_raw), federal) if old_raw else {}
    except ValueError:
        old = {}
    return [f"{rel} has {n:,} {name} (HEAD {old.get(name, 0):,})"
            for name, n in _money_faults(doc, federal).items() if n > old.get(name, 0)]


def check_money() -> list[str]:
    errs = _check_json(f"{PUBLIC}/graph/money.json", ("meta", "nodes", "edges"), ("nodes", "edges"), MONEY_MIN_RATIO)
    errs += _check_money_faults(f"{PUBLIC}/graph/money.json", federal=True)
    for jur in ("qld", "vic", "tas"):
        rel = f"{PUBLIC}/graph/money.{jur}.json"
        errs += _check_json(rel, ("meta", "nodes", "edges"), ("nodes", "edges"), MONEY_MIN_RATIO, optional=True)
        if (ROOT / rel).exists():
            errs += _check_money_faults(rel, federal=False)
    disclosures = f"{PUBLIC}/graph/donor-disclosures.json"
    if (ROOT / disclosures).exists():
        errs += _check_money_faults(disclosures, federal=True)
    return errs


def check_grants() -> list[str]:
    index, fed = f"{PUBLIC}/graph/grants.federal.json", f"{PUBLIC}/grants/federal"
    errs = _check_json(index, ("meta", "agencies", "programs", "recipients"), ("programs", "recipients", "agencies"),
                       GRANTS_MIN_RATIO)
    if errs:
        return errs
    doc, _ = _load_json(index)
    errs += _check_grant_seats(doc, fed)
    errs += _check_dir(fed, r"shard-\d+\.json", GRANTS_FILES_MIN_RATIO)
    errs += _check_dir(f"{fed}/programs", r"[^/]+\.json", GRANTS_FILES_MIN_RATIO)
    shards = len(list((ROOT / fed).glob("shard-*.json")))
    if _count(doc, "meta.shards") not in (None, shards):
        errs.append(f"{index} says {doc['meta']['shards']} shards but {fed} has {shards}")
    programs = [p for p in doc["programs"] if isinstance(p, dict)] if isinstance(doc["programs"], list) else []
    for p in programs:
        if not p.get("key") or not (ROOT / fed / "programs" / f"{p['key']}.json").is_file():
            errs.append(f"index lists program {p.get('id')} but programs/{p.get('key')}.json is missing")
            if len(errs) > 10:
                break
    # Every listed award carries a finite value, 0 included: a $0.00 GrantConnect award is published as 0, never
    # dropped (search-hubs-008); and a QLD placeholder title never stands in for the program (search-hubs-017).
    for jur in ("federal", "qld"):
        for name in _changed(f"{PUBLIC}/grants/{jur}", r"shard-\d+\.json"):
            shard, err = _load_json(f"{PUBLIC}/grants/{jur}/{name}")
            for rid, rec in (shard.items() if isinstance(shard, dict) and not err else ()):
                for g in (rec.get("grants") or []) if isinstance(rec, dict) else ():
                    v = g.get("v") if isinstance(g, dict) else None
                    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
                        errs.append(f"grants/{jur}/{name} {rid} award {g.get('id') if isinstance(g, dict) else g} has no value")
                    elif str(g.get("n") or "").strip().casefold() in ("n/a", "na", "-"):
                        errs.append(f"grants/{jur}/{name} {rid} award {g.get('id')} is titled {g.get('n')!r}")
                    if len(errs) > 20:
                        return errs
    # The rule portal/test/program-notes.test.mjs enforces: every federal id the notes name is still in programs[].
    notes, _ = _load_json(f"{PUBLIC}/grants/program-notes.json")
    named = (notes.get("programs") if isinstance(notes, dict) else None) or {}
    ids = {p.get("id") for p in programs}
    gone = sorted(str(i) for i in (named.get("federal") if isinstance(named, dict) else None) or () if i not in ids)
    if gone:
        more = f" (+{len(gone) - 8} more)" if len(gone) > 8 else ""
        errs.append(f"program-notes.json names federal programs missing from {index}: {', '.join(gone[:8])}{more}")
    return errs


_STAMP = re.compile(r"^(generated.*|(?!as_at$).*_at)$")  # the stamps keep_if_unchanged.py ignores (DEFAULT_IGNORE)


def _without_stamps(meta):
    return {k: v for k, v in meta.items() if not _STAMP.match(k)} if isinstance(meta, dict) else meta


def _check_grant_seats(index: dict, fed: str) -> list[str]:
    """D5: every indexed seat's complete page chain reconciles with its figures."""
    seats = index.get("electorates")
    if not isinstance(seats, list) or not seats:
        return ["grants index has no electorates for the per-seat slice"]
    errs, expected_files, award_ids = [], set(), set()
    for seat in seats:
        if not isinstance(seat, dict) or not isinstance(seat.get("n"), str):
            errs.append("grants index has an invalid electorate")
            continue
        key = re.sub(r"[^a-z0-9]+", "-", seat["n"].lower()).strip("-")[:80].rstrip("-") or "x"
        if seat.get("key") != key:
            errs.append(f"seat {seat['n']} has an invalid file key")
        c, t = seat.get("c"), seat.get("t")
        if isinstance(c, bool) or not isinstance(c, int) or c < 0 or isinstance(t, bool) or not isinstance(t, (int, float)) or not math.isfinite(t):
            errs.append(f"seat {seat['n']} has an invalid index total/count")
            continue
        if c == 0:
            errs.append(f"seat {seat['n']} has 0 matched grants; omit it from the index")
            continue
        count, total, previous, complete = 0, Decimal(0), None, True
        pages = max(1, (c + 499) // 500)
        for page_no in range(1, pages + 1):
            name = f"{key}.json" if page_no == 1 else f"{key}-{page_no}.json"
            rel = f"{fed}/seats/{name}"
            if name in expected_files:
                errs.append(f"duplicate seat page {name}")
            expected_files.add(name)
            page, err = _load_json(rel)
            if err or not isinstance(page, dict):
                errs.append(f"{rel} unreadable or missing")
                complete = False
                continue
            if any(page.get(k) != v for k, v in {"key": key, "n": seat["n"], "st": seat.get("st"),
                                                "t": t, "c": c, "page": page_no, "jur": "federal"}.items()):
                errs.append(f"{rel} identity or total/count does not match the seat index")
            # A seat page whose grants did not change keeps its committed copy (export_step.sh puts back files
            # that differ only by stamps), so its generation stamp may be older than the index's. Everything
            # else in the metadata (source, fetch time, coverage, counts) must still be the index's.
            if _without_stamps(page.get("meta")) != _without_stamps(index.get("meta")):
                errs.append(f"{rel} source/updated metadata does not match the index")
            next_path = f"/grants/federal/seats/{key}-{page_no + 1}.json" if page_no < pages else None
            if "next" not in page or page["next"] != next_path:
                errs.append(f"{rel} has an invalid next page")
            rows = page.get("grants")
            expected_count = min(500, c - (page_no - 1) * 500)
            if not isinstance(rows, list):
                errs.append(f"{rel} grants is not an array")
                complete = False
                continue
            if len(rows) != expected_count:
                errs.append(f"{rel} lists {len(rows)} grants, expected {expected_count}")
            for g in rows:
                fields = {"id", "rid", "rn", "k", "n", "pid", "pr", "v", "fy", "s", "el", "elst"}
                if not isinstance(g, dict) or fields - g.keys():
                    errs.append(f"{rel} grant is missing required fields")
                    complete = False
                    continue
                gid, v = g["id"], g["v"]
                if not all(isinstance(g[k], str) and g[k] for k in ("id", "rn", "k", "pid", "pr")):
                    errs.append(f"{rel} grant has an invalid id, recipient or program")
                elif gid in award_ids:
                    errs.append(f"{rel} duplicates grant {gid}")
                else:
                    award_ids.add(gid)
                if g["el"] != seat["n"] or g["elst"] != seat.get("st"):
                    errs.append(f"{rel} grant {gid} does not match its seat/state")
                if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
                    errs.append(f"{rel} grant {gid} has no finite value")
                    complete = False
                    continue
                if previous is not None and v > previous:
                    errs.append(f"{rel} grants are not sorted by amount descending")
                previous = v
                total += Decimal(str(v))
                count += 1
        if complete and (count != c or abs(total - Decimal(str(t))) > Decimal("0.5")):
            errs.append(f"seat {seat['n']} grants sum/count {total}/{count} does not match index {t}/{c}")
        if len(errs) > 20:
            return errs
    extra = sorted(p.name for p in (ROOT / fed / "seats").glob("*.json") if p.name not in expected_files)
    if extra:
        errs.append(f"grants seat slice has unlinked pages: {', '.join(extra[:8])}")
    return errs


WITHHELD_STATUSES = {"cancelled_at_source", "value_under_review", "suspect_value"}


def supplier_profile_errors(profile: dict, where: str) -> list[str]:
    """What a published supplier profile must hold (contracts-grants-001/004/007, search-hubs-004): its total is
    the sum of the contracts it counts, so a withheld row (cancelled at source, or a value held for review) can
    never leak into it; every withheld row says why; no counted contract carries AusTender's 1900 placeholder
    as a date; and every contract links to its notice, not the AusTender home page."""
    errs = []
    contracts = profile.get("contracts") or []
    total = sum(float(c.get("amount") or 0) for c in contracts)
    if abs(total - float(profile.get("total") or 0)) > 0.01 * (len(contracts) + 1):
        errs.append(f"{where} total {profile.get('total')} is not the sum of its counted contracts ({total:.2f})")
    if int(profile.get("count") or 0) != len(contracts):
        errs.append(f"{where} count {profile.get('count')} is not its {len(contracts)} counted contracts")
    for c in contracts:
        if any(str(c.get(k) or "")[:4].isdigit() and int(str(c.get(k))[:4]) <= 1900 for k in ("start_date", "end_date")):
            errs.append(f"{where} {c.get('id')} counts a placeholder date ({c.get('start_date')} to {c.get('end_date')})")
        if c.get("url") in (None, "", "https://www.tenders.gov.au/", "https://www.tenders.gov.au"):
            errs.append(f"{where} {c.get('id')} links to the AusTender home page, not its notice")
    for c in profile.get("withheld") or []:
        if c.get("status") not in WITHHELD_STATUSES or not str(c.get("caveat") or "").strip():
            errs.append(f"{where} withholds {c.get('id')} without a recorded status and reason")
    return errs


def check_suppliers() -> list[str]:
    errs = _check_json(f"{PUBLIC}/suppliers.json", ("meta", "suppliers"), ("suppliers", "meta.supplier_count"),
                       SUPPLIERS_MIN_RATIO)
    errs += _check_json(f"{PUBLIC}/agencies.json", ("meta", "agencies"), ("agencies", "meta.agency_count"),
                        AGENCIES_MIN_RATIO)
    errs += _check_dir(f"{PUBLIC}/suppliers", r"[0-9a-f]{2}\.json", SHARDS_MIN_RATIO)
    errs += _check_dir(f"{PUBLIC}/agencies", r"a-[0-9a-f]+\.json", SHARDS_MIN_RATIO)
    for name in _changed(f"{PUBLIC}/suppliers", r"[0-9a-f]{2}\.json"):
        doc, err = _load_json(f"{PUBLIC}/suppliers/{name}")
        profiles = doc.get("profiles") if isinstance(doc, dict) else None
        for pid, profile in profiles.items() if isinstance(profiles, dict) else ():
            if not isinstance(profile, dict):
                continue
            errs += supplier_profile_errors(profile, f"suppliers/{name} {pid}")
            if len(errs) > 20:
                return errs
    return errs


def check_access() -> list[str]:
    errs = _check_json(f"{PUBLIC}/access.json", ("meta", "donors", "ministers", "aliases"),
                       ("donors", "ministers", "aliases"), ACCESS_MIN_RATIO)
    if errs:
        return errs
    # No diary can disclose a meeting after the export ran (data cleanup 2026-11-10,
    # interests-expenses-006: source typos such as "9/12/2026" in a Q4 2025 diary). Held
    # against a new export only, so the file committed before the fix does not fail.
    if "access.json" not in _changed(PUBLIC, r"access\.json"):
        return errs
    doc, _ = _load_json(f"{PUBLIC}/access.json")
    generated = str((doc.get("meta") or {}).get("generated") or "")[:10]
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", generated):
        return errs
    rows = [(f"minister {k}", r) for k, m in (doc.get("ministers") or {}).items() if isinstance(m, dict)
            for r in m.get("recent") or [] if isinstance(r, dict)]
    rows += [(f"donor {k}", r) for k, d in (doc.get("donors") or {}).items() if isinstance(d, dict)
             for r in d.get("meetings") or [] if isinstance(r, dict)]
    for where, r in rows:
        if str(r.get("date") or "")[:10] > generated:
            errs.append(f"{where} has a meeting dated {r.get('date')} after the export ({generated})")
            if len(errs) > 10:
                break
    return errs


def check_expenses() -> list[str]:
    errs = _check_json(f"{PUBLIC}/expenses.json", ("meta", "names", "people"), ("people", "names", "meta.rows"),
                       EXPENSES_MIN_RATIO)
    # Every shipped app decodes `people` keyed by, and `names` pointing at, an all-digit person id, and
    # refuses the whole people map for one other key (23 Nov 2026: `aph_25813`). Checked on every run.
    if not errs:
        doc, _ = _load_json(f"{PUBLIC}/expenses.json")
        people, names = doc.get("people"), doc.get("names")
        bad = sorted(str(k) for k in people if not re.fullmatch(r"\d+", str(k))) if isinstance(people, dict) else []
        if bad:
            errs.append(f"expenses.json people has {len(bad)} key(s) the apps cannot read (not all digits): {', '.join(bad[:5])}")
        bad = sorted(f"{k} -> {v}" for k, v in names.items()
                     if not (isinstance(v, str) and re.fullmatch(r"\d+", v))) if isinstance(names, dict) else []
        if bad:
            errs.append(f"expenses.json names has {len(bad)} value(s) the apps cannot read (not all digits): {', '.join(bad[:5])}")
        if isinstance(people, dict) and isinstance(names, dict):
            lost = sorted({v for v in names.values() if isinstance(v, str)} - set(people))
            if lost:
                errs.append(f"expenses.json names points at {len(lost)} id(s) that people does not hold: {', '.join(lost[:5])}")
    # A person's category bars plus net_adjustments reconcile with their total, within one
    # dollar of rounding per figure (data cleanup 2026-11-10, registers-002). Held against a
    # new export only, so the file committed before net_adjustments existed does not fail.
    if errs or "expenses.json" not in _changed(PUBLIC, r"expenses\.json"):
        return errs
    doc, _ = _load_json(f"{PUBLIC}/expenses.json")
    for pid, p in (doc.get("people") or {}).items():
        if not isinstance(p, dict) or not isinstance(p.get("total"), (int, float)):
            continue
        cats = [v for _, v in p.get("by_category") or [] if isinstance(v, (int, float))]
        gap = sum(cats) + (p.get("net_adjustments") or 0) - p["total"]
        if abs(gap) > len(cats) + 1:
            errs.append(f"person {pid}: by_category plus net_adjustments is {gap:+,} from the total")
            if len(errs) > 10:
                break
    return errs


def check_interests() -> list[str]:
    d = f"{PUBLIC}/interests"
    errs = _check_json(f"{d}/index.json", ("_meta", "_by_name", "people"), ("people",), INTERESTS_MIN_RATIO)
    if errs:
        return errs
    doc, _ = _load_json(f"{d}/index.json")
    for pid in doc["people"]:
        if not (ROOT / d / f"{pid}.json").is_file():
            errs.append(f"index lists {pid} but {pid}.json is missing")
            if len(errs) > 10:
                break
    # A reviewed provisional id files under the person's OpenAustralia id (members-electorates-012).
    from scripts.member_ids import aliases as member_id_aliases
    before = set(((_head_doc(f"{d}/index.json") or {}).get("people") or {}))
    errs += [f"interests filed under provisional id {k}; the reviewed id is {member_id_aliases()[k]}"
             for k in doc["people"] if k in member_id_aliases() and k not in before]
    errs += _check_dir(d, r"[^/]+\.json", INTERESTS_MIN_RATIO)
    return errs + _interest_placeholder_items(d)


# A published interest that is only a nil answer ("No", a lone "."), or only an ownership
# share split off its item ("100%"), is a parser or export regression (data cleanup
# 2026-11-10, interests-expenses-004 and -010).
_INTEREST_PLACEHOLDER = re.compile(r"^(?:no\.?|[\W_]+|\d{1,3}(?:\.\d+)?\s*%)$", re.I)


def _interest_placeholder_items(rel_dir: str) -> list[str]:
    errs: list[str] = []
    for name in _changed(rel_dir, r"[^/]+\.json"):
        if name in ("index.json", "recent.json", "ties-by-donor.json"):
            continue
        doc, err = _load_json(f"{rel_dir}/{name}")
        if err or not isinstance(doc, dict):
            continue
        buckets = doc.get("buckets")
        for bucket, b in (buckets.items() if isinstance(buckets, dict) else ()):
            for item in (b.get("items") or [] if isinstance(b, dict) else []):
                if not isinstance(item, dict):
                    continue
                desc = str(item.get("description") or "").strip()
                if _INTEREST_PLACEHOLDER.match(desc):
                    errs.append(f"{name} {bucket} publishes a placeholder interest {desc!r}")
                    if len(errs) > 10:
                        return errs
    return errs


def check_fits() -> list[str]:
    errs = _check_json(f"{PUBLIC}/fits.json", ("meta", "by_entity", "people"), ("by_entity", "people"), FITS_MIN_RATIO)
    # An inverted register interval is published as the register gives it, but never
    # without its date_note (data cleanup 2026-11-10, interests-expenses-011).
    if errs or "fits.json" not in _changed(PUBLIC, r"fits\.json"):
        return errs
    doc, _ = _load_json(f"{PUBLIC}/fits.json")
    for section in ("by_entity", "people"):
        for key, regs in (doc.get(section) or {}).items():
            for e in regs if isinstance(regs, list) else []:
                if (isinstance(e, dict) and e.get("from") and e.get("to") and str(e["from"]) > str(e["to"])
                        and not e.get("date_note")):
                    errs.append(f"{section} {key}: {e['from']} to {e['to']} is inverted and has no date_note")
    return errs[:11]


def _non_person_names(names) -> list[str]:
    """Names the shared rule says are not a person (parli.ingest.speaker_names.non_person_name)."""
    from parli.ingest.speaker_names import non_person_name
    return [n for n in names if isinstance(n, str) and non_person_name(n)]


def _head_doc(rel: str):
    """HEAD's copy of a JSON file, or None: a ratchet's baseline (a defect already committed is not a new one;
    the export that fixes it clears it, and then it can never come back)."""
    raw = head_bytes(rel)
    try:
        return json.loads(raw) if raw else None
    except ValueError:
        return None


def check_speakers() -> list[str]:
    errs = _check_json(f"{PUBLIC}/speakers.json", (), ("",), SPEAKERS_MIN_RATIO)
    if errs:
        return errs
    doc, _ = _load_json(f"{PUBLIC}/speakers.json")
    head = _head_doc(f"{PUBLIC}/speakers.json")
    known = {row[0] for row in head if isinstance(row, list) and row} if isinstance(head, list) else set()
    bad = [n for n in _non_person_names(row[0] for row in doc if isinstance(row, list) and row) if n not in known]
    # 'Government members', 'Mr', 'Witness A' are labels, not speakers (speeches-press-011)
    return [f"speakers.json lists {len(bad)} non-person name(s): {', '.join(bad[:8])}"] if bad else []


def check_people() -> list[str]:
    errs = _check_json(f"{PUBLIC}/parliamentarians.json", ("meta", "people"), ("people", "meta.people"),
                       PEOPLE_MIN_RATIO)
    if errs:
        return errs
    doc, _ = _load_json(f"{PUBLIC}/parliamentarians.json")
    try:
        reviewed = set(json.loads((ROOT / "scripts/roster_accept.json").read_text(encoding="utf-8")).get("drop", {}))
    except (OSError, ValueError):
        reviewed = set()
    # A non-person row may stay only while its reviewed drop is pending (members-electorates-005).
    bad = [n for n in _non_person_names(p.get("name") for p in doc["people"] if isinstance(p, dict)) if n not in reviewed]
    errs = [f"parliamentarians.json has {len(bad)} non-person row(s) with no reviewed drop: {', '.join(bad[:8])}"] if bad else []
    # A state spelling twin the fold would merge is one person printed twice (members-electorates-011).
    from scripts.roster_fold import twin_target
    rows = [p for p in doc["people"] if isinstance(p, dict) and isinstance(p.get("name"), str)]
    before = {p.get("name") for p in ((_head_doc(f"{PUBLIC}/parliamentarians.json") or {}).get("people") or []) if isinstance(p, dict)}
    twins = [p["name"] for p in rows if twin_target(p, rows) is not None and p["name"] not in before]
    if twins:
        errs.append(f"parliamentarians.json has {len(twins)} unfolded state spelling twin(s): {', '.join(twins[:8])}")
    # representation.state is a state code ('QLD'), never a state name ('QUEENSLAND': members-electorates-010).
    def long_states(people):
        return {(p.get("name"), r.get("state")) for p in people if isinstance(p, dict) for r in p.get("representation") or []
                if isinstance(r, dict) and isinstance(r.get("state"), str) and not re.fullmatch(r"[A-Z]{2,3}", r["state"])}
    head_people = (_head_doc(f"{PUBLIC}/parliamentarians.json") or {}).get("people") or []
    named = sorted(long_states(rows) - long_states(head_people))
    if named:
        errs.append(f"parliamentarians.json has {len(named)} representation state(s) that are not a state code: "
                    + ", ".join(f"{n} {st}" for n, st in named[:8]))
    return errs


def check_firsts() -> list[str]:
    """people/firsts.json (scripts/export_people_firsts.py): the shape the apps decode, people that are in the
    roster on disk, no fewer people than HEAD's by FIRSTS_MIN_RATIO, and no fact marked first without an entry
    date inside its chamber's record. An export (any file that is not HEAD's bytes) holds at least FIRSTS_MIN_PEOPLE,
    so the empty seed passes only while it is the seed. A file neither on disk nor in HEAD is not an error."""
    rel = f"{PUBLIC}/people/firsts.json"
    if not (ROOT / rel).exists() and head_bytes(rel) is None:
        return []
    doc, err = _load_json(rel)
    if err:
        return [err]
    meta, by_pid, by_name = doc.get("meta"), doc.get("by_pid"), doc.get("by_name")
    if not (isinstance(meta, dict) and isinstance(by_pid, dict) and isinstance(by_name, dict)):
        return [f"{rel}: meta, by_pid and by_name must be objects"]
    errs = []
    if meta.get("schema") != 1:
        errs.append(f"{rel}: meta.schema is {meta.get('schema')!r}, not 1")
    total = len(by_pid) + len(by_name)
    if meta.get("people") != total:
        errs.append(f"{rel}: meta.people is {meta.get('people')!r} but the file holds {total}")
    head = _head_doc(rel)
    before = (len(head.get("by_pid") or {}) + len(head.get("by_name") or {})) if isinstance(head, dict) else 0
    # The committed seed holds nobody, so a ratio alone would let a broken first export publish an empty file: any
    # file that is not HEAD's own bytes is an export, and an export holds at least FIRSTS_MIN_PEOPLE.
    if total < FIRSTS_MIN_PEOPLE and (ROOT / rel).read_bytes() != head_bytes(rel):
        errs.append(f"{rel}: {total} people, under the floor of {FIRSTS_MIN_PEOPLE} for an export")
    if total < FIRSTS_MIN_RATIO * before:
        errs.append(f"{rel}: {total} people, under {FIRSTS_MIN_RATIO:.0%} of HEAD's {before}")
    coverage = meta.get("coverage") if isinstance(meta.get("coverage"), dict) else {}
    sources = ((meta.get("sources") or {}).get("divisions") or {}) if isinstance(meta.get("sources"), dict) else {}
    roster, _ = _load_json(f"{PUBLIC}/parliamentarians.json")
    people = roster.get("people", []) if isinstance(roster, dict) else []
    pids = {p.get("pid") for p in people if isinstance(p, dict) and p.get("pid")}
    unnamed = {p.get("name") for p in people if isinstance(p, dict) and not p.get("pid")}
    strangers = [k for k in by_pid if k not in pids] + [k for k in by_name if k not in unnamed]
    if strangers:
        errs.append(f"{rel}: {len(strangers)} people are not in the roster on disk, e.g. {sorted(strangers)[:3]}")
    unproven = []
    for key, entry in [*by_pid.items(), *by_name.items()]:
        if not isinstance(entry, dict) or not (entry.get("first_speech") or entry.get("first_division")):
            errs.append(f"{rel}: {key!r} holds neither fact")
            continue
        for fact, kind in (("first_speech", "speeches"), ("first_division", "divisions")):
            held = entry.get(fact)
            if held is None:
                continue
            if not (isinstance(held, dict) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(held.get("date")))
                    and isinstance(held.get("chamber"), str)):
                errs.append(f"{rel}: {key!r} {fact} has no date or chamber")
                continue
            if fact == "first_speech" and not re.fullmatch(r"speech-\d+", str(held.get("slug"))):
                errs.append(f"{rel}: {key!r} first_speech has no speech document")
            if fact == "first_division" and not (str(held.get("url")).startswith("https://")
                                                 and held.get("source") in sources):
                errs.append(f"{rel}: {key!r} first_division has no named source and https address")
            if "first" in held:
                start = (coverage.get(kind) or {}).get(held["chamber"])
                entered = entry.get("service_from")
                if not (held["first"] is True and isinstance(start, str) and isinstance(entered, str)
                        and start <= entered <= held["date"]):
                    unproven.append(key)
    if unproven:
        errs.append(f"{rel}: {len(unproven)} facts are marked first without an entry date inside the chamber's "
                    f"record, e.g. {sorted(unproven)[:3]}")
    return errs


def check_pay() -> list[str]:
    errs = _check_json(f"{PUBLIC}/pay.json", ("meta", "base", "offices", "current", "names", "people"),
                       ("base", "offices", "current", "names", "people"), PAY_MIN_RATIO)
    if errs:
        return errs
    doc, _ = _load_json(f"{PUBLIC}/pay.json")
    # A Handbook bracket is never a name: 'formerly Martin Sullivan' was 3E4's (members-electorates-008)
    head = _head_doc(f"{PUBLIC}/pay.json")
    known = {k for k, p in ((head or {}).get("people") or {}).items() if isinstance(p, dict) and
             p.get("name") == (doc["people"].get(k) or {}).get("name")}
    bad = sorted(k for k, p in doc["people"].items() if isinstance(p, dict) and k not in known and
                 re.search(r"^formerly\b|[()]", str(p.get("name") or ""), re.IGNORECASE))
    return [f"pay.json names {len(bad)} people from a Handbook bracket: {', '.join(bad[:8])}"] if bad else []


def check_discovery() -> list[str]:
    return _check_json(f"{PUBLIC}/discovery.json", ("signals", "coverage", "methodology", "generated_at"),
                       ("signals", "methodology"), DISCOVERY_MIN_RATIO)


def check_taxcharity() -> list[str]:
    d = f"{PUBLIC}/entities/tax-charity"
    errs = _check_json(f"{d}/index.json", ("meta", "meta.counts", "meta.sources", "meta.caveats"),
                       ("meta.counts.abns_written", "meta.counts.charity", "meta.counts.ais", "meta.counts.ato",
                        "meta.counts.register_rows"), TAXCHARITY_MIN_RATIO)
    errs += _check_json(f"{d}/names.json", ("by_name",), ("by_name",), TAXCHARITY_MIN_RATIO)
    return errs + _check_dir(d, r"[0-9]{2}\.json", TAXCHARITY_MIN_RATIO)


def check_instruments(directory=None, compare_head=True) -> list[str]:
    """Reconciled, bounded metadata export; compare rows, not year-file counts."""
    directory = Path(directory) if directory is not None else ROOT / PUBLIC / "instruments"
    try:
        manifest = json.loads((directory / "manifest.json").read_text())
        index = json.loads((directory / "index.json").read_text())
        rows = index["records"]
        count = manifest["count"]
        from parli.ingest.frl_instruments import guard_drift_evidence, guard_reconciliation
        from scripts.export_instruments import instrument_type
        exported = manifest.get("exported", count)
        gap, pages = manifest.get("unresolved_gap", 0), manifest.get("gap_pages", [])
        guard_reconciliation(exported, count, gap, pages, count_start=manifest.get('count_start'))
        guard_drift_evidence(count, manifest.get('count_start'), manifest.get('count_end'),
                             manifest.get('drift'), manifest.get('tail_sweep'))
        if count != manifest["odata_count"] or exported != len(rows):
            return ["instruments counts do not reconcile"]
        fields = ["id", "title", "portfolios", "type", "commenced", "status", "chunk"]
        if (manifest.get("index_url") != "/instruments/index.json" or index.get("fields") != fields
                or not isinstance(rows, list)
                or any(not isinstance(r, list) or len(r) != len(fields) or type(r[-1]) is not int for r in rows)):
            return ["invalid instruments index layout"]
        by_id = {r[0]: r for r in rows}
        if not manifest["metadata_only"] or len(manifest["lookup"]) != exported:
            return ["instruments metadata scope or lookup mismatch"]
        coverage = manifest.get("metadata_coverage", {})
        if manifest.get("complete") is not True or coverage.get("expanded_titles") != exported or coverage.get("missing_expansion_ids") != []:
            return ["instruments expanded metadata incomplete"]
        if manifest.get("scope") != "collection eq 'LegislativeInstrument' and isInForce eq true":
            return ["instruments source scope mismatch"]
        if not manifest.get("generated_at") or manifest.get("downloaded_at") != manifest["generated_at"]:
            return ["instruments latest download date missing"]
        ready = json.loads((directory / "ready.json").read_text())
        if (ready.get("complete") is not True or ready.get("count") != count
                or ready.get("exported") != exported or ready.get("unresolved_gap") != gap
                or ready.get("gap_pages") != pages or ready.get("export_date") != manifest["generated_at"][:10]
                or any(ready.get(k) != manifest.get(k) for k in ('count_start', 'count_end', 'drift', 'tail_sweep'))):
            return ["instruments readiness flag mismatch"]
        old = head_bytes("portal/public/instruments/manifest.json") if compare_head else None
        if old and exported < json.loads(old).get("exported", json.loads(old)["count"]) * .98:
            return ["instruments snapshot shrank more than 2%"]
        schemas, strings, ids = manifest["schemas"], manifest.get("strings", []), set()
        def unpack(value):
            if isinstance(value, list): return [unpack(v) for v in value]
            if isinstance(value, dict):
                if "s" in value: return strings[value["s"]]
                fields = schemas[value["o"]]
                if len(fields) != len(value["v"]): raise ValueError("invalid packed metadata")
                return dict(zip(fields, [unpack(v) for v in value["v"]]))
            return value
        for i, chunk in enumerate(manifest["chunks"]):
            filename = Path(chunk["path"]).name
            if chunk["path"] != "/instruments/" + filename: return ["unsafe instrument chunk path"]
            records = json.loads((directory / filename).read_text())["records"]
            if len(records) != chunk["count"]: return ["instruments chunk count mismatch"]
            for packed in records:
                record = unpack(packed); row = record["source"]; key = row["id"]
                if not re.fullmatch(r"[CF]\d{4}[A-Z]\d{5}", key) or key in ids:
                    return ["invalid or duplicate FRL id"]
                if manifest["lookup"].get(key) != i or record["opax"]["canonical_url"] != f"https://www.legislation.gov.au/{key}/latest":
                    return ["instruments lookup or canonical URL mismatch"]
                if row["collection"] != "LegislativeInstrument" or row["isInForce"] is not True:
                    return ["out-of-scope instrument"]
                if not all(isinstance(row.get(k), list) for k in ("versions", "administeringDepartments")) or "_opax_metadata" in row:
                    return ["instrument expanded fields incomplete"]
                if not isinstance(row.get("name"), str) or not row["name"]:
                    return ["instrument title missing"]
                # Search and the directory read the compact index. Check the
                # reader-facing values too, including unknown commencement.
                if not all(isinstance(d, dict) for d in row["administeringDepartments"]):
                    return [f"invalid instrument department for {key}"]
                portfolios = sorted({d["portfolio"] for d in row["administeringDepartments"] if d.get("portfolio")})
                expected = [key, row["name"], portfolios, instrument_type(row), row.get("commencementDate"),
                            row.get("status") or "Not supplied", i]
                if by_id.get(key) != expected:
                    return [f"instrument index differs from source for {key}"]
                ids.add(key)
        if len(ids) != exported or by_id.keys() != ids: return ["instrument ids do not reconcile"]
        if manifest["attribution"]["licence_url"] != "https://creativecommons.org/licenses/by/4.0/":
            return ["FRL licence missing"]
        return []
    except (OSError, ValueError, KeyError, TypeError, IndexError) as e:
        return [f"instrument export unreadable: {e}"]


def check_audit(directory=None, compare_head=True) -> list[str]:
    """Bounded, licensed QAO export; no database or source requests."""
    directory = Path(directory) if directory is not None else ROOT / PUBLIC / "audit"
    try:
        from scripts.export_audit import validate_record
        from parli.ingest.qao_reports import guard_count
        manifest = json.loads((directory / "manifest.json").read_text())
        index = json.loads((directory / "index.json").read_text())["records"]
        ready = json.loads((directory / "ready.json").read_text())
        old = head_bytes("portal/public/audit/manifest.json") if compare_head else None
        guard_count(manifest["count"], manifest["listed"], json.loads(old)["count"] if old else 0)
        if manifest.get("complete") is not True or manifest.get("phase") not in (1,2): return ["audit catalogue incomplete"]
        if ready != {"complete": True, "count": manifest["count"], "listed": manifest["listed"], "export_date": manifest["generated_at"][:10]}:
            return ["audit readiness receipt mismatch"]
        seen, recommendations, exceptions, response_count, body_count, pdf_holds = set(), 0, [], 0, 0, []
        for i, chunk in enumerate(manifest["chunks"]):
            name = Path(chunk["path"]).name
            if not re.fullmatch(r"reports-\d+\.json", name) or chunk["path"] != "/audit/" + name: return ["unsafe audit chunk path"]
            rows = json.loads((directory / name).read_text())["records"]
            if len(rows) != chunk["count"] or (directory / name).stat().st_size != chunk["bytes"]: return ["audit chunk receipt mismatch"]
            for row in rows:
                if manifest['phase'] == 2:
                    body_count += row['pdf']['status'] == 'ready'
                    if row['pdf']['status'] == 'held': pdf_holds.append({'id':row['id'], 'document_licence':row['pdf']['document_licence']})
                    response_path = row.get('responses_path')
                    responses = []
                    if response_path:
                        if response_path != f"/audit/responses-{row['id']}.json": return ['unsafe response chunk path']
                        data = json.loads((directory / Path(response_path).name).read_text())
                        if data['report_id'] != row['id']: return ['response report identity mismatch']
                        responses = data['records']
                    if len(responses) != row['response_count'] or bool(responses) != row['has_responses']: return ['response counts mismatch']
                    response_count += len(responses)
                    row = {**row, 'responses': responses}
                validate_record(row, public=True)
                if row["id"] in seen or manifest["lookup"].get(row["id"]) != i: return ["audit identity mismatch"]
                if any(not re.fullmatch(r"/subject/agency/[^/?#]+", href) for href in row.get("entity_links", {}).values()): return ["audit has non-agency links"]
                seen.add(row["id"]); recommendations += len(row["recommendations"])
                if row["licence"]["body_skipped"]: exceptions.append(row["id"])
                projected = {k: row[k] for k in ("id", "number", "year", "report_label", "title", "tabled_date", "sectors", "entities", "canonical_url")}
                if manifest['phase'] == 2:
                    projected['has_responses'] = row.get('has_responses', False)
                    projected['recommendation_count'] = len(row['recommendations'])
                if projected not in index: return ["audit index does not match detail"]
        if len(index) != manifest["count"] or len(seen) != manifest["count"] or set(manifest["lookup"]) != seen: return ["audit counts do not reconcile"]
        if recommendations != manifest["recommendations"] or exceptions != manifest["licence_exceptions"]: return ["audit licence/recommendation counts mismatch"]
        if manifest['phase'] == 2 and (response_count != manifest['responses'] or body_count != manifest['bodies']): return ['audit body/response counts mismatch']
        if manifest['phase'] == 2 and sorted(pdf_holds,key=lambda r:r['id']) != sorted(manifest['pdf_holds'],key=lambda r:r['id']): return ['audit public PDF terms mismatch']
        if manifest["attribution"]["licence_url"] != "https://creativecommons.org/licenses/by/4.0/" or "State of Queensland" not in manifest["attribution"]["copyright_notice"]: return ["QAO attribution missing"]
        return []
    except (OSError, ValueError, KeyError, TypeError, IndexError) as error:
        return [f"audit export unreadable: {error}"]


def check_annual_reports() -> list[str]:
    """Transparency Portal projection: the index keeps its bodies and headline rows (90% of HEAD), every
    year file named in the index parses and keeps 90% of its HEAD rows, and KMP rows stay within 90%."""
    rel = PUBLIC + "/annual-reports"
    errs = _check_json(rel + "/index.json", keys=("meta.counts.years", "meta.snapshot_at"), counts=("bodies", "headline"), ratio=0.9)
    errs += _check_json(rel + "/manifest.json", keys=("counts.kmp_rows", "files"), counts=("counts.kmp_rows",), ratio=0.9)
    doc, err = _load_json(rel + "/index.json")
    if err:
        return errs
    for year in doc["meta"]["counts"]["years"]:
        if not re.fullmatch(r"\d{4}-\d{2}", str(year)):
            errs.append(f"{rel}/index.json names an invalid year {year!r}")
            continue
        errs += _check_json(f"{rel}/remuneration-{year}.json", keys=("tables",), counts=("rows",), ratio=0.9)
        errs += _check_json(f"{rel}/suppliers-{year}.json", keys=("tables",), counts=(), ratio=0.9)
    return errs


def check_integrity_reports() -> list[str]:
    """Integrity commission reports: the index keeps its bodies and report rows (90% of HEAD), every loaded
    body's file parses, keeps 90% of its HEAD records and matches the index count, every finding and
    recommendation carries text and a citation, and no body file is named without being loaded."""
    rel = PUBLIC + "/integrity-reports"
    errs = _check_json(rel + "/index.json", keys=("meta.snapshot_at", "meta.counts.records", "meta.caveats"),
                       counts=("bodies", "reports"), ratio=0.9)
    errs += _check_json(rel + "/manifest.json", keys=("counts.records", "files"), counts=(), ratio=0.9)
    doc, err = _load_json(rel + "/index.json")
    if err:
        return errs
    rows = doc.get("reports") or []
    ids = [r.get("id") for r in rows]
    if len(ids) != len(set(ids)):
        errs.append(f"{rel}/index.json has duplicate report ids")
    for body in doc.get("bodies") or []:
        if body.get("status") != "loaded":
            if body.get("file") or not body.get("gaps"):
                errs.append(f"{rel}/index.json: {body.get('code')} is not loaded but names a file or no gap")
            continue
        name = str(body.get("file") or "").rsplit("/", 1)[-1]
        if not re.fullmatch(r"reports-[a-z0-9-]+\.json", name):
            errs.append(f"{rel}/index.json: {body.get('code')} names an invalid file {name!r}")
            continue
        errs += _check_json(f"{rel}/{name}", keys=("records", "snapshot_at"), counts=("records",), ratio=0.9)
        data, err = _load_json(f"{rel}/{name}")
        if err:
            continue
        records = data.get("records") or []
        if len(records) != (body.get("counts") or {}).get("records"):
            errs.append(f"{rel}/{name} has {len(records)} records but the index says {(body.get('counts') or {}).get('records')}")
        for r in records:
            for item in (r.get("findings") or []) + (r.get("recommendations") or []):
                cite = item.get("cite") or {}
                if not item.get("text") or not str(cite.get("url", "")).startswith("https://"):
                    errs.append(f"{rel}/{name}: {r.get('id')} has a finding or recommendation without text or citation")
                    break
            if r.get("findings") and r.get("findings_status") != "extracted":
                errs.append(f"{rel}/{name}: {r.get('id')} has findings but status {r.get('findings_status')}")
    return errs


def check_royal_commissions() -> list[str]:
    """Royal commissions projection: the index keeps 90% of its commissions and recommendations against HEAD,
    and every commission file the index names parses; one with recommendations keeps 90% of its HEAD count."""
    rel = PUBLIC + "/royal-commissions"
    errs = _check_json(rel + "/index.json", keys=("meta.counts.recommendations", "meta.snapshot_at"), counts=("commissions",), ratio=0.9)
    errs += _check_json(rel + "/manifest.json", keys=("counts.recommendations", "files"), counts=("counts.recommendations",), ratio=0.9)
    doc, err = _load_json(rel + "/index.json")
    if err:
        return errs
    for row in doc.get("commissions", []):
        name = str(row.get("file", "")).rsplit("/", 1)[-1]
        if not re.fullmatch(r"commission-[a-z0-9-]+\.json", name):
            errs.append(f"{rel}/index.json names an invalid file {row.get('file')!r}")
            continue
        loaded = ((row.get("counts") or {}).get("recommendations") or 0) > 0
        errs += _check_json(f"{rel}/{name}", keys=("commission.id", "commission.inquiry_type", "commission.reports", "commission.transcripts", "commission.court_context"),
                            counts=("commission.recommendations",) if loaded else (), ratio=0.9)
    return errs


def check_evidence() -> list[str]:
    from scripts.vm.evidence_guard import check
    try:
        check(repo=ROOT)
        return []
    except (ValueError, KeyError, TypeError, OSError, tarfile.TarError) as error:
        return [f"evidence export refused: {error}"]


def check_video() -> list[str]:
    """portal/public/video/senate.json (scripts/senate_video/): an accumulating list of the Senate's own
    YouTube uploads, links only. It never shrinks; every row is one well-formed video id with its watch URL."""
    rel = f"{PUBLIC}/video/senate.json"
    errs = _check_json(rel, ("meta", "videos"), ("videos",), 1.0)
    if errs:
        return errs
    doc, _ = _load_json(rel)
    seen = set()
    for i, row in enumerate(doc["videos"]):
        vid = row.get("id") if isinstance(row, dict) else None
        where = f"{rel} videos[{i}]"
        if not isinstance(vid, str) or not re.fullmatch(r"[A-Za-z0-9_-]{11}", vid):
            errs.append(f"{where} has no valid video id")
            continue
        if vid in seen:
            errs.append(f"{where} repeats {vid}")
        seen.add(vid)
        if row.get("kind") not in ("question_time", "first_speech", "other"):
            errs.append(f"{where} has an unknown kind")
        if row.get("chamber") != "senate":
            errs.append(f"{where} is not a Senate row")
        if row.get("url") != f"https://www.youtube.com/watch?v={vid}":
            errs.append(f"{where} links somewhere other than its YouTube watch page")
        if row.get("date") is not None and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(row.get("date"))):
            errs.append(f"{where} has a malformed date")
        elif row.get("kind") == "question_time" and row.get("date"):
            # The Senate does not sit at weekends: a weekend date is a title typo (speeches-press-008)
            # that needs a reviewed entry in scripts/corrections/senate_video.json.
            try:
                weekday = datetime.date.fromisoformat(row["date"]).weekday()
            except ValueError:
                errs.append(f"{where} has an impossible date")
            else:
                if weekday >= 5:
                    errs.append(f"{where} dates a Question Time to a weekend ({row['date']})")
        if row.get("kind") == "first_speech" and row.get("date") is None and re.search(r"\b\d{4}\s*$", str(row.get("title") or "")):
            # The title ends in a year, so it names a day the parser failed to read (speeches-press-009).
            errs.append(f"{where} is a first speech whose titled date was not parsed")
        if ("person_slug" in row or "person_pid" in row) and row.get("kind") != "first_speech":
            errs.append(f"{where} names a person on a row that is not a first speech")
        slug = row.get("person_slug")
        if slug is not None and not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", str(slug)):
            errs.append(f"{where} has a malformed person_slug")
        pid = row.get("person_pid")
        if pid is not None and not re.fullmatch(r"\w+", str(pid)):
            errs.append(f"{where} has a malformed person_pid")
    return errs


def state_bill_shape_errors(hub):
    """Record-level defects a reviewed state bill projection must not carry (data cleanup,
    10 Nov 2026, state-datasets-004/-005/-007/-010): one register identifier per bill, one
    event per (stage, date, house), the shown stage is the last event, and same-day
    Tasmanian stages keep the source table's row order."""
    errs, owner = [], {}
    for b in hub.get("bills", []):
        key = b.get("key")
        sid = b.get("source_id")
        if sid and b.get("jurisdiction") == "act":
            if sid in owner:
                errs.append(f"{key} and {owner[sid]} share register identifier {sid}")
            owner.setdefault(sid, key)
        events = b.get("events") or []
        seen = set()
        for e in events:
            ident = (e.get("stage"), e.get("date"), e.get("house"))
            if ident in seen:
                errs.append(f"{key} repeats event {ident}")
            seen.add(ident)
        if events and (b.get("last_action") != events[-1] or b.get("stage") != events[-1].get("stage")):
            errs.append(f"{key} stage/last_action is not its last event")
        rank = {}
        for i, v in enumerate(b.get("stage_values") or []):
            rank.setdefault((v.get("house"), v.get("stage"), v.get("value")), i)
        ordered = [e for e in events if (e.get("house"), e.get("stage"), e.get("date_raw")) in rank]
        for x, y in zip(ordered, ordered[1:]):
            if (x["date"] == y["date"] and x["house"] == y["house"]
                    and rank[(x["house"], x["stage"], x["date_raw"])] > rank[(y["house"], y["stage"], y["date_raw"])]):
                errs.append(f"{key} lists same-day stages out of source order ({x['stage']!r} before {y['stage']!r})")
                break
    return errs[:20]


def check_social_speeches() -> list[str]:
    """Use the same offline record, source, coverage and member checks as the generator."""
    try:
        result = subprocess.run(
            [os.environ.get("OPAX_NODE") or "node", "scripts/build_social_speeches.mjs", "--check"],
            cwd=ROOT, capture_output=True, text=True, timeout=30,
        )
    except (OSError, subprocess.TimeoutExpired) as error:
        return [f"Cannot validate social speeches: {error}"]
    return [] if result.returncode == 0 else [f"Invalid social speeches: {result.stderr[:350]}"]


def check_electorates() -> list[str]:
    """The published electorate release (parli/ingest/electorates.py, scripts/export_electorates.py).

    A service record filed under a second, id-less person is how Bill Shorten's 2019 and 2022
    Maribyrnong candidacies came to name nobody (people.json had 'William Richard Shorten' with no
    legacy_person_id beside 10580 'Bill Shorten'); the builder now joins by OpenAustralia id."""
    import hashlib
    errs = []
    try:
        manifest = json.loads((ROOT / PUBLIC / "electorates/manifest.json").read_text())
        base = f"/electorates/releases/{manifest['release_id']}/"
        for key in ("index_url", "people_url", "reference_url", "crosswalk_url"):
            if not manifest[key].startswith(base):
                errs.append(f"{key} is not in release {manifest['release_id']}")
        release = ROOT / PUBLIC / base.strip("/")
        for name, digest in manifest["files"].items():
            path = release / name
            if not path.is_file():
                errs.append(f"{name} listed but missing")
            elif hashlib.sha256(path.read_bytes()).hexdigest() != digest:
                errs.append(f"{name} differs from its manifest sha256")
        people = json.loads((release / "people.json").read_text())["people"]
        reference = json.loads((release / "reference.json").read_text())
    except (OSError, KeyError, TypeError, ValueError) as error:
        return errs + [f"unreadable release: {error}"]
    held = {}
    for person in reference["people"]:
        legacy = person.get("legacy_person_id")
        if legacy is not None and held.setdefault(str(legacy), person["person_id"]) != person["person_id"]:
            errs.append(f"OPAX person id {legacy} is held by {held[str(legacy)]} and {person['person_id']}")
    known = {p["person_id"] for p in people}
    for contest in reference["contests"]:
        for c in contest["candidates"]:
            if c["elected"] and not c.get("person_id"):
                errs.append(f"elected candidacy {c['candidate_id']} ({c['name']}) names no person")
            elif c.get("person_id") and c["elected"] and c["person_id"] not in known:
                errs.append(f"elected candidacy {c['candidate_id']} names {c['person_id']}, not in people.json")
    errs += _dissolved_for_errors(release, manifest, reference)
    return errs[:20]


def _dissolved_for_errors(release: Path, manifest: dict, reference: dict) -> list[str]:
    """dissolved_for is derived, never typed: each row carries what its own bundle gives on the release's date.

    A seat of a house a dissolution record names has the key (the election day, or null once the
    post-result roster reload is in the bundle); every other row has no key. The app draws a
    dissolved seat with no member, so a wrong or missing value here calls someone a member."""
    from scripts.export_electorates import expected_dissolved_for
    errs = []
    try:
        rows = json.loads((release / "index.json").read_text())["electorates"]
    except (OSError, KeyError, TypeError, ValueError) as error:
        # A release with no dissolution records and no index has nothing to check here.
        return [f"dissolved_for cannot be checked: {error}"] if reference.get("dissolutions") else []
    try:
        expected = expected_dissolved_for(reference, manifest["generated"]) if reference.get("dissolutions") else {}
    except (KeyError, TypeError, ValueError) as error:
        return [f"dissolved_for cannot be checked: {error}"]
    for row in rows:
        eid = row["electorate_id"]
        want = expected.get(eid, "absent")
        got = row.get("dissolved_for", "absent")
        if got != want:
            errs.append(f"{row['name']} ({row['chamber']}): dissolved_for is {got!r}, the bundle gives {want!r}")
            continue
        if eid in expected:
            try:
                detail = json.loads((release / f"{eid}.json").read_text())
            except (OSError, ValueError) as error:
                errs.append(f"{eid}.json unreadable: {error}")
                continue
            if detail.get("dissolved_for", "absent") != want:
                errs.append(f"{eid}.json: dissolved_for differs from its index row")
    return errs[:10]


def check_promoted_hub(name):
    from scripts.promote_hub_data import ASSETS, validated_asset
    try:
        expected, _ = validated_asset(name)
        if (ROOT / PUBLIC / ASSETS[name]).read_bytes() != expected:
            return ["public asset differs from reviewed staged projection"]
        if name.startswith("bills-"):
            return state_bill_shape_errors(json.loads(expected))
        return []
    except (ValueError, KeyError, OSError, TypeError) as error:
        return [str(error)]


CHECKS = {"bills": check_bills, "instruments": check_instruments, "audit": check_audit, "annual-reports": check_annual_reports, "integrity-reports": check_integrity_reports, "royal-commissions": check_royal_commissions, "budget": lambda: check_promoted_hub("budget"), "vic-gifts": lambda: check_promoted_hub("vic-gifts"), "bills-tas": lambda: check_promoted_hub("bills-tas"), "bills-act": lambda: check_promoted_hub("bills-act"), "evidence": check_evidence, "votes": check_votes, "divisions": check_divisions, "seovotes": check_seovotes,
          "corpus": check_corpus, "wrangler": check_wrangler,
          "money": check_money, "grants": check_grants, "suppliers": check_suppliers, "access": check_access,
          "expenses": check_expenses, "interests": check_interests, "fits": check_fits, "speakers": check_speakers,
          "people": check_people, "firsts": check_firsts, "pay": check_pay, "discovery": check_discovery, "taxcharity": check_taxcharity,
          "video": check_video, "social-speeches": check_social_speeches, "electorates": check_electorates}
# Checks for data no nightly group carries; none today. (The electorate release was one until the
# nightly began republishing it for dissolved_for.)
MANUAL_CHECKS = {}


def main() -> int:
    groups = sys.argv[1:] or list(CHECKS)
    bad = 0
    for g in groups:
        if g not in CHECKS and g not in MANUAL_CHECKS:
            print(f"unknown group {g!r}; choose from {', '.join([*CHECKS, *MANUAL_CHECKS])}", file=sys.stderr)
            return 64
        if (not sys.argv[1:] and g in ("instruments", "audit")
                and not (ROOT / PUBLIC / g / "manifest.json").is_file()
                and _head_names(PUBLIC + "/" + g, r".*") is None):
            print(f"SKIP {g} (no catalogue)")
            continue
        errs = (CHECKS.get(g) or MANUAL_CHECKS[g])()
        if errs:
            bad += 1
            for e in errs:
                print(f"FAIL {g}: {e}")
        else:
            print(f"ok   {g}")
    return bad


if __name__ == "__main__":
    sys.exit(main())
