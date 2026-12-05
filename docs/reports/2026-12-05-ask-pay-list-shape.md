# PR #565 review fixes: model-written answers from bound facts

Branch: `web/ask-pay-list-shape`. PR: https://github.com/jaketracey/opax/pull/565. Rebased onto `origin/main` (`e89800b44`), including #563, #568, #566 and #570. No merge or deployment.

## Verification

The **whole portal suite is green: 6,304 tests, 6,303 passed, zero failed, one skipped** (`node --test --test-concurrency=4 test/*.test.mjs`, the `npm test` script), in 416.2 seconds. `npm run typecheck` and `stamp_assets --check` pass. Local search/catalog/table assets were regenerated with `npm run build:search` before the run. The two #566 repaired-cell tests also pass.

The adversarial and route probes reproduce **46 failures out of 64** against reviewed commit `f8fab070d`; the same 64 pass after the fixes. Existing rejection controls remain rejected. These cover wrong owner/body/role/party/year/metric, donation direction, vote outcome and tally sides, numeric and number-word invention, inflated and uncited amounts, flagged superlatives, identity/category invention, preview invalidation, duplicate recovery, named histories, executive chairs and body/office scope names. The #558 regression keeps an exact recorded salary sentence assertion.

The reconstructed 14-question harness changes from **6 passing / 8 failing** to **14 passing**. All five named regression questions fail before and pass after. The Mac probe scripts and full original 14-question list were unavailable; these are rebuilt offline tests with stubbed drafts and the same local data on both revisions, not a live-model evaluation. Full rendered answers and numeric probe outcomes are saved in [the fixture results](2026-12-05-pr565-review-fixtures.json).

Reproduce the old failures without checking out the old branch:

```sh
cd portal
OPAX_REVIEW_BASE=f8fab070d node --test test/ask-record-integrity*.test.mjs test/ask-review-harness.test.mjs
node --test test/ask-record-integrity*.test.mjs test/ask-review-harness.test.mjs
npm run typecheck
npm test
```

## What changed

Every configured normal record writer attempts the model. Computed headlines, including Defence Minister salary, are supplied as facts alongside the original calculation. A draft that drops the computed headline falls back to that calculation and retains its cited figures and table.

The numeric gate binds each numeric or number-word amount/count to the selected fact's entity, body/role, metric, recipient, direction and period. Remuneration and receipts use typed tool fields; generic count and vote facts are projected once from the trusted tool fact. Snippet name/value co-occurrence is no longer a bypass. A flagged amount can appear only in a qualified source-review explanation, outside the headline and superlatives. Identity and institution-category claims require an explicit cited fact. The existing point verifier, quotation checks, monetary claim repair and grounding audit remain in place.

Question thresholds, coarse approximations accompanied by the exact recorded amount, exact differences between cited comparable figures and counts of cited bodies are accepted. Unsupported rounding, sums and other invented/derived amounts remain rejected. A rejected final draft clears its released preview before recovery.

A rewrite uses original record and passage evidence, with the checked model points as draft context. The final response chooses the checked rewrite, a complete checked draft on writer failure, or factual recovery. It no longer appends the draft to recovery. Original speech citations remain available to the writer.

Named people retain every held reporting year for the model to answer the requested history. Anonymous selection distinguishes name, body and role, preserving multiple roles in the same year and all explicitly requested financial years. Executive chairs of APRA, ASIC and ACMA, and combined board/CEO titles, remain eligible. Pure board and committee fees remain outside executive selections. Cross-year outlier comparisons use the same person and body.

Body and office names are removed before deciding whether the question requests an unrecorded identity/gender group. One positive scope instruction asks for the bodies searched and OPAX's missing attribute. Answer-first instructions and headline promotion are restored throughout the answer tool, loop, final turn, writer and grounding. The merged #563 rule about OPAX-record gaps remains intact. Flagged follow-up evidence remains excluded. Cache version: `written-answer-34-bound-records`.

## Five regression answers

The before answers below were rendered by `f8fab070d` using the same fixtures and stubbed drafts as the after answers. They are not transcriptions of the real-model review session. The salary/APRA after answers deliberately exercise failed or figureless writing and retain the exact calculator fallback. The First Nations after answer is accepted model prose.

### How much is the Defence Minister paid?

**Before**

Minister outside Cabinet recorded 57.5% of the base salary.

**After**

**A minister outside Cabinet is paid $376,850 a year**: the base salary of $239,270 plus a loading of 57.5%.

**Salaries as at 4 December 2026.** Each is the parliamentary base salary of $239,270 plus the loading of the post held, as a percentage of that base. Federal parliament only.

