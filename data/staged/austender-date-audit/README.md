# AusTender contract date evidence, 5 December 2026

These are field-only extracts from normally answering Department of Finance
OCDS API responses, licensed CC BY 3.0 AU. Each page retains its exact source
URL and release/contract IDs, UTC period timestamps and published value. Contact
details and other fields are omitted. These files are source evidence, not
correction overrides.

`2026-03-23.json` contains all four pages (282 releases) for the UTC publication
day. `CN3353307.json` contains both releases returned for the NBA blood services
agreement. The independent [NBA Funding and Services Agreement, page 3,
paragraphs 2.1–2.2](https://www.blood.gov.au/sites/default/files/documents/2026-01/National%20Blood%20Authority%20and%20Australian%20Red%20Cross%20Society%20Funding%20and%20Services%20Agreement.pdf)
confirms 1 July 2016 commencement and 30 June 2028 expiry. The OCDS instants
`2016-06-30T14:00:00Z` and `2028-06-29T14:00:00Z` encode those Canberra dates.

Replay locally without fetching:

```sh
PYTHONPATH=. python3 scripts/audit_contract_periods.py \
  --evidence data/staged/austender-date-audit/*.json
```

`--apply` updates only exact CN/publication/value matches still carrying the
truncated UTC day, then regenerates agency mirrors. Corrected dates are
idempotent. Publication dates stay in their established UTC convention.
Date-only values and timestamps that do not resolve to Canberra midnight keep
their existing interpretation.
