#!/usr/bin/env python3
"""Export verified APH identities for JSON-LD, using pinned OpenAustralia records.

OpenAustralia's lib/person.rb explicitly defines its person id as 10000 plus
the CSV person count. That id is different from the APH MPID in column two.
Both the verified roster id and an agreeing source name are required here.
No remote database or API key is required. All network access is a public GET.
"""

import sys as _donor_sys
from pathlib import Path as _DonorPath
_donor_sys.path.insert(0, str(_DonorPath(__file__).resolve().parents[1]))

import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import unicodedata
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parli.ingest.http import urlopen
from scripts.oa_people_ids import rows as oa_rows, suspect


ROOT = Path(__file__).resolve().parents[1]
SOURCE_COMMIT = "061ec16fdc68ef52544a35d8c4f6413e4622e6cb"
SOURCE_BASE = f"https://raw.githubusercontent.com/openaustralia/openaustralia-parser/{SOURCE_COMMIT}"
SOURCE_URL = f"{SOURCE_BASE}/data/people.csv"
ID_SOURCE_URL = f"{SOURCE_BASE}/lib/person.rb"
SOURCE_SHA256 = "42e310b1a1e8b63243e6027f0c07303bf068c1ef9db5d9fc9744880d93ed007f"


def name_key(value):
    value = unicodedata.normalize("NFKD", value or "")
    words = re.findall(r"[a-z]+", value.lower())
    while words and words[0] in {"the", "hon", "honourable", "mr", "mrs", "ms", "dr", "sen", "senator", "sir"}:
        words.pop(0)
    return " ".join(words)


def names_agree(name, source_names):
    key = name_key(name)
    if len(key.split()) < 2:
        return False
    for source in source_names:
        source_key = name_key(source)
        if key == source_key:
            return True
        # Middle names are omitted from the client directory. Initials-only
        # prints, nicknames and surname-only prints never pass this shortcut.
        first_last = lambda text: (text.split()[0], text.split()[-1])
        if len(source_key.split()) >= 2 and len(key.split()[0]) > 1 and first_last(key) == first_last(source_key):
            return True
    return False


def build_profile_links(csv_text, roster, photos, credits, corrections=None):
    sources = {}
    # APH ids are text: six source rows carry '7E4'-style ids a spreadsheet turned into
    # '70000', put right by the reviewed scripts/corrections/oa-people.json.
    for number, aph_id, names in oa_rows(csv_text, corrections):
        if not names or not re.fullmatch(r"[A-Za-z0-9]+", aph_id):
            continue
        sources[str(10000 + int(number))] = {"aphMpid": aph_id, "name": names[0], "names": names}
    people, by_name, rejected = {}, {}, 0
    ambiguous = set()
    for person in roster["people"]:
        names = [person["name"], person.get("full") or person["name"]]
        pid = str(person.get("pid") or "")
        source = sources.get(pid)
        record = {}
        if source:
            if any(names_agree(name, source["names"]) for name in names):
                record = {"name": source["name"], "aphMpid": source["aphMpid"],
                          "aphProfileUrl": f"https://www.aph.gov.au/Senators_and_Members/Parliamentarian?MPID={source['aphMpid']}"}
                people[pid] = record.copy()
            else:
                rejected += 1
        for name in set(names):
            key = name.strip().lower()
            # A verified full name does not make a bare surname a safe alias.
            # This also applies to unverified photo-based Wikidata links.
            if len(key.split()) < 2 or len(name_key(name).split()) < 2 or key in ambiguous:
                continue
            photo = photos.get(key, "")
            qid = credits.get(photo, {}).get("wikidata") or (photo[3:] if photo.startswith("wd-") else "")
            known = dict(record)
            if re.fullmatch(r"Q[1-9][0-9]*", qid):
                known["wikidata"] = qid
            if key in by_name and by_name[key] != known:
                ambiguous.add(key)
                del by_name[key]
            else:
                by_name[key] = known
    by_name = {name: record for name, record in by_name.items() if record}
    damaged = sorted(pid for pid, record in people.items() if suspect(record["aphMpid"]))
    if damaged:
        # A spreadsheet-exponent id the corrections do not explain links to a profile APH does not have.
        raise ValueError("APH ids with the '70000' exponent-damage shape need a reviewed correction in "
                         "scripts/corrections/oa-people.json: " + ", ".join(damaged))
    return {
        "meta": {
            "source_url": SOURCE_URL, "source_commit": SOURCE_COMMIT, "person_id_source_url": ID_SOURCE_URL,
            "source_sha256": hashlib.sha256(csv_text.encode()).hexdigest(),
            "roster_generated": roster.get("meta", {}).get("generated"),
            "join": "Verified roster OpenAustralia pid and an agreeing full or alternate name; no surname-only joins.",
            "aph_people": len(people), "named_profiles": len(by_name), "identity_mismatches_omitted": rejected,
            "wikidata_source": "/photos/people.json and /photos/credits.json",
        },
        "people": dict(sorted(people.items())),
        "by_name": dict(sorted(by_name.items())),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--people-csv", type=Path, help="An already downloaded copy of the pinned source CSV")
    parser.add_argument("--output", type=Path, default=ROOT / "portal/public/profile-links.json")
    args = parser.parse_args()
    if args.people_csv:
        csv_text = args.people_csv.read_text()
    else:
        with urlopen(SOURCE_URL, timeout=30) as response:
            csv_text = response.read().decode("utf-8")
    if hashlib.sha256(csv_text.encode()).hexdigest() != SOURCE_SHA256:
        raise ValueError("The profile source CSV does not match the pinned source digest.")
    public = ROOT / "portal/public"
    read = lambda path: json.loads((public / path).read_text())
    result = build_profile_links(csv_text, read("parliamentarians.json"), read("photos/people.json"), read("photos/credits.json"))
    args.output.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"Exported {result['meta']['aph_people']} verified APH identities and {result['meta']['named_profiles']} named profiles.")


if __name__ == "__main__":
    main()