| Post | Loading | Salary a year |
| --- | ---: | ---: |
| Senator or member with no other post | none | $239,270 |
| Prime Minister | 160% | $622,102 |
| Deputy Prime Minister | 105% | $490,503 |
| Treasurer | 87.5% | $448,631 |
| Leader of the Opposition | 85% | $442,650 |
| Cabinet Minister | 72.5% | $412,741 |
| Speaker of the House of Representatives | 75% | $418,730 |
| President of the Senate | 75% | $418,730 |
| Minister outside Cabinet | 57.5% | $376,850 |
| Deputy Leader of the Opposition | 57.5% | $376,860 |
| Assistant Minister (Parliamentary Secretary) | 25% | $299,088 |
| Shadow Cabinet Minister | 25% | $299,090 |
| Shadow Minister outside Shadow Cabinet | 20% | $287,130 |

The base salary over time: $207,100 from 1 July 2018; $211,250 from 1 July 2019; $217,060 from 1 July 2022; $225,750 from 1 September 2023; $233,660 from 1 July 2024; $239,270 from 1 July 2025.

Coverage: These are salary entitlements set by the Remuneration Tribunal, **not payslips**. They leave out the electorate allowance ($39,700 to $57,100 a year), expenses, superannuation and any outside income. Committee chairs and deputy chairs are paid a further 3% to 16% that is not counted, because the Parliamentary Handbook gives no dates for who chaired what.

### Highest paid executives at APRA

**Before**

Chair, Australian Prudential Regulation Authority received the most disclosed funding, with $1,004,300.

**After**

**The Chair of the Australian Prudential Regulation Authority is paid $1,004,300 a year in total remuneration**, as at 22 October 2026.

**Rates as at 22 October 2026, set by the Remuneration Tribunal.** Each is total remuneration: the total cost of salary, benefits and the employer superannuation contribution, per year.

| Office | Level | Total remuneration a year |
| --- | --- | ---: |
| Chair, Australian Prudential Regulation Authority | | $1,004,300 |
| Deputy Chair, Australian Prudential Regulation Authority | | $803,440 |
| Member, Australian Prudential Regulation Authority | | $753,240 |

Coverage: Commonwealth departmental secretaries, full-time statutory offices and specified statutory offices, from the Tribunal’s current determinations on the Federal Register of Legislation (F2026L00746, F2026L00741, F2026L00745, F2026L00743). Actual pay, including any performance pay, is reported in each body’s annual report. Not covered: Which office sits in which Principal Executive Office band (set by ministerial declaration, not in the determination). Judges and judicial offices, the Governor-General, and bodies that set their own executive pay outside the Tribunal (such as the Reserve Bank). Who holds each office, except where the determination itself names the holder.

### Who gave the most donations to Labor?

**Before**

Pratt Holdings received the most donations, $2,900,000 in 2024-25.

**After**

Labor disclosed $2,900,000 in donations from Pratt Holdings (financial years 2024-25).

### What was Paul Graham paid in each of the last three years?

**Before**

Paul Graham (Chief Executive Officer), Australian Postal Corporation, had reported total remuneration of $3,127,416 for 2025-26.

**After**

Paul Graham received $3,127,416 at Australian Postal Corporation in 2025-26.

Paul Graham received $3,302,619 at Australian Postal Corporation in 2024-25.

Paul Graham received $2,687,562 at Australian Postal Corporation in 2023-24.

### Who are the top paid First Nations execs

**Before**

Matthew Cameron-Smith (Chief Executive Officer), Indigenous Land and Sea Corporation, had reported total remuneration of $1,048,448 for 2025-26.

Julie-Ann Guivarra (Chief Executive Officer / Deputy CEO), National Indigenous Australians Agency, had reported total remuneration of $779,542 for 2025-26.

Kirsty Moore (Chief Executive Officer), Indigenous Business Australia, had reported total remuneration of $381,941 for 2024-25.

**After**

Matthew Cameron-Smith, Chief Executive Officer of Indigenous Land and Sea Corporation, led the latest reports with just over $1 million ($1,048,448) in 2025-26.

OPAX does not record public servants’ First Nations identity; these records concern Indigenous Business Australia, Indigenous Land and Sea Corporation and National Indigenous Australians Agency.

Julie-Ann Guivarra received $779,542 at National Indigenous Australians Agency in 2025-26; Kirsty Moore received $381,941 at Indigenous Business Australia in 2024-25.

Kirsty Moore’s 2020-21 total is flagged for source review and excluded from this comparison.

## The $68.3m row

