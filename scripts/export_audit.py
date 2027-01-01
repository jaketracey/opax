#!/usr/bin/env python3
"""Bounded QAO catalogue from a reconciled worktree snapshot; no source requests."""
from collections import defaultdict
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
import subprocess

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from parli.ingest.qao_reports import (Held, ID, INDEX, LICENCE, COPYRIGHT, SAFE_MARKUP,
                                      HISTORICAL_JUSTICE_LABEL, STATUS_2026, direct_html_recipient,
                                      guard_count, local_path, public_body, source_url)
from parli.ingest.qao_bodies import explicit_recommendations, response_body_name
from scripts.report_agencies import report_agencies

CHUNK_ROWS = 100
SOURCE = "Source: Queensland Audit Office, CC BY 4.0"
PUBLIC_PDF_FIELDS = {'checked', 'status', 'sha256', 'page_count', 'pdf_url', 'licence_url', 'document_licence'}


# The QAO report pages list these separate downloads. Keep the published
# anchors verbatim: even the main PDF's filename can differ by a suffix.
REVIEWED_APPENDICES = json.loads(Path(__file__).with_name("qao_appendices.json").read_text())


def reviewed_appendices(row):
    """Return links only for the reviewed page. No PDF content or response counts."""
    source = REVIEWED_APPENDICES.get(row["id"])
    if (not source or row["licence"]["body_skipped"] or
            any(row.get(k) != source[k] for k in ("canonical_url", "tabled_date", "page_sha256"))):
        return []
    return [{"label": item["label"], "url": source_url(item["url"])} for item in source["appendices"]]


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n").encode()


def validate_record(row, *, public=False):
    if not ID.fullmatch(row["id"]) or not row["title"] or row["id"] != f"qao-{row['year']}-{row['number']}":
        raise Held("Invalid report identity")
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", row["tabled_date"]): raise Held("Missing tabled date")
    if not source_url(row["canonical_url"]).startswith((INDEX + "/", "https://www.qao.qld.gov.au/reports-resources/")):
        raise Held("Missing authoritative report URL")
    if row.get("pdf_url"): source_url(row["pdf_url"])
    licence = row["licence"]
    if licence.get("checked") is not True or licence.get("licence_url") != LICENCE:
        raise Held("Per-report licence review missing")
    if licence.get("status") not in ("exception", "cc-by-4.0"):
        raise Held("Unknown report licence status")
    if licence["status"] == "exception" and (not licence.get("body_skipped") or row["recommendations"] or row["entities"]):
        raise Held("Excepted report body must be skipped")
    if any(not public_body(entity) for entity in row["entities"]): raise Held("Non-public audited entity")
    for rec in row["recommendations"]:
        if (rec["number"] is not None and (type(rec["number"]) is not int or rec["number"] < 1)) or not rec["text"] or rec.get("source_text") != "QAO's text":
            raise Held("Incomplete source recommendation")
        # Only text and the narrow formatting subset produced by the loader.
        markup = SAFE_MARKUP.sub("", rec.get("html", ""))
        if "<" in markup or ">" in markup: raise Held("Unsafe recommendation markup")
        provenance = rec.get('provenance', 'html')
        if provenance != 'html' and (not re.fullmatch(r'pdf p\.[1-9]\d*', provenance) or provenance != f"pdf p.{rec.get('page')}"):
            raise Held('Invalid recommendation provenance')
    if public and "appendices" in row and row["appendices"] != reviewed_appendices(row):
        raise Held("Unverified QAO appendix links")
    if public and any("source_intro" in rec for rec in row["recommendations"]):
        if public_html_fields(row)["recommendations"] != row["recommendations"]:
            raise Held("Unverified recommendation introduction")
    if row.get('pdf'):
        pdf = row['pdf']
        if public and (set(pdf) - PUBLIC_PDF_FIELDS or 'extraction_holds' in row):
            raise Held('Internal PDF review fields escaped')
        if not public and not isinstance(pdf.get('reasons'), list): raise Held('Document hold review missing')
        if pdf.get('checked') is not True: raise Held('Document rights review missing')
        if pdf['sha256'] is not None and not re.fullmatch(r'[a-f0-9]{64}', pdf['sha256']): raise Held('Missing document hash')
        if pdf['status'] not in ('held', 'ready') or type(pdf['page_count']) is not int: raise Held('Invalid PDF receipt')
        if pdf['status'] == 'ready' and (pdf.get('reasons') or not pdf['sha256'] or pdf['page_count'] < 3 or licence['body_skipped']):
            raise Held('Uncleared PDF marked ready')
        if pdf['status'] == 'held' and ((not public and not pdf.get('reasons')) or row.get('body_units')): raise Held('Held PDF units escaped')
        if pdf['status'] == 'held' and (row.get('responses') or any(r.get('provenance','html') != 'html' for r in row['recommendations'])):
            raise Held('Held PDF body escaped')
    for response in row.get('responses', []):
        if not row.get('pdf') or row['pdf']['status'] != 'ready' or licence['body_skipped']: raise Held('Held response escaped')
        if set(response) != {'id', 'body', 'text', 'page_start', 'page_end', 'recommendation_numbers'}:
            raise Held('Unexpected entity response fields')
        if not response_body_name(response['body']) or not response['text'] or not 1 <= response['page_start'] <= response['page_end'] <= row['pdf']['page_count']:
            raise Held('Unattributed or invalid response')
        if response['recommendation_numbers'] != explicit_recommendations(response['text']):
            raise Held('Response recommendation join is not explicit')


