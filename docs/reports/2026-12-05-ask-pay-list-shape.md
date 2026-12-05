# Model-written record answers, 5 December 2026

Question: Who are the top paid First Nations execs

Both answers below use the same eight real rows in `portal/test/fixtures/ask-pay-list.json`. This is a compact reproduction of the live failure, not a capture of all 22 retrieved rows. The after answer is the accepted draft from a stubbed writing model; its wording is an example, not a new template.

## Before

Kirsty Moore (Executive Director Products & Markets *acting CEO for 1 month), Indigenous Business Australia, had reported total remuneration of $68,310,806 for 2020-21.

Matthew Cameron-Smith (Chief Executive Officer), Indigenous Land and Sea Corporation, had reported total remuneration of $1,048,448 for 2025-26.

Matthew Cameron-Smith (Chief Executive Officer (Voyagers)), Indigenous Land and Sea Corporation, had reported total remuneration of $939,425 for 2023-24.

Matthew Cameron-Smith (Chief Executive Officer (Voyages)), Indigenous Land and Sea Corporation, had reported total remuneration of $820,005 for 2024-25.

Julie-Ann Guivarra (Chief Executive Officer / Deputy CEO), National Indigenous Australians Agency, had reported total remuneration of $779,542 for 2025-26.

Julie-Ann Guivarra (Deputy CEO Policy and Programs), National Indigenous Australians Agency, had reported total remuneration of $534,655 for 2024-25.

Kirsty Moore (Chief Executive Officer), Indigenous Business Australia, had reported total remuneration of $381,941 for 2024-25.

Claire Woodley (Board), Indigenous Business Australia, had reported total remuneration of $63,103 for 2024-25.

## After: accepted stubbed model draft

OPAX does not record public servants’ First Nations identity; I searched remuneration reported by Indigenous Business Australia, Indigenous Land and Sea Corporation and the National Indigenous Australians Agency.

Among the latest reports found, Chief Executive Officer Matthew Cameron-Smith of Indigenous Land and Sea Corporation had the largest total, $1,048,448 in 2025-26; Julie-Ann Guivarra, Chief Executive Officer / Deputy CEO of National Indigenous Australians Agency, received $779,542 that year.

At Indigenous Business Australia, Chief Executive Officer Kirsty Moore’s latest available total was $381,941 for 2024-25.

Kirsty Moore’s 2020-21 figure is flagged for source review and is left out of this comparison.

## Published figure and data follow-up

