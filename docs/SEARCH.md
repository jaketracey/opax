# Unified public-record search

Find records uses `GET /api/search-all` and defaults to all published record types. The existing `/api/search` endpoint remains document-only for internal callers. Ask continues to answer from parliamentary documents.

The unified endpoint combines the document retrieval service with a generated lexical catalog of people, parties, government agencies, donors, political receipts, suppliers, contracts, grants, bills, interests, expenses, parliamentary pay, meetings, lobbying and foreign-influence registers, campaigners, and reports. Result labels distinguish datasets; links open the relevant profile, map connection, recipient or contract notice. Financial-only searches do not invoke the document service.

## Coverage

The catalog indexes the JSON datasets published in `portal/public`, not the complete upstream source databases. Map connections, expense totals and recipient profiles are aggregates and can overlap individual records. Published grant and interest detail exports contain samples of their source registers. Each response includes coverage text, the catalog version and the number of catalog matches. The UI makes this available under Search coverage.

Catalog search intersects normalized query terms, including a prefix match on the last term. It searches titles, aliases, identifiers and descriptions. Type, jurisdiction, party, speaker, topic and year filters intersect; an explicit filter excludes records without matching metadata. Year filters use published reporting periods for aggregates and exclude undated records. Catalog-only searches use keyword mode.

Both sources return at most 200 candidates. Reciprocal rank combines their independently ranked results; their native scores are not comparable. The response provides a maximum 200-result relevance window, paginated or exported with `per=200`. Relevance, newest, oldest, title A–Z, title Z–A and record-type sorting reorder that same window before pagination; changing sort never replaces the matches. Undated records sort last in both date directions. `truncated` and visible warnings disclose retrieval limits or an unavailable source. Results can still display if one source fails. A total source failure returns 503.

## Grants, contracts and reports

Federal grant search results and suggestions open the matching award above the recipient’s totals. For example, [GA578174](https://opax.com.au/money/grants/federal/recipient/abn%3A18374210672?award=GA578174) opens the Windsor Park project. The published award value does not establish how much was paid. Exports include the OPAX award link and either the original GrantConnect notice or a GrantConnect lookup by award ID. Recipient totals and Queensland expenditure rows still link to the recipient overview.

The contracts filter includes the selected disclosures in the [state and territory register](https://opax.com.au/money/state-contracts) alongside Commonwealth notices and map aggregates. Each disclosure links to its OPAX record by the register's unique row ID, even when a contract number is missing or reused. The record links to the publisher and shows the value basis, including estimates and withheld amounts. Jurisdiction and year filters use the published record date or, when only a financial year is available, its two calendar years. Exact date filters require a record date. Coverage varies by jurisdiction. See [Data contracts](DATA-CONTRACTS.md#state-and-territory-contract-records).

The [official reports finder](https://opax.com.au/official-reports) searches the four published report indexes by title, body, acronym or year. The results group matching records by collection. Opening a collection keeps the query and makes that collection’s own filters available. The finder searches catalogue details. Full document text sits outside its scope.

## Rebuilding and release

Run `npm --prefix portal run build:search` after changing source exports. Both deploy scripts also rebuild it automatically. `scripts/build_search_catalog.mjs` owns only `portal/public/search-catalog/`; it replaces generated files and writes a deterministic content-versioned manifest, metadata, 64 term partitions and 256-record detail shards. Commit the generated assets with source changes.

The search build validates the same state contracts snapshot as the register loader. In `meta.json`, `rows` contains distinct filter tuples and `ids` maps each catalogue position to a row. The reader also accepts the previous flat array. Sharing filter values leaves each disclosure's record and rank independent.

The Worker reads these files through its ASSETS binding. Metadata and a bounded set of term partitions are cached per isolate; record shards are request-scoped. Typed arrays and a 200-item heap bound matching allocations on common words. No additional database or remote index is provisioned. Staging searches its own catalog and obtains document results through its production service binding.

Validation: `node --test portal/test/*.test.mjs` and `npm --prefix portal run check`. Catalog tests use the actual generated assets, including exact contract IDs, ABNs, prefixes, map-only awards and filters. Unified endpoint tests cover mixed ranking, paging, source isolation and partial failure; export and supplier tests verify destination links and direct notice opening.
