# Data audit: interests, parliamentary expenses and pay

5 December 2026. Lane: `data/audit-interests-expenses`. Machine-readable evidence:
[2026-12-05-data-audit-interests-expenses.json](2026-12-05-data-audit-interests-expenses.json).

Three confirmed error classes have cause fixes and regression coverage. This PR
corrects 152 published salary start dates. Two fixes need data-host work before
their historical data can be republished: the recent-interests ledger and older
IPEA ingestion. Neither is presented here as a completed published-data repair.

## Coverage and method

| Corpus | Held data checked | Checks |
| --- | --- | --- |
| Interests | 320 people; 10,381 declared entries; 6,871 served previews; 300 recent entries | Person/index totals and names, dates, holder consistency, duplicate-looking previews, incomplete text; older 317-document/10,089-row DB for exporter replay |
| IPEA | 429 published people; 1,258,872 reported rows; 38 quarters; 37 cached CSVs with 1,229,526 rows | Numeric cells, IDs within each quarter, dates and reporting bounds, category pairs, independently rounded subtotal reconciliation, name targets, negative adjustments; live primary-source sample |
| Pay | 701 parliamentarians, 226 current rows, 23 base steps, 216 offices | Duplicate IDs, current/person mirrors, salary effective dates, year totals, current official office determinations |

Read the ingesters, exporters, pay registry, person-page renderer, Ask and shared
MCP tools. Ask and MCP use the same expenses/pay assets. The person page, Ask
salary answer and pay search-record builder all consume `now.since`, so fixing
the projection corrects their displayed date without changing their interfaces.
Generated search artifacts still require the normal release rebuild.

Added offline, reusable audit commands:

```sh
python3 scripts/audit_expenses.py --csv-dir ~/.cache/autoresearch/ipea
python3 scripts/audit_interests.py --db ~/.cache/autoresearch/parli.db
python3 scripts/audit_pay.py
```

No APH interests requests were made. Verified interests against an already held
PDF. IPEA's dataset metadata and CSV answered normally with HTTP 200. Pay checks
used official Federal Register metadata and documents. No refusal was bypassed,
no source overrides were introduced, and `scripts/vm/gate_hold.txt` was untouched.

## Confirmed findings and fixes

### 1. Current salary dated back to the appointment: 152 people

The builder merges a continuing office across base-salary changes. It then used
the office's original start for the current salary's `since`, although the
current amount had only applied since a subsequent pay rise.

| Person | Annual salary (unchanged) | Before `now.since` | After |
| --- | ---: | --- | --- |
| Anthony Albanese | $622,102 | 2022-05-23 | 2025-07-01 |
| Catherine King | $412,741 | 2022-06-01 | 2025-07-01 |
| Penny Wong | $448,631 | 2022-05-31 | 2025-07-01 |

