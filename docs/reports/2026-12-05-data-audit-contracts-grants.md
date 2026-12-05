# Data audit: contracts, grants, suppliers and agencies — 5 December 2026

Seven confirmed findings: one contract-date parser bug, one missing-amount citation bug, one Queensland encoding bug, one duration-classification bug, two misleading grant metadata labels, and one floating-point aggregation mismatch. Fixes include 495 source date fields on 248 contracts, their 495 agency mirrors, nine grant JSON values, and the Ask citation path for 58 ACT rows with missing amounts. Historical Queensland text/duration backfill remains open. No published field names or types changed.

The [JSON report](2026-12-05-data-audit-contracts-grants.json) records every repaired contract field's before/after, source URL and release/cell; all nine grant value repairs; ACT source-row coordinates; source hashes; checks and open items. Counts distinguish facts from their mirrors and parser fixes from completed historical backfills.

## Coverage and method

Read the ingestion, identity, export and table/tool paths under `parli/ingest`, `scripts`, and `portal/src/tools`. Audited local published JSON plus a read-only database snapshot; did not rebuild newer publication from that older database. Used existing ACT and advertising parsers/reconciliation, then added reusable audits:

- `scripts/audit_contract_periods.py`: all supplier/agency totals, duplicate lineages/ABNs and source timestamp replay.
- `scripts/audit_grants.py`: recipient/shard/program consistency, IDs/ABNs, date ranges and optional read-only source DB comparisons.
- `scripts/audit_act_invoices.py`: hash-verified approved source mirror, complete existing reconciliation and chronology flags.
- `scripts/audit_gov_advertising.py`: independent Decimal unit conversion, source coordinates, financial years, staged/public parity and source-total disagreements.

| Checked corpus | Coverage |
| --- | --- |
| Contracts | 22,169 supplier profiles; 111,146 lineages (108,821 counted, 2,325 withheld); 164 agency profiles |
| Federal grants | 5,771 recipients; 65,620 listed awards; 500 program files; 361,036 older DB awards; 9,425 cached primary detail values compared |
| Queensland grants | 4,284 recipients; 60,909 listed awards; 500 program files; 230,007 source DB lines |
| ACT invoices | 127,437 source records in the existing approved, hash-pinned public mirror |
| Queensland contracts (local DB only) | 976,659 disclosed rows; 930,171 current lineages |
| South Australia grants | 677 awards; 2 documents; 2 reconciliation checks |
| Victorian advertising | 1,239 source cells in 15 documents; 62 reconciliation checks |

Source verification used normally answering official AusTender OCDS pages, the NBA agreement PDF, normally answering Queensland CSVs, cached primary GrantConnect XLSX, the approved verbatim ACT mirror, and normally answering Victorian HTML tables. AusTender's www page and GrantConnect detail returned 403 and stayed paused. The existing OCDS ingestion API answered before the www refusal; it was not introduced as a fallback. Federal advertising and held attachments stayed held. No user-agent switching, proxies or collector resumption occurred.

## Confirmed fixes and counts

| Finding | Before → after | Extent |
| --- | --- | --- |
| AusTender UTC calendar-day truncation | CN3353307: 2016-06-30–2028-06-29 → 2016-07-01–2028-06-30 | 495 fields / 248 lineages, plus agency mirrors |
| Missing ACT amount rendered as zero | Source/table null → citation `$0`; now citation says “an amount not published” and omits its already-optional numeric value | Protects 58 source rows; true zero retained |
| DRFA traversal-dependent rounding | Index $2,876,327,359 vs program $2,876,327,358 → consistent $2,876,327,358 | Seven published aggregate fields; exact source $2,876,327,358.50, existing half-even dollar rounding |
| Federal grant coverage label | “awards published 2011-03-30 to 2028-05-01” → “award start dates …” | One metadata value; range retained |
| Queensland accounting label | Awarded values/variations → annual expenditure lines, potentially one per financial year | One metadata value |
| Queensland CSV encoding | UTF-8 replacement destroyed Windows-1252 text → strict UTF-8, then strict Windows-1252 | Cause fixed; 594 damaged recipient rows in older DB need controlled backfill |
| Queensland duration classification | `1 year or less`: `multi_year` → `one_off` | Cause fixed; historical mixes/labels require reviewed rebuild |

No confirmed duplicate contracts/award IDs or split published ABN groups required deletion/merging. No monetary outlier was changed solely for its size. Supplier totals/counts and supplier/agency mirrors reconcile after repair; all 9,425 cached federal detail amounts match the bulk source.

