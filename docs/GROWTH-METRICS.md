# Weekly OPAX growth metrics

Use these two aggregate reports to check whether readers follow the evidence
and whether measurable browsers return. They cover the production website.
Keep results in the private analytics project. Small segments can be sensitive.

## Run the reports

From the repository root, print either query for the PostHog SQL editor.
Each command prints one SELECT and works offline without credentials.

```sh
node scripts/insights.mjs --only growth --sql weekly
node scripts/insights.mjs --only growth --sql returns
```

To read both tables through the existing [insights setup](INSIGHTS.md), use
`node scripts/insights.mjs --only growth`. Add `--json` for structured output.
This optional mode requires the existing PostHog `query:read` key. It queries
only the two aggregate reports. It skips other providers, raw paths, referrers
and engagement reports. No scheduled job is required.

## Follow a visit

`weekly` compares the last seven complete Melbourne calendar days with the
preceding seven. Use the `all` row for each period, or compare matching landing
family, channel and device rows. Adding the total to the segments double counts.
Keep `election_2026` and `vic_seat` separate from evergreen records.

| Column | Meaning |
| --- | --- |
| `sessions` | Sessions with a pageview, assigned to the first pageview's day and landing details. |
| `source_sessions`, `source_pct` | Sessions opening at least one document, report or official link, and their share of all eligible sessions. |
| `citation_sessions` | Sessions with an in-page citation jump. These may also open a source. |
| `completed_sessions` | Sessions with a completed Ask answer or search. |
| `completed_then_source`, `completed_then_source_pct` | Completed sessions with a strictly later source open in that visit, and their share of completed sessions. |

Only `opax_source_open` with a recognised `source_kind` counts. Repeated opens
count once and `opax_outbound` adds nothing. A click records intent. It cannot
confirm that the destination loaded or that the reader verified a claim.
A blank percentage means no eligible denominator.

If the tracking update goes live on 18 December 2026, **19 December** is the
earliest full measurement day. The first full seven-day result is available
on 26 December and the first clean weekly comparison on 2 January 2027.
Move these dates if deployment slips. Earlier pageviews appear as
`unclassified` where the family is missing. Earlier source opens lack the
new classification and cannot establish a zero-engagement baseline.

## Measure return visits

`returns` groups anonymous browsers with a visit 29–35 days ago and compares
them with browsers visiting 36–42 days ago. For each browser, use its earliest
session day in that week. Count it once if a separate session begins on one
of the next 28 calendar days. Both cohorts have complete follow-up. A browser
can appear in both weeks. This measures repeat visits among active browsers,
including long-standing readers. Clearing storage or switching devices can
split one person's visits across several browsers.

## Interpretation and checks

- The reports use production web events with a session ID and omit events
  marked as likely bots. Returns also require a browser ID. Opt-outs, blockers
  and unmarked test visits affect coverage. Keep QA on staging.
- A one-day lookback catches visits crossing midnight. Today's partial data
  is excluded, so a session still open at midnight may have later actions.
- Channel groups use campaign tags first, then known search and social domains.
  Direct includes missing referrals. Channel counts measure visits. Use Search
  Console separately for Australian search clicks.
- The CLI validates fixed labels, columns and counts and reconciles the segments
  with each total. Run `node --test scripts/growth_metrics.test.mjs` offline
  after changes. Recheck saved queries against the printed SQL before comparing
  results across versions.

## Weekly editorial review

Use complete Web search dates for Australia. Save the Search Console property
totals by device separately from its page rows. Group the rows by page type
and report the observed coverage. A missing URL is unknown. Keep all exports
private. Record search type, country, dates and position alongside the clicks
and impressions. Compare election pages and permanent seat redirects together
and keep them separate from other searches. Follow the
[profile pilot](PROFILE-SEARCH-PILOT.md) for recrawls and matched comparisons.

Each week, start with one question the records can answer. Prefer an existing
page with useful impressions or an obvious missing source link. Check a seat
against its declaration and current parliamentary directory. Compare speeches
only after checking both complete contributions and proof status. For public
spending, check an award against the original notice or match the same grant
across both annual reports. For political gifts, reconcile both sides of the
AEC disclosures and separate other receipts. Avoid profiling private donors.

Choose at most one new explanation per week when it adds context. Give the
short answer first, link each figure or quote to the source page and explain
what the records cannot establish. Connect the explanation to the underlying
record in both directions. Verify the canonical URL, phone layout, source link,
and dated archive. Keep short-lived filters out of search. Recheck the
[edition rules](DAILY-POST.md) without sending a test post or changing delivery.
Report the observed totals with their denominators and identify any gaps.
After two comparable 28-day periods, decide which formats warrant more work.
