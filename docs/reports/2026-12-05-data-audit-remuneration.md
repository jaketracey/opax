# Remuneration data audit — 5 December 2026

275 cells changed across 126 Commonwealth remuneration rows: **274 confirmed corrections and one ambiguous projection replaced with `null`**. Kirsty Moore’s IBA 2020–21 total is **$310,806**, previously **$68,310,806**. No numeric or public-projection errors were confirmed in the 788 state and territory facts checked.

The [JSON sidecar](2026-12-05-data-audit-remuneration.json) records every changed cell’s source URL, page or CSV cell, retained raw text, and before/after values. The [source correction registry](../../data/annual-report-value-corrections.json) contains 199 guarded source-cell corrections for review in this PR. Grammar repairs are implemented in the shared parser rather than listed as overrides.

## Scope and method

Initial base: `790c23baceb0d91cb43eea0a7da46223583d2937`. Integrated current `main` at `e2b18e76713f7f8c2be6f853012cb837b655cdb0` after PR #561 merged; final measurements and value deltas use that refreshed baseline. Branch: `data/audit-remuneration-fixes`.

Read `parli/ingest/transparency_portal.py`, `transparency_legacy.py`, `scripts/export_annual_reports.py`, agency-report extraction/export, the shared `annual_reports` tool, and the web/app report projection. Added reusable offline audits in `scripts/audit_remuneration.py` and `scripts/audit_agency_remuneration.py`; neither fetches or modifies data.

Checked all **24,248 Commonwealth rows** across 2018–19 through 2025–26: 13,292 named KMP rows, 158 total rows, 16 other rows and 10,782 bands, covering **193,984 monetary slots**, including blanks. Normally downloaded the eight pinned legacy source assets, then reconciled **84,272 CSV cells**, with **zero disagreements** between the retained source text/numbers and the original export. That establishes source provenance, not that the CSV’s financial statements are correct. The sidecar includes asset checksums and a complete lexical inventory. All 578 valid space-grouped thousands cells remain numerically unchanged; all 11 irregular digit-spacing cells were individually reconciled, with ten corrected from primary evidence and one left unknown after refusal.

Checked complete component sums using the existing tolerance, greater than the larger of $2 or 0.5%; named annual outliers above $2 million and five times that person/body’s median with at least three positive observations; same-body/year/name/role duplicate candidates; eight financial-year labels; and acting/partial-year context (866 acting/former title hints and 110 partial-year hints). Blanks remain unknown, and no amount is annualised or inferred from its neighbours. These checks flag candidates; they do not prove errors.

For states and territories, checked **788 facts in 208 reports**: 305 remuneration totals, 211 counts, 168 bands, 70 agency-head facts, 18 named-person facts and 16 averages. Numeric parsing, source/public JSON parity, duplicates including gender/year columns, and explicit column/unit labels produced zero findings. Coverage is uneven: Vic 700 facts, NSW 65, WA 11, Tas 4, Qld 4, SA 3, ACT 1, NT 0. Verified primary samples from Tasmania Integrity Commission, Public Trustee Tasmania and Victoria’s Suburban Rail Loop Authority. The latter correctly reports an aggregate across two partial-year heads; it must not be described as one person’s annual salary. Rounded component differences in Public Trustee tables are explicitly explained by the source. The full state source-text cache was unavailable, so this is not a claim to have independently reread every PDF cell.

## Confirmed fixes and counts

Classes below are mutually exclusive counts of changed cells; row counts overlap between classes.

| Class | Cells | Rows |
| --- | ---: | ---: |
| Shifted source columns: CSC and NFSA 2020–21 | 156 | 38 |
| ASPI 2022–23 decimal/total errors | 24 | 11 |
| Other source outliers: IBA, Safe Work, Aged Care | 3 | 3 |
| Numeric footnotes, including source-specific digit references | 26 | 24 |
| HTML space entities previously preventing parsing | 38 | 22 |
| Accounting parentheses and Unicode minus signs | 25 | 25 |
| Role-title typos | 2 | 2 |
| Ambiguous digit cell quarantined as unknown | 1 | 1 |
| **Total** | **275** | **126 distinct** |

Representative before/after values:

| Record | Before | After | Primary provenance |
| --- | ---: | ---: | --- |
| Kirsty Moore, IBA 2020–21 total | $68,310,806 | **$310,806** | Published annual report Table 06, printed p60, as supplied by Jake in the audit trigger. [Portal ZIP](https://previewapi.transparency.gov.au/delivery/assets/80a82ed1-3e33-027b-b7e0-6493f97f18f8/16868ee8-474c-4da2-b735-1c57e38cd3b7/Transparency%20Portal%20Export%20-%20All%20datasets%2C%20All%20entities%2C%202020-21.zip), KMP CSV row 1111 column K: `68 310806`. Independent IBA PDF retrieval refused HTTP 403; no bypass. |
| Anthea Raven, Safe Work 2019–20 long-service leave | $256,729,950 | **$4,255** | [Annual report](https://www.safeworkaustralia.gov.au/sites/default/files/2020-10/200924%20SWA%20Annual%20Report%202019-20.pdf), PDF p90, Table 18. |
| Justin Bassi, ASPI 2022–23 base salary | $28,867,951 | **$288,679.51** | [Annual report](https://ad-aspi.s3.ap-southeast-2.amazonaws.com/2024-01/ASPI%20Annual%20Report%202022-2023.pdf?VersionId=qeT_bnJsMgh1pk3WMC4YDuwZDXExP0wv), printed p151/PDF165, Table 13. Benefits $2,965,074 → $29,650.74; total $93,063 → $381,744. All eleven source rows reconciled. |
| Mark le Dieu, Aged Care 2024–25 base salary | $3,057,457 | **$305,745** | [Annual report](https://www.agedcarequality.gov.au/sites/default/files/media/ACQSC_Annual_Report_2024-25_1.pdf), printed p109/PDF116, Table 20. |
| Anne Bennie, AWM 2021–22 base salary | $2,689,122 | **$268,912** | [Annual report](https://www.awm.gov.au/sites/default/files/awm_annual_report_2021-2022-1_0.pdf), printed p21/PDF24; raw `268912 2`, footnote 2. Negative leave balances and waived Nelson fees also reconciled, pp21–23. |
| Jim Carroll, SBS 2018–19 bonus | `null` | **$71,482** | [Annual report](https://media.sbs.com.au/aboutus/upload_media/site_367_rand_108318840_sbs_2019_annual_report_digital.pdf), printed p182/PDF184, Appendix 20 Table 1. Raw `714824(4)` duplicates superscript 4: simply stripping `(4)` would still be wrong. PDF visually inspected. |
| Ariane Barker, CSC 2020–21 | Bonus $67,485; super $0; leave $6,411 | **Bonus $0; super $6,411; leave $0** | Published Table 15, printed pp48–49/PDF52–53. Every one of 21 affected rows reconciled; exact URL and all cells in the registry/sidecar. |
| Nancy Bennison, NFSA 2020–21 Acting CEO | Salary `null`; bonus $149,327; super `null` | **Salary $149,327; bonus `null`; super $12,514** | [Annual report](https://www.nfsa.gov.au/sites/default/files/10-2021/nfsa_annual_report_2020-21.pdf), printed p53/PDF61, Table 9. Indexed primary table obtained before refusal; current old URL returns 404 and curated page returns 403. The unheaded terms column caused the shift. |
| Brad Archer, CCA 2021–22 long-service leave | $3,635 | **−$3,635** | [Annual report](https://www.climatechangeauthority.gov.au/sites/default/files/2022-10/CCA%20Annual%20Report%202021-22%20%28Final%29_0.pdf), printed p53/PDF55, Appendix B: `(3,635)`; CSV lost its closing parenthesis. |

Mark Booth’s `Cheif Executive Officer` becomes `Chief Executive Officer` (FSANZ Table 20, printed p58/PDF62). Kevin Brahim’s `Deuptay CEO Operations and Delivery` becomes `Deputy CEO Operations and Delivery` (NIAA Table 5.28, printed p218/PDF222). Both primary PDFs spell the titles correctly; the registry holds their URLs.

HTML entities and explicit stars/daggers were parsed from the normally fetched primary CSVs, with additional published PDF/table samples documented in JSON. The independent AG PDF and three GRDC PDF amounts remain unverified; their unambiguous CSV footnote syntax was sufficient to recover the numeric projection. No guessed financial amount replaces those source digits. AIATSIS Duff’s `0-` and CCA termination `0 -` were separately checked against primary tables: both are dashes, so `null` is correct and unchanged.

## Cause, surfaces and compatibility

The parser previously removed every space and discarded currency/parenthesis characters when forming digits; that also lost the sign on currency-first accounting negatives. It now validates thousands groups, preserves negative signs/accounting parentheses, decodes HTML space entities, and removes explicit footnote syntax. Irregular digit groups and unbalanced parentheses return `null`; unmarked digits are never guessed to be footnotes. A guarded registry resolves source-specific cases where the Portal itself is wrong. Changed source text fails for review rather than silently reusing a correction. The same normalization runs in legacy ingestion, the normal exporter and offline replay. Component checks and manifest hashes/counts are rebuilt after corrections. Replay preserves report coverage and acquisition timestamps.

Original nonblank monetary text stays in the existing `as_published` field; for newly corrected plain-digit cells, that optional map now records the old digits. Blank cells do not acquire invented raw text. No field names/types or schema version changed. The public caveat now accurately describes documented corrections rather than claiming OPAX never adjusts figures.

The requested `mobile/tests/published-data.test.ts` is absent from this checkout. Retrieved the **actual released** `ios-1.1.3-b57` and `ios-1.1.4-b73` report decoders instead: the relevant file has identical blob `1ac43f00fd92588d74faa901e3114698e2f414c0`. All **24,248 remuneration rows passed each exact decoder with zero dropped rows**. Decimals are supported; the corpus already had 475 fractional monetary cells. Added the frozen released row decoder to portal regression tests, including a negative string-type probe.

Ask and MCP share the annual-report handler; tests verify the IBA detail, citation, threshold exclusion, and parity. `projectReports` embeds the same corrected rows into report pages and `/api/report`, the app’s report source; every registry correction was checked there against the released decoder. Generated `report-records/` files are ignored, so release must rebuild its normal report catalog. No separate tracked stale numeric copy was found. Nothing was deployed, merged or written to the review hold.

## Open items and human decisions

- **242 remaining complete-component warnings**, down from 290. These are candidates, not confirmed errors. A lower flag count also reflects unknown components and must not be represented as 242 independently proven source mistakes. All rows are in JSON.
- **Three DPS 2020–21 annual outliers remain unchanged**: Robert Stefanic $4,557,653, Catherine Saunders $4,238,053 and Dianne Heriot $3,429,613. They resemble appended footnote3, but the APH PDF is paused. **Eleven ACCC 2020–21 rows** appear to put totals in termination with total 0; the ACCC PDF refused HTTP 403. Confirm primary sources before replacing values.
- **John Maher ILSC 2019–20 bonus**: `$50900 1` previously projected as $509,001, now `null`. The PDF host refused HTTP 403; $50,900 is plausible but not substituted. Kirsty Moore’s IBA base `244217-` also remains `null`; her total alone does not establish the missing components.
- **NFSA 2020–21**: Matt Ravier’s super remains `null` because indexed PDF text says2,611 while the displaced CSV cell says26,111. An additional Nancy Bennison Acting COO row (1Jul–19Dec; total111,122) appears in the indexed source and is absent from the CSV. Do not invent a row/ID or merge it with the Acting CEO/other COO role. Confirm the PDF and citation representation when the source resumes. NFSA spellings that differ between indexed text and CSV were retained.
- **Two ASIO withheld-name/General Counsel duplicate groups** remain separate. They may represent different people. No identity merges were justified.
- **Tasmania Integrity Commission** gives Robert Hay’s commencement as 10 Nov 2025 in remuneration but 11 Nov in governance. OPAX matches the remuneration table. Publisher clarification is needed; unchanged.
- Review the proposed 199 guarded source overrides. Some primary corroboration was indexed text obtained before refusal rather than a fresh PDF download; methods and timing are explicit in JSON. Hosts refusing403 remained paused: IBA, APH, ACCC, GRDC, OAIC, NMA, ILSC and NFSA. No changed user agent or route around a block was used. Ordinary timeouts were not treated as proof of any value.

## Validation and overlapping PRs

- **101 Python tests passed**, targeted to remuneration parsing/overrides/replay, source-date/name regressions, and state remuneration/agency facts.
- **24 portal tests passed**, with `--test-concurrency=2`, covering annual-report tools/answers, corrected IBA ranking/citations, every reviewed correction in the web/app projection, and strict app row decoding.
- Rebuilt the legacy snapshot offline from downloaded sources; verified replay idempotence and every manifest hash/byte count. Structured acquisition snapshot was absent locally, so public regeneration used the retained export and preserved coverage. The independent exact released decoder runs passed 24,248 rows each.
- **PR #559** overlaps `scripts/export_annual_reports.py` (its parser/export changes must compose with post-correction checking) and the annual-report tool area covered by regression tests. This lane does not edit its threshold implementation. Preserve its aggregate-row classification/threshold logic when resolving overlap.
- **PR #561 merged during the audit.** Integrated its new `main`, retained both refreshed 2025–26 remuneration/supplier files byte-for-byte, and replayed corrections over its index/manifest. Final coverage preserves 126 bodies / 1,315 KMP rows for 2025–26. This exposed stale hashes when a newer manifest met already corrected old-year files; replay now hashes every actual output, with a dedicated regression test. The tests use a coverage floor rather than the old exact row count.

Reproduce with `python3 scripts/audit_remuneration.py --baseline <retained-baseline-directory> --verify-legacy-source --out <audit.json>` after the ordinary pinned legacy fetch; omit `--verify-legacy-source` for a fully cache-free audit. Run `python3 scripts/audit_agency_remuneration.py --out <state-audit.json>` for state/public checks. Reapply reviewed corrections with `python3 scripts/export_annual_reports.py --from-export <current-annual-reports-directory> --out <output-directory>`, then rerun the targeted checks above. Baseline revision, source checksums, raw cells and detailed findings are in the sidecar.
