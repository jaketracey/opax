# Opax social publication

The production Worker prepares one source-based edition per Melbourne calendar day.
X: https://x.com/OpaxAustralia (account ID 2099044188113485825).
Facebook: https://www.facebook.com/OpaxAustralia/ (Page ID 1322885877574835).
Instagram: https://www.instagram.com/opaxaustralia/ (professional account ID
17841433372413296, linked to the Opax Page).
Facebook and Instagram API publishing was verified on 13 September 2026, and both
channels are enabled. X still needs its four posting credentials installed.

## Editorial approach

Rotate politician statistics, bills, individual grant awards and topic reports.
Lead with a concrete number or an explanation of what a bill changes. Count only the records collected by Opax and
avoid describing an old report as current. Link to the exact source page. Bill
captions identify machine-written summaries and invite readers to check official
sources. No model runs at posting time; source data and summaries can still contain
errors, so they are not a guarantee of factual accuracy.

X gets concise copy within 280 characters; Facebook gets a longer caption and a
clickable link; Instagram gets the matching JPEG as the portrait card (1080 x 1350,
`?format=portrait`, the same data stood upright so the feed and grid do not crop
it), a longer caption and a link-in-bio instruction. Set Instagram's profile link
to https://opax.com.au. Share images use the same metadata and fonts as the page,
including bill-specific cards; the page's own og:image stays landscape. X/Facebook
links include platform-specific UTM attribution. Do not tag unrelated people, send
DMs, automate replies, or imply a funding relationship proves wrongdoing.

The first schedule is 22:00 UTC (08:00 AEST / 09:00 AEDT). Checks at +5 and +10
minutes finish an Instagram container that is still processing. They do not resend
successful posts. A container still pending after the third check is held for
operator review (`review_required`); the following day is a new edition.

## The week and the grant kinds (live from 30 Sep 2026)

The rotation is planned by Melbourne weekday (`WEEK` in `src/daily-post.ts`), so three
days of seven are public money and no kind runs two days running:

| Sun | Mon | Tue | Wed | Thu | Fri | Sat |
|---|---|---|---|---|---|---|
| bill | program | politician | grant | bill | largest | topic |

Friday keeps the monthly largest-grants edition. Once it has run, the composer
looks for a major contract and then a grant. Saturday looks for a company
donation when topic reports are unavailable. The regular fallbacks still apply
when no eligible records remain. Both formats support `--kind` in local previews.
The released v1 app cannot open these two new link types. Its latest edition and
widget keep the most recent compatible edition. The website and social accounts
can open both records through the usual links.

- **Contract awards** use reviewed single-supplier notices in `social/contracts.json`.
  Select the highest unfeatured amount of at least $10 million with an award
  date in the 30 calendar days ending on the edition date. Verify GST, total
  value, supplier, project scope, procurement method, bid count and date against
  the original Tasmanian notice. Exclude variations, panels, announcements and
  estimates. The matching OPAX record and share image use the same disclosure ID.
- **Donations** use selected company gifts from `social/donations.json`. Identify
  the reporting year and party branch. Match each AEC party return marked
  Donation Received to a unique entry in Donations Made for the date and count it
  once. Keep gifts to different parties together. Check the AEC download with
  `python scripts/verify_social_donations.py /path/to/AllAnnualData.zip` before
  refreshing. Catalogues expire 365 days after publication. The full OPAX profile
  may include other types of receipts.

- **`program`: "Where did the money go?"** One place-based grant program: its total, how
  the awards were chosen, and its dollars by the party holding the seat on each grant's
  date against the share of House seats each group held on those dates, then the seats
  with the most, time to the next election and the largest recipients. Link:
  `/money/grants?jur=federal&program=<key>`, whose program view shows the same figures
  ("By the party holding the seat") and a program-specific share card (`x-opax-card`).
  Labor, the Coalition and the crossbench always appear together, in that order, in the
  same words whichever government awarded the money. The two governments' programs
  alternate week by week (`programEraFor`); when one government's list is exhausted the
  day goes to another kind, never to the other list.