def public_recommendations(rows):
    """Withhold advice misread as a recipient, including a previous item's inherited text."""
    advice = [r["text"] for r in rows if r.get("provenance", "html") == "html"]

    def copied_advice(label):
        # The HTML parser can capture everything before a later "should",
        # or span two "we recommend" clauses. Require the source words in
        # this report before dropping the derived field on a cached export.
        if label == "that, when":
            return any(t.startswith("We recommend that, when ") for t in advice)
        if ". We also recommend " in label:
            return any(label in t for t in advice)
        # Avoid treating an abbreviated name such as St. George as two sentences.
        crosses_sentence = len(label.split()) >= 8 and re.search(r"\. [A-Z(]", label)
        if label.startswith("We recommend ") or label.endswith(" This") or crosses_sentence:
            return any(t.startswith(label + " should") for t in advice)
        return False

    def project(rec):
        # This field is added only by the reviewed projection below. Never
        # carry it across a changed report, list, recipient or provenance.
        if "source_intro" in rec:
            rec = {k: v for k, v in rec.items() if k != "source_intro"}
        if rec.get("provenance", "html") != "html": return rec
        label = rec.get("addressed_to")
        if copied_advice(label or ""): label = None
        direct = direct_html_recipient(rec["text"])
        if direct and (not label or (label.startswith(direct + ", through ") and label in rec["text"])):
            label = direct
        return {**rec, "addressed_to": label} if label != rec.get("addressed_to") else rec

    return [project(rec) for rec in rows]


def reviewed_introductions(recs, labels, digest):
    """Attach the QAO heading to each numbered item in its reviewed range."""
    # Identical wording can appear under different headings in one report.
    # Match the entire ordered list before using the reviewed numbering.
    advice = "\n".join(rec["text"] for rec in recs).encode()
    if ([rec["number"] for rec in recs] != list(range(1, len(labels) + 1))
            or any(rec.get("provenance", "html") != "html" for rec in recs)
            or hashlib.sha256(advice).hexdigest() != digest):
        return recs
    return [{**rec, "addressed_to": label, "source_intro": f"We recommend that {label}:"}
            if rec.get("addressed_to") in (None, label) else rec
            for rec, label in zip(recs, labels)]