Primary provenance: [F2025L00713, section 2 and Schedule 1 item 1](https://www.legislation.gov.au/F2025L00713/asmade/text),
which changed the base from $233,660 to $239,270 from 1 July 2025. The JSON report
records all 152 person IDs, names, before/after dates and source locations.

Fixed `scripts/build_pay.py` to date the current salary from the later of the
office spell and the latest actual base change. Updated only the corresponding
152 values in `portal/public/pay.json`, preserving the existing generation and
coverage metadata. Regression checks cover a continuing PM, a backbencher, a
shadow minister, and an appointment after the pay rise. Audit: 152 violations
before, zero after.

All 216 office rows matched fresh parses of the four official current
determinations, including the latest compilations. The JSON names each source.
The 272 small differences between career totals and sums of independently
rounded yearly totals are expected rounding, not errors.

### 2. Legacy IPEA column names discarded facts

`money_ipea.parse_csv` read only newer headings. In the held CSVs, **623,587 rows**
use `ReportDataID` and `RoleType`; both were silently stored as null. **3,507 of
those rows** also lost `Notes` and/or `AnnotationText`. These are 1,250,681 lost
field values, not that many distinct expense lines.

Primary verification: [IPEA 2017 Q2 transaction CSV](https://data.gov.au/data/dataset/90f2c70d-3d3c-4efb-bc79-13d4616adbfd/resource/2b8310d9-a537-4663-bae6-8c2b04b63d81/download/2017q02_dataextract.csv).
CSV row numbers count the header as row 1:

| CSV row / ID | Before | After |
| --- | --- | --- |
| 2 / 77831, Tony Abbott | ID and role null | `77831`; `Parliamentarian` |
| 20 / 77848, Tony Abbott | Notes null | `Cancelled/No Show.`; amount stays $40.00 |
| 354 / 77904, Anthony Albanese | Notes null | `Representing the Hon Bill Shorten MP.`; amount stays $78.60 |
| 2737 / 21833, George Brandis | Notes null | `Refund`; amount stays −$334.35 |

The live 2017 file also uses `PrincipalOffice` where the held cache says
`Homebase`: all values agree. Added this source alias too; it preserves 34,018
nonblank locations on a live-source replay, including `Sydney` on row 2.

Fixed the loader to preserve legacy IDs as strings, roles and all distinct
notes/annotations. Superscripts remain separate from amounts. Regression tests
cover original and modern headings, negative refunds, combined/repeated notes,
leading zeros, precedence and blank cells. Replaying all 34,331 live-quarter
rows preserves every amount, including missing values and negative adjustments.

The JSON contains each held CSV's SHA, quarterly source URL, affected-column
counts and deterministic before/after rules, plus the live sample's SHA. All
shared columns match between that live sample and the cache.

**Data-host follow-up:** reprocess held 2017Q02–2022Q02 CSVs with the repaired
loader. The normal current-year refresh will not revisit these years. No shared
database was mutated. Do not replace the 38-quarter public export with the older
37-quarter local data. The local DB and CSV cache also differ slightly in eight
quarters, so they are not interchangeable snapshots.

### 3. Recent interests collapsed distinct holders

The recent-feed deduplication key omitted the holder. An identical declaration
by a member and spouse became one row, while the person page retained both.

Primary provenance: held [Kate Chaney register PDF](https://static.aph.gov.au/-/media/03_Senators_and_Members/32_Members/Register/48p/CF/Chaney_48P.pdf?rev=f977fb7d2a524dbf85b7ba0bbf911a2c&hash=F48BD829F62C5881C44E385189B4A39E),
page 9: HostPlus superannuation additions for self and spouse; page 10:
submission date 20 August 2025. The cached PDF's SHA matches the stored document.
No network request was made to APH.

Fixed the exporter key to include the normalized holder. Regression: self and
spouse survive separately, repeated snapshots for one holder still collapse,
and missing holders retain the app-compatible `unspecified` value.

The older DB demonstrates **42 lost declarations across 28 people**. The current
300-entry feed has **nine observable missing-holder counterparts**; their names,
source URLs, pages and values are in the JSON. These populations overlap and must
not be added together.

**Data-host follow-up:** regenerate from the current held DB. Zero of the 300
published recent IDs exist in the older local DB. Its old ledger has 1,660
unique entries versus 1,842 published; even the repaired local ledger has only
1,702. Regenerating locally would lose newer entries and invent correspondence
between unrelated row IDs. The VM was checked read-only and is stopped; it was
not started. Public interests JSON is therefore unchanged in this PR.

## Unconfirmed and open items

- 70 duplicate-looking interest previews need PDF review. Repeated account or
  property descriptions can represent distinct declarations; none was deleted.
- Two `100%` real-estate fragments for Corrine McMillan, QLD register page 74,
  need source review and refresh with the existing parser correction.
- Published expenses retain 18 unlinked names totalling $6,002,447, including
  support units and former office holders. No identities were guessed.
- A full current Handbook snapshot was unavailable locally, limiting independent
  review of historic office/identity attribution.
- The 37 cached IPEA files contain no malformed nonblank money cells, duplicate
  source IDs within a quarter, or invalid dates/reporting bounds. Large employee
  travel aggregates are staff totals, as the category definitions explain.
  11,543 blank amounts stay missing. No amount or scale correction was justified.
- No interests index/total/name/date inconsistency or expense subtotal mismatch
  beyond independent-rounding tolerance was found.

## Validation and compatibility

- 51 targeted Python tests passed, including every fixed error class.
- 74 targeted portal tests passed: expenses/person pages, pay/office Ask answers,
  route handling, interests tools, and four released-holder decoder checks.
- Full `mobile/tests/published-data.test.ts` passed against this lane's data with
  the shipped pins: **1.1.3 (57)**, 53 passed/3 unread-family skips;
  **1.1.4 (73)**, 55 passed/2 unread-family skips. Also passed on **ad/b78-int**,
  71 tests. Decoder source paths and commit pins are recorded in the JSON.
- An additional interests search-snippet test cannot run without the absent
  generated search-catalog shard. No unrelated release artifacts were rebuilt.
- No field names or types changed. No shape exception is requested.

Human review is needed for the 72 uncertain interests candidates. The two
data-host follow-ups require the current held sources, not a decision about
inventing values or resuming the paused APH source. This lane does not deploy
or merge.
