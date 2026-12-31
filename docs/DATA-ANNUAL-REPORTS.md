# Commonwealth entity annual reports

Commonwealth entities publish their annual reports as typed tables on the
Transparency Portal (Department of Finance), as the PGPA Rule requires. OPAX loads
those tables and publishes them as static JSON. Ask and the MCP read them through
the `annual_reports` tool.

## Corrections to the 24 December 2026 snapshot

The register now has 1,428 reports, including eight for the Australian Skills
Quality Authority. The loader checks the regulator’s publisher ID so that the
word “Training” in its registered name does not exclude it as a test body.
The report directory links to original sources for 1,425 reports. The remaining
three have titles only. The snapshot date is unchanged.

The exporter linked 344 existing disclosure rows to 20 verified body-years
and added 78 rows from the regulator’s published tables. All existing row
identifiers are unchanged. The 30,191 rows include table totals and other
disclosures, so they cannot be counted as separate payments or people.

## Refresh on 18 December 2026

The new snapshot adds 12 reports for 2025–26 and retains every previously published
body and year. The register holds 1,418 reports. OPAX indexes the 1,412 with an official
report URL or a source for the published disclosures. Six older records have only titles.

## Source

* API: `https://previewapi.transparency.gov.au/delivery/items`. This is the Portal's
  production delivery API, despite the host name. It has no robots file and needs no
  key. Requests use the OPAXBot identity through `parli.ingest.http`, paced 1.5
  seconds apart, with a 1,500-request ceiling for each run. A 403 or challenge
  pauses the source (exit 4) and the last good export stays in place.
* Only items whose `workflow_step` is `published` are used.
* Typed tables cover **2022-23 to 2025-26**. For **2018-19 to 2021-22** the Portal
  published the same tables only as files on its Data sets page: one ZIP per year
  for 2018-19 to 2020-21 and one CSV per table for 2021-22. Those files are pinned
  in `parli/ingest/transparency_legacy.py`; key management personnel, senior
  executive and highly paid bands, and (2020-21 and 2021-22 only) organisations paid
  are loaded from them, cited to the asset URL, the CSV name and the line number.
  Headline figures (expenses, staff numbers, contract totals) for those years sit in
  wide files with mixed units and are not loaded.
* Licence: Non-corporate Commonwealth entity material is CC BY 4.0 (Department of
  Finance attribution). Corporate entities and companies keep copyright in their
  own material. Each table carries its licence and the original API item URL.

## Loader and export

* `parli/ingest/transparency_portal.py fetch|build|refresh`. Raw pages go to
  `~/.cache/autoresearch/transparency/raw/<stamp>/` (outside git; override with
  `OPAX_TRANSPARENCY_CACHE`). `build` writes `snapshot.json` and refuses to
  publish when the body count or the key management personnel row count falls
  more than 10% against the previous snapshot.
* `parli/ingest/transparency_legacy.py fetch|build|refresh`: downloads any pinned
  data file not yet in `~/.cache/autoresearch/transparency/legacy/` (8 files, once),
  then writes `legacy-snapshot.json`. Placeholder lines, notes and sub-headings
  inside a table are skipped, as is the list of entities that published no table.
  For reviewed historical names, `REVIEWED_LEGACY_REPORTS` pins the Portal
  body and report identifiers to the CSV label and year. The exporter checks
  the report title and unique parent relationship. If a check fails it keeps
  the original CSV identity separate. Other legacy rows retain the existing
  exact name, bracket or alias matching rules.
* `scripts/export_annual_reports.py` writes `portal/public/annual-reports/`:
  * `index.json`: bodies (type, portfolio by year, AusTender agency ID where the
    name matches exactly), reports by year, headline figures for each body and
    year, caveats and counts.
  * `remuneration-<year>.json`: key management personnel rows, table total lines
    (kind `kmp_total`, including "Grand Total" and footnoted "Total1"), lines that
    name no one (kind `kmp_other`: a bare number or a band label inside a key
    management personnel table), senior executive and highly paid bands. Neither
    `kmp_total` nor `kmp_other` rows are people.
  * `suppliers-<year>.json`: organisations paid for consultancy and
    non-consultancy contracts, with ABN where published.
  * `manifest.json`: counts and file hashes.