def public_html_fields(row):
    """Recover scope and introductions missing from the old HTML snapshot.

    These phrases occur outside the numbered advice. Use only the reviewed
    report page, and never substitute recommendation recipients for auditees.
    """
    # Discard any previously projected links before checking this snapshot.
    if "appendices" in row:
        row = {k: v for k, v in row.items() if k != "appendices"}
    if row["licence"]["body_skipped"]: return row
    if links := reviewed_appendices(row):
        row = {**row, "appendices": links}
    recs = public_recommendations(row["recommendations"])
    entities = row["entities"]
    source = (row["id"], row["canonical_url"], row.get("page_sha256"))
    if source == ("qao-2018-19-16", INDEX + "/follow-maintenance-public-schools",
                  "aa79b904aaa1be9916f8df5a35893f534dadfa0024547d4229437cdd19d70790"):
        recs = reviewed_introductions(recs, ["the Department of Education"],
            "5a4f0df99ec177d5157e347bafdbaafced5d3a4028c1234013051eb2af300aca")
    if source == ("qao-2018-19-17", INDEX + "/managing-consumer-food-safety-queensland",
                  "59f92ebcc90b65470356b70e9a15b173418603adff1a925a3d3f64701f427643"):
        # Training (7) remains under Queensland Health. Local government
        # starts at 8. Items 9 and 11 have identical advice for two councils.
        labels = (["the Department of Health, in collaboration with hospital and health services"] * 7
                  + ["the Brisbane City Council"] * 2 + ["the Council of the City of Gold Coast"] * 2
                  + ["the Cairns Regional Council"] * 3)
        recs = reviewed_introductions(recs, labels,
            "dca68aeecc7e54c7acd8d96aa2e319f7139070edb649356ebdce67c28c76b7c4")
    if source == ("qao-2026-27-1", INDEX + "/rehabilitating-reintegrating-prisoners",
                  "aa17cc84201833bfa8f3e2b2cb3860247f96f11cd27764fe346225541be44ebf"):
        # Each of five first-column lists has its own QAO introduction.
        recs = reviewed_introductions(recs, ["Queensland Corrective Services"] * 5,
            "bef6c542eea9a825ab3bb6d18c0e015eb90bf3adb5719a4e013a99f1ef3aec97")
    if source == (*STATUS_2026, "9b4e5ff677c689cf6a17de6d4c32c8a492163edd56b706a91f665aa9392629e1"):
        # The old parser used the historical gambling audit's scope. The
        # only new advice is Chapter 3, Recommendation 1 (QAO HTML, CC BY 4.0).
        entities = [e for e in entities if e != HISTORICAL_JUSTICE_LABEL]
        if not recs:
            value = ("We recommend that Queensland Police Service reopens the recommendations from "
                     "Regulating firearms (Report 8: 2020–21) that we assessed as partially implemented "
                     "and continues implementation until it has addressed the remaining elements.")
            markup = "<p>" + value.replace("Regulating firearms", "<em>Regulating firearms</em>") + "</p>"
            recs = [{"number": 1, "html": markup, "addressed_to": "Queensland Police Service",
                     "source_text": "QAO's text", "text": value, "provenance": "html"}]
    if source == ("qao-2026-27-8", INDEX + "/using-data-improve-road-safety",
                  "5aa5a4bbbaa31df690f3428f4521e8da794cee11343c79225b331e69280825ff") and not entities:
        # The opening scope sentence expands TMR and QPS, named together
        # under "What did we audit?".
        entities = ["Department of Transport and Main Roads", "Queensland Police Service"]
    if source == ("qao-2026-27-7", INDEX + "/implementing-unify-system",
                  "db0665e969aef2ea6f515896274e7643fba4146fad215018c29c8d810daa4cfd"):
        # "We audited" lists both departments. The table has two separate
        # "We recommend that" headings, one above item 1 and one above 5.
        first = "Department of Families, Seniors, Disability Services and Child Safety"
        second = "Department of Youth Justice and Victim Support"
        if [name.partition(" as the owner of ")[0] for name in entities] == [first, second]:
            entities = [first, second]
        labels = ["the " + first] * 4 + ["the " + first + " and the " + second]
        recs = reviewed_introductions(recs, labels,
            "e603db9bbcb1e42ae0eb4bc36a38bdd674827c39950b6695ec98c3bc4361e1c9")
    return {**row, "entities": entities, "recommendations": recs}


