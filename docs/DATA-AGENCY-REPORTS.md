# Agency annual reports (publisher PDFs)

Figures read from Commonwealth, state and territory agency annual reports that OPAX holds as
the publisher's own PDF. The MCP reads them through the `agency_reports` tool; the public
JSON is at `/agency-reports/`.

Ask's research loop is offered the tool too. Ask's schema adds two things the public MCP
schema does not list yet: `rank` (order a metric's figures across agencies, a printed band by
its lower bound) and `view=audits` (Queensland Audit Office reports to parliament from
`/audit/`, with a report's recommendations by `report_id`).

Every tool Ask offers adds its specification to each turn's input reserve. Live turns settle
to their actual cost, so this does not limit production. One test
(`ask-minimum-checks.test.mjs`, "a stop at the spend cap") sets prices at which the first
turn's reserve only just fits the per-question cap, so a much larger tool list would need
those prices lowered again.

This complements two other datasets:

* `annual_reports` holds the Commonwealth's structured annual report tables from the
  Transparency Portal (key management personnel, executive bands, suppliers, headline
  figures). A Commonwealth PDF here is linked to its Portal body (`portal_body_id`) and
  carries operational figures only; the checker refuses pay, staffing and finance figures
  for a linked body, so nothing is held twice.
* `integrity_reports` holds integrity commission reports, findings and recommendations. An
  integrity commission's annual report that the integrity dataset already holds (same
  SHA-256) is registered here with `integrity_record` pointing to that record; only its
  operational counts are read here.

## Intake

Documents arrive as files, not fetches. The maintainer downloads each publisher PDF and
supplies a manifest (`opax-annual-reports-<date>/manifest.json`) with its source URL,
catalogue URL, SHA-256, size, edition and any rights notes.

    python -m parli.ingest.agency_reports stage --manifest <manifest.json>

`stage` checks every file's SHA-256 and size against the manifest before anything is kept,
copies the PDF to `~/.cache/autoresearch/agency-reports/files/<sha256>.pdf`, extracts page
text to `.../text/<sha256>.json` and writes `data/agency-reports/intake-<date>.json`. It
makes no network requests.

Editions are kept distinct, as the manifest labels them:

| edition | meaning |
| --- | --- |
| `current` | the latest year's report |
| `current_corrected` | the latest year's report, a corrected copy |
| `prior_edition` | the latest verified edition when the current year's report was not available at intake (`edition_note` says so) |
| `archived` | an earlier report when the collection also holds a newer edition |
| `statutory_companion` | a separate statutory document for the same year, such as audited financial statements (`companion_of` names the report) |
| `statutory_return` | a statutory return, such as an assumed identities return |

## Reading figures

Each document's figures are in `data/agency-reports/facts/<report_id>.json`, written to the
brief in `data/agency-reports/EXTRACTION.md`. Every figure carries its metric, the label and
column as printed, the value exactly as printed, its unit, its period, the physical PDF page
and a verbatim quote of at most 320 characters that holds the value.

    python -m parli.ingest.agency_reports verify [--id <report_id>]

`verify` checks, for every figure: the metric and unit are known; the quote appears on the
cited page (whitespace normalised); the printed value is a whole figure inside the quote;
`value` is that number with no scaling; the label, column, band, name, position and
consultant appear on the page; and a Transparency Portal body carries no pay, staffing or
finance figure. A figure that cannot be quoted cleanly is dropped and its metric listed in
`not_found`. Scanned documents without a text layer are read only through the OCR path
below.

Use `funding_received` for a recipient’s reported funding income or receipts and
`grant_expenditure` for recognised expenses. State whether the measure is cash or
an accounting entry in `note`. If a counterparty is named, the same quote must
include that name and amount. Do not add the same funding across accounting bases
or count a grant again when its recipient reports it. Keep published approvals
in `funding_approved`, which requires a named recipient and a note. Use
`funding_approved_total` for the separately stated total. The public
`/agency-reports/funding.json` groups these disclosures with the income,
grant expense and distribution rows across publishers. Totals, recipient
rows, funder and recipient accounts may cover the same money. An approval
alone does not establish that any money changed hands.

The `funding_distributed_total` and `funding_distributed` metrics record published
payments. A recipient-level record needs the published recipient and amount together
in its quote. Keep the publisher's payment basis and reporting period, and use the
financial statement and operational disclosures as distinct sources where they measure
different things.

Rules for readers: no adding, subtracting, converting or rounding; no totals of a gender
split; no allegations, subjects of investigations or findings about any person; labels and
figures are the report's own.

