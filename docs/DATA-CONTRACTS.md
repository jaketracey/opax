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
publishes 93,865 records from all eight states and territories as of 10 December 2026.

| Jurisdiction | Publisher coverage | Published records |
| --- | --- | ---: |
| Queensland | Award dates in 2025–26 from the 7 September 2026 OPAX snapshot, across 165 disclosure files | 72,542 |
| ACT | Historical Open Data Contracts Register extract, including contracts and panels. Recorded execution dates span 2003 to 2017. | 2,374 |
| Tasmania | All 25 notices in the 30-day list retrieved on 10 December 2026, with award dates from 11 November to 4 December 2026 | 25 |
| New South Wales | NSW Treasury eTendering award notices through February 2025, archived by Open Contracting Partnership. Three newer Homes NSW Class 3 contracts have published commencement dates. | 15,686 |
| South Australia | Infrastructure and Transport external contractor award disclosures for 2017–18 and 2019–20 through 2025–26 | 3,216 |
| Victoria | Selected contracts from Auditor-General and Ombudsman reports on transport, health and hotel quarantine procurement | 10 |
| Western Australia | Selected Western Australian Government announcements on transport, ports and health procurement | 9 |
| Northern Territory | Selected Territory Generation tender awards and purchase announcements | 3 |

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

The data receipt is `portal/public/state-contracts/manifest.json`. It pins the
compressed projection in `data/promoted/state-contracts`, with original source
links and acquisition hashes. `scripts/prepare_state_contracts.py` normalises
the acquired NSW and SA files and attaches acquisition hashes to the reviewed
contracts in `data/promoted/state-contracts/curated-awards.json`.
`scripts/export_state_contracts.py --extend-from .` can apply these reviewed local
inputs to an existing verified snapshot. The production table loader verifies
the receipt and loads the rows using the usual deployment preflight. The public
Commonwealth award register and the ACT Notifiable Invoices register retain
their own source and coverage definitions.

Current central registers remain a coverage gap. The Victorian and SA central
registers previously returned HTTP 403 to the identifying agent. Tenders WA
disallowed the central route in robots.txt, and the three bulk CSV downloads in
the WA open-data catalogue returned HTTP 202 without a usable file. The NT central
register's robots policy could not be resolved. The NSW central register was
already paused, and the ACT current register had a certificate validation error
during intake. The NSW archive is a separately published, licensed snapshot of
official notices. Other new coverage comes from official agency or oversight publications.
