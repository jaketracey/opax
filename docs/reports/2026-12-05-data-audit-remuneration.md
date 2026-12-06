# Remuneration data audit: 5 December 2026

**6 December integration:** PR #566 has squash-merged as `d02896a4e67be4237342af604f805324c0b98d77`. PR #573 includes current main `c4570b1d8033bcf11c2ff86273e4c68012dd9bba` through normal merge commit `67379af6c` (after the earlier main integration recorded below); no force-push is used. The original audit was measured against the pre-merge #566 branch. IBA’s $310,806 total, the five DPS repairs and “Toal” remain owned by #566 and excluded from the audit delta. The current tree diff contains only this lane’s changes; inherited repair metadata is preserved.

Against that baseline, this lane changes **5,985 cells across 1,961 rows**: **5,162 nil markers normalised to zero, 408 other confirmed corrections, 415 unsupported averages withdrawn as `null`**. No record was added, removed, split or deduplicated. No state/territory value error was confirmed among 788 facts.

The [JSON sidecar](2026-12-05-data-audit-remuneration.json) records every changed cell’s original value/text, resulting value, source URL and CSV cell or PDF location. The [748-entry guarded registry](../../data/annual-report-value-corrections.json) covers erroneous source cells and source-confirmed withdrawals. General syntax and nil handling are parser fixes, not thousands of hand-entered overrides. Nil provenance is grouped by source and record in JSON, with shared explicit before=`null`/after=`0`; all 5,162 cells remain individually identified. Registry entries identify `field_path` for band averages and explicitly distinguish the two derived counts from printed figures.

## What was checked

Read the Commonwealth structured and legacy loaders, exporter, agency extraction/export, shared Ask/MCP annual-report handler, report/API builder, actual HTML renderer and released app decoders. Added reusable offline audits in `scripts/audit_remuneration.py`, `scripts/audit_remuneration_bands.py` and `scripts/audit_agency_remuneration.py`. They do not fetch or mutate data.

Checked **24,248 Commonwealth rows**, spanning 2018–19 to 2025–26: 13,291 named KMP rows, 159 table totals, 16 other rows and 10,782 bands. Checked 193,984 monetary slots, including blanks. Normally downloaded the eight pinned legacy assets, then reconciled **84,272 retained CSV cells with zero source/export disagreements**. Asset checksums and all fix provenance are in JSON. Reconciliation establishes what the CSV said; it does not certify its financial accuracy.

Screened complete KMP component sums with the existing tolerance of the larger of $2 or 0.5%; named annual outliers above $2 million and five times that person/body’s median with at least three positive years; exact same-name/role duplicates; acting/partial-year context; and financial-year labels. No annualisation, inferred missing salary or identity merge was used. The new structural total check records equality with other table rows as a review candidate; arithmetic equality alone does not reclassify a real person. A regression uses a chief whose pay coincides with two deputies’ combined pay.

For bands, the full-label parser recognizes **61 open floors, six ceilings, ten aggregate lines, 25 single `0` placeholders (all zero-count), one reversed range, six malformed labels and two N/A labels**. Open floors/ceilings are valid source presentations, not errors. No endpoint was inferred from an average, and genuine million-dollar bands were preserved. The broad seven-digit scan found 208 candidates, including 179 zero-count templates; it would be wrong to remove a leading digit indiscriminately.

Before source corrections, **427 positive-count averages** were more than 5% outside a parsed endpoint. After the confirmed corrections/withdrawals, **246 remain**. These are review signals: salary versus total remuneration, housing, part-year service and other definitions can explain a difference. They are not 246 proven errors. The sidecar records each candidate and both pre/post inventories.

Checked **788 state/territory facts in 208 documents**: 305 totals, 211 counts, 168 bands, 70 agency-head facts, 18 named facts and 16 averages. Numeric projection, public JSON parity, duplicate keys including columns, and explicit unit labels produced zero findings. Coverage is Vic 700, NSW 65, WA 11, Tas 4, Qld 4, SA 3, ACT 1, NT 0. Primary PDF samples covered Tasmania Integrity Commission, Public Trustee Tasmania and Victoria’s Suburban Rail Loop Authority, including rounding and acting/partial-year distinctions. Full state source-text caches were unavailable, so this is not a claim to have reread every PDF cell.