## Scanned documents (on-device OCR)

A PDF with no text layer is read on the Mac, with nothing sent to a cloud service:

    python -m parli.ingest.agency_ocr render --id <report_id>   # pdftoppm, 300 dpi page images
    python -m parli.ingest.agency_ocr vision --id <report_id>   # Apple Vision (scripts/ocr/vision_ocr.swift)
    python -m parli.ingest.agency_ocr rows   --id <report_id>   # data/agency-reports/ocr/<report_id>.json

Vision runs `VNRecognizeTextRequest` at the accurate level with language correction off, so
figures are not rewritten from a dictionary (it has no en-AU model; en-US is its English).
Page images and raw Vision output stay in the cache beside the PDF
(`~/.cache/autoresearch/agency-reports/ocr/<sha256>/`); the committed OCR file holds each
page's text twice, in column reading order and as left-to-right rows, so a table row reads
as its label and figures. `page_text` uses it for every page that has no text layer
(the whole document for a scan, or only the image pages of a mixed PDF), so OCR figures
pass the same verbatim checks against the OCR text, and the checker asks for the
`extraction` note on any figure cited to such a page.

A local vision model is the second reader (`scripts/ocr/vlm_read.py`, loopback only; on
11 Nov 2026 Qwen3.8-Flash-Next 2.75bpw served by sushi). Every OCR figure carries
`extraction: {method: "ocr", engine, check}`, where `check` is `both_readers_agree`,
`page_image_checked` or both; the checker refuses a figure from a scanned document without
it. The tool and the public JSON say a figure came from a scan. Anything the readers or the
page image leave uncertain (chart values tied to their category only by colour, cells OCR
dropped) is left out and noted.

## Export

    python scripts/export_agency_reports.py

re-checks every figure against the page text and stops (exit 1) if any fails, then writes
`portal/public/agency-reports/`:

* `index.json`: meta (counts by jurisdiction and metric, metric and unit definitions,
  caveats) and one row per document, with its edition, status (`read`,
  `not_read_no_text`, `not_read`), figure count, `not_found`, links and rights notes.
* `facts-<jurisdiction>.json`: every figure for one jurisdiction, each with a
  page-anchored link to the publisher's PDF (`#page=N`).
* `manifest.json`: counts and file hashes.

`--skip-verify` exports on a machine without the page text cache; it is not a way past a
failing figure. The export is not part of the weekly refresh: it changes only when a new
intake or new facts land.

## Rights

OPAX publishes figures, short verbatim quotes and links, not the PDFs. Each document keeps
the rights or attribution note the intake recorded (for example the Northern Territory's
reserved reproduction and Territory Stories attribution).

## Victorian papers checked on 24 December 2026

The afternoon check of the Victorian catalogue added the annual reports released
on 24 December for the Country Fire Authority, Adult Parole Board of Victoria,
Post Sentence Authority and Coroners Court of Victoria. The four reports contain
282 PDF pages. OPAX added 29 page-checked figures and four Codex summaries.
The catalogue check matches Victorian paper IDs first, using agency and year
only for older annual report intakes without a paper ID. A release date alone
does not establish when a paper was tabled.

