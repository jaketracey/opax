# Opax analytics

GA4 property: [Opax — opax.com.au (553404458)](https://analytics.google.com/analytics/web/?authuser=1#/a136135810p553404458/reports/intelligenthome), under the Noice account.
Web stream `15743497973`, measurement ID `G-EGY7Y5VTEQ`.
GTM container `GTM-PNDM87LW` delivers `https://opax.com.au/ga.js?v=20260909-1`
on Initialization — All Pages, using a Custom HTML tag containing only the
external script element. The adapter is audited and built in this repository.
Do not add a second Google tag or enable enhanced measurement: the adapter
configures GA and manually forwards page views and the allowlisted events.
The adapter queues its gtag commands in its own `window.opaxGaLayer` (loaded as
`gtag/js?id=…&l=opaxGaLayer`), not in GTM's `dataLayer`: GTM acts on any `config`
command it finds in `dataLayer` and loaded the Google tag a second time
(`gtag/js?…&cx=c`, ~160 KB per page) until 12 October 2026.
The older Opax AI property (opax.ai) is a separate product and is not used.

PostHog project: [Opax (507367)](https://us.posthog.com/project/507367).
Reporting timezone: Australia/Melbourne. The project token in
`portal/analytics/index.js` is public and write-only, never a personal API key.

The browser sends events through `https://opax.com.au/ingest/` on the existing
`opax-portal` Worker. `src/posthog.ts` routes ingestion to `us.i.posthog.com` and
`/static/*` and `/array/*` to `us-assets.i.posthog.com`. Destinations are fixed;
site cookies, Authorization, referrers and upstream Set-Cookie are not forwarded.
For ingestion (not assets) the proxy does forward the reader's address: it sends
`CF-Connecting-IP` as `X-Forwarded-For` to PostHog's US ingestion service (since
10 September 2026), so events are located at the reader rather than at the
Worker's egress. Only the body, content type and encoding, Accept and User-Agent
go with it.
Cross-origin browser submissions are rejected; redirects are not followed;
ingestion responses are never cached. The frontend SDK is bundled locally,
so the existing self-only script/connect CSP requires no extra host exceptions.

`analytics/events.js` is the shared privacy boundary. All `opax:analytics`
producers, including async outcomes, pass through `cleanEvent` before delivery
to the Google dataLayer (nested `opax` properties) and `opax:measured` consumers.
PostHog works independently of GTM. GA replays the first 100 buffered events
if its adapter arrives late, then subscribes once. Initial visits and SPA path
changes produce one view; query-only focus/filter/step changes do not inflate
page views. Search activity is represented by its explicit lifecycle events.
GA uses `page_view`; PostHog uses `$pageview`. Both receive page context and the
same explicit custom event names. GA uses a fixed page title. On arrival, the only allowed external referrer
is an HTTPS origin from the reviewed search and social list in
`analytics/privacy.mjs`. It receives no external path, search words or fragment.
Later virtual views use the previous templated OPAX path. The first view carries
only an approved combination of campaign source, medium and name, even when GTM
loads after navigation. Google signals and advertising personalization are off.

`page_family` on a view distinguishes an Ask entry from a search and separates
Victorian seats from other electorates without naming a seat. Query-only
changes do not create another pageview. Compare eligible sessions using
[weekly growth metrics](GROWTH-METRICS.md).

| Event | Meaning |
| --- | --- |
| `$pageview`, `$pageleave` | Initial visit, SPA route changes, session duration |
| `opax_ask`, `opax_search` | Ask/search form submission |
| `opax_ask_started`, `opax_ask_completed`, `opax_ask_failed` | Full answer lifecycle, including streamed answers and fallbacks; duration, source count, cancellation. Started includes `page_type`. |
| `opax_ask_followup_click` | Select an answer-derived follow-up: `{position, kind}` only; one-based position 1–4 and kind `speech`, `vote`, `recent`, `compare` or `detail`. No question text or subject name. |
| `opax_module_click` | Landing-module link or question submission: `{module, page_type, position}`; categories and placement only |
| `opax_search_started`, `opax_search_completed`, `opax_search_failed` | Search lifecycle; duration, page, filter count and result counts |
| `opax_source_open` | Activate a link to a document, report or reviewed official destination. Only its category and placement are recorded here. |
| `opax_citation_jump` | Jump to a citation within the answer. Excluded from source opens. |
| `opax_chip` | Select a suggested question/search |
| `opax_game_open` | Open an exploration tool |
| `opax_outbound` | External hostname, placement, and fixed partner identifier for footer links |
| `opax_money_view` | Select connections, receipts, contracts or grants |
| `opax_journey` | Open, select focus, play, pause, step, reach final step, exit; lens and step counts only |
| `opax_map_action` | Apply filters, open records, focus a record or export connections; no selected names |
| `opax_community_open` | Follow a public link to community; navigation/footer placement |
| `opax_download`, `opax_export` | Download a resource/export; export format and row count |
| `opax_app_prompt_view`, `opax_app_prompt_tap` | The app prompt was shown, or its App Store link was followed: `{page_type}` only (see "App prompt" below) |

No raw questions, search strings, answers, titles or postcodes are sent. Error
reports go to PostHog only, scrubbed as described under "Error reports" below.
URLs have query strings and fragments removed, including legacy hash routes.
Only explicitly allowed categories and counts are accepted. SDK referrer, initial
URL, search and person-property enrichment is removed before send. Of the
campaign parameters, only `utm_source`, `utm_medium` and `utm_campaign` are kept,
and only when in the short lists used by OPAX. These include the platform and
story labels, the medium `social`, and `daily_record` or `bio_link`.
Instagram and Facebook often send no referrer. `utm_content`,
`utm_term`, click ids and any free-form value are dropped (since 2026-09-26).
PostHog's `$session_entry_*` copies follow the same rule (entry pathname through
the same path allowlist), every ad click id posthog-js collects (`igshid`,
`ttclid`, `li_fat_id`, `gad_source`, `gbraid`, …) is dropped, and so is any
`title` property: until 2026-09-26 an unprefixed `title` carrying the page
title (which names a reader's search, "Search: … · OPAX") reached PostHog.
There are no accounts to identify; anonymous IDs support session/funnel analysis,
but person profiles are disabled. Do Not Track is respected. IP addresses are
**not** disabled: `ip: false` in `analytics/index.js` has no effect in posthog-js
1.427.2 (the SDK logs that the option does nothing), and the proxy forwards the
address as above. Whether PostHog keeps it after the location lookup is the
project's "Discard client IP data" setting, which is not in this repository.
The SDK also sends the browser details it collects (browser and version, OS,
device type, screen and viewport, language, time zone, referring domain) and
keeps its identifier in a one-year cookie plus local storage; that cookie also
holds the full first-visit URL, which `beforeSend` strips from events. Session replay, generic DOM autocapture, console error capture, surveys
and remote feature flags are disabled to keep private questions out of telemetry.
The shared event allowlist and Do Not Track gate apply to both systems. GA4
Enhanced Measurement is disabled at the stream level so automatic search,
form, history and outbound events cannot bypass the allowlist. Community
pages continue to load no analytics: sign-in, accounts and private reading
activity are not instrumented.

Capture is enabled only on `opax.com.au` and `www.opax.com.au`. Local development
and workers.dev previews do not send production analytics.

## Error reports

Since 13 November 2026 PostHog receives `$exception` events for uncaught errors
(`window.onerror`) and unhandled promise rejections. `console.error` is never
captured. GA receives no errors. The client sets the whole policy itself, so the
project's Error tracking "Exception autocapture" setting does not change it:
`capture_exceptions` is an object with every field set (an object makes
posthog-js 1.427.2 ignore the remote setting, and fields left out are off),
`error_tracking.captureExtensionExceptions` is `false`, and exception steps are
off. The hooks (`posthog-js/dist/exception-autocapture`) are bundled into
`analytics.js` because external script loading is disabled.

`cleanException` in `analytics/privacy.mjs` runs inside `beforeSend`, after the
same automated-browser check and URL scrubbing as every other event. It drops:

- errors with any stack frame in a browser extension (`chrome-extension:`,
  `moz-extension:`, `safari-extension:`, `safari-web-extension:`,
  `ms-browser-extension:`);
- errors whose located frames are all on other origins (no frame on
  `opax.com.au` or `www.opax.com.au`), and bare cross-origin `Script error.`;
- events with no `$exception_list`.

It keeps only `$exception_list`, `$exception_level` and a plain
`$exception_fingerprint`; every other `$exception*` property (steps, sources,
SDK copies of the message) is deleted. Each exception (at most 5) keeps `type`
(an identifier, otherwise `Error`), `value`, `mechanism` (`type`, `handled`,
`synthetic`) and `stacktrace.frames` (at most 50): `platform`, `function`,
`in_app`, `lineno`, `colno`, `chunk_id`, and `filename` only for frames on
OPAX's own origin, as origin plus path (a script path as is, a page path through
the page-view allowlist). The message has quoted text replaced with
`<redacted>`, query strings and fragments removed (including `%3F`/`%23`), a
rejected or thrown non-error value redacted unless it is a plain literal, and is
capped at 200 characters.