* Weekly refresh: the `transparency_portal`, `transparency_legacy` and `x_annual_reports` steps in
  `scripts/weekly_refresh.sh` (both STALE_OK). The `annual-reports` data group is
  checked by `scripts/vm/validate_data.py`.

## Figures shown as published

OPAX retains original monetary cells and applies documented parsing and source corrections. The 2026-12-05 remuneration audit and its JSON provenance are in [the audit report](reports/2026-12-05-data-audit-remuneration.md); guarded source-cell overrides are in `data/annual-report-value-corrections.json`. Published nil dashes in components project as zero. A total dash remains null if other monetary columns contain amounts; wholly nil rows may state zero. Blanks and unresolved cells remain null. Supplier placeholders remain null.
The projection records these checks:

* Names: a footnote reference that an entity attached to a person's name
  ("Christine Holgate1", "Jane Cutler 1", "Nell Greenwood*", "Adrian Collette AM¹",
  "Brian Hickey[1]", "Jenet Connell(d)") is removed from `name`, and the cell as
  published is kept in `name_as_published` (`footnote_free_name` in
  `parli/ingest/transparency_portal.py`, used by both loaders and the export).
  Symbols, superscripts and bracketed references are always removed; plain trailing
  digits only from a written name of two or more words, never from a numbered
  placeholder such as "Name Withheld 5".

* `reference_mark_removed`: the inherited 2020–21 reference-mark repair. The 2020-21 data file runs a footnote or
  reference mark into some numbers. The bounded patterns use numerical
  gates (`defuse` in `parli/ingest/transparency_legacy.py`); arithmetic alone is not independent
  source verification, and newly parseable nil rows do not expand their scope. A total printed as a
  short number, a space and an ungrouped number is the second number, where the cell read
  whole is over five times the row's components ("68 310806" is $310,806, Indigenous
  Business Australia, Table 06 of its report). A footnote digit on the end of a value is
  dropped where the total is over five times its components and dropping the last digit of
  the total and of one set of components makes them add up exactly, in one way only
  ("$33042" and "$4557653" are $3,304 and $455,765: five Department of Parliamentary
  Services rows, whose Table 36 column headings carry those footnote marks). The row lists
  the fields changed in `repaired`, and the cell as published stays in `as_published`.

* `components_do_not_sum_to_total`: the published components of a key management
  personnel row differ from its published total by more than half a per cent (smaller
  gaps are rounding, often to the nearest thousand).