The [IBA Annual Report 2020–21 PDF, Table 06, printed page 60 (PDF page 66)](https://www.iba.gov.au/wp-content/uploads/2021/10/IBA-AR-2020-21-FINAL-web.pdf#page=66) gives Kirsty Moore’s total remuneration as **$310,806**, comprising base salary $244,217, other benefits and allowances $6,743, annual leave $26,278, superannuation $25,000 and long-service leave $8,568. These sum to $310,806. The PDF table was downloaded and visually checked.

The [Transparency Portal 2020–21 data export](https://previewapi.transparency.gov.au/delivery/assets/80a82ed1-3e33-027b-b7e0-6493f97f18f8/16868ee8-474c-4da2-b735-1c57e38cd3b7/Transparency%20Portal%20Export%20-%20All%20datasets%2C%20All%20entities%2C%202020-21.zip), in `Information about remuneration for key management personnel -  2020-21.csv`, row 1111, contains base salary `244217-` and total `68 310806`. It omits the PDF’s separate annual-leave column. The local row is `tp-2020-21-96177e4ed16aa634bedd1a89e7d3d1a2`, table `lg-7ae2e586fe9e4862`, in `portal/public/annual-reports/remuneration-2020-21.json`. Its `as_published` cells preserve those malformed CSV values; its numeric total is 68,310,806 and its base salary is null. No arithmetic check was produced because components are incomplete.

This is a discrepancy in the published CSV, carried into the numeric projection, rather than evidence that Moore received $68.3m. A **separate data PR** should reconcile that row against the PDF with explicit provenance, retain the original CSV cells and account for the annual-leave column. A blanket whitespace/parser change would not resolve the malformed source cells safely. This web PR leaves the data and exporter unchanged.


## Normal writing path

The writer attempts the model for record evidence, including remuneration, speech counts, divisions, bills, receipts and complete money selections. The loop keeps its checked model points instead of discarding them when record facts exist. Record facts remain available with their original provenance; already written model claims are not promoted into authoritative record facts when the writing turn is prepared.

Remuneration evidence carries arithmetic warnings and relative-outlier flags into the loop and writer. A generic pay question selects the latest plausible row per person, or the requested financial year, with suspect rows retained and marked for source review. Executive questions select executive evidence. Requested series and comparisons retain their years. These are evidence choices; the model decides the prose, scope explanation and how many results to discuss. There is no new deterministic ten-person list.

One shared positive scope instruction tells the model to open with the unrecorded public-servant attribute and the bodies searched instead, then use recorded roles and pay as the evidence about people. The prompt includes those attributes and body names explicitly. The model's own prose order is preserved, including its opening scope sentence.

`verifyResearchPoints`, the grounding claim audit, money ownership/period repair and quotation checks retain their existing logic. Model acceptance additionally rejects unsupported numeric record claims, using the existing audit and cited structured atoms; partial writer previews use the same acceptance gate. An invalid draft uses recovery instead of publishing an invented figure. The published check/outlier logic also filters follow-up evidence before prompting and grounding chips. The client continues to carry remuneration metadata.

## Listing shortcuts removed, converted or retained

| Shortcut | Treatment and reason |
| --- | --- |
| Writer's `recordAnswerLines` early return | Removed. Pay, identity/role, agency-head, speech-ranking, division and bill record prose no longer skip a configured writing model. |
| Writer's `receiptWritingLines` early return | Removed. Selected receipt fields, counts and periods go through the writing turn. |
| Writer's `completeMoneySelection` early return | Removed, and the unused predicate deleted. Money comparisons, agency/supplier results, interests and campaign spending are evidence for the model. |
| Loop's `recordLines = focus` suppression | Removed. Focus still chooses fact IDs; checked model points stand beside that evidence. Bill-title and numeric acceptance checks apply when focus exists too. |
| Fixed headline promotion in `verifyWrittenAnswer` | Removed. The model's supported sentences keep their order. Deterministic fallback still chooses a leading figure when recovery is needed. |
| Grounding's generic finding promotion for model-written records/planner prose | Model-written prose keeps its order. Claim, attribution, quotation and financial corrections still run. Deterministic recovery retains lead shaping. |
| Public federal-money POST shortcut with `RESEARCH_LOOP=route` | Converted to the normal route. Active research-mode answers reach the writer instead of returning the calculated table immediately. The operator gold route follows the same rule. |
| `runAgentic` calculated pay/money early returns | Converted to staged calculated evidence passed through `writeRun`. Current and historical salary rates and money totals stay exact; the configured model writes the response. |
| `recordAnswerLines`, `factsProse`, `receiptWritingLines`, `moneyWritingLines` and other `proseFallback` renderers | Retained only for recovery or internal fact-ID selection. Their speech/division/pay/bill/money lines do not replace a successful model draft. The earlier ten-person pay-list template and its special scope-lead guard were removed from this PR. |
| Loop's fact composition, calculated-payload unwrapping and `finish` selections | Retained as intermediate evidence. The shared writer writes it before normal publication. Bare calculator/research callers with no configured writer retain their existing data/fallback behavior. |
| Exact vote tallies and required money/recipient coverage | Retained as correctness checks on model prose. A draft losing a required tally, comparison arm or requested figure uses recovery. These checks do not skip the writing turn. |
| Hearing transcript listings and hearing-point suppression | Retained as a scoped exception: exact excerpts, witness attribution, page references and publication restrictions are risky to alter in this lane. The existing transcript-listing bypass remains. |
| Canonical identity route and terminal exact-record lookup/corrections | Retained as a scoped exception: these establish exact identities/IDs, clarify scope or correct a premise. Altering their routing contract is outside this writing change. They remain deterministic before the research writer. |
| Legacy `RESEARCH_LOOP` off/shadow calculator publication | Retained. The active research route uses model writing; changing the separate legacy engine and shadow-control baseline would be a broader routing rollout. |
| Empty-answer, stopped-run and provider/budget recovery summaries | Retained. They supply cited records when no usable model answer can be written, and remain fallback paths. |

The answer-writing cache version advances to `written-answer-33-model-records` so old cached shapes are retired. The annual-report data/exporter and the outlier threshold remain unchanged: published arithmetic failures, or totals at least $1m and more than five times the person's other available years or the body's executive peers (at least two distinct peers).

## Validation

- 1,155 tests passed across the affected remuneration, money, record, writer, grounding, streaming, route, cache, identity and follow-up suites, with real Worker JSON/SSE tests.
- The final 12-test pay regression rerun passed, including accepted model wording, grouping/year selection, outlier warnings, unsupported figures, writer failure, speech/division/receipt/interests writing, complete money comparisons and follow-ups.
- `npm run typecheck` passed.
- No merge or deployment is performed. PR #565 is updated in place.