The [IBA Annual Report 2020–21 PDF, Table 06, printed page 60 (PDF page 66)](https://www.iba.gov.au/wp-content/uploads/2021/10/IBA-AR-2020-21-FINAL-web.pdf#page=66) gives Kirsty Moore’s total remuneration as **$310,806**, comprising base salary $244,217, other benefits and allowances $6,743, annual leave $26,278, superannuation $25,000 and long-service leave $8,568. These sum to $310,806. The PDF table was downloaded and visually checked.

The [Transparency Portal 2020–21 data export](https://previewapi.transparency.gov.au/delivery/assets/80a82ed1-3e33-027b-b7e0-6493f97f18f8/16868ee8-474c-4da2-b735-1c57e38cd3b7/Transparency%20Portal%20Export%20-%20All%20datasets%2C%20All%20entities%2C%202020-21.zip), in `Information about remuneration for key management personnel -  2020-21.csv`, row 1111, contains base salary `244217-` and total `68 310806`. It omits the PDF’s separate annual-leave column. At the reviewed head, the local row was `tp-2020-21-96177e4ed16aa634bedd1a89e7d3d1a2`, table `lg-7ae2e586fe9e4862`, in `portal/public/annual-reports/remuneration-2020-21.json`. Its `as_published` cells preserved those malformed CSV values; its numeric total was 68,310,806 and its base salary was null. No arithmetic check was produced because components are incomplete.

This is a discrepancy in the published CSV, carried into the numeric projection, rather than evidence that Moore received $68.3m. The separate data fix has now merged as [PR #566](https://github.com/jaketracey/opax/pull/566): the local total is $310,806, `repaired` names `total`, and the original CSV cells remain in `as_published`. The malformed base-salary cell remains null; the PDF’s separate annual-leave column is still outside that CSV. This web PR adds no data/parser change; it inherits #566 through the rebase. The fixture intentionally retains the pre-fix row as adversarial evidence.

## Listing shortcuts removed or retained

| Shortcut | Final treatment and reason |
| --- | --- |
| Writer's exact-record, receipt and complete-money early returns | Removed. Pay, speech rankings, divisions, bills, receipts, interests and money selections go through writing. |
| Loop's `recordLines = focus` suppression | Removed. Focus chooses evidence; model points retain their checked prose. |
| Unconditional `appendWrittenPoints` after rewriting | Removed from publication. A successful rewrite is the complete answer; recovery chooses one checked answer. The helper remains for existing isolated callers/tests. |
| `recordAnswerLines`, `factsProse`, receipt/money renderers and `proseFallback` | Retained for fact selection and failed/unavailable-writer recovery. They do not replace an accepted model draft. |
| Calculated pay/money early publication in `runAgentic` and research-mode POST | Converted to facts passed to the writer. The exact calculation remains the recovery answer. The direct research calculator still returns evidence to its enclosing writer. |
| Headline promotion in writer verification and grounding | Restored for record rewrites and planner answers. Direct loop-point streaming retains its existing ordering contract. |
| Vote tallies, computed figures and required comparison/recipient coverage | Kept as correctness constraints on the model's draft. |
| Hearing/transcript listings and hearing-point suppression | Kept as a scoped exception: changing exact excerpts, attribution, pages and publication restrictions is risky in this lane. |
| Canonical identity route and terminal exact-record lookups/corrections | Kept as a scoped exception for identity/ID resolution and premise correction; broader routing changes remain outside this PR. |
| Legacy `RESEARCH_LOOP=off`/shadow calculator publication | Kept as the operator-controlled legacy behavior. Research-mode JSON/SSE has explicit tests for a writing turn over both salary and family/industry receipt calculations. |
| Empty-answer, timeout, provider and budget recovery | Kept. These supply cited facts or the exact calculation when writing cannot complete. |

No annual-report numeric data, exporter, MCP surface or deployment configuration was changed. The procedural-title release asset was regenerated to match the current shared classifier and published files; the rebased index stamp was regenerated with `stamp_assets`.

## Merge readiness after #574, #577 and #579

Merged `origin/main` at `ece9e9d09bb32dc9351010db5f6bf4ea1e18528f` into this branch, preserving the existing PR head as a parent. No rebase or force-push.

- `portal/public/index.html`: took main’s version, then regenerated stamps from the combined assets. The merged app retains tap-to-run and follow-up remuneration flags.
- `portal/src/index.ts`: retained main’s arrival-based 112-second request deadline and its routing/budget changes; research-mode calculated money answers still reach the model writer.
- `portal/src/research-loop.ts`: retained main’s depth rule and rounds-used/remaining budget state, combined with globally numbered, flagged remuneration facts. Writer, fact-binding and single-answer recovery remain intact.
- Regenerated the statute-title source metadata and party bill index from main’s corrected bill records; the latter carries the corrected negatived status instead of the stale lapsed status.

`bump_cache_epoch.py` sets **CACHE_EPOCH `2026-12-05-model-writes`** in production and staging, with matching monotonic INDEXNOW_EPOCH_VERSION `1796451002445`. This retires the answers cached under #579’s epoch when deployed.

Validation: **6,326 tests, 6,325 passed, zero failed, one skipped**, running every `portal/test/*.test.mjs` with concurrency 8 in 289.0 seconds. TypeScript and asset-stamp checks pass. The 64 probes, 14-question reconstructed harness and all 10 #574 deep-research tests pass independently.