* `scale_check`: a spend figure looks as if it was entered in dollars in a
  thousands-of-dollars field (average per contract over $5m for consultancy or
  $50m for non-consultancy, or 100 times the body's own figure in another year).
  Spending rankings exclude these amounts and name them in the notes.
  Contract count rankings retain the reported counts.
  A flagged table also has an explicit `unit` string so older clients
  display the printed components without multiplying them by 1,000.
* Contract tables report new, ongoing and total spending separately. The
  exporter matches the exact column labels, including the unit and GST basis.
  It retains `new_expenditure_thousands` and `ongoing_expenditure_thousands`
  alongside the published `expenditure_thousands`. Missing values stay null.
  The reader and `annual_reports` tool flag differences greater than one
  printed unit, since rounding each figure separately can leave a one-unit
  difference. The tool includes `expenditure_note` on each affected category.
  Spending rankings keep the published total unless `scale_check` applies.
  In the 24 December snapshot, 653 of 744 totals match the components,
  70 differ by one unit and 21 differ by more. Two of those 21 also have
  a unit warning. Check each table before quoting its figures.
* Contract spend is in $'000 GST inclusive, except the 2020-21 organisations-paid
  file, which states dollars; those rows carry `expenditure_dollars` instead. Income statement figures are in
  $'000. The 2024 non-corporate income table states no unit; it is taken as
  $'000 from the template and marked `unit_basis`.
* Spend above departmental expenses is not always an error, because
  administered spend sits outside the departmental income statement.

## Tool

`annual_reports` views: `remuneration` (people, by body, person, position,
minimum total, year), `bands`, `profile` (headline figures for one body),
`compare` (rank bodies on one metric in one year), `suppliers` (by organisation
or ABN), `kmp_counts` (bodies ranked by how many key management personnel rows
each published in one year; counts of published disclosure rows, not distinct
people) and `top_by_year` (one body's largest key management personnel total in
each year, oldest first, optionally by position, as one side-by-side comparison
that is never added across years; bodies whose names extend the named body, such
as "Department of Health and Aged Care", fill only the years it has no rows for,
and the notes say the Portal lists them separately). Every row cites the original
Portal item. State and territory agencies
are not covered, and an empty result does not establish that a payment or
person does not exist.

Tests cover the source labels (`tests/test_transparency_contracts.py`),
the web reader (`portal/test/annual-report-contracts.test.mjs`), Ask and
MCP parity (`portal/test/annual-reports-tool.test.mjs`), claim checks
(`portal/test/annual-reports-answer.test.mjs`) and name footnotes
(`tests/test_transparency_names.py`).

### Remuneration audit integration (5 December 2026)

The inherited IBA/DPS reference-mark repairs and `Toal` classification are preserved without duplicate overrides. The stricter number parser preserves `repaired` fields. Its new nil handling does not broaden arithmetic digit removal: the source-verified Sammy Wilson case has a missing salary digit, while its superannuation and total are correct. An arithmetic-only repair would corrupt those correct cells.

Band source corrections use the same guarded registry. Separate APS/ADF averages are never added or silently weighted; when no combined average is published, affected cells are null with an explanatory check. Two combined counts are exact sums of separately published population counts and are explicitly documented as derived. Source aggregates and exact singleton/named-total coincidences are flagged in the existing `checks` array; neither people nor rows are deduplicated. A numeric equality alone does not change a person's row kind.

Corrected fields share one readable explanation per reason/source in the existing `checks` array. Each explanation labels every affected field and preserves the source locations. Ordinary nil cells add no note; the original dash remains in `as_published`, and the web displays zero beside that Portal cell. Blank originals are retained as empty strings in `as_published` and explicitly labelled as blank. Both web rendering and the report API preserve corrected numbers; original Portal cells remain adjacent provenance. The report renderer must not substitute an old `as_published` cell for a source-corrected numeric value. Strict released app decoders accept the existing fields and nullable numeric values.

Source-cell guards hold only the affected correction when a reviewed Portal cell changes, emit a warning and retain the newly parsed source value. Other corrections and the weekly export continue. Rebuild cached legacy CSVs with `python3 -m parli.ingest.transparency_legacy build`; when the structured acquisition snapshot is unavailable locally, `export_annual_reports.py --from-export SOURCE --rebuild-legacy --out OUTPUT` combines freshly rebuilt legacy rows with retained structured inputs. Full export and replay share the same legacy projection and canonical metadata ordering.

Released apps 1.1.3 (57) and 1.1.4 (73) accept the data shape but omit individual fields whose value is null. The 415 withdrawn unsupported averages therefore disappear as figure lines in those releases; readable correction checks retain the reason and source. Web pages show Unknown with the original Portal cell. This presentation limit requires explicit acceptance during merge review; it does not justify republishing unsupported averages.

Yearly remuneration comparisons include every pay component, the original cells and the grouped correction explanations. On dense result pages, repeated citation prose and list metadata are compacted before pagination; values and source evidence remain intact, and the existing detail follow-up retains full metadata. The fixed main-baseline payload regression covers 256 body/year/view arguments in both Ask and MCP modes (512 calls), checking row counts, values, sources and the canonical result budget. Run it offline with `node scripts/audit_remuneration_payload.mjs --out payload-audit.json`.
