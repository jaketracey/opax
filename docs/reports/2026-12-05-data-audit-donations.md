# Political donations and receipts audit — 5 December 2026

PR: [#569](https://github.com/jaketracey/opax/pull/569), into `main`; not merged.

Four confirmed defects were fixed: two recipient-party mapping rules, one associated-entity identity merge, and one repeated aggregate join. Source receipt rows were retained. Published field names and types are unchanged.

## Scope and method

The audit used three parallel lanes for state disclosures, federal receipt identities, and AEC extras, with an independent source/published-data audit. It read the ingestion, classification, selection and export code, the cached primary CSVs, and the published graphs. No shared database was changed and no paused or refusing source was retried. The ECQ register and AEC registration/election pages answered normally; the bulk amounts were checked against cached primary-source bytes.

`scripts/audit_donation_data.py` checks all 29 CSV tables in the three AEC archives: **285,892 rows and 336,589 numeric cells**, including **199,411 receipt/declaration/contribution/benefit rows**. It validates numeric syntax before conversion, financial-year syntax, Australian gift dates against return years, repeated identical source rows, and large amounts. It independently reconciles published typed totals against year cells, donor totals against incident edges, and shared map/uncapped receipt cells. Its output records archive and CSV SHA-256 hashes and logical CSV record coordinates (header = 1).

State checks covered **23,703 ECQ, 4,432 VEC and 8,085 WAEC rows**. WA remains unpublished under its existing licence gate. The state script reproduces the affected historical ECQ year independently from CSV/Decimal values and compares complete before/after temporary exports before applying a narrow published correction. AEC extras were rebuilt in memory from the source archive to verify the affected identities and party cells.

The existing `scripts/audit_donor_receipt_aliases.py` was reused against an in-memory copy of the older local classifications and the complete newer cached receipt archives. Its replay is included in the companion JSON, with its limitations; differences from release pins are not presented as newly found errors.

## Confirmed fixes and provenance

### 1. An unrelated third party mapped to Greens

The shared party grammar accepted singular “Green”. ECQ's [register of third parties](https://www.ecq.qld.gov.au/donations-and-expenditure-disclosure/registers), 2020 State general election, reference **032**, identifies **Green Shirts Movement Australia LTD** separately from Queensland Greens. The [ECQ gift CSV](https://disclosures.ecq.qld.gov.au/Map/ExportCsv) contains **20** such receipts, totalling **$35,247.14**, all in 2020–21.

| Published Queensland Greens field | Before | After |
| --- | ---: | ---: |
| All-period receipts, rounded AUD | 7,390,471 | 7,355,224 |
| Receipt count | 2,935 | 2,915 |
| 2020–21 receipts, rounded AUD | 356,716 | 321,468 |
| 2020–21 receipt count | 426 | 406 |

`ext_common.canonical_party` now requires plural “Greens”. The published map correction preserves newer 2026 receipts, its capped donor nodes, edges and return references. The off-map catalogue and index remove two Queensland donor entries whose only receipts were Green Shirts gifts: Queensland Seafood Industry Association (**$6,699.43 / three rows**, CSV records 11962, 11997, 12502) and Grand Hotel Clermont (**$7,000 / two rows**, records 11344, 12418). Other jurisdictions and unrelated donor records remain unchanged. Export metadata counts are corrected too. All 20 source records, dates, amounts, before/after party assignments, both removed catalogue records and the CSV hash are in the JSON. Whole-dollar deltas differ by $1 between lifetime and annual cells because the builder rounds each independently.

### 2. Australian Christians combined with the Fred Nile party

The grammar assigned every “Christian Democrat” return to Australian Christians. The [AEC registration decision](https://www.aec.gov.au/Parties_and_Representatives/party_registration/Registration_Decisions/2011/4424.htm) distinguishes Australian Christians, and the [2016 election party listing](https://results.aec.gov.au/20499/website/HousePartyDetails-20499.htm) lists both parties separately.

Primary source: [AllAnnualData](https://transparency.aec.gov.au/Download/AllAnnualData), `Party Returns.csv`, records **222 and 253** for 2021–22; records **323 and 355** for 2020–21.

| Annual headline receipts | Before, under Australian Christians | After, Australian Christians | After, Christian Democratic Party (Fred Nile Group) |
| --- | ---: | ---: | ---: |
| 2021–22 | $1,283,039 | $291,244 | $991,795 |
| 2020–21 | $897,277 | $344,129 | $553,148 |

The parser now distinguishes the Fred Nile party before generic branch words such as “National”. Its **69** headline source rows, including five WA branch returns, move into their own party history. The **14** Australian Christians rows remain separate. The WA rows are `Party Returns.csv` records **1441, 1366, 1300, 1238, 1170**, covering **2007–08 to 2011–12**, totalling **$1,266,876**; their AEC `Party Group` explicitly names Christian Democratic Party (Fred Nile Group). The earlier PR's predecessor grouping was incorrect. Reg4424 approves a new Australian Christians registration on 15 December 2011 (page updated 20 December), not a rename. `aec-extras.json` has separate party blocks, including their own debts. The federal map and uncapped receipt graph contained neither party. The JSON includes every affected block before and after and source coordinates for its headline, itemised, debt and benefit records.

### 3. A company and trust shared one associated-entity history

The roster normaliser removed “trust” and “holdings” as if they were spelling suffixes. Across **5,387** non-donor source returns, preserving those words identifies **one** merged group requiring separation.

Primary source: [AllAnnualData](https://transparency.aec.gov.au/Download/AllAnnualData), `Associated Entity Returns.csv`, records **4347–4348**, 1998–99:

| Source entity | Receipts | Payments | Debts |
| --- | ---: | ---: | ---: |
| Pauline Hanson's One Nation Ltd | $4,176,966 | $3,856,331 | $277,643 |
| Pauline Hanson's One Nation Trust | $2,432,937 | $2,385,848 | $46,000 |

Before, both year rows appeared under the Trust, whose peak was incorrectly $4,176,966. After, each entity has its own row and the Trust peak is **$2,432,937**. `roster_key` preserves identity-bearing words; lender/donor matching policies are untouched.

Both `aec-extras.json` and `campaigners.json` are corrected. The uncapped directory grows **438 → 439** entries; source identity count grows **701 → 702**. The capped extras roster stays at 290 entries and 150 associated entities: Australian Rail Tram and Bus Industry Union, Western Australia Branch (peak $1,567,332) moves outside the cap and remains in the uncapped directory. This is an existing cap policy consequence, not a removed source record. No schema change is needed.

### 4. Itemised receipts multiplied by repeated headline names

`Bundle.itemised` aggregates by financial year, return kind and normalised disclosed name. Historical `Party Returns.csv` can contain several headline returns sharing that key. The exporter summed the same itemised aggregate once for each headline row.

For CDP 1998–99, `Party Returns.csv` records **2163–2171** contain nine headline rows. The matching `Detailed Receipts.csv` lines sum to:

| CDP 1998–99 itemised measure | Before | After |
| --- | ---: | ---: |
| Donation Received | $1,825,749 | $202,861 |
| Public Funding | $2,462,904 | $273,656 |

All nine headline records and their headline totals remain. The exporter now aggregates itemised values once per normalised name/year, then combines distinct branches. This corrects **10 party-year rows / 21 numeric cells**, across eight CDP years and two One Nation years. It removes **$2,557,997 of overstated Donation Received, $973,562 of Other Receipt and $4,740,582 of Public Funding** ($8,272,141 across those separate components). These were extras-summary overstatements; the reconciled federal receipt graphs are unchanged. The companion JSON records the source rows and before/after cells. One Nation 1999–2000 has a repeated-name group with no itemised amounts and needs no monetary correction.

## Counts and unresolved leads

| Class | Confirmed defects fixed | Measurement / open leads |
| --- | ---: | --- |
| Numeric parsing / unit or scale error | 0 | 336,589 AEC numeric cells; no malformed amounts. State nonempty amounts/dates also parse. |
| Recipient-party mapping | 2 | 20 ECQ receipts plus separate Christian-party annual-return histories. |
| Associated-entity false merge | 1 | Two separately published source records; both roster surfaces repaired. |
| Repeated aggregate join | 1 | 11 repeated-name source groups, 58 headline rows, 47 extra join occurrences; 10 inflated year rows / 21 numeric cells corrected. |
| Confirmed duplicate gifts | 0 | Preserve repeated source rows pending transaction-level evidence. |
| Financial-year/date errors | 0 confirmed | 168 annual gift dates fall outside the stated return year; source review required. |
| Published typed-cell arithmetic / shared-edge disagreements | 0 | 40,438 typed records, 18,752 donor incident sums and 878 shared typed edges reconcile. |
| Implausible source amounts | 0 confirmed | Largest values retained with source coordinates and receipt-side context in JSON. |

The receipt/declaration source files have **7,023 identical-row groups / 14,435 rows beyond the first**; recipient-side files alone have **5,718 / 12,677**. These are source repetitions, not proved duplicate gifts. ECQ has **379 identical-row groups / 503 extra rows**; the old DB has **382 content-hash collision groups / 507 extra rows**. Removing them without transaction IDs could erase genuine repeated gifts.

The alias replay reports **55,166 eligible rows**, **16,178 exported rows**, **38,987 unmatched rows**, **six ambiguous rows / $23,050**, and **one annotation-review row / $190,322**. The local database's November 10 identities/classifications differ from the released November build; these are diagnostics, not a basis for changing current donor identities. Timber Communities Australia versus “…Ltd” (different ClientFileIds) and overlapping EMILY's List return kinds need an identity decision. No donor names were rewritten.

The [companion JSON](2026-12-05-data-audit-donations.json) contains the complete measurements, source hashes, all fix provenance, replay limitations and validation results.

## Reproduction and deployment

Run from the repository root, using the existing cached source files:

```sh
python3 -m scripts.audit_donation_data --cache ~/.cache/autoresearch/aec --out /tmp/donation-audit.json
python3 -m scripts.audit_donor_receipt_aliases --db /path/to/complete-receipt-db --out /tmp/alias-audit.json
python3 -m scripts.audit_state_donation_parties \
  --qld-csv ~/.cache/autoresearch/ext_money/state_donations/qld_eds_gifts_20260921.csv \
  --db ~/.cache/autoresearch/parli.db --out /tmp/state-audit.json \
  --donor-disclosures portal/public/graph/donor-disclosures.json
python3 -m scripts.repair_christian_party_returns \
  --archive ~/.cache/autoresearch/aec/AllAnnualData.zip --audit /tmp/party-repair.json
python3 -m scripts.repair_aec_roster_identities \
  --archive ~/.cache/autoresearch/aec/AllAnnualData.zip --audit /tmp/roster-repair.json
```

The repair scripts guard source baselines and preserve unrelated newer data. They are source-derived projections, not overrides of incorrect source records. The ordinary release build regenerates ignored growth/party-money buckets from the corrected graphs.

The weekly order is confirmed in `scripts/weekly_refresh.sh`: QLD ingestion at line 184 (formerly 181), staged `donations_apply`, classification, then the state map export (formerly line 260), and the donor catalogue export at the end. `_row` recomputes `recipient_party`; the `ext_apply` donations profile preserves industry labels, not the stale recipient-party assignment. Thus a successful ingestion/apply carries the new rule before export. Acquisition may fail or remain paused, and monthly-only runs do not re-ingest QLD. Both the QLD map and donor catalogue exporters now perform a read-only stale-mapping check and fail before emitting JSON if Green Shirts still has a party assignment. `export_step.sh` then keeps the corrected files. Tests exercise both exporters through that actual wrapper with a stale temporary DB.

**Production DB writes need Jake. None were made.** The read-only check against the shared local DB still finds exactly **20 rows / $35,247.14 / Greens**. Before a DB-driven QLD rebuild, Jake can approve and run:

```sh
# Read-only diagnosis; safe before approval:
python3 -m scripts.repair_qld_party_mapping --db /path/to/production/parli.db
# Only Jake-approved production operation:
python3 -m scripts.repair_qld_party_mapping --db /path/to/production/parli.db --apply
```

The apply operation starts an IMMEDIATE transaction, requires exactly 20 nonempty party assignments totalling $35,247.14, all assigned to Greens, for `source='qld_ecq' AND recipient='Green Shirts Movement Australia LTD'`. It sets only those rows' `recipient_party` to NULL, asserts 20 updates and no remaining invalid assignments, and commits. Any differing nonempty baseline rolls back; an already repaired DB is a no-op. No gift amounts or donor identities change. A complete successful staged QLD ingestion/apply is the alternative. Regenerate donor disclosures and then `node scripts/build_donor_index.mjs` after repairing the DB; normal release builds regenerate the other derived money outputs. Rebuild/stage AEC extras from the cached annual archive with the corrected CDP grammar before exporting it.

`meta.generated` on `aec-extras.json`, `campaigners.json` and `money.qld.json` is now **2026-12-05**, the correction date; this does not claim a new source fetch.

No merge or deployment is performed by this lane. Human decisions remain on duplicate-gift evidence, dates outside return years, and ambiguous entity links.

## Validation

Validation commands, counts, pinned app commits and any resolved setup failures are recorded in the companion JSON. Targeted Python and Node suites run with at most two Node test workers. The shipped mobile guard's actual `published-data.ts` engine checks the money families with the current app line and the pinned **1.1.3 (57)** and **1.1.4 (73)** decoder source trees. No substitute decoder or schema relaxation is used.

- Review validation: **158 Python tests / 38 subtests passed**; after adding the earlier-PR WA repair case, its four-test mapping suite also passed. The five new durability tests cover stale map/catalogue exports, transactional repair bounds, idempotency and catalogue removal guards.
- Node: **62 passed, one existing skip, zero failures**, across ten targeted files, including published-value regressions, donor-index retention and Ask/MCP/party-page checks. The historical retention fixture remains intact; the test now requires exactly the two reviewed third-party-only retirements and no other losses.
- Mobile guard engine: relevant money families pass with **ad/b78-int**, **1.1.3 (57)** (`eb6fd2dce90364763fb59911205b8910f952fa20`) and **1.1.4 (73)** (`ade1bb3fb6e4d49db7ff6657df3f3f4c4f945b2d`). The full unrelated app/Jest suite was not run.
- Guarded source repairs are idempotent; mismatched source baselines are rejected. `git diff --check` passes.

Two initial party-page checks required the fresh worktree's ignored `growth/division-bills.json`. Generating that file from the committed bills index with the existing `divisionBillsFile` builder resolved both; the rerun passed. No test or production behavior was weakened.