## Page paths

`page_path` and `$pathname` hold a route pattern, never the real address:
`/subject/person/[slug]`, `/bill/[id]`, `/doc/[slug]`, `/sitting/[id]`,
`/estimates/[id]`, `/vic-election-2026/[id]`, `/audit/[id]`, `/instrument/[id]`,
`/report/[slug]`, `/official-reports/royal-commissions` (one name per fixed collection), `/reports/[slug]`,
`/reports/[slug]/s/[n]` and the money patterns (`/money/receipts/[id]`,
`/money/grants/[jurisdiction]/recipient/[id]`). The money section's second segment is one of its four
views (`receipts`, `grants`, `contracts`, `explain`); any other word there is a typed address and is `/other`. Pages with fixed addresses are
named as they are (`/ask`, `/terms`, `/register/vic-gifts`, `/video/senate`).
A bare page (`/ask`, `/search`, `/about`) matches only itself: any text after
it, in the address or a hash link, is `/other`, so a typed or shared link never
puts its words into a page path. `/other` is for paths that are not a page. Patterns live in
`portal/analytics/privacy.mjs`; `portal/test/analytics-routes.test.mjs` reads the
Worker's route table (`matchSeoRoute`: its kinds, the addresses it spells out,
directory kinds and grant jurisdictions), the Worker-first page list in
`wrangler.jsonc`, the html pages in `portal/public` and the app's views, so a
new route without a pattern fails the test.