- **`grant`: "Follow the grant"** (the existing award kind). The X text now leads with the
  amount and the record's own purpose ("$10m grant for the redevelopment of the Kogarah
  War Memorial Pool") without GrantConnect's "The project will deliver" opening, then the
  recipient, and the selection process when the award's detail page records it ("No open
  round: closed, non-competitive.").
- **`largest`: the month's largest grants.** The largest awards to organisations whose
  agreements started in the latest complete month, one per recipient. A month is complete
  21 days after its last day (the publication deadline). No seats: the largest awards go
  to national bodies whose postcode is a head office. Link:
  `/money/grants?jur=federal&largest=YYYY-MM` (`public/grants-largest.js`).

`npm run build:social` writes the files these read, from files the site already
publishes (`scripts/build_social_catalog.mjs`, pure functions in
`scripts/social_grants_lib.mjs`, tests in `test/social-grants-catalog.test.mjs`):

- `social/programs.json`: every program told by seat. Eligible: a federal program whose
  file lists every award, whose top GrantConnect category is place-based (Regional
  Development, Recreation and Sport, Infrastructure, Local Government, Rural Development,
  Community Safety, Heritage, Commemorative), with at least $20m, half its dollars placed
  in a seat, eight seats, no seat above half, and mostly local recipients. Service
  programs are excluded on purpose: their awards map to a provider's head office, so a
  seat split would say where charities and health bodies are registered (Emergency Relief
  would read 97% Labor seats for that reason alone). Eight programs qualify as of the
  21 Sep 2026 export: five awarded mostly under the Coalition, three under Labor.
- The member and their party on a grant's date are the program file's own (`holder`, `bloc`:
  export_grants.py reads dated party periods from the electorates release, fixed 29 Sep 2026),
  so the post and the program page read one set of figures; the program view adds the
  three-group block from this file.
- The share of seats is each group's share of the House on each grant's date, weighted by
  the grant's value, counted from the electorates release by the same rules as the export
  (a Speaker holds the seat; the campaign after a dissolution stays with the last member; a
  vacancy holds nobody). Percentages are whole numbers that add up to 100 (largest
  remainder), computed once in the build so the post and the page cannot disagree.
- `social/grants-largest.json`: twelve complete months, ten recipients each, from every
  listed recipient's 40 largest awards and every listed program's 600 largest. A large
  award to a recipient with 40 larger ones, in a program outside the top 500, would be
  missed; the page says what the list is drawn from.

The grants export is monthly (first Sunday), so these files move once a month; a "this
week" format would need a weekly export of recent awards.

## Then and now

The Tuesday member slot looks for two federal speeches by the same identified
speaker in the same chamber, at least a year apart. Both transcripts contain the
same search phrase. The quotes can use different words. The newer sitting must
be in the 42 calendar days ending on publication day. The most recent eligible
day wins, with seeded selection for ties and the normal 90-day subject exclusion.
If neither a fresh reviewed pair nor an eligible speaker is available the ordinary
rotation continues. The two speeches are examples. Never infer a policy reversal
or generalise these phrase counts to the person's parliamentary record.

`node scripts/build_social_speeches.mjs --refresh --if-newer` runs in the nightly
job against the last published federal cutoff. It searches OPAX for housing
supply, public housing, renewable energy, negative gearing, interest rates and
aged care, then checks the full records, attribution, member IDs and Parliament
day links. Failed refreshes retain the previous export with its original dates.
`--check` is offline. Set `OPAX_SOCIAL_SPEECHES=0` to skip this refresh.

To review candidates in `portal/public/social/speeches.json`, open both OPAX
links and the full chamber record. For each extract check the exact speaker,
the date and the surrounding paragraphs, including any quoted material read
into Hansard by the member. Choose a complete, self-contained sentence or two
in the member's own voice with at most 25 words and 200 characters. Leave out
a pair when attribution or context is doubtful. Never silently edit a quote.

Add the reviewed text, speaker, XML name, full contribution ID and proof flag
to `scripts/social_quotes.json` keyed by speech slug. Verify with
`python -m scripts.verify_social_quotes /tmp/opax-chamber-days --download`.
Omit `--download` to check a local XML cache. Run
`node scripts/build_social_speeches.mjs --refresh` and inspect the resulting
diff. The exporter checks the contribution ID, speaker and verbatim text against
OPAX. Only a pair with **both** excerpts reviewed can become a quote edition.
Keep the speaker, source, date, proof status and attribution with the excerpts.

