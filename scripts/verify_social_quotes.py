"""Check the reviewed social quotes against OpenAustralia's published chamber XML.

Run from the repository root with python -m scripts.verify_social_quotes DIR.
Pass --download to collect missing chamber days into DIR. Never fetch in CI.
"""
import argparse
import json
import re
from pathlib import Path
from xml.etree import ElementTree

from parli.ingest.honest_http import HonestHTTP


def verify(directory: Path, download: bool = False) -> int:
    reviewed = json.loads(Path(__file__).with_name("social_quotes.json").read_text())
    http = HonestHTTP() if download else None
    for slug, entry in reviewed.items():
        gid = entry["gid"]
        match = re.fullmatch(r"uk\.org\.publicwhip/(lords|debate)/(\d{4}-\d\d-\d\d)\.\d+\.\d+", gid)
        if not match:
            raise ValueError(f"{slug} has an unrecognised contribution ID")
        chamber = "senate" if match[1] == "lords" else "representatives"
        day = match[2]
        path = directory / f"{chamber}-{day}.xml"
        if http and not path.exists():
            url = f"https://data.openaustralia.org.au/scrapedxml/{chamber}_debates/{day}.xml"
            raw = http.get(url)
            ElementTree.fromstring(raw)
            directory.mkdir(parents=True, exist_ok=True)
            path.write_bytes(raw)
        chamber_day = ElementTree.parse(path).getroot()
        items = [s for s in chamber_day.findall("speech") if s.get("id") == gid]
        if (len(items) != 1 or items[0].get("speakername") != entry["xmlName"]
                or items[0].get("talktype") != "speech" or (chamber_day.get("proof") == "1") != entry["proof"]):
            raise ValueError(f"{slug} needs a speaker or transcript status review")
        # Italic block quotations can be someone else's words read into the record.
        paragraphs = [" ".join("".join(p.itertext()).split()) for p in items[0].findall("p")
                      if not p.get("class") and p.find(".//i") is None]
        if not any(entry["quote"] in text for text in paragraphs):
            raise ValueError(f"{slug} is absent from the speaker's own paragraphs")
    return len(reviewed)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--download", action="store_true")
    args = parser.parse_args()
    print(f"{verify(args.directory, args.download)} excerpts matched chamber XML")
