# Commonwealth contracts: AusTender, keyed by ABN, on the money map

> Access policy updated 10 Oct 2026: use the shared OPAX agent. Historical
> proxy approvals below are superseded; refused sources are paused and the last
> good data kept. See [SOURCES-ACCESS.md](SOURCES-ACCESS.md).


Government contracts are the other direction of money between companies and
politics. Saab Australia gave parties about $357k over eight years and holds
$122m of Defence contracts; the money map used to leave it off because its
donations never reached the top 250. This pipeline loads every AusTender
contract notice with the supplier's ABN, resolves suppliers to the donor
register, and puts a second public-money hub on the map beside the grants hub.

## Source

AusTender's OCDS feed, `https://api.tenders.gov.au/ocds/findByDates/contractPublished/{from}/{to}`,
no key, CC BY 3.0 AU. A response carries at most 100 releases and a `links.next`
cursor for the rest; a window with nothing published is an HTTP 400 "No Records
found". Each release is one contract notice: the supplier party with an `AU-ABN`
additional identifier and address, the buying agency and its ABN, the contract's
value, period, UNSPSC category and procurement method. A variation is a notice of
its own ("CN1234-A2") whose value is the contract's new total.

The earlier loader (`parli.ingest.austender`, table `contracts`) asked for a week
at a time and never followed the cursor, so it held 18,042 notices for $46B and
no ABNs. AusTender publishes roughly 250 notices a working day.

## Tables (parli.db on the desktop box)

| Table | Module | What |
|---|---|---|
| `ext_contracts` | `parli.ingest.austender_full` | one row per notice, every field above; `parent_cn` on a variation |
| `ext_contract_fetch_log` | same | one row per day fetched, so a rerun resumes; the last two days are always refetched |
| `ext_contracts_current` | `parli.ingest.contract_suppliers` | one row per contract: the latest notice in its lineage, `original_amount` from the first |
| `ext_contract_suppliers` | same | one row per supplier (ABN, else ABR-matched name, else name) with the ABR legal name and a `donor_entity_id` link |
| `ext_contract_supplier_keys` | same | (source, abn or name) -> supplier_id, for the exporters |
| `ext_state_contracts`, `ext_state_contract_files` | `parli.ingest.qld_contracts` | Queensland's contract disclosure rows and the files they came from |

A handful of notices carry values no contract can be (a $123B recruitment
contract, a $121B legal one, a $39B engineering one). `contract_suppliers` flags
a notice of $5B or more that is also ten times everything else its supplier ever
held (`ext_contracts_current.suspect = 1`) and leaves it out of the totals and
the map; nothing is deleted, and a real mega-contract (Boeing, the FMS account,
Telstra) passes because the supplier's history is of the same order.

Supplier resolution climbs the same ladder as grants (`parli.ingest.grant_recipients`):
the ABN against `ext_donor_entities.abn`, then the exact and rule-normalised
names, then any registered name of the ABN in the ABN Bulk Extract. Individuals,
undisclosed and government suppliers are never linked.

## On the money map (`scripts/export_money_graph.py`)

- **A second way onto the map.** After the top 250 donors by lifetime receipts,
  any donor entity holding at least `PUBLIC_MONEY_FLOOR` ($50m) in contracts and
  grants resolved to the same entity joins, largest first, up to
  `PUBLIC_MONEY_EXTRA_CAP` (150): with the full AusTender history 204 entities
  clear $50m, so the cap binds and the map carries 400 donors rather than 250.
  Those nodes carry `via: "public_money"` and `publicMoney`; the card says so.
  `meta.donor_nodes_by_total` is the old 250, `meta.donors_via_public_money` the rest.
- **A contracts hub.** `grantor:contracts` ("Commonwealth contracts", kind
  `grantor`, `flow: "contracts"`) sits at the centre with the grants hub; one
  flow per donor that holds contracts, `grant: true, flow: "contracts"`; the
  donor carries a `contracts` block shaped like `grants` (totals, byYear on the
  financial year the contract started, top agencies, `rid` = supplier_id).
- Never summed with donations. Node totals stay donations only; the legend's
  one "Public money" chip switches both hubs.

The portal (`portal/graph/index.ts`) shows both rows under "Public money
received", links a contracts row to the Discover page's supplier search, and the
hub card to "Follow the big contracts". `graph/smoke-test.mjs` checks both hubs.

## Runbook