## Counts and fixes

These classes partition the 5,985 changed cells. Metadata-only checks are counted separately in JSON.

| Changed-cell class | Cells |
| --- | ---: |
| Published nil markers → zero | 5,162 |
| Guarded monetary source corrections, including 415 withdrawn averages | 736 |
| HTML space entities blocking numeric projection | 38 |
| Accounting/Unicode negative syntax | 24 |
| Explicit numeric footnote syntax | 13 |
| Source-confirmed band-label corrections | 8 |
| Source-derived combined count corrections | 2 |
| Role-title typos | 2 |
| **Total** | **5,985** |

Nil component markers (`-`, `-&nbsp;`, `&nbsp;-&nbsp;` and verified zero/dash forms) project as zero. A total dash remains `null` when any other monetary column contains a nonzero amount: 35 shifted rows are flagged, rather than described as a stated $0 total. Nine wholly nil named rows retain zero totals. Blank cells remain `null`, and supplier placeholders remain unknown. Thus CSIRO 2019–20 base salary `772059&nbsp;` becomes $772,059 and its components reconcile to $1,049,921. A malformed nonzero cell such as IBA’s `244217-` remains unknown; there is no general trailing-dash guessing rule.

### New handover findings

| Finding | Before | After and provenance |
| --- | --- | --- |
| DFAT 2024–25, 67 band totals | Added the published total excluding housing to the total including housing; first total $501,700 | **$269,648** in the first band; all 67 mapped to the including-housing total, consistent with housing already included in benefits. [DFAT report](https://www.dfat.gov.au/sites/default/files/dfat-annual-report-2024-25.pdf), Tables B4/B5, printed pp212–216; precise cells in registry. |
| FWO 2023–24, three bands / 15 average cells | First total $1,292,372 | **$258,474**; other affected totals $1,702,370 → $340,474 and $1,075,495 → $358,499. Full components copied from Table24, printed p65/PDF79; no blind division. Source URL and all cells in registry. |
| Defence, 114 band rows over three years | Added APS and ADF population averages; also added alternative housing totals | **410 average fields across 65 mixed-population rows → unknown**. There is no printed combined average; none was weighted or fabricated. **48 single-population rows** use exact printed totals; one termination value $363 → $363,000. One zero-only template is retained. The 2024 report’s D10 amendment supplies the relevant corrected 2023 ADF table; both PDFs/pages are cited where needed. |
| Defence combined counts, 2024–25 | 72 and 92 | **71 = 67 + 4; 87 = 54 + 33**, from the separately published, non-overlapping ADF and APS counts. These sums are explicitly **derived counts**, not numbers claimed to be printed as combined totals. Count remains an integer. |
| NTAIC 2024–25 band `0–220000` | “Average” $1,100,040 for six people | **Five aggregate fields → unknown**. The cells are sums of six named KMP disclosures, not published averages for an additional population. Retain count, true zeros and overlap warning. The singleton reproducing Brian Wyborn also had superannuation **$2,158 → $21,588**. [Report](https://www.aboriginalinvestment.org.au/wp-content/uploads/2026/05/AnnualReport2024-25.pdf), Table6 p60. |
| Sammy Wilson, Central Land Council 2020–21 | Base salary $19,223 | **$192,231**; super $23,800 and total $216,031 were already correct and stay unchanged. [Report](https://www.clc.org.au/wp-content/uploads/CLC-Annual-Report-2020-21.pdf), Table36 printed p107/PDF109, visually checked. |
| Eight band labels | Extra digits or wrong endpoint | CASA two, DHA one, PWSS two, Maritime Museum one, AAFCANS one and DFAT one, each confirmed against its primary table. PWSS/AAFCANS `2195001–2220000` means **$0–$220,000**, not $195,001–$220,000. Maritime’s missing average total is also restored to **$258,318**. Exact URLs/pages and original labels are in the registry. |

**Sammy Wilson is a counterexample to arithmetic-only digit removal.** Once nil dashes parse as zero, the inherited heuristic could turn his already correct super/total into $2,380/$21,603, making the wrong salary balance. The PDF proves that the missing salary digit is the error. The integration now preserves #566’s original eligibility boundary: newly parseable nil/formatting cells do not activate new digit-removal guesses. Offline legacy rebuild retains exactly six inherited repaired rows and gives Sammy $192,231/$23,800/$216,031, with no digit-removal flag.

All 279 exact one-person-band/named-total coincidences are marked as **possible overlap**, not deduplicated. CSC’s 23 examples across 2021–22, 2023–24 and 2024–25 match every component and total (8/6/9 rows); primary Portal APIs were checked. The ten aggregate band lines are marked as source totals and tool citations explicitly say they are not extra head counts or per-person averages.

### Earlier findings retained in this PR

- **Justin Bassi, ASPI 2022–23:** base $28,867,951 → **$288,679.51**, benefits $2,965,074 → $29,650.74, total $93,063 → **$381,744**. All eleven affected rows reconciled against Table13, printed p151/PDF165.
- **Anthea Raven, Safe Work 2019–20:** long-service leave $256,729,950 → **$4,255**, Table18 PDF p90.
- **Mark le Dieu, Aged Care 2024–25:** base $3,057,457 → **$305,745**, Table20 printed p109/PDF116.
- **CSC/NFSA 2020–21:** 157 displaced component cells across 38 rows reconciled. NFSA’s unheaded terms column placed dates in salary and salaries in bonuses. Distinct acting roles are retained; source dashes now follow the explicit nil-as-zero rule.
- **AWM 2021–22:** Anne Bennie base $2,689,122 → **$268,912**; footnote digits in negative leave balances and waived fees resolved from printed pp21–23/PDF24–26.
- **SBS Jim Carroll 2018–19:** `714824(4)` → **$71,482**, not $714,824. The source duplicated the superscript4; Appendix20 printed p182/PDF184 was visually checked.
- **Titles:** Mark Booth `Cheif Executive Officer` → `Chief Executive Officer`; Kevin Brahim `Deuptay CEO Operations and Delivery` → `Deputy CEO Operations and Delivery`, each from its published PDF.

Every retained and new fix has its URL/page/cell and before/after in the registry or sidecar. Unambiguous primary CSV syntax supports the parser changes; independent AG/GRDC PDF corroboration remains unavailable and is not claimed.

## Surfaces, provenance and compatibility

The shared number parser validates thousands groups and preserves signs, explicit footnotes and HTML spaces, including `- $1,234`, `$ -1,234`, `(-1,234)` and `-(1,234)` as -1,234. Valid space-grouped thousands remain unchanged. Guarded source overrides hold only the changed cell for review and emit a warning when source text changes; other corrections and the weekly export continue. Normal ingestion/export and offline replay share normalisation and the same legacy row projection. Component mismatch counts test the specific component check, rather than counting every row with any warning; #566’s six reference-mark repairs remain a separate count.

The report renderer previously preferred `as_published` even when its numeric projection was corrected. It now displays the corrected value (or **Unknown** for a withdrawn average) beside the original Portal cell. Corrected fields share a readable explanation when their reason and source are the same. Every affected field and source location is retained, including 17 corrections whose original cells were blank. Each shared explanation appears once per row; plain nil cells add no sentence or URL. Empty originals are retained as empty strings, with an explicit blank label. Legacy and modern band raw-cell layouts are both handled. The web uses the same “Portal cell” caption for inherited repairs and new corrections; the public “does not adjust” claim is removed. Actual rendered HTML is tested for ASPI and Defence, not just JSON object equality. Ask/MCP, report JSON and app/API projections all retain the same corrected values. IBA’s tool explanation no longer claims its incomplete components add up.

No schema version, field names/types or record identities changed. Existing optional `checks` and `as_published` maps carry explanations/provenance. No string replaces a numeric field; unknown averages are `null`, and counts remain nonnegative integers. Nil components are zero; total dashes with nonzero monetary components, supplier placeholders and absent cells remain unknown.

The requested `mobile/tests/published-data.test.ts` is absent in this checkout. Retrieved and ran the actual released report decoders from **ios-1.1.3-b57 and ios-1.1.4-b73**; the relevant source file has identical blob `1ac43f00fd92588d74faa901e3114698e2f414c0`. **24,248 rows passed each exact decoder, with zero dropped rows.** The committed frozen decoder also tests decimals/null averages and rejects numeric strings. These are distinct from the deliberately withdrawn 415 fields; no row was dropped.

## Open items and decisions

- **263 complete-component KMP warnings**, versus 285 on #566’s baseline. Nil normalisation also exposes previously incomplete rows: 26 named rows acquired component warnings in the reviewed revision, including NAIF directors whose superannuation dashes coexist with totals about 9.5% above base. A dash alone cannot prove completeness or correct column alignment. Remaining or cleared warnings are not, by themselves, proof of source errors.
- **246 band/average endpoint candidates**, including definition/partial-year differences. GBRMPA’s $271,806 agrees with the mean of two named general managers, but its $220,001–$245,000 band basis is unresolved; values retained.
- **AGD reversed band** `$870,001–$845,000` is printed that way in the primary PDF. **NTC** `$250,000–$270-000` is confirmed malformed by primary API, without an independent corrected range. ILSC six and Screen two targeted seven-digit labels remain unverified; AHRC’s additional label is also unresolved. Do not infer fixes from averages or strip all leading digits.
- **AUASB 2024–25:** unusually small dollar band/average and possible AASB/AUASB table mapping need review. Indexed primary text contains exact values such as $195,080, so multiplying rounded $195 by1,000 is not a valid repair. The PDF refused403; no scale or identity guess was applied.
- **415 withdrawn average fields:** future weighted averages would be derived observations; splitting populations would require separate record identities. This PR instead retains source counts/population caveats and uses unknown where a combined average was not published. Review the 748 guarded corrections, including the two explicitly derived combined counts. Released apps 1.1.3 (57) and 1.1.4 (73) omit these null figure lines before checking the printed cell. They display the existing machine flags alongside the new readable per-cell correction checks; the web shows Unknown plus the Portal cell. The orchestrator must knowingly accept this older-reader presentation limit before merge. Unsupported averages are not republished to work around it.
- **Overlap/counting policy:** retain the 279 singleton/named-total candidates and both disclosures. A straddling band plus an average cannot establish an exact number over a threshold. PR #559 owns threshold counting; whole-label grammar and identity/rounding/straddling policy remain review points, not guessed counts in this lane.
- **54 prior-year bodies absent in 2025–26 projection**, including NBN. They also have no current-year report metadata in the retained index. This is observed coverage, not proof of non-publication elsewhere. Latest coverage remains 126 bodies; no missing report was fabricated.
- **Still unresolved from the first pass:** IBA base `244217-` remains unknown, and an additional Nancy Bennison Acting COO source row is missing from the CSV. No row/ID was invented. Two ASIO withheld-name groups remain separate. Tasmania Integrity Commission’s Robert Hay commencement date conflicts between source sections; OPAX retains the remuneration table date.

Refused sources stayed paused, including IBA, APH, ACCC, GRDC, OAIC, NMA, ILSC, NFSA and newly refused Screen, CSC, AHRC and AUASB sources. No alternate identity or route around a block was used. Some primary indexed tables were obtained before a direct refusal; timing/methods are explicit in JSON. Eleven apparent ACCC 2020–21 column shifts remain unconfirmed because its PDF is paused. DPS/IBA upstream handling is credited to #566; this lane does not claim independent retrieval of the paused DPS PDF.

## Validation and PR coordination

- **229 targeted Python tests passed (222 remuneration/transparency, seven state/territory audit)**, including #566 fused-mark regressions, source override guards, nil/HTML/negative parsing, band grammar, arithmetic counterexamples, structural equality without person deletion, state audits and manifest/replay integrity.
- **Round 2 after the main merge: 6,487 portal tests passed, one skipped, zero failed (6,488 tests; concurrency two). Targeted portal group: 41 passed**, covering upstream repairs and agency-head/Ask integration, corrected rendered HTML, band totals/unknown averages, Ask/MCP parity, report/app projection and strict app decoding. Production report catalog rebuilt **2,429 records** locally; generated files remain ignored.
- Offline legacy rebuild preserves exactly six inherited repaired rows. Replay is idempotent, and all manifest hashes/byte counts match actual output.
- **#566 is merged.** Main was merged normally on 6 December; no rebase, reset or force-push was used for this follow-up. Main’s shell, unrelated changes and inherited repair implementation were retained, then audit corrections were replayed over main’s annual-report inputs.
- **#561 is merged.** Its 126-body refreshed coverage is retained. This follow-up additionally corrects audited PWSS band labels in the refreshed 2025–26 file; it does not overwrite that refresh with older data.
- **#559 remains open.** Exporter and shared tool caveat/check/aggregate-rendering code overlap. Preserve its threshold implementation when combining; this lane does not copy that read-time counting algorithm. Counting-policy limits above need review.
- `scripts/vm/gate_hold.txt` is untouched.

Reproduce with `python3 scripts/audit_remuneration.py --baseline <566-baseline-directory> --verify-legacy-source --out <audit.json>`, plus `python3 scripts/audit_remuneration_bands.py --out <bands.json>` and `python3 scripts/audit_agency_remuneration.py --out <states.json>`. Omit the legacy-source option for a cache-free audit. Reapply corrections with `python3 scripts/export_annual_reports.py --from-export <current-directory> --out <output-directory>`, rebuild `scripts/build_report_catalog.mjs`, then run the targeted tests above. Baseline commit, asset checksums, detailed sources and residual candidates are in the sidecar.

## Earlier main integration, before the review fixes

Merged `origin/main` at `072f6d21d` normally in `2abb72ce3` after #566 squash-merged as `d02896a4e`. No force-push, rebase or history rewrite was used for this follow-up. Resolved 12 conflicted files: retained main’s shell and all unrelated main work; replayed audited values over main’s annual-report inputs; kept the one inherited repair implementation plus this audit’s strict-parser guard; retained the audit’s truthful caveats, corrected-value rendering and regression coverage. The six inherited repaired rows match main exactly.

At that stage, **139 targeted Python tests passed: 132 remuneration/transparency and seven state/territory audit tests**. Prepared generated portal release assets locally, then ran every `test/*.test.mjs` with concurrency two: **6,461 passed, 1 skipped, 0 failed** (6,462 tests; 796.9 seconds). Restored build-only tracked output and removed the newly generated unused chunk. The remaining diff is audit work only; main’s shell and `gate_hold.txt` are unchanged. Exact diff statistics are recorded in the JSON integration block and the PR handover.

## Independent review follow-up: 6 December 2026

All blockers, all nine should-fix items and the outstanding 5 December review decisions are addressed. The JSON sidecar includes all 48 value changes since reviewed head `2a3b46e2a`; counts above compare the final result with current main after the inherited IBA/DPS repairs. B1 changes metadata and restores main’s null totals, so its 35 rows do not inflate the changed-cell count against main.

| Review item | Fix and regression |
| --- | --- |
| **B1: false zero totals** | All 35 dash totals with nonzero components remain null and carry a readable warning. Penny McKay’s shifted $498,517 is retained in its source column without guessing a full repair. `test_b1_penny_mckay_total_dash_is_unknown_not_a_false_zero` fails on the reviewed code and passes now; parametrised named/band dash tests and the full 35-row inventory protect the rule. |
| **B2: missing decisions** | Ravier superannuation **null → $26,111** (primary Portal Table 9); Maher bonus **null → $50,900** (reviewed source decision and exact $138,532 component reconciliation); 11 ASPI rounding-only overrides removed, retaining rounded Portal components. Material ASPI fixes remain. Ravier/Maher regressions fail on the reviewed code and pass now; eleven rounding tests protect the retained values. |
| **B3: correction disclosure** | Every corrected field has a reason/source, including blank originals and withdrawn averages. Web, Ask/MCP and existing app metadata carry the explanation; public stale text is removed and the caption is uniformly “Portal cell”. Blank-NFSA and withdrawn-average display regressions fail with the reviewed renderer/tool and pass with the same final data on the fix. |
| Local source guard | A changed cell holds only its own override, warns and preserves the newly parsed source value. The successful-export regression changes AWM’s base cell and verifies that its separate leave correction still applies. |
| Negative number forms | All four requested forms parse as -1,234. `test_transparency_negative_forms.py` covers 66 accepted/rejected forms, including double-sign and malformed-group rejection. |
| Fresh raw-CSV rebuild | Rebuilt the legacy snapshot from all eight cached assets. All 18 output files are byte-identical on repeat fresh-legacy export and on replay; all eight supplier files remain byte-identical to main. Full-export/replay byte regression covers shared row projection and canonical check ordering. Supplier-placeholder regression preserves null spend. |
| Released apps | Frozen app-decoder tests accept every row. The 415 unsupported averages remain null and old apps omit their figure lines; readable per-cell reasons now explain the withdrawal. This explicit presentation limit requires orchestrator acceptance before merge. |
| APVMA base and missing column | **Keep $198,609**: PDF page 28 prints it. The CSV omitted annual leave **$15,219**, explaining Logan’s component gap. Regression asserts both the retained base and exact gap; the missing column remains a source-model open item. |
| Inferred-cell reasons | Four amounts are now independently PDF-confirmed. ILSC 2018–19 Maher bonus zero is documented as the value making the row sum to the published total, without claiming a paused PDF was reread. The guarded-registry/provenance tests cover all entries. |
| NFSA provenance | All 72 corrected cells now cite the normally answering primary Portal chapter `our_management_structure_f3c165c`, Table 9, rather than the unavailable PDF. A dedicated registry test asserts the chapter URL and table location. |
| Limits of nil markers | The report records the 26 newly exposed component warnings and NAIF example. Component-warning tests retain partial/unknown distinctions; the B1 inventory separately protects all shifted dash totals. |
| Live tools/list | Full deep equality against the complete 16-tool public facade fixture replaces the fixture-length assertion. Names, descriptions, annotations, order and schemas are checked. |

The broader column faults behind B1 remain open for source review: Ombudsman 2021–22 (eight named rows), ASPI 2021–22 (six), and bands at CSC 2020–21 (six), NMA 2020–21 (three), AUASB 2020–21 (three) and ASIO 2021–22 (nine). This follow-up removes the false zero claim; it does not invent corrected column assignments. APVMA’s missing annual-leave column also needs a separate representation decision.

Provenance nits are closed: internal agent/personal names are removed as evidence, scratch paths are replaced by published URLs/pages, Australian spelling is used, and evergreen documentation describes the implementation rather than a stacked branch. IBA keeps both the stronger financial-statement KMP-total corroboration and the incomplete-component caveat. Main subsequently advanced with the people audit, so `711fc5767` was merged normally in `fccaf8ca8`. Git combined the public index changes automatically; there were no conflicts, and main’s unrelated changes are retained. Pushes use normal commits only.

The comparison payload and DPS caption regressions remain covered. Yearly comparisons now include all pay components, original cells and correction evidence. All **238 bodies** retain every comparison year and the summary citation; the largest comparison response is **12,135 bytes**, below the 13,700-byte handler budget. Dense list pages compact duplicate citation text and metadata while preserving all values, original cells and row-level evidence. The existing DPS retrieval test asserts its caption and shared source note. Published JSON field names/types and public tools/list schemas are unchanged.

Round 1 validation after the first review fixes and main merge: **227 Python tests passed (220 remuneration/transparency, seven state audits)**; **6,479 portal tests passed, one skipped, zero failed** in 785.3 seconds. Build-only tracked output was restored and the unused generated voice chunk removed. Fresh-source/replay checks cover all 18 files, all eight supplier files remain byte-identical to main, and manifest hashes match. Current diff versus main: **34 files, +112,270 / -90 lines**. No published shape change, force-push, PR merge or deployment.

## Round 2: note volume, components and reader wording

The reviewed `c40a6c6a2` head retained correct values but repeated a sentence and source URL for every ordinary nil field. It also repeated shared reasons across a row and inside citations. This caused smaller Ask/MCP pages and excessive text in released apps. This round changes **no numeric value, identity, role, band, count or original source cell**.

| Item | Fix and regression |
| --- | --- |
| **N1: note volume and row loss** | Plain nil cells add **no note**; their original dash remains in `as_published`, and the web shows `0 (Portal cell: -)`. Shared reasons and source locations are grouped once per row, with all affected field labels and blank-cell provenance retained. Ravier’s seven fields share one explanation. Python regressions cover no-note nil rows, single shared reasons and deterministic grouping. A frozen main-baseline regression covers **256 fixed body/year/view arguments in Ask and MCP: 512 calls**. The reviewed head fails **52 calls**; the fix has **zero row-loss, value, provenance, parity or budget failures**. |
| **N2: comparison components** | `top_by_year` again includes all eight pay fields, original cells and correction notes. The comparison regression checks actual component values against public data; all **238 bodies** retain their years and citation. |
| **N3: readable explanations** | Internal `Correction [base_salary]:` prefixes are gone. Explanations use readable field labels and declarative source facts. The web renders each grouped reason/source once per row; tests check plain labels, source links, blank cells and absence of internal prefixes across the published data. |

The **eight remuneration year files** now total **10,922,561 bytes (10.92 MB)**, down from **13,365,781 bytes (13.37 MB)**: **2,443,220 bytes smaller, an 18.3% reduction**. Main totals **10,723,538 bytes**. Explanatory source notes fell from **6,032 to 364**, and note text from **2,578,887 to 169,765 characters**. There are **zero plain-nil notes**. The companion JSON records per-file sizes and the fixed-sample baseline provenance.

The payload test freezes main `711fc5767`’s source/data hashes and expected counts, so ordinary test runs need neither a network nor a historical checkout. The offline generator can remeasure the baseline from immutable git objects. Mandatory examples are restored: **NFSA 2020–21 named rows: four; Defence 2024–25 bands: five; RBA 2021–22 named rows: five**. Largest sampled canonical tool result: **13,541 bytes**, below the 16,384-byte shared-data limit. This measures canonical tool data, not the private model or MCP transport envelopes.

Main advanced during the final fetch with the votes audit (#572). Commit `c4570b1d8` was merged normally in `67379af6c`, without conflicts. Main’s annual-report data and the frozen annual-tool baseline source paths are unchanged; the requested runtime tests passed on the combined tree; the compiler check is covered by the CI follow-up below. `gate_hold.txt` is untouched. All 18 exported files replay identically, and released app decoder checks still accept all rows. **229 Python tests and 41 targeted portal tests pass**. The full portal suite passed **6,487 tests, with one skipped and zero failures** (6,488 tests, five suites, 825.6 seconds; concurrency two).

Round-two build-only output was restored before committing. Diff versus main: **38 files, +117,573 / -98 lines**. Normal commits only; no force-push, PR merge or deployment.

Post-merge validation is complete on `67379af6c`: 229 Python tests, 41 focused portal tests, and 6,487 full portal tests passed; one portal test skipped and zero failed. The fixed 512-call main comparison remains green. Build-only output was restored, and the working diff contains remuneration audit changes only.

## CI typecheck follow-up

CI at `38b4abb94` found two compiler errors that the previous esbuild-based runtime tests did not detect. The page-selection map spread a `RecordRow` and conditionally added ranking fields; inference retained only the optional ranking fields, losing the published-field index signature. The subsequent `kind` check and field-name deletion failed TS2339 and TS7053.

The callback now explicitly returns `AnnualReportResultRow`, combining `RecordRow` with the existing ranking fields from `RemunerationRecord` using `Pick`. Published values remain `unknown` until narrowed, and ranking values retain their declared number/string/boolean types. No `any`, suppression, assertion or compiler-setting change was introduced. The emitted annual-report tool JavaScript bundle is byte-identical (94,201 bytes, without a source map).

Generated Worker declarations with `npx wrangler types`, matching portal CI, then ran the full `npm run typecheck` (`tsc --noEmit`): **exit 0, zero diagnostics**. After release preparation, the full typecheck passed again with zero diagnostics. The full portal suite passed **6,487 tests, with one skipped and zero failures** (6,488 tests, five suites, 793.1 seconds; concurrency two). Generated Worker declarations remain ignored and build-only output was restored before committing. The earlier runtime test counts do not constitute typecheck validation; this follow-up records both explicitly.