## Carousels

Facebook and Instagram use 1080 × 1350 feed slides and 1080 × 1920 Story frames.
The calendar rotates navy, light paper and full-bleed photography. The edition
stores the chosen style so all its renders match. The photo variant needs an
approved cover photo. Otherwise the composer uses navy or paper, with a large
award value for grants. Member comparisons use the actual chamber and a portrait
from the OPAX identity map when available. The opening card quotes the newer
speech, the next quotes the earlier one, and the final card links both records.
Long captions contain both quotations. Short channels keep whole sentences and
can carry just one quotation when space is tight.

Preview locally from `portal/` with
`npm run preview:social -- --date 2026-12-22 --out /tmp/opax-preview`.
Add `--theme navy`, `--theme paper` or `--theme photo` to compare treatments.
`--speaker "Henry Pike"` restricts the preview to that eligible quote pair.
The preview uses local exports with no live delivery history or remote topic
labels. It renders both image sizes and channel copy without any delivery calls.

The slide contract and photo checks live in `src/story.ts`. The composer
`src/daily-post.ts` writes the slides, `src/og.ts` draws them and
`src/social-publication.ts` handles publication. Existing single-card posts
still work. The final source address breaks at path or query boundaries.

The optional “Who it touches” slide keeps the bill summary’s full description
of the affected group. The photo and type shrink to leave room for exceptions
and any speech reference. If the statement still cannot fit, the composer skips
that slide. Already stored editions keep their original wording.

Background photographs come only from `public/social/photos.json`, a catalogue a person has
approved: the file, author, licence, Commons page and the credit line drawn on the
slide's foot and repeated in the caption. Accepted licences are CC0, public domain,
CC BY and CC BY-SA (the decision to accept ShareAlike was taken on 14 September
2026; the composed slide is offered on the same terms). The catalogue lists photo
ids by subject (`grant:GA34203`, `person:Bob Katter`) and by kind (`bill:senate`,
`bill:representatives`, `politician`, `topic`); the composer takes the subject's
own photographs first, then the kind's. With no approved photograph the cover is the
engraving card and the story still runs. `node scripts/propose_social_photos.mjs
search "<query>"` lists what Wikimedia Commons has for a subject with its licence;
`… approve "<File:…>" --id <slug> --subject <id> | --kind <kind>` downloads the file
at 1200px into `public/social/photos/` and writes the catalogue entry. The Worker
never posts a photograph that is not in the file.

The same edition also goes out as stories. `instagram_story` and `facebook_story`
are channels of their own (flags `INSTAGRAM_STORY_ENABLED`, `FACEBOOK_STORY_ENABLED`),
run after the feed posts so the tray mirrors the day's carousel. A story is at most
five frames (`STORY_FRAMES_MAX`): the cover and the source always, and between them the
first number, the picture and the cross-reference, chosen by `storyFrames()` in
story.ts. Frames are the same slides drawn at 1080 x 1920 (`?format=story`, answering
`x-opax-format: story`) inside a 250px band top and bottom that Instagram's own
controls cover. Stories carry no caption and the API cannot add link or poll
stickers, so the source slide's address is the only pointer. Each frame is its own
container (Instagram) or unpublished photo then Page story (Facebook), and the
receipt's `progress` column records the ids published so far and the frame in
flight, so a run that finds a frame still processing (`preparing`) resumes at that
frame and never repeats one. `post_id` holds every frame's id, comma-separated.
Migration 0007 rebuilds `social_deliveries` for the two channels and the column.

