# Divisions nightly-validator fix, 7 December 2026

Baseline: current main `06b471f2c`. New branch `data/divisions-validator-fix`. No published data, proof manifest, legacy registry or review-hold file changed.

## Cause and chosen fix

The exporter applied the reviewed recount evidence in `scripts/evidence/division-tallies.json`. The nightly's `division_record_rules` accepted only the independent one-off entries in `scripts/corrections/divisions.json`. Current main carries **5,323 correction entries** across **11,270 division records**: **39** match the one-off registry, and **5,284** are tally repairs backed by the recount manifest. The latter were all rejected. The nightly correctly reverted the divisions group; this change does not imply that bad data was published.

**Option (a)** keeps one source of truth. A shared `division_tallies.reviewed_correction` authenticates the exact carried entry against the existing recount proof and its complete published snapshot. The nightly calls it as the alternative to the unchanged one-off registry. The exporter's `reviewed_change` uses the same authenticator. There is no copied list of 5,284 registrations and no allowlist based only on the finding name.

Authentication requires the exact federal key, chamber, date, source URL, person/name/vote roll hash and recount, with the existing Speaker/chair, empty-side and tie safety gates. Both integer headlines must equal the reviewed after counts. The corrected field must have changed, and every metadata field must equal the canonical correction derived from the proof. An extra, unproved entry cannot borrow authorization from a valid correction elsewhere in the same array.

## Validator output — counts only

| Check | Before | After |
| --- | ---: | ---: |
| Division records examined exhaustively | 11,270 | 11,270 |
| Carried correction entries | 5,323 | 5,323 |
| Record-rule errors | 5,284 | 0 |
| Nightly divisions stage exit | 1 | 0 |
| Nightly divisions stage failed groups | 1 | 0 |
| Nightly divisions stage error lines | 10 | 0 |
| Complete validator groups passed | 30 | 31 |
| Complete validator groups failed | 1 | 0 |

The nightly command is `.venv/bin/python scripts/vm/validate_data.py divisions`. Its checker caps reported errors, so the stage emits ten errors before stopping; the separate exhaustive call to `division_record_rules` counted all 5,284. The full command `.venv/bin/python scripts/vm/validate_data.py` passes all 31 groups with the project's Python environment.

Tamper control: append an entry with the **real tally finding and field but an unproved prior value**, beside the valid correction, using an in-memory override of the real shard loader. Call the actual validator `main()` with `divisions`. Result: **1 error, 1 failed group, exit 1**. Published files remain untouched. Unit regressions also remove the proof entirely and tamper with its provenance, context, identities, votes and current counts; all are refused.

## CI and regression coverage

`.github/workflows/gates.yml` now runs `uv run --frozen python3 scripts/vm/validate_data.py` in `scripts-python`, after installing locked dependencies. It checks every default publication group over committed data on ordinary PR gates. This would have rejected the #572-style snapshot before merge even if all fixture tests passed.

The regressions are in `scripts/vm/test_validate_data.py`, already included in that CI job. They cover acceptance without legacy registration, missing proof, forged metadata beside a valid entry, changed record context or named roll, incorrect published counts, no-op entries and refresh-retention bypass attempts. Existing legacy-registry tests remain unchanged.

## Validation

- Python validator/division/vote/export tests: **344 passed, 1,667 subtests passed, no skips**. An initial run during the release build skipped the clean-public-tree check; the full set was rerun after restoring unrelated generated assets and passed without skips.
- Node division/member tests: **102 passed**.
- `tsc --noEmit`: passed.
- Release build and asset stamp check: passed.
- Complete 31-group publication validator: passed, including the exact CI command `uv run --frozen python3 scripts/vm/validate_data.py`.
- Full portal suite: **6,492 passed, 1 skipped, zero failures**, with `--test-concurrency=2`. The skip is the existing opt-in real-rasteriser CPU check.

No external source fetching, data override, deployment, live nightly rerun or merge was performed. Remaining action is orchestrator review and merge before the scheduled nightly.