def plan_export(snapshot, agencies=()):
    rows = snapshot["reports"]
    guard_count(len(rows), snapshot["listed"])
    if snapshot.get("complete") is not True or snapshot["count"] != len(rows) or len({r["id"] for r in rows}) != len(rows):
        raise Held("Unreconciled audit snapshot")
    for row in rows: validate_record(row)
    rows = [public_html_fields(row) for row in rows]
    names = defaultdict(list)
    for agency in agencies:
        # Commonwealth and Queensland departments can have identical names.
        # Exact spelling never overrides the registry's source jurisdiction.
        if agency.get("jurisdiction") == "qld" and agency.get("id") and agency.get("name"):
            names[agency["name"]].append(agency["id"])
    payloads, chunks, lookup, catalogue = {}, [], {}, []
    # Exact source strings only. Ambiguous exact names remain plain text.
    records = [{**row, "entity_links": {name: "/subject/agency/" + str(names[name][0])
                for name in row["entities"] if len(names[name]) == 1}} for row in sorted(rows, key=lambda r: r["id"])]
    for row in records:
        responses = row.pop('responses', [])
        row.pop('body_units', None)
        if snapshot.get('phase') == 2:
            # The complete review and extraction holds stay in local snapshots
            # and rights receipts. Readers get document terms and source facts.
            row['pdf'] = {k:v for k,v in row['pdf'].items() if k in PUBLIC_PDF_FIELDS}
            row.pop('extraction_holds', None)
            row['licence'] = {k:v for k,v in row['licence'].items() if k != 'notices'}
            row['response_count'] = len(responses)
            row['has_responses'] = bool(responses)
            if responses:
                name = f"responses-{row['id']}.json"
                row['responses_path'] = '/audit/' + name
                payloads[name] = encoded({'report_id': row['id'], 'records': responses})
    for offset in range(0, len(records), CHUNK_ROWS):
        batch = records[offset:offset + CHUNK_ROWS]
        filename = f"reports-{1 + offset // CHUNK_ROWS}.json"
        chunk = len(chunks)
        for row in batch:
            lookup[row["id"]] = chunk
            catalogue.append({k: row[k] for k in ("id", "number", "year", "report_label", "title", "tabled_date", "sectors", "entities", "canonical_url")})
            if snapshot.get('phase') == 2:
                catalogue[-1]['has_responses'] = row['has_responses']
                catalogue[-1]['recommendation_count'] = len(row['recommendations'])
        body = encoded({"records": batch}); payloads[filename] = body
        chunks.append({"path": "/audit/" + filename, "count": len(batch), "bytes": len(body)})
    catalogue.sort(key=lambda r: (r["tabled_date"], r["number"], r["id"]), reverse=True)
    payloads["index.json"] = encoded({"records": catalogue})
    manifest = {"schema": 1, "complete": True, "phase": snapshot.get('phase', 1), "count": len(rows), "listed": snapshot["listed"],
                "generated_at": snapshot["generated_at"], "index_url": "/audit/index.json", "lookup": lookup, "chunks": chunks,
                "recommendations": sum(len(r["recommendations"]) for r in rows),
                "licence_exceptions": sorted(r["id"] for r in rows if r["licence"]["body_skipped"]),
                "facets": {"year": sorted({r["year"] for r in rows}, reverse=True),
                           "sector": sorted({s for r in rows for s in r["sectors"]}),
                           "entity": sorted({e for r in rows for e in r["entities"]})},
                "attribution": {"source": SOURCE, "source_url": INDEX, "licence_url": LICENCE, "copyright_url": COPYRIGHT,
                    "copyright_notice": snapshot["policy"]["copyright_notice"], "owner": "State of Queensland (Queensland Audit Office)",
                    "changes": "Report metadata arranged into a catalogue. Recommendations reproduce QAO's words with HTML formatting simplified; no model summaries. Responses and PDF bodies are excluded.",
                    "exceptions": "Report pages checked individually. Recommendations and body-derived entities are withheld for licence exceptions. Images, logos and multimedia are excluded.",
                    "endorsement": "No endorsement by the State of Queensland or Queensland Audit Office is implied."},
                "limitations": ["Index + HTML recommendations only; PDF bodies and entity responses are phase 2.",
                    "Audited public bodies are included only where the HTML explicitly identifies audit scope; missing names stay unknown.",
                    "Generic recommendation addressees remain source text, not audited entities. No person entities or joins."]}
    if snapshot.get('phase') == 2:
        manifest.update(bodies=sum(r['pdf']['status'] == 'ready' for r in rows),
                        html_recommendations=sum(rec.get('provenance','html') == 'html' for r in rows for rec in r['recommendations']),
                        pdf_recommendations=sum(rec.get('provenance','html') != 'html' for r in rows for rec in r['recommendations']),
                        responses=sum(len(r.get('responses', [])) for r in rows),
                        pdf_holds=[{'id':r['id'], 'document_licence':r['pdf']['document_licence']} for r in rows if r['pdf']['status'] == 'held'],
                        recommendation_mismatches=snapshot.get('recommendation_mismatches', []),
                        recommendation_compared_reports=snapshot.get('recommendation_compared_reports', 0))
        manifest['attribution'].update(changes='Report metadata arranged into a catalogue. HTML recommendations reproduce the report pages under their CC BY 4.0 grant, with formatting simplified and html provenance. PDF-derived text retains its PDF page reference. No model summaries.',
                                       exceptions='HTML page exceptions and PDF terms are reviewed separately. The two original page exceptions remain held. PDF bodies and responses are held under their document-level terms; the HTML page grant applies separately. Images and logos are excluded.')
        manifest['limitations'] = ['PDF bodies are staged locally for KB review; no KB publication by this loader.',
                                  'Signatories remain only inside verbatim response text. No person entities, fields or joins.']
    payloads["manifest.json"] = encoded(manifest)
    payloads["ready.json"] = encoded({"complete": True, "count": manifest["count"], "listed": manifest["listed"], "export_date": manifest["generated_at"][:10]})
    return payloads, manifest