```
# desktop, background, ~4 h for 2007 to today; resumable
cd ~/opax-sync && nohup env PYTHONPATH=. python3 -m parli.ingest.austender_full --db ~/.cache/autoresearch/parli.db > /tmp/austender.log 2>&1 &
# Queensland's disclosure files (~15 min, cached)
PYTHONPATH=. ~/opax/.venv/bin/python -m parli.ingest.qld_contracts --db ~/.cache/autoresearch/parli.db
# then, and after every fetch or state load
PYTHONPATH=. python3 -m parli.ingest.contract_suppliers --db ~/.cache/autoresearch/parli.db --abr-dir ~/.cache/autoresearch/abr
# from the Mac
ssh desktop python3 - < scripts/export_money_graph.py > portal/public/graph/money.json
ssh desktop python3 - qld < scripts/export_state_money.py > portal/public/graph/money.qld.json
cd portal && node graph/smoke-test.mjs && npm run build:graph
```

## Queensland

`parli.ingest.qld_contracts` catalogues every data.qld.gov.au dataset whose
title or tags say "contract disclosure" (about 370 datasets, 926 CSV/XLSX/XLS
files, one per agency and financial year, contracts of $10,000 and over) and
writes `ext_state_contracts` (jurisdiction `qld`), mapping the drifting headers
by their words (supplier, ABN where published, agency, description, award
date, value, variation, procurement method, reference). Files are cached under
`~/.cache/autoresearch/qld_contracts`; `ext_state_contract_files` records each
file's header, row count and status, so an unmapped file is visible. Run it
with the desktop's `~/opax/.venv/bin/python` (openpyxl for the spreadsheets).

A variation row in these registers restates the contract's whole value (Queensland
Rail's $10.4B service contract appears on every variation), so
`ext_state_contracts_current` keeps one row per contract: rows sharing an agency and
reference number fold to the largest value, and rows without a reference fold by
agency, supplier and description when any of them is a variation (976,659 rows
became 930,171 contracts and the summed value fell from $378B to $245B).
Everything downstream reads the folded table.

`contract_suppliers` folds the state rows in beside the federal ones (per-source
totals `federal_*` and `qld_*`; keys carry a `source`), and
`scripts/export_state_money.py` draws a "Queensland contracts" hub on the
Queensland map exactly as the federal exporter draws the Commonwealth one.

## State and territory contract records

