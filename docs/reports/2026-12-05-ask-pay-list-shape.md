# Pay-list answer shape, 5 December 2026

Question: Who are the top paid First Nations execs

These before/after answers are rendered from the same eight real rows in `portal/test/fixtures/ask-pay-list.json`. This is a compact reproduction, not a capture of the live answer’s complete 22-row retrieval. The fixture includes Matthew Cameron-Smith in three years, Julie-Ann Guivarra in two, Kirsty Moore’s malformed 2020-21 row and latest available row, and Claire Woodley’s board row. Additional synthetic people in the cap regression verify ten shown and five more in the sources.

## Before

Kirsty Moore (Executive Director Products & Markets *acting CEO for 1 month), Indigenous Business Australia, had reported total remuneration of $68,310,806 for 2020-21.

Matthew Cameron-Smith (Chief Executive Officer), Indigenous Land and Sea Corporation, had reported total remuneration of $1,048,448 for 2025-26.

Matthew Cameron-Smith (Chief Executive Officer (Voyagers)), Indigenous Land and Sea Corporation, had reported total remuneration of $939,425 for 2023-24.

Matthew Cameron-Smith (Chief Executive Officer (Voyages)), Indigenous Land and Sea Corporation, had reported total remuneration of $820,005 for 2024-25.

Julie-Ann Guivarra (Chief Executive Officer / Deputy CEO), National Indigenous Australians Agency, had reported total remuneration of $779,542 for 2025-26.

Julie-Ann Guivarra (Deputy CEO Policy and Programs), National Indigenous Australians Agency, had reported total remuneration of $534,655 for 2024-25.

Kirsty Moore (Chief Executive Officer), Indigenous Business Australia, had reported total remuneration of $381,941 for 2024-25.

Claire Woodley (Board), Indigenous Business Australia, had reported total remuneration of $63,103 for 2024-25.

## After

OPAX does not record public servants’ First Nations identity; this list ranks executives of Indigenous Business Australia, Indigenous Land and Sea Corporation and National Indigenous Australians Agency by each person’s latest reported total remuneration, with the year shown.

1. Matthew Cameron-Smith: $1,048,448 (Chief Executive Officer; Indigenous Land and Sea Corporation; 2025-26).

2. Julie-Ann Guivarra: $779,542 (Chief Executive Officer / Deputy CEO; National Indigenous Australians Agency; 2025-26).

3. Kirsty Moore: $381,941 (Chief Executive Officer; Indigenous Business Australia; 2024-25).

Left out of the ranking: Kirsty Moore’s 2020-21 figure, which looks wrong in the published source.

## Published figure and data follow-up

The [IBA Annual Report 2020–21 PDF, Table 06, printed page 60 (PDF page 66)](https://www.iba.gov.au/wp-content/uploads/2021/10/IBA-AR-2020-21-FINAL-web.pdf#page=66) gives Kirsty Moore’s total remuneration as **$310,806**, comprising base salary $244,217, other benefits and allowances $6,743, annual leave $26,278, superannuation $25,000 and long-service leave $8,568. These sum to $310,806. The PDF table was downloaded and visually checked.

The [Transparency Portal 2020–21 data export](https://previewapi.transparency.gov.au/delivery/assets/80a82ed1-3e33-027b-b7e0-6493f97f18f8/16868ee8-474c-4da2-b735-1c57e38cd3b7/Transparency%20Portal%20Export%20-%20All%20datasets%2C%20All%20entities%2C%202020-21.zip), in `Information about remuneration for key management personnel -  2020-21.csv`, row 1111, contains base salary `244217-` and total `68 310806`. It omits the PDF’s separate annual-leave column. The local row is `tp-2020-21-96177e4ed16aa634bedd1a89e7d3d1a2`, table `lg-7ae2e586fe9e4862`, in `portal/public/annual-reports/remuneration-2020-21.json`. Its `as_published` cells preserve those malformed CSV values; its numeric total is 68,310,806 and its base salary is null. No arithmetic check was produced because components are incomplete.

This is a discrepancy in the published CSV, carried into the numeric projection, rather than evidence that Moore received $68.3m. A **separate data PR** should reconcile that row against the PDF with explicit provenance, retain the original CSV cells and account for the annual-leave column. A blanket whitespace/parser change would not resolve the malformed source cells safely. This web PR leaves the data and exporter unchanged.

## Implementation scope

Generic pay lists use one latest eligible row per person (or the requested financial year), rank that row’s total, show role/body/year, cap at ten, count remaining eligible people, and omit governance roles for executive questions. The scope sentence states the unrecorded First Nations identity or gender field and names the retrieved bodies. The final lead formatter preserves that sentence.

Rows fail the ranking if published checks say components do not add up, or if a total is at least $1m and exceeds five times every other available year for that person, or every available executive peer at that body (at least two distinct people). This is a conservative display heuristic over the retrieved rows, not a correction to the data. Suspect sources remain available with a short note and an exclusion flag. The client carries remuneration metadata to /api/followups; that route filters suspect evidence before prompting, caching and grounding suggestions. Legacy passages carrying the arithmetic warning are also filtered. The answer-writing cache version advances so old answer shapes are retired.

Identity answers, the agency-head ranking branch, non-pay record lines and model prompt text are unchanged. Source retrieval breadth, the published CSV and parser are outside this PR. No merge or deployment is performed.

## Validation

- 358 tests passed across 16 touched-area portal test files, including the new fixture, annual reports, writing, grounding, streaming, identity and follow-up coverage.
- 61 additional answer/cache tests passed, including the updated answer-writing cache version assertion.
- `npm run types` followed by `npm run typecheck` passed.