def export(snapshot_path, out):
    snapshot_path, out = local_path(snapshot_path), local_path(out)
    snapshot = json.loads(snapshot_path.read_text())
    old = json.loads((out / "manifest.json").read_text()) if (out / "manifest.json").exists() else {}
    guard_count(snapshot["count"], snapshot["listed"], old.get("count", 0))
    if snapshot.get('phase') == 2 and not set(old.get('lookup', {})).issubset({r['id'] for r in snapshot['reports']}):
        raise Held('Audit export would lose an accepted report')
    agency_index = report_agencies(ROOT)
    jurisdiction = {"Commonwealth": "federal", "Queensland": "qld"}.get(agency_index.get("meta", {}).get("scope"))
    agencies = [{**a, "jurisdiction": a.get("jurisdiction", jurisdiction)} for a in agency_index["agencies"]]
    payloads, manifest = plan_export(snapshot, agencies)
    projected = {name:json.loads(body) for name,body in payloads.items()}
    manifest = projected['manifest.json']
    for chunk in manifest['chunks']: chunk['bytes'] = len(encoded(projected[Path(chunk['path']).name]))
    payloads = {name:encoded(body) for name,body in projected.items()}
    out.mkdir(parents=True, exist_ok=True)
    for name, body in payloads.items():
        path = out / name
        if path.exists() and path.read_bytes() == body: continue
        tmp = out / (name + ".tmp"); tmp.write_bytes(body); tmp.replace(path)
    for path in out.glob("*.json"):
        if path.name not in payloads: path.unlink()
    files, size = len(payloads), sum(map(len, payloads.values()))
    print(json.dumps({"reports": manifest["count"], "recommendations": manifest["recommendations"], "files": files, "bytes": size}))
    return manifest


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--snapshot", default=str(ROOT / "scripts/state/qao/snapshot.json"))
    parser.add_argument("--out", default=str(ROOT / "portal/public/audit"))
    args = parser.parse_args()
    try: export(args.snapshot, args.out)
    except (Held, OSError, ValueError, KeyError) as error:
        print(f"QAO EXPORT HELD: {error}", file=sys.stderr); sys.exit(3)