## Build, test, deploy

From `portal/`:

```sh
npm ci
npm run build:analytics
node ../scripts/stamp_assets.mjs
node --test test/analytics.test.mjs test/posthog-proxy.test.mjs
npm run check
npm run deploy
```

Node 22.18+ is needed for the proxy test's native TypeScript stripping. For
`npm run check`, `.dev.vars` must contain the existing `ARAG_KB_ID` and
`ARAG_KB_TOKEN` names (placeholders suffice for type checking, not API use).
`npm run deploy` rebuilds analytics and stamps all entry assets. Never deploy
an unstamped shell. Runtime ARAG secrets remain on the Worker.

Verify a normal browser visit in PostHog Activity: `$pageview` should have
`app=opax`, `environment=production`, and a query-free `$current_url`. Click to
another section, then back: each navigation should add one view. Network traffic
should go to `/ingest/i/v0/e/` (or `/ingest/e/`), with no direct PostHog host.
Search and ask completion/failure events should appear after the corresponding
operation finishes. A useful funnel is pageview → search completed → source open;
for answers use ask started → ask completed, excluding cancelled failures.

## Partner attribution and reports

The Progress Data Platform and CorpusKit footer URLs contain
`utm_source=opax&utm_medium=referral&utm_campaign=powered_by&utm_content=footer`.
Their receiving sites can attribute these referrals; Opax records an outbound
click with `partner=progress_agentic_rag` or `partner=corpuskit` and
`placement=footer`. A click does not imply a conversion on the other site.

Use GA event-scoped dimensions `page_section`, `action`, `lens`, `partner` and
`placement` to break down flows. Ask/search outcomes include durations and
counts without question text. For journeys, filter `opax_journey` by action:
`opened` → `focus_selected` → `played` → `completed`; completion means reaching
the last step, including manual navigation. Individual users may replay a guide.

The PostHog dashboard's former generic autocapture funnel is replaced with
`opax_search_completed` → `opax_source_open`. Other useful comparisons are
`opax_ask_started` → `opax_ask_completed` and outbound clicks grouped by partner.

When changing the GA adapter, rebuild `public/ga.js` and update the GTM loader
query version after deploying the tested file. Never paste a Google tracking
snippet into the page shell in addition to this tag.

## Landing-page modules

`opax_ask_started` keeps `from_section` and adds `page_type`. The type is the
originating record page when a landing module opens `/ask?q=…&from=person` or
`from=bill`; otherwise it is the current page type (`person`, `bill`, `supplier`,
`agency`, `party`, `donor`, `electorate`, `topic`, `campaigner`, `grant`, `ask`,
`chat`, `search`, `reports`, `money`, `doc`, `discover`, `explore`, `declared`,
`home`, `index` or `other`). Only person/bill/supplier origin categories are
accepted from the URL. The question and URL parameters are never sent.