Slides are served at `/og/story/<date>/<n>.jpg` from the frozen edition (or, for a
date with no stored edition, from the same composition the preview shows), each
answering `x-opax-story: <date>/<n>` and `x-opax-format: portrait`. The publisher
preflights every slide before any write and records `Story slide unavailable` for
that channel if one does not answer; X still posts. Instagram's receipt records the
carousel's parent container so a run that finds it still processing resumes the
same container at the next check without recreating the children. Facebook's
photos are uploaded unpublished and attached to one feed post, so an interrupted
run leaves nothing visible. A Meta write that carries an image URL is answered only
after Meta has fetched the image, so those calls are given 90 seconds (reads keep
20); a call that still runs out is recorded as `Provider timeout`. A container still
processing is read again after 10 and then 20 seconds before the run leaves it for
the next tick (Meta advises reading a status about once a minute, for at most five
minutes); a run already three minutes past its start reads once and does not wait.
When Meta refuses a publish as not ready (`Provider HTTP 400 code 9007/2207027`,
"The media is not ready for publishing") even though the container read `FINISHED`,
nothing was published: the delivery keeps the container and stays `preparing` for
the next tick, at most twice.

A run leaves a container for the next tick, still processing or refused as not
ready, only when that tick is sure to read the row. The run must be the 22:00 or
22:05 UTC run under its own date, and the wall clock when Meta's answer arrives must
be more than a minute before the next tick: before 22:04 for the 22:00 run, before
22:09 for the 22:05 run. The next tick passes over a row that is still `sending`,
and after 22:10 no tick comes for that date. So a run that ran long or started late,
the 22:10 run, a third refusal, and an operator's run at another time or for another
date all hold the delivery as `review_required`, with `Instagram container still
processing` or the refusal's code. A held row is never retried, an operator's run of
yesterday's date included. A container that reads `PUBLISHED` when the run comes to
publish it (a refused publish went through after all) is never published again;
Meta's container names no media id, so the delivery is held for review as
`Instagram container already published`.

## Source selection and refresh

Politician captions include top topic shares when available. The denominator is
labelled speeches and labels can overlap. Topic comparisons use completed years
only and describe the collected records, not changing levels of political activity.
Bills must have a usable summary and a non-future introduction/passage date within
a year; selection favours the newest unfeatured records. Exposure drafts are not
assumed to remain open for consultation.

`npm run build:social` builds `public/social/grants.json` from published federal
recipient shards. Both deploy scripts include this step. The shortlist retains
organisation awards with descriptions and direct GrantConnect source links.
Publication chooses from the newest eligible awards with agreement start dates in
the preceding 120 days. These are start dates, not announcement dates. Award values
are not payments. A recently featured recipient is skipped even for a new award.

Grant URLs use `?award=GA…` to show the exact award above the recipient overview.
The page and share-image canonical URLs retain that award identifier; the publisher
checks the image's award identifier before posting. Missing or mismatched awards
fail closed. The share-image version is 4.

## Connection

X requires the four Worker secrets X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN and
X_ACCESS_TOKEN_SECRET. The app needs Read and write permissions (no DMs or email).
The configured X_ACCOUNT_ID and X_USERNAME must match GET /2/users/me before any
write. API access uses prepaid credits; the old free-tier instructions are obsolete.
At the published 13 September 2026 rates a URL post is US$0.20, plus identity reads:
https://docs.x.com/x-api/getting-started/pricing. Verify the console rate and balance.

Facebook requires FACEBOOK_PAGE_ID and a FACEBOOK_PAGE_TOKEN for that Page.
The app needs pages_manage_posts, pages_read_engagement and pages_show_list, with
CREATE_CONTENT access. The token's /me ID must match the configured Page.
Instagram requires a professional account, INSTAGRAM_ACCOUNT_ID,
INSTAGRAM_USERNAME and INSTAGRAM_ACCESS_TOKEN, with instagram_basic and
instagram_content_publish via Facebook Login and appropriate access to the linked
Page. Account/app roles and Meta review requirements must be satisfied. We use
Graph API v25.0. Check token expiry and complete any Page publishing authorization.

The installed Meta Page token was verified for this app, Page and Instagram account
on 13 September 2026. It has no fixed token expiry; Meta reports data access expiry
on 12 December 2026. Revalidate and renew authorization before that date, and after
any account, password, app-role or Page-permission changes. Only the Opax Page and
@opaxaustralia were selected in the publishing authorization. Inbox access is off.

Install credentials using Wrangler's secure prompts or a mode-0600 JSON file with
`npx wrangler secret bulk /secure/path/credentials.json --env=''`. Never put secret
values on command lines, in logs, in Git, or in this document. Store only the listed
social secrets; the operation must preserve other Worker secrets.

