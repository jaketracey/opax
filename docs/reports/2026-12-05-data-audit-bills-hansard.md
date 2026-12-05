# Bills, Hansard and estimates data audit — 5 December 2026

This PR corrects **436 fields across 415 retained bill records and suppresses three reviewed duplicate bills**. It also fixes the shared resolver for **344 Stephen Martin speeches linked to Senate namesake Steve Martin**, and prevents **27 attendance lists from becoming speech turns in a cached committee-parser replay**. The latter two counts describe local replay results: the live database and knowledge box were not changed.

The [JSON report](2026-12-05-data-audit-bills-hansard.json) contains every bill correction, every affected speech ID, all 27 hearing fragments, source URLs, cells/pages, source hashes and before/after values. No blocked source was requested. APH bills and committees, and OpenAustralia federal Hansard, remain paused. No source override was added; the existing reviewed identity and duplicate-suppression evidence was reused. `scripts/vm/gate_hold.txt` was untouched.

Three agents checked bills, speech identities and committee hearings; the parent checked published speech projections, integration tests and shipped-app compatibility. Inputs were the checkout's `data/` and `portal/public/`, held primary files under `~/.cache/autoresearch`, and its read-only November 10 SQLite snapshot. That snapshot is older than several published exports and cannot establish current production counts.

| Error class | Confirmed baseline | Result in this PR |
| --- | ---: | --- |
| Sponsor prints stored as portfolio | 229 bills | 227 retained portfolios become null; two affected duplicate records removed |
| Sponsor absent despite explicit source print | 22 bills | 20 retained sponsors recovered; two affected duplicate records removed |
| Royal-assent chamber literally `Assent` | 105 events | `house` becomes null |
| Final-question defeat labeled `lapsed` | 84 bills | `status` becomes `negatived`, agreeing with existing ending labels |
| Reviewed duplicate bill records | 3 pairs | Three legacy entries/files removed; canonical records retained |
| House speeches linked to Senate namesake | 344 speeches | Shared resolver returns existing Stephen Paul Martin identity; normal DB/KB rollout remains pending |
| Attendance metadata attributed as speech | 27 cached parser outputs | Zero after parser fix; live impact requires reconciliation |

The bill baseline contains **443 defect incidences across 418 records**. Four field defects belong to records subsequently removed, so the retained publication has **436 field corrections plus three suppression operations**, not 440 retained field changes. Index mirrors are updated with details. Bill count is **2,989 → 2,986**. Counts across parser replay, identity replay and published JSON should not be added as a single deployed-row total.

All 2,989 federal bill index/detail records were checked for shared-field agreement, valid lifecycle dates, events preceding introduction, passage following assent and assent/status disagreement. All **2,959 held billhome pages** agreed with published titles, introduction dates and originating chambers. Apparent later title years were source re-titlings/reprints, so they were preserved. Sponsor-party review covered 689 eligible records; coverage and naming conventions remain open below. State ACT/TAS metadata was inspected but not independently source-reverified.

Existing exporter cleanup rules were already implemented and tested but had not reached the committed data. The new `scripts/audit_bill_metadata.py` reuses those rules and permits `--apply` only for corrections supported by held primary cells/pages. It also preserves provenance and distinguishes corrections on retained records from intermediate corrections on removed duplicates. Examples:

- `au-federal-alrc-4177`: sponsor **null → `KATTER, Bob, Jnr, MP`**, from the explicit `(s)` sponsor print in [ALRC Progress of Commonwealth Bills](https://www.alrc.gov.au/wp-content/uploads/2022/12/Progress-of-Commonwealth-Bills-through-Parliament.xlsx), **Data!D28864**. The portfolio becomes null. No party was inferred.
- `au-federal-r6850`: portfolio **`(s) WILKIE, Andrew, MP` → null**, the same workbook, **Data!D47057**. This is a sponsor print rather than a department portfolio.
- `au-federal-alrc-2430`: `key_dates[13].house` **`Assent` → null**, the same workbook, **Data!I28839**. The date and stage remain intact.
- `au-federal-s1503`: **`lapsed` → `negatived`**, confirmed by the final dated “Second reading negatived” event in the [held billhome progress table](https://parlinfo.aph.gov.au/parlInfo/search/display/display.w3p;query=Id%3A%22legislation/billhome/s1503%22).

The existing reviewed suppression register establishes `au-federal-alrc-4391 → au-federal-r5824`, `au-federal-alrc-5160 → au-federal-s1060`, and `au-federal-alrc-4437 → au-federal-r5967`. The last legacy title omits “(No. 2)”; its chamber and introduction date identify the canonical record. Old addresses now use the exporter's existing redirect contract. The only field-set addition is **`bills/index.json.redirects`**. Existing field names and decoder types are retained. This shape exception is explicitly flagged; both shipped app decoders accept it.

MCP `bill_search` omitted `negatived` from its status enum while Ask's sponsorship tool already accepted it. Its enum, description and listing snapshot now agree, with an integration regression separating defeated and lapsed searches. Existing class-level exporter tests cover sponsor splitting, defeat status, assent chambers and suppression; new tests cover primary-evidence gating, idempotence and index/detail parity.

For speeches, `audit_speech_service.py` checked **392,274** linked non-Wragge House rows. Baseline: **370,712 passed, 603 outside held service, 20,959 missing service evidence**. A narrow indexed cohort of 601 rows established exactly **344 Cunningham records** under contaminated ID `10905`. They resolve to **`person_9c02d321caef54b2ba21a1f8`**, Stephen Paul Martin, PHID **8I4**, using the existing dated Cunningham service evidence. Original prints, dates, parties and speech text remain intact.

Primary sample speech **91**, **2 March 1998**, matches its exact opening in the [held APH Hansard XML archive](https://github.com/wragge/hansard-xml/blob/master/hofreps/1998/reps_1998-03-02.xml), **page 44**, `name.id=8I4`; the document also names Martin, Stephen, MP, Cunningham on page 108. All 344 rows retain their own dated print/seat evidence in the fixture and JSON report, with the shared [service-register provenance](https://raw.githubusercontent.com/openaustralia/openaustralia-parser/master/data/representatives.csv). The shared nightly linker, hygiene repair and KB mapper already use this resolver; the offline rebuilder now includes the additional prior ID. The published Stephen Martin aggregate already has the correct name, so no aggregate count was guessed or rewritten.

The changed IDs are an exact subset of baseline missing-evidence findings. Applying that measured delta gives **371,056 passed, 603 outside service and 20,615 missing evidence**. This is a computed delta, not a second full-table scan. Two blank-seat records, **65776 and 74813**, remain unresolved because the resolver requires explicit Cunningham evidence.

For hearings, the new `scripts/audit_committee_attendance.py` replays held HTML in fragment order with the preceding speaker carried forward, as ingestion does. Across **874 non-TOC fragments from 102 Senate-estimates hearings**, 127 contained attendance lists and 27 inherited a preceding speaker. Total turns change **231,594 → 231,567**, and misattributed attendance turns **27 → 0**. A new “In Attendance” heading now clears the inherited speaker until an actual byline appears; regression cases cover both attendance-only fragments and subsequent genuine speech.

For example, [estimates/28734/0012](https://parlinfo.aph.gov.au/parlInfo/search/display/display.w3p;db=COMMITTEES;id=committees%2Festimate%2F28734%2F0012;query=Id%3A%22committees%2Festimate%2F28734%2F0000%22), **24 February 2025**, was **7,219 characters attributed to Senator Wong → no speech turn**. Its heading and contents are a Finance attendance roster. Another 4,677-character roster inherited Ms Prendergast; 25 inherited CHAIR. Source fragment URLs and hashes for all 27 are in the JSON. The snapshot predates current hearing tracking, so no claim is made that 27 such records exist in the live service.

The new `scripts/audit_published_speeches.py` compared **13,194 bill links to 11,577 unique speeches**, **366 calendar files**, **65,238 speech excerpts across 256 evidence shards**, and primary-key lookups for all 11,577 linked speech bodies in the local database. Results: **zero conflicting bill speaker/date/state/party fields, calendar mismatches, evidence-date mirror mismatches, database-date mismatches or exact-body duplicate candidates**. The 1,617 repeated bill links are expected cognate-debate links to the same speech, not duplicate speeches. Delimiter screening found no combined-byline candidates in those federal bill links; it does not certify all raw state Hansard bylines. Evidence excerpts have no speaker/person/chamber fields, so their attribution cannot be independently checked from those files.

Existing `audit_passage_joins.py` checked **22,466 JSON files and 247,431 text fields**, finding **110 residual formatting candidates**, including **52 canonical evidence texts**. Existing display repairs already handle these. Raw text was left unchanged without primary confirmation. `audit_kb_speech_text.py` was inspected but not run: it requires a remote DB and live KB. Live Ask/MCP/KB parity remains unverified; local integration tests exercise the shared handlers.

Validation completed with bounded worker counts:

- **652 Python tests and 1,233 subtests passed** across the affected auditors, identity/KB mapping, hearings, exporter and calendar tests. A separate audit/state-Hansard check passed **12 tests**.
- **25 portal tests passed, one existing case skipped**; **six MCP bill search/detail/list tests passed**.
- The full `mobile/tests/published-data.test.ts` guard was exported from app commit `8403383e366ca06fd5ee6a4d9ae7647b4781af28`. **1.1.3 (57): 53 passed, three unread-family skips; 1.1.4 (73): 55 passed, two unread-family skips; current app line: 71 passed.** Each run loaded and named that build's own decoders. No file was refused, lost rows or produced tolerated partial reads. Pinned commits are recorded in the JSON.
- Post-fix bill audit has **zero remaining automated cleanup candidates**; cross-surface audit and `build_on_this_day.py --check` pass. Calendar files need no rebuild. `git diff --check` passes.

Reproduction, without fetching:

```sh
python3 scripts/audit_bill_metadata.py --output /tmp/bill-metadata.json
python3 scripts/audit_published_speeches.py --db ~/.cache/autoresearch/parli.db --output /tmp/published-speeches.json
python3 scripts/audit_committee_attendance.py --cache ~/.cache/autoresearch/committee_attendance --out /tmp/attendance.json
python3 scripts/audit_speech_service.py --db ~/.cache/autoresearch/parli.db --out /tmp/speech-service.json
python3 scripts/audit_passage_joins.py --output /tmp/passage-joins
```

Human review remains necessary for the two blank-seat Martin rows, **603 outside-service and 20,615 missing-evidence findings**, and party naming conventions: `s1309` Nationals/Country Liberal Party, `s1127` Nick Xenophon Team/Centre Alliance, four Rex Patrick Team conventions, and **274 records without covering dated party evidence**. Missing evidence is not itself proof of bad attribution. The 20 recovered retained sponsors keep null party affiliations. House/Joint hearing attribution and comprehensive raw state split-byline/source correctness remain outside the independently verified cache coverage.

After merge, the orchestrator should reconcile the current DB/KB with the identity fixture and attendance fragments and run the existing queued repair/rebuild process only for records actually present. A snapshot witness record, speech **423248**, also retains a stale `wragge_clark` identity despite current witness-clearing logic; inspect current production state before acting. No merge, deployment, production mutation or source unpausing was performed by this lane.