`opax_module_click` has `{module, page_type, position}`. Modules are `ask`,
`latest_bills`, `declared_interests`, `sitting_speeches`, `party_votes`,
`sponsor_bills`, `agency_suppliers`, `agency_grants` and `donations_register`.
`position` is the module’s reserved, one-based position in the landing journey,
not a pixel coordinate or the clicked row: person Ask/bills/interests/speeches
are 1/2/3/4; bill Ask/votes/sponsor bills are 1/2/3; supplier other
suppliers/grants/donations register are 1/2/3. Missing records leave gaps.

`next` is the “Next in the record” block (`portal/public/next-steps.js`): a short list
of the pages a record leads to, drawn from the record the page has already loaded.
Its `position` is always 1 and its `page_type` is the template word only (`doc`,
`supplier`, `recipient`, `vic-election`, `person`, `electorate`, `bill`, `sitting`),
never which record was open or which row was clicked.

The shared click listener emits once for every link within a module, including
seeded questions, originals in its SourceLine, and modified clicks. Middle-button openings use `auxclick` with button 1;
primary and keyboard openings use `click` with button 0. The paths are disjoint,
so a middle opening produces one module event. Submitting
the module’s editable question emits one module event from the form handler.
Navigation does not emit another module event. Answer requests alone emit
`opax_ask_started`, once per lifecycle (stream/fallback/retry rules are
unchanged). Module clicks can also produce the existing source/outbound event;
those describe different actions and should not be summed as module clicks.
Do Not Track and the shared property allowlist apply to both events.

## Person overview answers and follow-ups

`opax_ask_completed` adds the boolean `is_overview_intent`. It is true for a
broad request about one parliamentarian's speeches, themes or views; targeted
position questions, recent-speech questions, comparisons and other answers use
false. It comes from the finished Worker payload, including cached and streamed
answers. `opax_ask_started` still includes `page_type`, with one event per answer
lifecycle, including a chip-submitted question.

Every answer's follow-up buttons emit `opax_ask_followup_click` once on activation,
before submitting the full question to Ask. Its only supplied properties are
`position` (one-based 1–4) and `kind` (`speech`, `vote`, `recent`, `compare`,
`detail`). The shared privacy boundary rejects other kinds, out-of-range positions,
question text and names. Existing generic generated questions use `detail`.
Do Not Track applies as before.

Compare completed overview answers with the timing of the next Ask start, and
compare chip positions/kinds with answer completion and source opening. An
immediate second Ask is a proxy for an unsatisfying first answer: the events
cannot identify a typed “what else” because they carry no question text. The
saved conversation text is not an analytics input.

## App prompt

Since November 2026 the banner at the top of each page (`portal/src/app-banner.ts`,
`portal/public/app-banner.js`) words its line for the page on the nine page
types people most often arrive at: "Follow this member in the app", "Track this
bill in the app" and so on. Two events measure it, and they are the only
analytics change that came with it:

| Event | When | Properties |
| --- | --- | --- |
| `opax_app_prompt_view` | The worded line is shown, once for each page load | `page_type` |
| `opax_app_prompt_tap` | Its App Store link is followed (click, keyboard or middle button) | `page_type` |

`page_type` is one of `document`, `supplier`, `grant_recipient`, `ask`,
`vic_district`, `member`, `electorate`, `bill` or `donor`; any other value is
dropped by `cleanEvent`. No id, slug, name, question or search words are sent.
Like every event, both pick up the page's route pattern (`page_path`, for
example `/subject/person/[slug]`) and `page_section`, pass the Do Not Track and
automated-browser gates, and go to PostHog and GA4 through the same allowlist.

What is not measured:

- The general line ("OPAX is on iPhone and iPad. Get the app") on desktop and
  on other pages. Its link is counted, as before, only by `opax_outbound`
  with `host=apps.apple.com`. The worded link sends that event too.
- Dismiss.
- Apple's Smart App Banner, which Safari on iPhone and iPad draws from the
  `apple-itunes-app` tag on the same pages except Ask. It runs no script of
  ours. Where it shows, the worded line does not, so neither event fires there.
  Ask has no tag, so Safari gets the worded line there and both events apply.

Two values are kept in the browser's local storage and never sent:
`opax-app-banner-dismissed` (Dismiss was pressed) and `opax-app-prompt-seen`
(the worded line has been shown once, so later page loads leave it out).

The App Store links carry one fixed campaign token for each page type, never
one per visitor: `ct=web_<page_type>` on the worded link and
`ct=web_<page_type>_safari` in the Smart App Banner, so App Store Connect can
report installs by page type. Apple only reports campaigns when the link also
carries the provider token (`pt`) from App Store Connect. That is the Worker
variable `APP_STORE_PROVIDER` (digits only, in `wrangler.jsonc`); until it is
set, the links carry no `pt` at all.
