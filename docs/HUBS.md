# Sitting weeks and Senate estimates

## Victorian election 2026

**Retired on 29 November 2026.** The election was held on 28 November 2026 and its pages are off the
site. Production sets `VIC_ELECTION_HUB_ENABLED` to `"false"` in `portal/wrangler.jsonc` and keeps
`VIC_ELECTION_APP_ENABLED` `"true"`; staging sets both to `"false"`. With the hub flag off:

- `/vic-election-2026` and every page under it answer 301 (`vicElectionRetiredPath` in
  `portal/src/index.ts`). A district or region page moves to that seat's electorate record
  (`/subject/electorate/vic-vic-la-vic-<slug>` or `/subject/electorate/vic-vic-lc-vic-<slug>`); the hub,
  candidate pages, party register views and unknown addresses move to `/subject/electorate`. The target
  never carries the request's query. The hub's data files (`/hubs/vic-election-*`) and its sitemap stay
  404 for the web.
- The menus, shortcuts, the About and press sections, the app banner route, the sitemap and llms.txt
  no longer name the election pages, and the old addresses are excluded from the universal-link table
  (`docs/universal-links.json`), so they open on the web and redirect.
- No ordinary page, share card or new social post carries the electoral authorisation.
  An edition stored with the line keeps it.
- The app routes `/api/app/v1/vic-election`, `/seat/<slug>` and `/find` are unchanged and still answer
  200 in production, on their own flag: the installed app builds read them, and their payload keeps its
  `authorisation` field. Nothing they read (hub data, places, candidates, results) was removed. Only with
  `VIC_ELECTION_APP_ENABLED` off do they answer 404 `{"error":"not_published"}` with `no-store`.
  `portal/test/vic-election-off.test.mjs` pins all of this.
- The MCP `member_profile` postcode lookup still answers from the hub's place index and links each seat
  to its electorate record, so `build:vic-election` and its data stay in the build.

The hub's code, tests and build remain behind the flag; the rest of this section describes the hub as it
was published. Setting the hub flag to `"true"` restores the pages, sitemap and llms.txt entries only:
the menu links, the About section and the authorisation on ordinary pages come back by reverting the
retirement change.

`/vic-election-2026` and its 96 constituency pages are behind
`VIC_ELECTION_HUB_ENABLED`. The shared default in `portal/public/vic-election.js`
is false; the deployment value is controlled separately in `portal/wrangler.jsonc`.
An absent value, `false`, `1`, or any string other than exact `"true"`
keeps publication disabled. Disabled pages, unknown constituencies and the
direct election facts asset return 404 with `X-Robots-Tag: noindex`; HTML 404s
also have a robots meta tag. The disabled gate runs before host or alias
redirects, including www, trailing slashes, case and encoded aliases for pages,
the election sitemap and facts asset. Disabled hubs have no election links,
sitemap entry or llms.txt entry.

Jake approved the electoral authorisation and corrections contact through the
control hub on 13 October 2026. Every published Victorian hub page carries exactly:

> Authorised by Jake Tracey, Noice Pty Ltd, Level 6, 608/343 Little Collins Street, Melbourne VIC 3000.

The footer links to `corrections@opax.com.au` and says “We aim to respond within
2 business days.” The approved values live in `portal/public/vic-election.js`;
optional federal footer values cannot remove them. The production vars explicitly
set `VIC_ELECTION_HUB_ENABLED: "true"`, `AUTHORISATION_LINE` to the exact line above
and `CORRECTION_CONTACT: "mailto:corrections@opax.com.au"`. The checked-out main
already enabled the production flag; this lane supplies the revised address and
explicit footer bindings. Staging explicitly sets the flag to `"false"`, has no
social cron, and keeps 404/noindex pages with no election discovery. Wrangler
vars are not inherited into named environments. An isolated local override can
preview staging with publication enabled; its mandatory Victorian footer still
uses the same approved constants.

The line appears as small, unabridged text on landscape and portrait electoral
share cards, every Victorian electorate card, and all nine carousel slide types
at 1080×1350 and 1080×1920 (inside the story safe area). Card versions are bumped
so older cached addresses are not replayed. The downloadable
`/hubs/vic-election-2026.json` includes the line and corrections wording. Print
styles retain the hub footer and keep its lines together.