The [21 December](https://www.parliament.vic.gov.au/parliamentary-activity/hansard/hansard-details/HANSARD-974425065-37330),
[22 December](https://www.parliament.vic.gov.au/4b0395/globalassets/hansard-daily-pdfs/hansard-974425065-37443/hansard-974425065-37443.pdf#page=6)
and [23 December](https://www.parliament.vic.gov.au/parliamentary-activity/hansard/hansard-details/HANSARD-974425065-37455)
papers lists and the [tabled documents database](https://www.parliament.vic.gov.au/tabled-documents-database)
identified 36 additional PDFs covering 2,489 pages. The intake adds 235 selected
figures and a Codex summary with page citations for each report. After both
checks and the additional expense lines, the collection covers 358 PDFs with
4,966 figures, plus 268 South Australian catalogue entries.

* Check both calendar years and both dash styles in the catalogue. The 2025
  Alpine Resorts report was released in September and tabled on 21 December.
  The Charter report covers 2025 despite the catalogue year. The Heritage
  Council and Surveyors Registration Board entries on 23 December acknowledge
  receipt. Neither entry supplies the annual report.
* The Victorian Collaborative Centre for Mental Health and Wellbeing, IBAC
  and the Treaty Authority each have a newer standalone report. Their 2024–25
  editions remain available. For VCCMHW, the department’s consolidated
  accounts and the centre’s own report cover different questions.
* The Public Interest Monitor’s application count has incompatible dates on
  pages 1 and 10. Keep it out of annual figures. The scanned report retains
  OCR excerpts from the four cited pages, checked against the images.
* The small business report counts mediations on page 8 and matters mediated
  on page 11. Use the latter for the outcomes table. The victims’ assistance
  scheme distinguishes awards covering future costs from payments during the
  year. Those amounts overlap.

## Figures added on 22 December 2026

OPAX now has 4,698 page-cited figures across all 318 held PDFs. The 268 South
Australian catalogue entries still have tabling details only. The source snapshot
remains 18 December. This pass read selected pages in 26 documents already on file.

* The 16 ACT documents contributed 67 figures. Volume 2.1 of the Chief Minister,
  Treasury and Economic Development Directorate report contains the directorate's
  consolidated statement. Volume 2.2 reports six separate operating results.
  Each names the entity it covers. Keep these results separate.
* Ten Victorian statutory returns contributed 26 figures. Seven were scans.
  Their OCR files retain excerpts of the cited pages. For the two wide tables
  where the reader lost individual cells or mixed columns, Tesseract read each
  cited column separately. Column rectangles use pixels from the top left of
  a 300 dpi rendering. Every figure from a scan was checked against its image.
  A printed zero remains numeric. Words such as “Nil” retain the printed text
  and a null numeric value.

## South Australian catalogue, 18 December 2026

The [South Australian House of Assembly catalogue](https://tabled-papers.parliament.sa.gov.au/)
returned 358 distinct papers for “report” from 1 July through 18 December. Parliament
classified 272 as annual reports. Four matched existing PDF records. The additional
268 bring the agency index to 586 records, including the 318 verified PDFs below.

The public search returned 12 pages of up to 30 results. The dated catalogue file
preserves each annual report’s parliamentary identifier, title, subtitle, reporting
period, tabling date and attachment name. The Legal Services Commission attachment also
appeared under the Libraries Board, so only the Board's own file is listed there.
The Health Performance Council entry had no attachment. Parliament issues temporary
download links. OPAX links to its search page and gives the exact title and date.

Records marked `catalogue_only` establish that the paper was tabled. They have no PDF
hash, page count, findings or figures. Their body labels reflect the parliamentary
headings, including statutory returns. When a verified publisher PDF is added, set
`held_as` on the matching catalogue record to its intake ID to avoid counting it twice.

## Publisher PDF refresh, 18 December 2026

OPAX holds 318 agency documents and 4,605 page-cited figures. The two new intake files
add 41 documents and 42 checked figures. The remaining fields in these reports have
not been transcribed. The figures include approved funding, which can overlap recipients’
accounts and must be distinguished from payments.

* The [ACT directory](https://www.act.gov.au/open/annual_reports) and its linked agencies
  supplied 28 additional 2025–26 documents, including separate volumes 1, 2.1 and 2.2 of
  the Chief Minister, Treasury and Economic Development Directorate report. The Assembly,
  City Renewal Authority and Director of Public Prosecutions records link their corrections.
  The Ombudsman, ACT Policing and Icon Water sites refused access. No current PDF was
  identified on the linked Suburban Land Agency page.
* The [Victorian catalogue](https://www.parliament.vic.gov.au/parliamentary-activity/tabled-documents-database)
  returned 231 in-scope papers. All 208 regular annual reports matched existing records.
  OPAX added 13 statutory returns and excluded 10 notices of receipt. A paper number
  distinguishes separate returns by the same agency. One IBAC document already in the
  integrity collection is cross-referenced by SHA-256.

This covers the two catalogues checked. The other jurisdictions still have partial coverage.

## State and territory sweep, 4 December 2026

Codex collected 32 reports across the eight jurisdictions. The batch adds 325 figures from
these reports and one embedded disclosure to the Victorian Department of Health’s existing
report. The projection now holds 267 reports and 4,389 page-cited figures. Eleven of the new
reports also have summaries checked against the source PDF. The enrichment ran in Codex
and the existing deterministic OPAX verification and projection scripts.

The Victorian Collaborative Centre for Mental Health and Wellbeing has standalone reports
for 2022–23 through 2024–25. Victoria’s Department of Health consolidates the Centre in its
2025–26 financial statements and separately identifies the Centre’s executive count in
its portfolio table. Searching for the Centre also finds the Department's report.

Searching for Gellung Warl finds the First Peoples’ Assembly's transition account and the
Self-Determination Fund’s trustee report. Each remains attributed to the issuing body. The
fund’s 2025–26 report discloses actual cash payments to all 18 recipient groups and the
total cash distributed. OPAX exposes those rows in the report and the `agency_reports`
tool. See the [Assembly's report, page 43](https://www.parliament.vic.gov.au/4ab327/globalassets/tabled-paper-documents/tabled-paper-10581/arb-annual-report-2026.pdf#page=43)
and the [fund's report, page 9](https://gellungwarl.org/wp-content/uploads/2026/11/SDF-Annual-Report-FY2026.pdf#page=9).

## Intake of 11 November 2026

38 documents (39 files with the AGOR roster), all hashes verified:

* Commonwealth 5 (Finance, Treasury and the APSC linked to the Portal; the NACC linked to
  both the Portal and the integrity dataset; the Inspector of the NACC read in full).
* NSW 20, Victoria 6, and one each from Qld, WA, SA (plus its financial statements), Tas,
  ACT and NT integrity commissions.
* 36 documents read, 797 figures, at intake. The NT ICAC annual report and the NSW ICAC
  assumed identities return are scans without a text layer; they were read later the same
  day by on-device OCR (26 and 4 figures).
* IBAC and WA CCC are 2024-25 editions (`prior_edition`): their 2025-26 reports were not
  available at intake.

## Victorian tabled reports, 11 November 2026 (OPAXBot)

`python -m parli.ingest.agency_catalogue vic` lists the papers the Parliament of Victoria's
tabled documents database types as annual reports (filter `tabled-type=49`) and titles
for 2025-26: 212 papers tabled or released from 1 July to 11 November 2026, 189 of them
annual reports (the rest are statutory reports under particular Acts). The API ignores
its sort and date parameters, so the year term and the document-type filter do the
selecting. `catalogue-vic-2026-11-11.json` keeps the list.

`fetch` took 22 of them (the remaining departments, Victoria Police, the Ombudsman,
Integrity Oversight Victoria, the VPSC, OVIC, the Commission for Children and Young
People, TAC, WorkSafe, VMIA, VFMC, TCV, SRLA, Development Victoria, Parks Victoria,
Melbourne Water, the VGCCC and Victoria Legal Aid) from the Parliament's tabled copies with
OPAXBot (`intake-2026-11-11-vic-tabled-wave2.json`, `acquisition: "OPAXBot fetch"`); 651
figures read. The Department of Education's 2025-26 report is not in the database under
that year term; its publisher copy is in the first intake.

A third batch took 30 regulators, statutory authorities and service bodies the same way
(`intake-2026-11-11-vic-tabled-wave3.json`): the ESC, Energy Safe Victoria, the Building
and Plumbing Commission (VBA), Consumer Affairs Victoria, the Health Complaints and
Disability Services Commissioners, the Mental Health Tribunal, the Social Services
Regulator, the VLSB+C, the LHLA, Infrastructure Victoria, the VCAA, VIT, VRQA, Respect
Victoria, the First Peoples' Assembly, Cenitex, Ambulance Victoria, VICSES, Triple Zero
Victoria, VicTrack, V/Line, Ports Victoria, VECRA, the Judicial College, VIFM, Cladding
Safety Victoria, the PLSBA, the GMA and the VEWH; 554 figures read. Several of these
publish no financial statements of their own (their accounts sit in a department's
report), so their documents carry operational counts only. VECRA's statements cover its
first six months (1 January to 30 June 2026), as its period field says.

A fourth batch took 32 more (`intake-2026-11-11-vic-tabled-wave4.json`): the metropolitan
and large regional health services (Austin, Bayside, Monash, Eastern, Northern, Western,
Melbourne Health, the Royal Children's, the Royal Women's, the Eye and Ear, Barwon,
Grampians, Goulburn Valley, Albury Wodonga, Latrobe Regional, Mildura Base, South West
Healthcare, St Vincent's and Mercy), seven water corporations, VicHealth, Safe Transport
Victoria, Greyhound Racing Victoria, the NGV, SEC Victoria and the Australian Grand Prix
Corporation; 500 figures read. Most health services print responsible persons' pay in
bands without tying a band to the chief executive, so `head_remuneration` is usually in
`not_found` for them. Mildura Base's financial statement pages have no usable text
layer; its money figures come from the readable five-year summary.

A fifth batch took the rest (`intake-2026-11-12-vic-tabled-wave5.json`, 113 reports,
10,541 pages). The catalogue was refreshed first (`catalogue-vic-2026-11-12.json`, window
1 July to 12 November 2026): 17 annual reports had been tabled since 11 November, two of
them departments already held, so the 102 left from the fourth batch became 113. They are
the smaller rural and regional health services, Peter MacCallum, HealthShare and Oral
Health Victoria, seven water corporations, eight catchment management authorities, four
cemetery trusts, the arts, museum, library and sport trusts, the ports and rolling stock
companies, North East Link State Tolling, the VEC, AMES, the ACFE Board, VITS LanguageLoop
and others; 1,531 figures read. All 196 annual reports in the catalogue are now held; the
18 statutory reports it also lists are not part of this dataset.

Three of these reports have no text layer at all (the Victorian Convention and Event
Trust, Docklands Studios Melbourne and Melbourne Port Lessor). They were read by the OCR
path below, with each figure checked against its page image; 32 figures, and cells the
OCR misread were left out. Several others have a text layer on most pages but print some
statement pages as images or with an unreadable encoding (Mallee Track Health pp 43 to 72,
Boort District Health, Omeo District Health, Colac Area Health, South Gippsland Water
pp 86 to 129, East Gippsland Water pp 97 to 137, Mallee CMA pp 96 to 100). Their money
figures come from the readable five-year summary or are listed in `not_found`; those pages
can be read by OCR later.

Consultancy tables print each counterparty as the body names it. Where a body engaged a
sole trader, the row carries that person's name as printed in the body's own disclosure
table (Portland District Health and Alpine Health, for example); nothing else is said
about them. Where a consultancy table prints "-" for expenditure in the year, the row uses
the column the body did fill (for example the total approved fee) and names that column.

## Catalogue hosts and OPAXBot, 11 November 2026

`python -m parli.ingest.agency_catalogue probe` asked each catalogue host named in the
intake manifest for its robots.txt and catalogue page once, as OPAXBot
(`catalogue-probe-2026-11-11.json`):

| Jurisdiction | Catalogue | Result |
| --- | --- | --- |
| NSW | parliament.nsw.gov.au tabled papers | HTTP 403 (refused) |
| Vic | parliament.vic.gov.au tabled documents | answered |
| Qld | parliament.qld.gov.au tabled papers | HTTP 403 (refused) |
| WA | parliament.wa.gov.au tabled papers | HTTP 403 (refused) |
| SA | parliament.sa.gov.au tabled papers | answered |
| Tas | parliament.tas.gov.au tabled papers | answered |
| ACT | act.gov.au annual reports directory | answered |
| NT | parliament.nt.gov.au tabled papers | HTTP 403 (refused) |

Refused hosts are not tried by any other route; NSW, Qld, WA and NT agency coverage depends
on maintainer intakes or on each agency's own site answering OPAXBot.

The update box checks Victorian tabled annual-report metadata in the weekly
group. The collector rolls to the latest finished financial year in July, with
a maximum of eight catalogue pages and five minutes per attempt. Attempts are
spaced at least six days apart, including during catch-up. The latest complete
inventory is `~/.cache/autoresearch/pipeline/agency-catalogue-vic.json`; the
step log is `agency_catalogue_vic.log` in the same directory. Unavailable or
inconsistent pages leave the previous file in place. Review rows missing from
the existing intake against their source and edition before fetching PDFs or
publishing figures. This step only discovers candidate metadata.

## Commonwealth latest year against AGOR, 11 November 2026

`agor-reconciliation-2026-11-11.json` compares the AGOR register (Department of Finance,
as at 30 June 2026, from the maintainer's intake) with the Transparency Portal bodies in
the `annual_reports` dataset (snapshot 10 November 2026), counting only bodies AGOR marks
as preparing and tabling an annual report:

| AGOR class | Bodies reporting | Matched to a Portal body | With a 2025-26 report on the Portal |
| --- | --- | --- | --- |
| A. Primary body | 190 | 188 | 94 |
| B. Secondary statutory structure | 70 | 4 | 2 |
| C. Secondary non-statutory structure | 15 | 0 | 0 |

The unmatched class A bodies are the Defence and Veterans' Service Commission (created
29 September 2025) and Export Finance Australia (a name difference). The 94 class A bodies
without a 2025-26 Portal report have not yet published it there; the weekly Portal refresh
picks them up as they appear, and the file lists them for a later check. Class B and C
bodies mostly report inside a parent's annual report or outside the Portal; they are a
later wave for this dataset.