The [state and territory contracts register](https://opax.com.au/money/state-contracts)
publishes 106,404 records from all eight states and territories as of 18 December 2026.

| Jurisdiction | Publisher coverage | Published records |
| --- | --- | ---: |
| Queensland | Award dates in 2025–26 from the 7 September 2026 OPAX snapshot, across 165 disclosure files | 72,542 |
| ACT | Historical Open Data Contracts Register extract, including contracts and panels. Recorded execution dates span 2003 to 2017. | 2,374 |
| Tasmania | All 25 notices in the 30-day list retrieved on 10 December 2026, with award dates from 11 November to 4 December 2026 | 25 |
| New South Wales | NSW Treasury eTendering award notices through February 2025, archived by Open Contracting Partnership. Three newer Homes NSW Class 3 contracts have published commencement dates. | 15,686 |
| South Australia | Infrastructure and Transport external contractor award disclosures for 2017–18 and 2019–20 through 2025–26 | 3,216 |
| Victoria | 443 Buying for Victoria listing pages across 315 buyer entries, plus selected audit and oversight disclosures. Listed commencement dates run from 1998 to 2028. | 8,220 |
| Western Australia | 29 archived Tenders WA award lists covering award dates from 25 May 2025 to 16 November 2026, plus selected WA Government announcements | 4,241 |
| Northern Territory | Archived QTOL awards with dates from 2014 to 2026, including 67 records with winning suppliers and individual award values, plus selected Territory Generation releases | 100 |

The register supports full-text search, jurisdiction and financial-year filters,
publisher links and filtered CSV exports. The MCP `contracts` register accepts
`qld`, `tas`, `nsw`, `sa`, `vic`, `wa` or `nt` as the jurisdiction through
`query_register`. The `register_guide` shows those arguments. The website also exposes the historical
ACT awards. Ask accepts `jurisdiction: act, record_type: award` for those
historical contract records.

Queensland uses the existing version-selection rule documented above and retains
disclosed adjustments with negative values. Tasmanian notices carry the total
contract value, the published awardees, and any estimate or extension exclusion.
The ACT extract uses its Contract Amount column. Blank amounts stay blank.
NSW retains distinct award notice IDs and omits notices flagged as revenue contracts.
The SA 2018–19 contractor file reports actual payments and is excluded. SA reporting
years come from the annual disclosures. The record date column can reflect an
execution date, a notice or announcement date, or a contract start, as described
in the source coverage. Project budgets remain outside the disclosed value column.

The table API keeps its historical `award_date` sort key for all record dates.
Read it with `date_basis`. The CSV labels these columns **Record date** and
**Date basis**. In Ask and MCP, `record_date` carries the date and `date_basis`
identifies what it describes. Only a confirmed award date populates `award_date`.
Buying for Victoria listings and Homes NSW disclosures use `start_date` instead.
An undated record keeps its published reporting year where available.

`start_date` and `end_date` carry the contract term independently of that
record date. An empty end date means OPAX has no verified end date. An option
to extend, an initial expiry, a reporting year and an award date are insufficient
to infer the final term. A dated status records what the register displayed at
capture. It is never inferred from today's date. Submissions are the count
reported by the buyer. One bidder can make more than one submission.

The historical NSW eTendering file encodes the date-only contract boundaries
at fixed UTC+11, including June. For example, the waste disposal standing order
whose title gives 1 July 2024 to 30 June 2025 ends at 29 June 2025 13:00Z in
the feed. Notice timestamps continue to use Australia/Sydney. Dates outside
1901–2150 are left out of this projection. Queensland dates require the retained
disclosure key, source file and matching reference. Tasmania uses the successful
supplier table only. ACT panels can have no named contractor. South Australia's
annual files contain award values without terms.

The Victorian supplier supplement is the [October 2026 register extract](https://deangelis.com.au/victorian-government-contracts/)
by Matthew De Angelis. OPAX matches the official URL, register ID, title and start
date, skips placeholders and never takes values from the supplement. Some names
are transcriptions that the compiler did not recheck in October. These records
identify the supplementary CSV separately. Archived details include a capture
date. An archived listing and a detail capture can be from different days.

To backfill an existing verified snapshot from saved disclosures run
`PYTHONPATH=. python scripts/enrich_state_contracts.py PATH --as-of YYYY-MM-DD`
in the repository root. Only supply reviewed files. All input groups are optional.
The script reads the existing receipt, retains every ID and value and writes the
compressed register and its new receipt. `detail-inputs.ndjson` holds the hashes
of contributing files, including canonical URLs and archive timestamps without
transient URL parameters. `reviewed-details.json` holds manually checked public
fields keyed by notice. Keep private contact and account details out of both.

- `nsw-awards.jsonl.gz` must match the original receipt. `act.csv` uses the ACT
  Open Data machine field names. `qld/` holds cached portal resources keyed as in
  the Queensland importer. `vic-review.csv` is the October extract.
- `tas/<notice>.html`, `vic-register-pages/*.html` and `contract-details/*.html`
  use same-stem JSON with `url` and `sha256`. A dated Victorian listing can add
  `captured` as an ISO day. Only use permitted exports or individually reviewed
  detail pages.
- `captures/*.html` takes same-stem JSON with `sha256`, `timestamp` (14 digits),
  `id` (`vic`, `wa` for lists, `wadeets` for WA detail, or `nt`) and `key` (the
  publisher ID or the list timestamp). WA contract URLs are reconstructed from
  the public ID. Only captured final expiry dates are used.

The data receipt is `portal/public/state-contracts/manifest.json`. It pins the
compressed projection in `data/promoted/state-contracts`, with original source
links and acquisition hashes. `scripts/prepare_state_contracts.py` normalises the
NSW and SA files and attaches acquisition hashes to the reviewed contracts.
`scripts/prepare_bulk_state_contracts.py` uses saved Victorian agency listings and
archived Tenders WA and QTOL pages. Each input HTML file has a sidecar with its URL
and SHA-256. Victorian sidecars also carry the issuing agency from the buyer index.
The bulk projection uses the Victorian contract commencement date and the WA and
NT award dates. The Victorian and WA listing rows carry their published totals.
The NT projection uses individual contractor values when the archive preserves
them and otherwise uses the archived award listing. Missing values and suppliers
stay blank.

`scripts/export_state_contracts.py --extend-from . --append-reviewed` can add
these records to an existing verified snapshot. The production table loader verifies
the receipt and loads the rows using the usual deployment preflight. The public
Commonwealth award register and the ACT Notifiable Invoices register retain
their own source and coverage definitions.

Buying for Victoria permitted the buyer index and agency listings on 18 December
2026. Its robots policy excludes contract detail pages from automated access.
Tenders WA central access remains restricted. The official 2021–22, 2022–23 and
2023–24 bulk catalogue downloads redirected to a file host that refused OPAX's
request. The Northern Territory central register redirected its robots request
to an error page. WA and NT coverage therefore draws on dated Internet Archive
captures of the official registers. Repeated captures use the latest retained
version of each notice. The NSW central register was already paused, the SA central
register previously refused the identifying agent, and the current ACT register
had a certificate validation error during intake.