### Contract-date provenance and durability

The [NBA agreement, page 3, paragraphs 2.1–2.2](https://www.blood.gov.au/sites/default/files/documents/2026-01/National%20Blood%20Authority%20and%20Australian%20Red%20Cross%20Society%20Funding%20and%20Services%20Agreement.pdf) confirms 1 July 2016 commencement and 30 June 2028 expiry. OCDS encodes them as `2016-06-30T14:00:00Z` and `2028-06-29T14:00:00Z`. Both ingesters now recover the Canberra day only for zoned period timestamps resolving to local midnight; date-only/non-midnight inputs and publication-day semantics are preserved.

[Checked-in source evidence](../../data/staged/austender-date-audit/README.md) retains field-only API extracts for 282 releases from 23 March 2026 UTC and two NBA releases. Repairs require exact notice ID/publication day/value agreement. Exporter replay preserves these repairs when an older database is exported. This is original source evidence, not an override of a wrong source. Two corrected New Year starts move $27,974.27 from 2025 to 2026 buckets; total contract values/counts stay unchanged.

### ACT source-null provenance

The source snapshot is `9461967d519fd9ea21f47301975b16b792f2829b4f231bb1d87a90dde0d66dac`, retained in the [approved source mirror](https://github.com/jaketracey/opax/releases/tag/act-invoices-2026-10-22-9461967d519f-761926c158d5). Its compressed/uncompressed bytes and approval receipt match the committed hashes. `payment_amount` is null at source positions 8050, 8051, 8052 and 55 others listed in JSON. The table preserves null; the Ask contracts citation builder previously called `Number(null)`/the money formatter and invented zero. The fix leaves stored records unchanged and distinguishes unknown amounts from true zero in both citation prose and numeric evidence. The original ACT acquisition files are absent here; the approved verbatim mirror was used without re-acquisition or promotion.

### Grant primary-source samples

The cached [GrantConnect workbook](https://www.grants.gov.au/Ga/DownloadResult?Type=Ga&AgencyStatus=-1&KeywordTypeSearch=AllWord&DateType=Publish%20Date&DateStart=07-Sep-2026&DateEnd=21-Sep-2026) has distinct Publish Date (D19) and Start Date (F19) columns; GA580012 has 16 September vs 14 September 2026. This confirms the coverage label error without changing legitimate future agreement starts.

The [Queensland 2024–25 CSV](https://www.data.qld.gov.au/dataset/b102c881-2c7f-484a-a8b6-b056fe318964/resource/1c1786e3-16b7-4fc0-ac3f-4d9314e59bdf/download/2024-25-expenditure-consolidated.csv) separates annual expenditure from agreement-to-date funding (row 2: $150,000 vs $309,000). Its Windows-1252 name punctuation and one-year duration samples confirm both parser causes. The exact DRFA annual expenditure sums are $1,414,227,625.03 from [2023–24](https://www.data.qld.gov.au/dataset/b102c881-2c7f-484a-a8b6-b056fe318964/resource/66bfd607-0bb5-4c28-bc1e-1c40f2e9c2c1/download/2023-24-expenditure-pq-consolidate.csv) and $1,462,099,733.47 from 2024–25; all logical CSV rows and hashes are in JSON. Decimal intermediates preserve existing integer JSON types and make program index/detail subtotals independent of iteration order.

## Open items requiring review or a controlled source refresh

- **Historical contract dates:** 110,898 other published lineages lack retained raw timestamps in this evidence bundle. The database already contains truncated dates. They are unverified for this bug; do not add a day indiscriminately. Review a bounded official API refresh.
- **$3 billion Air Travel Panel identity:** CN4288213 describes Air Travel Panel Providers and whole-government estimated panel/off-panel travel, while its source ABN resolves to BRITISH AIRWAYS PLC. Current supplier attribution may put an aggregate on one airline. Obtain primary notice confirmation and decide panel treatment before changing membership.
- **Queensland grants:** 594 damaged recipient text rows, historical duration mixes and 565 reversed-date candidates (including end years of 1930) need primary-source backfill/review. Lost encoding bytes cannot be recovered by guessing; preserve/review recipient IDs and normalization during re-ingest. Fresh CSV coverage differs from the older snapshot, so a wholesale replacement is unsafe. GrantConnect stays paused after its 403.
- **Queensland contract source dates:** 11 current rows have future award dates. Two cached primary CSV samples confirm source years `2206` (Queensland Museum, logical row 8) and `2121` (State Library, logical row 2); intended years are unknown. There are 17,602 negative and 110 zero current values needing disclosure-context review. No duplicate current agency/reference groups, invalid dates, financial-year inconsistencies or missing/non-finite amounts were found. These state contracts are not included in the Commonwealth public supplier/agency projection.
- **ACT publisher anomalies:** 133 receipt-after-payment rows; three receipt dates over ten years before payment; two pre-start payment dates (including 2005); two negative amounts; 58 missing amounts and 18,926 missing receipt dates. Counts overlap. Preserve published values until publisher clarification. The 1,530 exact eight-field duplicate groups / 2,393 extra copies lack unique invoice IDs and are not proven duplicate payments; no spending total is computed.
- **Victorian advertising:** source totals disagree for 2015–16 ($74.9m vs $74.6m), 2017–18 ($105.8m vs $105.7m; exact media total $105,658,065), and 2023–24 ($103.3m vs $103.2m; exact media total $103,239,222). The source HTML confirms each observation; no preferred vintage was guessed. JSON records exact table/row/column and unchanged amounts. Federal advertising and 30 Victorian attachments remain held.

## Validation and handoff

149 targeted Python tests plus 12 South Australia tests pass; 35 targeted Node tests plus 16 contract-table/supplier tests pass; Node concurrency was capped at two. Worker types generated and TypeScript check passes. Reusable post-fix audits report zero supplier/agency mismatches, zero remaining source-evidence date repairs and zero grant index/detail/program mismatches. ACT's entire existing reconciliation matches the approved mirror; advertising's 62 checks pass.

The actual `mobile/tests/published-data.test.ts` and helper were exported from `ad/b78-int` with `scripts/ci/app-data-guard.sh`, then run against the complete final publication with each build's own decoders: latest 71 passed; **1.1.4 (73) 55 passed / 2 expected unread-family skips**; **1.1.3 (57) 53 passed / 3 expected unread-family skips**. Exact pinned commits and decoder roots are in JSON. This uses the unmodified test/helper with isolated Jest/node/esbuild tooling; the full Expo configuration and separate VIC election endpoint UI gate were not run. JSON comparison found no key/type/container-shape changes. Some agency contract arrays reorder after corrected dates.

No shared local DB mutation, remote DB write, source/review hold change, merge or deployment was performed. `scripts/vm/gate_hold.txt` is untouched. The orchestrator should use the normal reviewed release/table rebuild to propagate repaired public JSON into D1-backed Ask/MCP tables, preserve existing approved ACT/advertising snapshots, and review the open items above.

## Additional staged/state scope

South Australia: checked all 677 awards (318 in 2016–17, 359 in 2017–18), independent source-amount conversion, duplicate source coordinates/normalized awards and resource-title year labels. Public rows/documents/holds equal the existing staged projection; both reconciliation checks pass. Zero errors or fixes. The original private acquisition cache is absent, so original-byte reparse could not be repeated; five PCIF held files remain held. No source requests or schema changes.

## Orchestrator review follow-up — 5 December 2026

Corrected the same coverage label in all 141 federal seat pages and regenerated all 164 agency growth pages with `node scripts/build_growth_modules.mjs`. Each of these 305 JSON files changes only `/meta/coverage`; no amounts, IDs, dates or shapes change. Their provenance is the same cached GrantConnect column evidence recorded above and in the JSON. `python3 scripts/vm/validate_data.py grants` now passes.

The remote-export regression now executes the complete generated program against isolated SQLite databases in opposite insertion orders, exercising Decimal total/donor/ad-hoc/agency aggregation, index/detail agreement and actual JSON serialization. Queensland parsing skips an entire malformed or mixed-encoding resource before any rows are parsed, instead of aborting the ingest or mangling valid UTF-8 recipient keys. Supported UTF-8/Windows-1252 files preserve exact text. Requested one-year, sub-year, one-time and once-only labels classify as one-off; multi-year cases remain multi-year. Synthetic regression fixtures require no source fetches. Removed personal workspace/cache paths and scratch log locations from report JSON.

Follow-up validation: 79 targeted Python tests and 34 targeted Node tests pass. All 121 validator tests pass on the clean committed publication, including the committed-data integration check, with no skips. The actual published-data suite also passes again under b78-int and both pinned builds (only the existing unread-family skips for pinned builds). Public data comparison confirms exactly 305 coverage leaves and no other public value/shape changes.
