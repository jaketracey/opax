#!/usr/bin/env python3
"""Public projection of the Transparency Portal snapshot (no source requests).

Reads ~/.cache/autoresearch/transparency/snapshot.json (parli.ingest.transparency_portal)
and writes portal/public/annual-reports/:

  index.json                bodies, their reports by year and one headline row per
                            body-year (staff numbers, consultancy and non-consultancy
                            contract spend, departmental statement of comprehensive income)
  remuneration-<year>.json  key management personnel (one row per person as published),
                            senior executive and other highly paid staff bands
  suppliers-<year>.json     organisations receiving reportable consultancy and
                            non-consultancy contract expenditure
  manifest.json             counts, snapshot dates, source, licences and caveats

Every row keeps the Portal's item id (stable GUID), its last-modified time, the API
URL that returns it and the report page it belongs to. Original monetary text is
retained; guarded source corrections are documented in the remuneration registry.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import hashlib
import json
import os
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from parli.ingest.transparency_portal import CACHE, LICENCE_NCE, LICENCE_OWN, SITE, number, clean, footnote_free_name, projected_publication_date  # noqa: E402
from parli.ingest.transparency_legacy import DATASETS_PAGE, SNAPSHOT as LEGACY_SNAPSHOT  # noqa: E402
from scripts.report_agencies import report_agencies  # noqa: E402
from parli.ingest.remuneration_values import normalize_values, component_checks, table_relationship_checks, canonical_row, supplier_number  # noqa: E402

OUT = ROOT / "portal" / "public" / "annual-reports"
SCHEMA = 1
KMP_COLUMNS = [("base_salary", "base_salary"), ("bonuses", "bonuses"), ("other_benefits", "other_benefits_and_allowances"),
               ("superannuation", "superannuation_contributions"), ("long_service_leave", "long_service_leave"),
               ("other_long_term", "other_long_term_benefits"), ("termination", "termination_benefits"),
               ("total", "total_remunerations")]
BAND_COLUMNS = [("base_salary", "average_base_salary"), ("bonuses", "average_bonuses"),
                ("other_benefits", "average_other_benefits_and_allowances"),
                ("superannuation", "average_superannuation_contributions"), ("long_service_leave", "average_long_service_leave"),
                ("other_long_term", "average_other_long_term_benefits"), ("termination", "average_termination_benefits"),
                ("total", "average_total_remuneration")]
CAVEATS = [
    "Figures originate in each entity's Transparency Portal disclosures under the PGPA Rule. Documented source corrections and inherited reference-mark repairs retain original monetary text in as_published; see OPAX's remuneration audit for provenance and verification limits.",
    "Key management personnel remuneration is reported on an accrual basis for the period each person held the role, so part-year amounts are not annual salaries.",
    "Senior executive and other highly paid staff rows are bands with a count and averages, not individuals. Never multiply or add averages across bands, bodies or years.",
    "Contract spend is in thousands of dollars, GST inclusive, as published. Total expenses come from the departmental statement of comprehensive income extract; administered items are excluded.",
    "Staff numbers are headcounts as published in the all ongoing and all non-ongoing employee tables, not full-time equivalents.",
    "Key management personnel, band and supplier rows for 2018-19 to 2021-22 come from the files on the Portal's Data sets page; later years and all headline figures come from its structured annual report tables (2022-23 onward). 2025-26 reports are still being tabled.",
    "Supplier spend before 2022-23 is stated in each file's own unit: dollars for 2020-21 and thousands of dollars for 2021-22. Organisations paid were not published as a table before 2020-21.",
    "A footnote reference attached to a person's name in the source table (for example a trailing 1, * or [2]) is removed from the name; the cell as published is kept in name_as_published. Lines in a key management personnel table that name no one are kept as kmp_total (the table's own total) or kmp_other (a bare number or a band label) rows, not as people.",
    "Older-year rows are matched to a body only where the published entity name, or one of the Portal's listed names for it, matches exactly. Other entity names are kept as published.",
]


# Components may be rounded (often to the nearest thousand), so a gap within half a per cent is not flagged.
# "Toal" and "Totla" are total lines as some entities typed them (Fair Work Commission 2024-25): only as the whole cell,
# so a person named "Toal, Jane" stays a person.
TOTAL_ROW = re.compile(r"^\s*(?:(?:sub-?\s*|grand\s+)?totals?(?![a-z])|(?:toal|totla)\s*$)", re.I)
# A line in a key management personnel table that names no one: a bare number or a remuneration band label.
NO_PERSON = re.compile(r"^\s*(?:\$|[\d\s,.]+$)")


def kmp_kind(name):
    if TOTAL_ROW.match(name or ""):
        return "kmp_total"  # a table's own total line, not a person
    return "kmp_other" if NO_PERSON.match(name or "") else "kmp"


def kmp_name(name, published=None):
    """The name without a trailing footnote reference, plus the cell as published when they differ."""
    raw = published or name
    plain, marker = footnote_free_name(raw)
    return {"name": plain, **({"name_as_published": raw} if marker is not None else {})}
# Average reportable contract value (in $'000) above which a published thousands-of-dollars
# figure is flagged as possibly entered in dollars. Flagged figures are kept as published.
SCALE_LIMIT = {"consultancy": 5_000, "non_consultancy": 50_000}


def scale_flags(headline_rows):
    """Flag contract spend that is implausible as thousands of dollars: an average per
    contract above SCALE_LIMIT, or 100 times or more the body's own median across years."""
    by = defaultdict(list)
    for h in headline_rows:
        for k in SCALE_LIMIT:
            c = h.get(k)
            if c and c.get("expenditure_thousands") is not None:
                by[(h["body_id"], k)].append(c)
    for (body, k), items in by.items():
        vals = sorted(c["expenditure_thousands"] for c in items if c["expenditure_thousands"] > 0)
        med = vals[len(vals) // 2] if vals else None
        for c in items:
            e, n = c["expenditure_thousands"], c.get("contracts")
            reasons = []
            if n and e / n > SCALE_LIMIT[k]:
                reasons.append(f"average above ${SCALE_LIMIT[k] // 1000} million per contract")
            if med and len(vals) >= 3 and e >= 100 * vals[0] and e > med * 10:
                reasons.append("100 times or more this body's figure in another year")
            if reasons:
                # Older readers default to $'000 for every spending component
                # unless a table supplies an explicit unit.
                c["unit"] = "Labelled in thousands of dollars including GST, scale uncertain"
                c["scale_check"] = ("Possibly entered in dollars rather than thousands of dollars ("
                                    + "; ".join(reasons) + "). Shown as published; check the annual report.")


def atomic(path: Path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    data = (json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)
    return hashlib.sha256(data).hexdigest(), len(data)


def norm_name(value):
    v = (value or "").lower().replace("&", " and ")
    v = re.sub(r"^the\s+", "", v)
    return re.sub(r"[^a-z0-9]+", " ", v).strip()


def norm_label(label):
    v = (label or "").lower()
    v = re.sub(r"^(expenses?|income)\s*-\s*", "", v)
    return re.sub(r"[^a-z]+", " ", v).strip()


def cell(cells, key):
    return (cells.get(key) or [None, None])[1]


def staff_total(fields):
    # The corporate entity non-ongoing template uses a double underscore
    # for the same "Total | Total" cell. Preserve a stated blank or zero.
    return cell(fields, "total_total" if "total_total" in fields else "total__total")


def money_cols(cells, columns):
    """Numbers parsed from complete monetary cells; published text is kept in `as_published`
    whenever it is not exactly that number's plain digits (or is not a number at all)."""
    out, raw_cells = {}, {}
    for name, key in columns:
        raw = cell(cells, key)
        value = number(raw)
        out[name] = value
        if raw is not None and (value is None or raw != str(value)):
            raw_cells[name] = raw
    if raw_cells:
        out["as_published"] = raw_cells
    return out


def field_by_label(fields, *labels):
    want = {norm_label(l) for l in labels}
    for key, (label, value) in fields.items():
        if norm_label(label) in want:
            return value
    return None


def contract_figures(fields):
    # The two templates use different keys. Match the printed labels exactly:
    # norm_label would discard the difference between $ and $'000.
    cells = {label: value for label, value in fields.values()}
    values = {}
    for label, prefix in (("Total", ""), ("New contracts", "new_"), ("Ongoing contracts", "ongoing_")):
        values[prefix + "contracts"] = cells.get(label + " | Number")
        values[prefix + "expenditure_thousands"] = cells.get(label + " | Expenditure $'000 (GST inc)")
    figures = {k: number(v) for k, v in values.items()}
    raw = {k: v for k, v in values.items() if k not in ("new_contracts", "ongoing_contracts")
           and v is not None and str(figures[k]) != v}
    return {**figures, **({"as_published": raw} if raw else {})}


def unit_for(table):
    if table["content_type"] == "dt_extract_dept_statement_comp_income_nce_24":
        return "$'000", "Portal template for this table type; the table item itself does not state a unit"
    return "$'000", "stated in the table"


# Historical CSV labels whose current name or aliases are ambiguous or have changed.
# Reviewed against the Portal government_body.annual_reports relationships. Pin both
# codenames and the exact year and title, including the former name. No fuzzy joins.
REVIEWED_LEGACY_REPORTS = {
    "Australian Skills Quality Authority": ("australian_skills_quality_authority__national_voca_cea5e1c", {
        "2018-19": "australian_skills_quality_authority_annual_report_",
        "2019-20": "australian_skills_quality_authority_annual_report__c77592d",
        "2020-21": "australian_skills_quality_authority_annual_report__1515c30",
        "2021-22": "australian_skills_quality_authority_annual_report__e129583",
    }),
    "Creative Partnerships Australia": ("creative_partnerships_australia_ltd", {
        "2021-22": "creative_partnerships_australia_annual_report_2021",
    }),
    "Department of Education": ("department_of_education", {
        "2018-19": "department_of_education_annual_report_2018_19",
    }),
    "Fair Work Ombudsman and Registered Organisations Commission Entity": ("fair_work_ombudsman_and_registered_organisations_c", {
        "2018-19": "fair_work_ombudsman_and_registered_organisations_c_1a3aa33",
        "2019-20": "fair_work_ombudsman_and_registered_organisations_c_3cecc4c",
        "2020-21": "fair_work_ombudsman_and_registered_organisations_c_222ee89",
        "2021-22": "fair_work_ombudsman_and_registered_organisations_c_52c42a0",
    }),
    "National Disability Insurance Scheme Launch Transition Agency": ("national_disability_insurance_scheme_launch_transi", {
        "2018-19": "national_disability_insurance_scheme_launch_transi_de383d4",
        "2019-20": "national_disability_insurance_scheme_launch_transi_b3a85e3",
        "2020-21": "national_disability_insurance_scheme_launch_transi_2e29e59",
    }),
    "National Intermodal Corporation": ("national_intermodal_corporation_limited", {
        "2021-22": "national_intermodal_corporation_annual_report_2021",
    }),
    "National Recovery and Resilience Agency": ("national_recovery_and_resilience_agency", {
        "2020-21": "national_recovery_and_resilience_agency_annual_rep",
        "2021-22": "national_recovery_and_resilience_agency_annual_rep_9c73674",
    }),
    "Professional Services Review Scheme": ("professional_services_review", {
        "2018-19": "professional_services_review_scheme_annual_report_",
        "2019-20": "professional_services_review_scheme_annual_report__4fceffa",
        "2020-21": "professional_services_review_scheme_annual_report__f4873af",
        "2021-22": "professional_services_review_scheme_annual_report__97419c2",
    }),
}


def legacy_report_links(bodies):
    """Resolve the reviewed CSV labels only while the original report links remain unique."""
    titles = defaultdict(list)
    owners = Counter()
    years = Counter()
    for body_id, body in bodies.items():
        for report in body["reports"]:
            title = (report.get("title") or "").replace("–", "-")
            code = report.get("codename")
            titles[report["year"], title].append((body_id, code))
            owners[code] += 1
            years[body_id, report["year"]] += 1
    links = {}
    for entity, (body_id, reports) in REVIEWED_LEGACY_REPORTS.items():
        for year, code in reports.items():
            candidates = titles.get((year, f"{entity} Annual Report {year}"))
            if candidates == [(body_id, code)] and owners[code] == years[body_id, year] == 1:
                links[entity, year] = body_id
    return links


def legacy_id(key):
    return "legacy_" + re.sub(r"[^a-z0-9]+", "_", key).strip("_")[:150]


def refreshed_legacy_row(previous, raw, supplier=False):
    """Project a freshly rebuilt CSV row using the normal export's field order."""
    base = {"table_id": previous["table_id"]}
    rid = f"tp-{raw['year']}-{raw['id']}"
    if supplier:
        return {**base, "kind": raw["kind"], "record_id": rid,
                "organisation": raw["organisation"], "abn": raw["abn"], "source_row": raw["source_row"],
                **{k: raw[k] for k in ("expenditure_thousands", "expenditure_dollars") if k in raw},
                **({"organisation_as_published": raw["organisation_as_published"]} if raw.get("organisation_as_published") else {}),
                **({"expenditure_as_published": raw["expenditure_as_published"]} if raw.get("expenditure_as_published") else {}),
                "unit_as_published": raw["unit_as_published"]}
    if "averages" in raw:
        result = {**base, "kind": raw["kind"], "record_id": rid, "band": raw["band"],
                  "order": raw["source_row"], "source_row": raw["source_row"], "source_column": raw["source_column"],
                  "count": raw["count"], "averages": raw["averages"]}
    else:
        result = {**base, "kind": kmp_kind(raw.get("name_as_published") or raw["name"]), "record_id": rid,
                  **kmp_name(raw["name"], raw.get("name_as_published")), "position": raw["position"],
                  "order": raw["source_row"], "source_row": raw["source_row"],
                  **{key: raw.get(key) for key, _ in KMP_COLUMNS}}
    for key in ("as_published", "repaired", "checks"):
        if raw.get(key):
            result[key] = raw[key]
    return result


def replay_export(source, out, legacy=None):
    """Replay retained public inputs through date and monetary parsers, offline.

    Preserve the complete published coverage and observation timestamps when
    the acquisition snapshot is unavailable locally. Other files stay byte exact.
    """
    source, out = Path(source), Path(out)
    index = json.loads((source / "index.json").read_text())
    manifest = json.loads((source / "manifest.json").read_text())
    index["meta"]["caveats"][0] = CAVEATS[0]
    files = {name: (source / name).read_bytes() for name in manifest["files"] if name != "index.json"}
    fresh = {}
    if legacy is not None:
        fresh = {f"tp-{r['year']}-{r['id']}": r for family in ("kmp", "bands", "suppliers") for r in legacy[family]}
        index["meta"]["legacy_files"]["built_at"] = legacy["built_at"]
        index["meta"]["legacy_files"]["files"] = legacy["files"]
    mismatch_count = 0
    for name, data in list(files.items()):
        if fresh and name.startswith(("remuneration-", "suppliers-")):
            doc = json.loads(data)
            doc["rows"] = [refreshed_legacy_row(row, fresh[row["record_id"]], name.startswith("suppliers-"))
                           if row["record_id"] in fresh else row for row in doc["rows"]]
            data = (json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
            files[name] = data
        if not name.startswith("remuneration-"):
            continue
        doc = json.loads(data)
        for row in doc["rows"]:
            normalize_values(row, table=doc["tables"][row["table_id"]])
            component_checks(row)
            mismatch_count += "components_do_not_sum_to_total" in (row.get("checks") or [])
        table_relationship_checks(doc["rows"], doc["tables"])
        for row in doc["rows"]:
            canonical_row(row)
        # Leave unrelated files byte exact, including their hashes.
        if doc != json.loads(data):
            files[name] = (json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
    for counts in (index["meta"]["counts"], manifest["counts"]):
        counts["kmp_component_mismatches"] = mismatch_count
    for body in index["bodies"]:
        for report in body["reports"].values():
            report["published_on"] = projected_publication_date(report.get("published_on"))
    manifest["files"]["index.json"]["content_sha256"] = hashlib.sha256(
        json.dumps([index["bodies"], index["headline"]], sort_keys=True).encode()).hexdigest()
    out.mkdir(parents=True, exist_ok=True)
    for name, data in files.items():
        (out / name).write_bytes(data)
        # A newer manifest may be replayed over already corrected year files
        # during a refresh conflict resolution. Hash the actual output bytes.
        manifest["files"][name] = {**manifest["files"][name], "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)}
    atomic(out / "index.json", index)
    atomic(out / "manifest.json", manifest)
    return index["meta"]["counts"]


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--snapshot", default=str(CACHE / "snapshot.json"))
    ap.add_argument("--out", default=str(OUT))
    ap.add_argument("--legacy", default=str(LEGACY_SNAPSHOT), help="2018-19 to 2021-22 file snapshot (parli.ingest.transparency_legacy)")
    ap.add_argument("--no-legacy", action="store_true", help="publish without the 2018-19 to 2021-22 rows")
    ap.add_argument("--from-export", help="replay a retained annual-reports directory without changing coverage or source dates")
    ap.add_argument("--rebuild-legacy", action="store_true", help="with --from-export, project freshly rebuilt --legacy CSV rows rather than held projections")
    args = ap.parse_args(argv)
    if args.from_export:
        legacy = json.loads(Path(args.legacy).read_text()) if args.rebuild_legacy else None
        print(json.dumps(replay_export(args.from_export, args.out, legacy=legacy)))
        return
    snap = json.loads(Path(args.snapshot).read_text())
    out = Path(args.out)
    stamp = re.sub(r"\D", "", snap["fetched_at"])[:8]

    agencies = report_agencies(ROOT)["agencies"]
    agency_by_name = {norm_name(a["name"]): a["id"] for a in agencies}

    bodies = {}
    for code, b in sorted(snap["bodies"].items(), key=lambda kv: kv[1]["name"].lower()):
        kind = {"Non-Corporate Commonwealth Entity": "NCE", "Corporate Commonwealth Entity": "CCE",
                "Commonwealth Company": "CC"}.get((b["type_as_published"] or [None])[0])
        bodies[code] = {
            "id": code, "name": b["name"], "type": kind, "type_as_published": (b["type_as_published"] or [None])[0],
            "acronyms": b["acronyms"], "status": b["status"],
            "portfolio": next((r["portfolio"] for r in reversed(b["reports"]) if r.get("portfolio")), None),
            "austender_agency_id": agency_by_name.get(norm_name(b["name"])),
            "reports": {r["year"]: {"title": r["title"], "published_on": projected_publication_date(r["published_on"]), "portfolio": r.get("portfolio"),
                                    "url": f"{SITE}/publications/{r['portfolio_slug']}/{code}/{r['web_url']}" if r.get("portfolio_slug") and r.get("web_url") else None}
                        for r in b["reports"]},
        }

    tables_by_year = defaultdict(dict)

    def base(table, row=None):
        """Row fields; table-level metadata is stored once per file under `tables`."""
        body = bodies[table["body_id"]]
        tables_by_year[table["year"]][table["id"]] = {
            "body_id": body["id"], "body": body["name"], "body_type": body["type"], "title": table["title"],
            "codename": table["codename"], "last_modified": table["last_modified"],
            "report_url": (body["reports"].get(table["year"]) or {}).get("url"),
            "licence": (LICENCE_NCE if body["type"] == "NCE" else LICENCE_OWN)["status"]}
        return {"table_id": table["id"]}

    headline = defaultdict(dict)
    remuneration = defaultdict(list)
    suppliers = defaultdict(list)
    dup = Counter()
    for t in snap["tables"]:
        if t["body_id"] not in bodies:
            continue
        key = (t["body_id"], t["year"])
        fam = t["family"]
        if fam == "kmp":
            for r in t["rows"]:
                c = r["cells"]
                name = cell(c, "name_")
                kind = kmp_kind(name)
                cols = money_cols(c, KMP_COLUMNS)
                parts = [cols.get(k) for k, _ in KMP_COLUMNS[:-1]]
                checks = []
                if cols.get("total") is not None and all(p is not None for p in parts) and abs(sum(parts) - cols["total"]) > max(2, 0.005 * abs(cols["total"])):
                    checks.append("components_do_not_sum_to_total")
                remuneration[t["year"]].append({**base(t, r), "kind": kind, **({"checks": checks} if checks else {}), "record_id": f"tp-{t['year']}-" + r["id"].replace("-", ""),
                    **kmp_name(name), "position": cell(c, "position_title"), "order": r["order"], **cols})
        elif fam in ("senior_executives", "highly_paid"):
            count_key = "number_of_senior_executives" if fam == "senior_executives" else next(
                (k for k in (r_ for row in t["rows"] for r_ in row["cells"]) if k.startswith("number_of")), "number_of_other_highly_paid_staff")
            for r in t["rows"]:
                c = r["cells"]
                count_raw = cell(c, count_key) if cell(c, count_key) is not None else next((v for k, (l, v) in c.items() if k.startswith("number_of")), None)
                remuneration[t["year"]].append({**base(t, r), "kind": "senior_executive_band" if fam == "senior_executives" else "highly_paid_band",
                    "record_id": f"tp-{t['year']}-" + r["id"].replace("-", ""), "band": cell(c, "remuneration_band"), "order": r["order"],
                    "count": number(count_raw), **({"count_as_published": count_raw} if count_raw is not None and str(number(count_raw)) != count_raw else {}),
                    "averages": money_cols(c, BAND_COLUMNS)})
        elif fam in ("consultancy_orgs", "non_consultancy_orgs"):
            for r in t["rows"]:
                c = r["cells"]
                spend = next((v for k, (l, v) in c.items() if k.startswith("expenditure")), None)
                abn = re.sub(r"\D", "", cell(c, "organisation_abn") or "") or None
                suppliers[t["year"]].append({**base(t, r), "kind": "consultancy" if fam == "consultancy_orgs" else "non_consultancy",
                    "record_id": f"tp-{t['year']}-" + r["id"].replace("-", ""), "organisation": cell(c, "name_of_organisation"),
                    "abn": abn if abn and len(abn) == 11 else None,
                    "expenditure_thousands": supplier_number(spend), **({"expenditure_as_published": spend} if spend is not None and str(supplier_number(spend)) != spend else {})})
        else:
            h = headline[key]
            dup[(key, fam)] += 1
            if dup[(key, fam)] > 1:
                h.setdefault("duplicate_tables", []).append(fam)
                continue
            f = t["fields"]
            src = {"source_item_id": t["id"], "codename": t["codename"], "source_last_modified": t["last_modified"]}
            if fam in ("consultancy", "non_consultancy"):
                h[fam] = {**contract_figures(f), **src}
            elif fam in ("ongoing", "non_ongoing"):
                total = staff_total(f)
                h[fam + "_staff"] = {"headcount": number(total), **({"as_published": total} if total is not None and str(number(total)) != total else {}), **src}
            elif fam == "income":
                unit, basis = unit_for(t)
                vals = {
                    "total_expenses": field_by_label(f, "Total Expenses|Current Year", "Total Expenses|Current Year"),
                    "employee_benefits": field_by_label(f, "Employee benefits expense|Current Year"),
                    "suppliers": field_by_label(f, "Suppliers expense|Current Year"),
                    "own_source_income": field_by_label(f, "Total own-source income|Current Year"),
                    "revenue_from_government": field_by_label(f, "Revenue from Government|Current Year"),
                }
                raw = {k: v for k, v in vals.items() if v is not None and str(number(v)) != v}
                h["income_statement"] = {**{k: number(v) for k, v in vals.items()}, **({"as_published": raw} if raw else {}),
                                         "unit": unit, **({"unit_basis": basis} if "template" in basis else {}), **src}

    legacy_path = Path(args.legacy)
    if not args.no_legacy and not legacy_path.exists():
        sys.exit(f"[export_annual_reports] {legacy_path} is missing; run parli.ingest.transparency_legacy refresh or pass --no-legacy")
    legacy = None if args.no_legacy else json.loads(legacy_path.read_text())
    legacy_bodies = {}
    if legacy:
        # Exact name keys only: the Portal name, that name without a trailing "(...)", and any listed
        # alternative name of two words or more. A key shared by two bodies is dropped.
        keys = defaultdict(set)
        for b in bodies.values():
            names = [b["name"], re.sub(r"\s*\([^)]*\)\s*$", "", b["name"])]
            names += [a for a in re.split(r",", b["acronyms"] or "") if len(a.split()) >= 2]
            for n in names:
                if norm_name(n):
                    keys[norm_name(n)].add(b["id"])
                    keys[norm_name(n).replace(" limited", " ltd")].add(b["id"])
        by_key = {k: next(iter(v)) for k, v in keys.items() if len(v) == 1}

        reviewed = legacy_report_links(snap["bodies"])
        reviewed_keys = {(entity, year) for entity, (_, years) in REVIEWED_LEGACY_REPORTS.items() for year in years}

        def legacy_body(entity, year):
            k = norm_name(entity)
            hit = by_key.get(k) or by_key.get(k.replace(" limited", " ltd"))
            if (entity, year) in reviewed_keys:
                # A stale or disputed link must not fall through to another body's alias.
                hit = reviewed.get((entity, year))
            if hit:
                return bodies[hit]
            if k not in legacy_bodies:
                legacy_bodies[k] = {"id": legacy_id(k), "name": entity, "type": None,
                                    "type_as_published": None, "acronyms": None, "status": "Name as published in the Portal's older data files; not matched to a current Portal body",
                                    "portfolio": None, "austender_agency_id": agency_by_name.get(k), "reports": {}}
            return legacy_bodies[k]

        titles = {"kmp": "Information about remuneration for key management personnel",
                  "senior_executive_band": "Information about remuneration for senior executives",
                  "highly_paid_band": "Information about remuneration for other highly paid staff",
                  "consultancy": "Organisations receiving a share of reportable consultancy contract expenditure",
                  "non_consultancy": "Organisations receiving a share of reportable non-consultancy contract expenditure"}

        def legacy_table(r, kind):
            entity, year = r["entity"], r["year"]
            body = legacy_body(entity, year)
            # Preserve the original CSV table IDs across parent corrections. Creative
            # Partnerships previously matched the former body's alias, the rest were unmatched.
            seed = body["id"]
            if (entity, year) in reviewed_keys:
                seed = ("australia_business_arts_foundation_ltd" if entity == "Creative Partnerships Australia"
                        else legacy_id(norm_name(entity)))
            tid = "lg-" + hashlib.md5("|".join([year, seed, kind, r["source_file"]]).encode()).hexdigest()[:16]
            tables_by_year[r["year"]].setdefault(tid, {
                "body_id": body["id"], "body": body["name"], "body_type": body["type"], "title": titles[kind],
                "entity_as_published": r["entity"], "source_url": r["source_url"], "source_file": r["source_file"],
                "source_page": DATASETS_PAGE, "last_modified": None, "report_url": None,
                "licence": (LICENCE_NCE if body["type"] == "NCE" else LICENCE_OWN)["status"]})
            return {"table_id": tid}

        for r in legacy["kmp"]:
            remuneration[r["year"]].append(refreshed_legacy_row(legacy_table(r, "kmp"), r))
        for r in legacy["bands"]:
            remuneration[r["year"]].append(refreshed_legacy_row(legacy_table(r, r["kind"]), r))
        for r in legacy["suppliers"]:
            suppliers[r["year"]].append(refreshed_legacy_row(legacy_table(r, r["kind"]), r, supplier=True))
        for k, b in legacy_bodies.items():
            bodies[b["id"]] = b

    headline_rows = []
    for (body_id, year), h in sorted(headline.items()):
        body = bodies[body_id]
        headline_rows.append({"record_id": f"tp-{body_id}-{year}", "body_id": body_id, "year": year, **h})

    scale_flags(headline_rows)
    years = sorted(set(remuneration) | set(suppliers) | {r["year"] for r in headline_rows})
    files = {}
    for y in years:
        for row in remuneration.get(y, []):
            normalize_values(row, table=tables_by_year[y][row["table_id"]])
            component_checks(row)
        table_relationship_checks(remuneration.get(y, []), tables_by_year[y])
        for row in remuneration.get(y, []):
            canonical_row(row)
        rows = sorted(remuneration.get(y, []), key=lambda r: (tables_by_year[y][r["table_id"]]["body"].lower(), r["kind"], r["order"]))
        used = {r["table_id"] for r in rows}
        files[f"remuneration-{y}.json"] = atomic(out / f"remuneration-{y}.json", {"year": y,
            "tables": {k: v for k, v in tables_by_year[y].items() if k in used}, "rows": rows})
        srows = sorted(suppliers.get(y, []), key=lambda r: (tables_by_year[y][r["table_id"]]["body"].lower(), r["kind"], -(r.get("expenditure_thousands") or r.get("expenditure_dollars") or 0)))
        used = {r["table_id"] for r in srows}
        files[f"suppliers-{y}.json"] = atomic(out / f"suppliers-{y}.json", {"year": y,
            "unit": "dollars GST inclusive" if any("expenditure_dollars" in r for r in srows) else "$'000 GST inclusive",
            "tables": {k: v for k, v in tables_by_year[y].items() if k in used}, "rows": srows})

    counts = {
        "bodies": len(bodies), "bodies_with_data": len({r["body_id"] for r in headline_rows}),
        "years": years, "reports": sum(len(b["reports"]) for b in bodies.values()),
        "kmp_rows": sum(1 for y in remuneration for r in remuneration[y] if r["kind"] == "kmp"),
        "kmp_total_rows": sum(1 for y in remuneration for r in remuneration[y] if r["kind"] == "kmp_total"),
        "kmp_component_mismatches": sum(1 for y in remuneration for r in remuneration[y] if "components_do_not_sum_to_total" in (r.get("checks") or [])),
        "kmp_reference_marks_removed": sum(1 for y in remuneration for r in remuneration[y] if r.get("repaired")),
        "kmp_other_rows": sum(1 for y in remuneration for r in remuneration[y] if r["kind"] == "kmp_other"),
        "kmp_footnote_names": sum(1 for y in remuneration for r in remuneration[y] if r.get("name_as_published")),
        "band_rows": sum(1 for y in remuneration for r in remuneration[y] if r["kind"].endswith("_band")),
        "scale_flags": sum(1 for h in headline_rows for k in SCALE_LIMIT if (h.get(k) or {}).get("scale_check")),
        "supplier_rows": sum(len(v) for v in suppliers.values()), "headline_rows": len(headline_rows),
        "by_year": {y: {"kmp_rows": sum(1 for r in remuneration.get(y, []) if r["kind"] == "kmp"),
                        "kmp_bodies": len({tables_by_year[y][r["table_id"]]["body_id"] for r in remuneration.get(y, []) if r["kind"] == "kmp"}),
                        "supplier_rows": len(suppliers.get(y, [])),
                        "bodies": len({r["body_id"] for r in headline_rows if r["year"] == y})} for y in years},
        "legacy_bodies_unmatched": len(legacy_bodies),
    }
    coverage = {
        "remuneration": sorted(y for y in remuneration if any(r["kind"] == "kmp" for r in remuneration[y])),
        "bands": sorted(y for y in remuneration if any(r["kind"].endswith("_band") for r in remuneration[y])),
        "suppliers": sorted(y for y in suppliers if suppliers[y]),
        "headline": sorted({r["year"] for r in headline_rows}),
    }
    counts["coverage"] = coverage
    meta = {"schema": SCHEMA, "generated": snap["built_at"], "fetched_at": snap["fetched_at"], "snapshot_at": stamp,
            "source": "Transparency Portal, Department of Finance", "source_url": SITE, "api": snap["source"]["api"],
            "api_item_url": snap["source"]["api"] + "?system.codename={codename}&depth=1",
            "licences": {"cc-by-4.0": LICENCE_NCE, "entity-copyright": LICENCE_OWN}, "caveats": CAVEATS, "counts": counts,
            **({"legacy_files": {"page": DATASETS_PAGE, "built_at": legacy["built_at"], "files": legacy["files"]}} if legacy else {})}
    body_list = list(bodies.values())
    atomic(out / "index.json", {"meta": meta, "bodies": body_list, "headline": headline_rows})
    content = hashlib.sha256(json.dumps([body_list, headline_rows], sort_keys=True).encode()).hexdigest()
    # Content hashes only (no stamps), so a week with no new disclosures leaves every file as committed.
    atomic(out / "manifest.json", {"schema": SCHEMA, "generated": snap["built_at"], "counts": counts,
                                   "files": {"index.json": {"content_sha256": content},
                                             **{k: {"sha256": v[0], "bytes": v[1]} for k, v in sorted(files.items())}}})
    print(json.dumps(counts))


if __name__ == "__main__":
    main()