Story version 4 retains the address-only closing CTA from version 3 (no separate
path line or footer wordmark). Victorian electoral CTA slides also show the
exact authorisation in a small block below the address, outside the clipped body.

The 96 hub seat pages carry the footer alongside their hub links. Ordinary
Victorian electorate profiles also retain it in both their server summary and
client-rendered election timeline. There are no standalone promotional hub links
in the homepage, navigation or growth module catalogue. Hub directory and
constituency links are on authorised hub pages.

The daily rotation contains politician, bill, grant, topic, program and largest
award editions; it has no hub kind. It can choose Victorian parliamentarians, so
those editions carry the line in short post text, full captions and every slide.
Any kind explicitly mentioning the Victorian election also receives it. Frozen
editions with election wording are covered when previewed/rendered. All six
channel copy templates preserve the full line, including after Instagram and
Facebook caption truncation. Federal grants/programs and federal election timing
alone are not Victorian election material. No post is sent as part of these tests.

The remaining election-text matches in published JSON are dated speech briefs
in three federal bills introduced on 22 October 2014 (`au-federal-r5360`,
`r5361`, `r5365`) and their growth projections. They refer to the 2014 Victorian
election. Those archival sources fall outside the 2026 hub; the daily bill
composer’s one-year date window also excludes them. Their dated record text
keeps its original source context.

For an **isolated local preview only**, run Wrangler with
`--var VIC_ELECTION_HUB_ENABLED:true` inside the required network namespace.
This does not change the checked-in default. With publication enabled, the
Worker adds `/sitemaps/vic-election-1.xml` to the generated sitemap index and
adds the election entry to `/llms.txt`. The separate `vic-election` sitemap type
contains the hub plus all 96 constituency pages, with dated lastmods. Discovery
is gated at request time by the same flag as SSR and canonical resolution;
the base generated crawl files always remain election-free. Published trailing
slashes redirect once to the canonical no-slash path, including www aliases.

`npm run build:search` finishes with `build:vic-election`. Its offline projection
uses the VEC source config in `scripts/hubs/vic-election-2026.json`, the exact
state electorate index, validated roster, existing canonical person-path table,
`votes.json` and Victorian division shards. It writes the uncommitted,
deployed `portal/public/hubs/vic-election-2026.json`; run the full search build
first to refresh canonical person paths. There is no new identity
join, cron or donor read. The projection reads the optional, separately fetched
VEC candidate report using an explicit name/party field allowlist.

Four committed source files sit beside the VEC config in `scripts/hubs/`:

- `vic-results-2026.json` contains final declarations and source hashes for each seat and both indexes.
- `vic-results-2022.json`, from `python3 -I scripts/fetch_vec_results.py`: each
  district's 2022 result and any by-election or supplementary election since
  (Narracan 2023 supplementary; Warrandyte, Mulgrave, Prahran, Werribee and Nepean
  by-elections), as party shares after preferences and the winning margin (the
  winner's two-candidate share above 50%). It reads the VEC's final distribution
  of preferences, or its two-candidate count where the distribution stopped early.
  Only the elected member's name is kept; other candidates' names are not.
- `vic-places-2025.json`, from `python3 -I scripts/build_vic_places.py <dir>` over
  the ABS ASGS Edition 3 allocation files (SED 2025, SAL 2021, POA 2021, LGA 2025)
  and 2021 Census mesh block counts: every Victorian suburb, postal area and council
  area split across districts by usual residents. The builder checks that the ABS
  names and regions match the VEC's 88 districts. ABS data is CC BY 4.0.
- `vic-candidates-2026.json`, from
  `uv run python scripts/fetch_vec_candidates.py`: **1,037 candidates**, comprising
  **734 across all 88 districts** and **303 across all 8 regions**. No constituency
  is empty. The [VEC election page](https://www.vec.vic.gov.au/voting/2026-state-election)
  links the [official XLS candidate report](https://www.vec.vic.gov.au/-/media/f487c2abe7274ed4b5bb60daa2b001ad.xls).
  The output's `published` date, **11 November 2026**, comes from that page's
  “Get to know your candidates - published Wednesday 11 November” notice. The
  workbook's own snapshot is earlier: **9 November 2026, 7:58 pm**. The notice date
  records the VEC's dated candidate publication, not an inferred first upload
  time or the OPAX fetch date (12 November).

  Candidate names and full registered party labels come from the XLS
  `Candidates` and `RPP Name` columns; surrounding party whitespace is trimmed.
  Blank party cells remain blank, including independents, unnamed groups
  and ungrouped candidates. Row order is retained. The five-column XLS does not
  carry Council group headings. The eight region nominations pages supply
  `group` (letter, or null for Ungrouped) and `group_name` (blank for unnamed
  groups and Ungrouped) on region candidates only. Each page's complete candidate
  sequence must match the workbook exactly before any output is replaced.
  The hub renders group headings in ballot order and no region candidate numbers;
  district lists keep their numbered ballot order. Each seat links to its own
  VEC nominations page. Browser labels and Worker-rendered pages share
  `portal/public/labels.js` aliases; source JSON keeps registered names.
  Albert Park and Eastern Victoria were checked against the VEC's
  [district ballot order](https://www.vec.vic.gov.au/electoral-boundaries/state-districts/albert-park-district/nominations)
  and [region ballot order](https://www.vec.vic.gov.au/electoral-boundaries/state-regions/eastern-victoria-region/nominations).
  Contact people, telephone numbers, email addresses and locality fields are
  excluded from the JSON. The text is **CC BY 4.0**, attributed **© Victorian
  Electoral Commission**, under the [VEC legal terms](https://www.vec.vic.gov.au/legal).

  Fetching uses `parli.ingest.honest_http.HonestHTTP` and the shared
  `parli/ingest/http.py` identity, serial rate limits, robots checks and refusal
  receipts. On refusal it exits with code 4 and preserves existing output;
  the receipt defaults to `~/.cache/autoresearch/pipeline/source-access.json`
  (`OPAX_SOURCE_STATUS_FILE` can override this). Successfully fetched source
  responses, including the workbook's contact columns, stay in the gitignored
  `portal/private/vec-candidates-2026/` cache. Use `--cache <fresh-directory>` to
  refresh; an existing cache reuses both `election.html` and the linked workbook
  for reproducible offline conversion. It does not discover replacement XLS URLs.
  `uv run python scripts/fetch_vec_candidates.py --groups-only --cache <directory>`
  enriches the existing JSON snapshot using only the eight region pages (plus
  robots.txt when not cached by the client), without requesting the election
  landing page or workbook. Successfully cached region HTML is reused too.
  Every constituency, vacancy count, candidate count and the report total must
  validate before the generated JSON replaces the previous file. The small
  saved XLS test fixture uses invented names only:
  `uv run --with pytest pytest tests/test_vec_candidates.py`. Rebuild with
  `npm run build:vic-election` from `portal/`; the portal tests check that Albert
  Park and Eastern Victoria render the committed candidate lists in source order.

  Registered-name aliases (the site's existing neutral dot applies to minor
  parties; no new party colours are assigned):

  | Registered VEC name | Code | Short label | Dot |
  | --- | --- | --- | --- |
  | Affordable Housing Now – Sustainable Australia Party | SAP | Sustainable Australia | neutral |
  | Animal Justice Party | AJP | Animal Justice | neutral |
  | Australian Citizens Party (Victorian Division) | ACP | Citizens Party | neutral |
  | Australian Democrats | AD | Democrats | neutral |
  | Australian Greens Victoria | GRN | Greens | green |
  | Australian Labor Party - Victorian Branch | ALP | Labor | red |
  | Christian Alliance Party – Reform AU | CAP | Christian Alliance | neutral |
  | Climate Action Now | CAN | Climate Action Now | neutral |
  | Democratic Labour Party (DLP) | DLP | DLP | neutral |
  | Family First Victoria | FFV | Family First Victoria | neutral |
  | Free Palestine | FP | Free Palestine | neutral |
  | I'm Voting to Avoid the Fine | FINE | I'm Voting to Avoid the Fine | neutral |
  | Legalise Cannabis Victoria | LCP | Legalise Cannabis | neutral |
  | Liberal Party of Australia - Victorian Division | LIB | Liberal | blue |
  | Libertarian Party (formerly Liberal Democrats) | LDP | Libertarian | neutral |
  | National Party of Australia - Victoria | NAT | Nationals | ochre |
  | One Nation Victoria | ONP | One Nation | orange |
  | Safety Victoria – Violent Crime Prevention | SAFE | Safety Victoria | neutral |
  | Shooters, Fishers and Farmers Party Victoria | SFF | Shooters, Fishers and Farmers | neutral |
  | Socialist Alliance | SAL | Socialist Alliance | neutral |
  | The Republican Make Australia Great Again | REP | The Republican | neutral |
  | The West Party | WEST | The West Party | neutral |
  | Victorian Socialists | VS | Victorian Socialists | neutral |

  **Party links and the register view.** The table above gives a label its
  short name and dot (`portal/public/labels.js` `PARTY_ALIASES`). Its Victorian
  entries are the registered names and registered abbreviated names on the VEC's
  [register of political parties](https://www.vec.vic.gov.au/candidates-and-parties/registered-political-parties/currently-registered-parties),
  saved by `python3 -I scripts/fetch_vec_parties.py` (one request) to
  `scripts/hubs/vic-registered-parties-2026.json`: names, registration dates and
  abbreviated names only. The register also lists Put Australia First, Save the
  Environment (code PAF), which has no candidate on the 2026 lists. Family First
  Victoria has its own code (FFV) and short label, so it never shares the federal
  Family First's.

  A code is not a finding that a registered Victorian party and a party in the
  parliamentary or money record are one organisation. So a candidate's party
  label keeps its text and links to that party's **register view**
  (`/vic-election-2026/party-<registered name>`, `portal/src/vic-election-parties.ts`),
  the same page for all 24 registered parties: registered name, registration
  dates, abbreviated name, its 2026 candidates by seat in the VEC's order, and
  the VEC source line. It has no receipts, donors, members, bills, colour or
  portraits and no link to a party page, and no party page carries election
  material. A candidate nominated without a party has no party line and no
  link. `portal/test/vic-party-pages.test.mjs` checks all 1,037 candidate rows,
  the one shape of the 24 views, and the label map against the register.

  The app is sent `party: null` for every candidate, with the party as nominated
  on a second line of `name`, because app builds to 1.1.5 turn any `party` into a
  link to their own party screen (`docs/IOS-API-CONTRACT.md`).

**Results checked 17 December 2026.** The [VEC districts](https://www.vec.vic.gov.au/results/2026-results/district-election-page)
and [regions](https://www.vec.vic.gov.au/results/2026-results/region-election-page) indexes showed all seats declared.
Run `uv run python -I scripts/fetch_vec_results.py --year 2026 --cache <fresh-directory>`
to refresh, then `npm run build:vic-election` in `portal`. Add `--offline` to replay cached HTML.
Each seat must agree with its index and ballot. Use the last two candidates in the final
preference distribution. The indicative pair can differ, as in Albert Park.

The app keeps its party-only district results and pinned pre-election members. The public
`/vic-declarations-2026.json` download supplies the elected names for all 96 electorate pages.
Declarations do not establish service dates. Historical lookups omit them. Update the
roster, identity links and service records from Parliament once the 61st Parliament
directory replaces the 60th. Keep the election hub retired.

The build writes the places into a separate `/hubs/vic-election-2026-places.json`,
read only by the hub's "Which seat am I in?" finder. The finder is a plain GET form
(`/vic-election-2026?place=3350`), answered by the Worker without scripts; result
pages are `noindex` and keep the hub's canonical. Until the polls close (6 pm on
28 November 2026 Melbourne, `VIC_ELECTION_POLLS_CLOSE`) the finder matches suburbs,
postcodes, council areas, districts and regions only: no person's name finds a seat,
because the roster names each seat's previous member and no other candidate. The web
finder, the app's `/find` endpoint and the MCP postcode lookup share the one gate in
`findSeats`; roster member names match again, with no deploy, from the close of polls.
Seat names (and member names after the close) match without the places file. All 88 Assembly districts have one roster member and all 8 Council
regions have five, dated to the published roster snapshot.

The VEC's [district list](https://www.vec.vic.gov.au/electoral-boundaries/state-districts)
and [region list](https://www.vec.vic.gov.au/electoral-boundaries/state-regions)
were checked on 10 October 2026. The [VEC boundary review](https://www.vec.vic.gov.au/electoral-boundaries/state-boundary-reviews)
identifies October 2021 as the last state redivision, effective 1 November 2022.
The [EBC final report](https://www.ebc.vic.gov.au/Past-Redivisions/Default.html)
(paragraphs 476, 478 and 479) identifies the Buninyong/Eureka and Eastern
Metropolitan/North-Eastern Metropolitan name changes and nine abolished and
nine new district names. These changes predate this term; there is no 2025
state redivision identified by those sources. No spatial boundaries are copied
or approximated. Each region's 11-district membership uses its VEC page.

The [VEC legal terms](https://vec.vic.gov.au/legal) grant **CC BY 4.0 International**
for website material, excluding images, photographs, videos, branding (including
the VEC logo) and third-party content. The rendered attribution is **© Victorian
Electoral Commission**. Pages paraphrase facts and reproduce names, not maps,
imagery, VEC branding or third-party enrolment projections. The source config
records hashes of the checked pages and EBC report; local source copies are in
`portal/private/growth-vic/`.

The current [VEC timeline](https://www.vec.vic.gov.au/voting/types-of-elections/state-elections)
and [2026 election page](https://www.vec.vic.gov.au/voting/2026-state-election)
put nominations closing at **noon 9 November**, superseding the older draft
service plan's 13 November. The hub now carries the VEC's published candidate
lists on every constituency page. Early voting is 18–27 November
(closed Sunday 22 November); election day is Saturday 28 November. Caretaker
starts at 6 pm 3 November unless Parliament is dissolved earlier, sourced to
the [Victorian caretaker guidelines](https://www.vic.gov.au/guidelines-caretaker-conventions/introduction).

Speech counts retain their exported years. Counts wholly within 2023–2026 are
available term records, without a completeness claim. Counts starting in 2022
cannot isolate the November election cutoff. Mixed federal/Victorian totals are
withheld; members without a count show none. Historical surname
aggregates are not merged. Victorian vote totals cover **2026 only**; their
participation counts can differ from the separately exported detailed division
pages. No division absence is inferred from a missing row. District pages list up to
three of the latest detailed divisions with a recorded question, skipping
untitled "Assembly divided on motion" rows.
Victorian Hansard/divisions have restricted copyright, **no open licence**, as
recorded in `docs/COVERAGE.md`; only existing counts and links enter the hub.

There is no Victorian interests register or state grants export. Federal
electorates are different from state districts, so no federal grant allocation
is made. Since the 13 October usability pass, hub pages drop any section OPAX
can't fill and end with one "About this data" line; these gaps, the speech and
division limits and the licence terms are stated once on the Methods page
(`/methods#vic-election`, in `public/index.html`). “An association does not prove influence”
belongs alongside an actual money-and-politician pairing; the election hub has
no such records, so it does not display the line. The tests derive individual
donor labels with main's `isOrganisationDonor` classifier. A label coinciding
with a validated member name is permitted in that member's roster context;
donor identities, fields and links remain excluded.

The dated, per-constituency export audit and verification record are in
[VIC-ELECTION-2026.md](VIC-ELECTION-2026.md). Screenshots and local HTTP/DOM
checks at 390 and 1280 are retained privately in `portal/private/growth-vic/`.

The hub facts are rebuilt by `npm run build:search` (including `build:hubs`) from
the published bills, divisions, agency profiles and federal grant shards. The
Worker renders those facts at `/sitting`, `/sitting/<monday-date>` and
`/estimates/2026-10`. There is no network acquisition at build or serve time and
no new cron. The generated `portal/public/hubs/` directory is deployed, not
committed. Run `npm run build:search` before tests or a local preview.

`scripts/hubs/sitting-2026.json` also supplies the nightly bills guard's cadence.
`refresh_bills` marks the four remaining reviewed periods; the September archive
does not expand the refresh schedule. Houses govern which bills and divisions
enter each hub. A bill belongs to its introduction week, not every week in which
it has a later stage. Division titles prefer the 2D bill-export title, then the
division export's title/name/question. State divisions are excluded.
The source config links directly to APH's 2026 iCal and its sitting-calendar
page. The iCal was fetched on 10 October and confirms each of these periods
and both cut-off dates; its response hash is recorded in the config.

The sitemap's `hubs` type takes the latest introduced-bill or division date in
each sitting week, or the calendar's `updated` date when the week is empty. The
index takes the latest of its weeks. Estimates takes the latest of its config's
`updated` date and the contract and grant snapshot dates. Hub facts also enter
the existing IndexNow change journal. Published hub URLs with trailing slashes
use bet 1's canonical resolver and redirect in one 301 hop to the no-slash URL,
including combined host/path aliases; unknown periods remain noindex 404s.

## Correction contact

Victorian election pages use the approved corrections email and response wording
above. Federal sitting and estimates hubs retain their optional
`CORRECTION_CONTACT` and `AUTHORISATION_LINE` defaults in `portal/src/hubs.ts`;
configured links are validated and text is escaped. A bare `mailto:` address is
accepted alongside site paths and HTTPS URLs.

## Updating the October estimates program

On 10 October 2026 one request to APH's [Next hearings page](https://www.aph.gov.au/Parliamentary_Business/Senate_estimates/Next_hearings)
returned HTTP 200 using the Firefox user agent from `words_common.py`, as used by
`words_parlinfo.py`. All eight committees said programs were to be finalised.
The config records the response hash, date, URL and result. The local response
copy is in `portal/private/growth-hubs/aph-next-hearings.html`.

1. Fetch the APH page once with the same user agent. Stop if blocked. Record the
   checked date and published program URL; do not infer attendance from a
   portfolio allocation.
2. Edit `scripts/hubs/estimates-2026-10.json`. For each published committee,
   replace `program: null` with
   `{"source_url":"<official program URL>","agencies":["<exact agencies.json name>"]}`.
   Retain `null` for committees without published programs. Check any changed
   committee dates against APH, and update `groups`, `start` and `end` if needed.
3. Update `updated`, `published_status` and `fetch` to describe what was actually
   checked. Keep the portfolio fallback for unpublished committees. Add a
   published agency only if it has a matching agency export; the build rejects
   unknown names. Record an unavailable agency in the review report rather than
   inventing a financial row.
4. Run `cd portal && npm run build:search && node --test test/growth-hubs.test.mjs`,
   then the standard portal gates and inspect both viewport widths. Commit the
   config and source changes for review; follow the normal release process.

## Portfolio and financial coverage

The fallback maps primary bodies from the [Australian Government Organisations
Register](https://www.directory.gov.au/reports/australian-government-organisations-register),
checked 10 October, to matching recorded names in `agencies.json`. It includes
126 distinct exported agencies across all eight committees. Historical names
are not combined with successor departments. The infrastructure department has
functions allocated to two committees: its whole-agency figures appear in both,
with a source note explaining that they are not committee-specific totals.
The communications/arts and transport subsets follow APH's function split.

The section intro defines the period for all agency totals and largest awards.
“Recent” means a rolling twelve-month window ending on each export's own date:
publication dates for contracts, agreement dates for grants. Future agreements,
undated rows and duplicate record IDs are excluded. Contract amendments are
already deduplicated in the agency projection. Grant shards are a sample of
the source register; the page states that counts cover the available exports.
Totals include all exported awards in the window. The largest three carry the
available official notice/award links; a fallback to the source register is
explicitly labelled. The sole grant-agency alias expands NHMRC's acronym in its
recorded name. No donor, party or politician fields enter the estimates
projection. Private grant recipient names are withheld.
The hub does not read donor records. Other SSR, search and sitemap surfaces
retain main's shared `isOrganisationDonor` classifier from `donor-entity.js`.
An agency with zero exported grants in this window says “No grants in this
period”; this is a zero count within the stated export coverage, not missing data.
“Largest recorded awards, by value” orders the three largest exported amounts
in those same dated windows. This is a factual list of agency awards. The
no-rankings rule concerns people and candidates; award labels use no evaluative
language.

The dates shown on model summaries are their generation date, falling back to
the summary's recorded as-of date. Undated model text is withheld. Sponsor links
use the existing validated sponsor resolver and canonical person slugs.
Government bills without a named sponsor show their recorded portfolio. Only a
bill without either field says “Sponsor not recorded”. Each bill has one
introduced-date/house/sponsor meta line; the source line does not repeat its date.
Rows without dated model summaries show no summary placeholder.

## Division coverage

Weeks that have started and have no exported divisions state: “Federal divisions
in OPAX's published record currently run to <date>; divisions held after that
date will appear here once the record is updated.” The date is derived from all
federal records in `divisions/index.json`, including dates outside the configured
hub periods, and saved as `latestFederalDivision`. The published corpus snapshot
(`corpus.json.version`) dates the source line separately; it does not establish
division coverage. Upcoming empty weeks retain the
morning-after-arrival message. A missing export does not establish that no
divisions were held. The date normalization in the build uses the same `day`
helper as week derivation, including a timestamp on a period's final day.

The 10 October investigation found 10,574 federal division shards (6,986 Senate,
3,588 House), both ending on 20 August 2026. Every shard date is `YYYY-MM-DD`;
the 32 index records for 14–17 September are NSW divisions. Federal bill-linked
divisions also stop on 20 August. A read-only check of the local database found
69 federal divisions with votes for 14–17 September in the legacy `divisions`
table (51 Senate, 18 House); `votes.json` also contains September federal bill
votes. `tvfy_refresh.py` refreshes that legacy table, while
`export_division_pages.py` reads `ext_divisions`, which still ends on 20 August.
This identifies a downstream legacy-to-ext projection gap, not a hub date,
timezone or chamber filter error, and not evidence of a TheyVoteForYou lag.
Refreshing that projection belongs to the data pipeline lane. No database or
vote export was changed during this investigation.

“Most active speakers” is omitted: static bill exports contain a capped sample
of 24 bill-linked speeches per bill, not a complete dated speech export for a
sitting week. Deduplicating that sample would still produce a misleading
whole-week count. The hub never asks the knowledge box for it.

The homepage receives no new block. Existing `/bills` and crawl-discovery entry
points provide a focused route into these dated pages; review their use before
adding a homepage entry.

## Senate estimates video

The search on `/video/senate` matches video titles, linked senator names, dates, committee names
and published highlight titles. It searches the catalogue only. Use `?q=26+February+2020` for a day,
`?q=2026-10` for a month or `?kind=estimates&q=childcare` to narrow a search to hearings.
The archive uses the sitting date where known and labels an upload date when that is all it has.
Each hearing counts once even if Parliament published it in parts.

The Senate video archive links to `/video/estimates`. A card opens one committee's hearing day at
`/video/estimates/<ref>`, where the reference comes from ParlInfo. The day's Hansard covers all recording
parts. We don't have verified timestamps for individual exchanges. The player loads only after a click.

To add a round, place its reviewed data in `scripts/hubs/estimates-video/YYYY-MM.json`. Check each YouTube
ID against the Australian Parliament House Streaming Portal (`@AUSParliamentLive`) using public oEmbed
metadata. Save the original title, match the date and committee, and keep the parts in their published
order. Only video IDs and metadata are stored. When the staged manifest lists a hearing as pending, include
just its recordings. These link to Parliament and have no Ask or summary.

For a staged transcript, use local Codex or Claude to write the day summary and three highlights. Record the
turn numbers supporting each highlight and a question the highlight answers. Check attribution, figures,
dates and qualifications against those passages. Recheck the text and turn numbers when Proof is corrected.
Do not send a summary job to Progress, ARAG or OpenRouter.

Run `node scripts/build_estimates_video.mjs` from the repository root and `node --test test/estimates-video.test.mjs`
from `portal`. The offline release build verifies transcript hashes, turn IDs, recording titles and citations.
It generates the catalogue and per-hearing text files under `portal/public/hubs` from the checked-in stage.
The browser sends only a hearing reference and question to the normal Ask endpoint. Suggested questions use
the saved highlights. Other questions use the existing guarded OpenRouter writer with passages selected
from that one hearing. No records from the wider search or Ask cache enter that answer.