Set FACEBOOK_POST_ENABLED / INSTAGRAM_POST_ENABLED to "true" only after identity,
permissions and a live test are verified. Each defaults to false. X uses
DAILY_POST_ENABLED. Staging always refuses publication. Configure brand account IDs
and names in wrangler.jsonc; never connect a personal account as a substitute.

## Read the published editions

The [weekly editorial review](GROWTH-METRICS.md#weekly-editorial-review) covers how to connect selected editions to fuller explanations and check aggregate engagement.

[Daily editions](https://opax.com.au/editions) lists the latest stories, with
a monthly archive at `/editions/YYYY-MM` and stable pages at
`/editions/YYYY-MM-DD`. The [RSS feed](https://opax.com.au/editions/rss.xml)
uses the dated page as its permanent identifier. It lists up to 31 editions
with the headline, date, source and a direct link to the record. It omits
captions, delivery details and campaign parameters.

These pages read the publication journal. A frozen edition needs a confirmed
`posted` receipt with a post ID, and its Melbourne date must have arrived.
Each edition appears once across all channels. The web page shows the longer
public copy only after a Facebook or Instagram feed post. It omits withdrawn
reports and personal donor profiles. The `/today` bio link continues to open
the latest confirmed record with campaign tags.

## Delivery records and operation

Apply migrations before deploying: `npx wrangler d1 migrations apply COMMUNITY_DB
--remote --env=''`. Migration 0005 adds social_editions and social_deliveries.
The edition is frozen in D1 so every channel uses the same copy. A primary key on
(date, channel) atomically claims each delivery. Successful channel receipts do not
block unfinished channels. The previous X runner's KV sent keys are respected.
Recently published subjects are excluded for 90 days; an exhausted category falls
through to another, never silently repeats an excluded subject.

- Preview: `/api/daily-post/preview?date=YYYY-MM-DD` (no posting; returns frozen
  copy when available and per-platform captions/image URLs).
- Optional `&kind=bill`, `politician`, `topic`, `grant`, `program` or `largest` previews that category.
- Operator run: `POST /api/daily-post/run` with `Authorization: Bearer $DAILY_POST_OPERATOR_SECRET`
  and a JSON body `{date, kind?, subject?, channels?, dry_run?, allow_any_date?}` composes a chosen edition
  under the given journal date (default today) and delivers it to the named channels
  (default every ready channel). `subject` may name one award as
  `grant:GA34203@abn:97694995462`, read from the recipient's source shard whatever its age.
  The journal still rules: an edition stored under that date is reused and a delivered
  channel is never posted twice, so use a date with no edition for a test post.
  `dry_run: true` returns the composed edition and per-channel copy without posting.
  A posting run accepts only today's or yesterday's Melbourne date. Any other date
  gets a 400 naming the allowed dates, with nothing written and no channel called,
  unless the body carries `allow_any_date: true`. An old date would resume an expired
  Instagram container or post a stale edition afresh to a channel with no receipt for
  it, so use the override only after reading that date's receipts. A dry run takes any
  date because it only reads and composes. The cron is not affected: it always posts
  under the Melbourne date of its scheduled time.
  Outside 22:00 to 22:10 UTC (or for any other date), an Instagram container that is still processing or
  refused as not ready is held as `review_required` (never retried), not left `preparing` for another run.
- Status: `/api/daily-post/status` (configuration readiness and today's receipts;
  no credentials or raw provider error bodies).
- Logs: `npx wrangler tail --env=''`; look for `daily-post`.
- Tests: `node --test test/daily-post.test.mjs test/social-publication.test.mjs
  test/bill-social-card.test.mjs test/og-story.test.mjs test/social-grants-catalog.test.mjs
  test/social-subrequests.test.mjs` from portal/.

`posted` requires a provider post ID. A timeout or malformed success after a write
becomes `review_required`; do not retry it without reading the platform's actual
posts. `sending` after a crash also needs reconciliation. Preflight errors are
`failed`, and are not automatically retried that day. Check the target account,
repair the connection, then reconcile/reset only that channel's row if confirmed
unsent. No public endpoint can trigger posting or reset these receipts.

A receipt's `detail` says why it failed or is held. The runner's own reasons are kept
as thrown (`Story slide unavailable`, `Provider timeout`, `Provider HTTP 400 code
100/33` with Meta's numeric code, never its message). Any other error is recorded as
a fixed category and the error's class, never its text: `Network error (TypeError)`
for a request that got no HTTP answer (or the runtime's "Network connection lost."),
`Timeout (DOMException)`, `Database error (Error)` for D1's documented `D1_` and `D1
DB` messages, `Worker limit (subrequests)` for the Workers subrequest limit, and
`Unexpected error (<class>)` for anything else. The log line keeps the message.

In the test harness, one run of the publisher made about 160 to 270 subrequests
with every channel on, and about 340 for a ten-slide story with composition, against
the 10,000 per invocation of the Workers Paid plan. These are harness counts, not a
ceiling: the harness's table database is empty and the knowledge box answers 404, so
lookups that would follow real rows are not made, and the counts move with the
generated `public/` files (a tree without the built `/growth/*` files measured 297
and 369). `test/social-subrequests.test.mjs` counts them through the real scheduled
handler and fails above a tenth of the limit. With
`OPAX_SOCIAL_CPU=1` it also times a 22:00 run with the real rasteriser: on a Mac
(17 Nov 2026) the ten-slide edition took about 2.5 s of CPU from a cold isolate,
nearly all of it drawing the 16 cards and slides, against the 30 s a cron on an
interval under an hour is given (wrangler.jsonc sets no `limits.cpu_ms`). A Mac core
is not a Worker's, so read that as distance from the limit, not as the bill.

Before publishing, the runner checks that the source page and matching JPEG return
success. A generic fallback image or mismatched route prevents posting. PNG cards
remain available for X/Facebook. `/og/<page>.jpg` returns actual JPEG bytes and an
error rather than a misleading PNG fallback when no matching card exists. The
Instagram image must also answer `x-opax-format: portrait`; a landscape answer to
the portrait URL (an older Worker, a fallback) is recorded as `Portrait image
unavailable` and only that channel fails.

Brand exports: `node scripts/build_social_brand.mjs` renders the existing Opax
favicon to public/social/opax-avatar.png and updates the editable SVG covers.
The approved opax-header.png and opax-facebook-cover.png are preserved by default;
`--render-covers` explicitly replaces them with new SVG raster exports.

## Bluesky

Bluesky is the second text channel (`bluesky` in `CHANNELS`, added 2026-09-17).
It posts through the AT Protocol with an app password, never the account
password:

- Vars: `BLUESKY_POST_ENABLED`, `BSKY_HANDLE` (the account's handle; set to
  `opax.com.au`, the domain handle, because `opax.bsky.social` belongs to a
  stranger — there is no Opax account yet, as of 2026-09-25),
  optional `BSKY_SERVICE` (default `https://bsky.social`).
- Secret: `BSKY_APP_PASSWORD`, made at Settings → Privacy and security → App
  passwords in the Bluesky app, installed with `npx wrangler secret put
  BSKY_APP_PASSWORD` from `portal/`. Readiness fails closed without it.
- Each run opens a session (`com.atproto.server.createSession`) and refuses to
  post unless the session's handle is `BSKY_HANDLE` ("Bluesky account mismatch").
- The post is the X text without its URL (Bluesky allows 300 graphemes; `clip`
  guards it) plus an `app.bsky.embed.external` link card whose thumb is the
  share image, uploaded with `com.atproto.repo.uploadBlob` when it is under
  950 kB (the OG cards are ~90 kB). The card link carries `utm_source=bluesky`.
- The journal stores the record's `at://` URI as `post_id`. Engagement reads
  come from the public AppView (`public.api.bsky.app`, no credentials).
- Migration `0008_social_bluesky.sql` widens the journal's channel CHECK; apply
  it with `npx wrangler d1 migrations apply opax-community --remote` (and
  `--env staging`) before the first run.

To use the domain as the handle: in Bluesky, Settings → Account → Handle → "I
have my own domain" → `opax.com.au`, then add the DNS TXT record it shows
(`_atproto.opax.com.au` → `did=did:plc:…`) in Cloudflare, verify, and change
`BSKY_HANDLE` to `opax.com.au`.
