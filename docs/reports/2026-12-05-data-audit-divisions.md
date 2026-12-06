# Divisions and votes data audit — 5 December 2026

The audit checked all 11,270 published divisions and 886,094 original member
rows. After the independent-review holds, the change repairs 3,609 federal
division headlines (5,286 tally fields). It also recovers 32 NSW member votes,
corrects one NSW question, restores 86 NSW votes to the member-history tool,
and propagates two reviewed bill titles to
86 recent-vote rows. Tally/list discrepancies fall from 3,714 to 73. The 42
withdrawn corrections remain partial and open for source review.

The adjacent [JSON report](2026-12-05-data-audit-divisions.json) contains the
per-record before/after values, source URLs, source locations and hashes,
propagated bill changes, and unresolved candidates. Counts below have different
units and should not be added together.

## Scope and method

Read the federal/state ingest code, division and member-vote exporters,
publication rules, existing correction files, recent-vote exporter, party
majority rules, and the shared Ask/MCP member-history implementation. The
published corpus contains 10,939 federal, 255 NSW, 74 Victorian and two Queensland
divisions; the original 2,989 bill files contain 4,230 division links. The
6 December merged snapshot has 2,986 bill files and the same link count. Before repair there
were 970 person voting profiles and 8,961 recent-vote rows.

Added `scripts/audit_divisions.py`, a read-only, database-free audit. It checks
side tallies, completeness labels, canonical member IDs, repeated names,
duplicate source slots and flags, dates/chambers, party display labels, office
codes, null/placeholder questions, index party tallies and counts, both
directions of bill links, shared bill facts, recent member votes and titles,
profile totals, and the strict mobile voting contract. Question heuristics
produce review candidates, not automatic corrections.

Federal repairs were checked against held Hansard XML from OpenAustralia:
`divisioncount` had to equal the full OpenAustralia member-list length,
including tellers. These are parsed roll counts, not an independent check of
the total printed in Hansard. The independent review separately checked 675 House corrections against printed totals in the held [Katz/Alexander corpus](https://zenodo.org/records/17351233), House 2006 to October 2011, with no differences; see the [6 December follow-up](2026-12-06-data-audit-divisions-speaker-followups.md) for the reproducible source replay and its limits.
Every source office had to map to the published stable person ID and a dated
term in the correct chamber, every name had to agree, and the entire aye/no
vote set had to match. Source slot/date/chamber must agree and the tally change
must preserve the strict tally category (ayes majority, tie, noes majority).
House rolls containing a dated Speaker and rolls with an empty side are refused.
The reviewed evidence manifest contains
hashes for 866 chamber-day XML files and three people/office documents.

NSW member repairs were checked against held official fragment XML, matching
the entire named surname roll on each side, including pairs. The identity
review's dated service coverage ends on 25 September 2026. The one question
repair also requires a unique verified block and the chair's explicit question.

Live sources that refused access stayed paused. The federal XML host, NSW API,
NSW member page and Victorian PDF host returned refusals; no user-agent changes,
alternate routing or block bypasses were used. Existing held evidence was used
where available. The two Victorian title corrections reuse the existing
10 November review; their PDF could not be re-fetched or independently re-read
from a matching held PDF during this audit. The desktop database was opened
read-only for bounded diagnosis; it predates the published snapshot and was
not used to regenerate the corpus. Neither the review hold nor deployment was
changed.

## Findings and fixes

| Error class | Measured before | Fixed | Still open |
| --- | ---: | ---: | ---: |
| Federal tally/list mismatch | 3,661 divisions | 3,609 divisions; 5,286 fields | 52 source/roll/safety holds |
| NSW missing named vote | 53 divisions | 32 votes | 21 outside held dated identity coverage |
| NSW question taken from speech | 39 prose candidates | One verified question; parser fixed | 38 candidates |
| Member-history ID mismatch | 86 recorded Saffin votes missed | All 86 tool matches | 0 in measured alias set |
| Recent-vote title mismatch | 86 rows, two divisions | All 86 titles | 0 |

There were 1,721 member overcounts relative to headline tallies; 15 remain
after the review holds. All original tally mismatches were
explicitly labelled partial. No new duplicate member IDs/names, duplicate
source slots, date/chamber mismatches, unequal-tally result-direction errors,
or wrong forward/reverse bill links were detected. All index party tallies
matched their member rows. The 28 existing verified duplicate flags remain.
No unit/scale or malformed numeric-field defect was found in this corpus.

**Federal headline examples.**

| Division | Before ayes–noes | After | Source location |
| --- | --- | --- | --- |
| `federal-senate-1613` | 31–31 | 32–32 | [11 March 2009 XML](https://data.openaustralia.org.au/scrapedxml/senate_debates/2009-03-11.xml), `uk.org.publicwhip/lords/2009-03-11.21.1`, `divisioncount`; one teller each side |
| `federal-representatives-774` | 70–71 | 72–73 | [28 October 2010 XML](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2010-10-28.xml), `uk.org.publicwhip/debate/2010-10-28.15.1`; two tellers each side |
| `federal-representatives-7306` | 72–66 | 71–66 | [23 June 2021 XML](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2021-06-23.xml), `uk.org.publicwhip/debate/2021-06-23.67.1` |

The generator and builder use `scripts/division_tallies.py` and
`scripts/evidence/division-tallies.json`. This corrects the secondary TVFY
headlines only for the exact reviewed source facts and complete named roll.
Different or incomplete rolls are never coerced to match. The existing refresh
guard accepts only these explicit source-proven changes; unrelated source
changes still retain the previous record. No stored `result`, named federal vote or
party affiliation was changed. This does not by itself preserve tie status:
the initial proposal contained 15 tie-status transitions, all now withdrawn.
Reviewed corrections now reconcile 3,609 formerly
partial federal roll calls, so those records can participate in complete-list
party comparisons. Calculated dissent still does not establish whether a party
allowed a free vote or someone historically crossed the floor.

The 1,101 retained tally-field changes in 1,100 linked bill-division entries are
propagated to 439 bill files using the existing division-facts reconciliation.
No bill identity or division linkage changed.

**NSW missing votes.** The TOC prints `The PRESIDENT`; name normalization
withholds that office, while the fragment's division table names `Franklin`.
The reviewed source evidence supplies Ben Franklin for 32 exact divisions:
13 ayes and 19 noes. For example, [27 November 2025 fragment](https://api.parliament.nsw.gov.au/api/hansard/search/daily/fragment/HANSARD-1820781676-102504),
block 1, names Franklin among the noes: `nsw-lc-2025-11-27-2` changes from
3 named ayes/32 named noes to the source's 3/33. No party was inferred.

`scripts/vote_member_evidence.py` and `scripts/division_member_evidence.json`
share that exact source evidence across the division, voting-profile and
recent-vote builders. The published Ben Franklin profile was absent; it now
contains 32 votes and ten recent records. Existing profiles were preserved.
These are the verified available votes, not a claim of complete career coverage.

**NSW question.** `nsw-lc-2026-09-24-6` contained a paragraph beginning
“That is true of all criminal offences…”. [The official fragment](https://api.parliament.nsw.gov.au/api/hansard/search/daily/fragment/HANSARD-1820781676-105617),
block 1, has the chair explicitly put “That the amendment be agreed to.”
The complete named roll and source 6–27 tally identify this block. The
published question now uses that text. The parser reads explicit presiding
officer questions or formatted motions and stops at the preceding division,
preventing an earlier question or an ordinary speech from supplying the motion.
No blanket rewriting or nulling of other questions was performed.

**Identity across surfaces.** Janelle Saffin has federal ID `10555` and NSW
source ID `nsw_2085`. The member-history tool compared them directly and lost
86 NSW rows: 29 aye, 40 no and 17 paired. It now scopes the ID check to the
federal namespace and preserves name/ambiguity checks. The NSW sample is
the AYES table (`Saffin, J`) in [17 September 2026 fragment](https://api.parliament.nsw.gov.au/api/hansard/search/daily/fragment/HANSARD-1323879322-168817),
division `nsw-la-2026-09-17-3`, 50–22. Its held XML SHA-256 is
`5bf7c1f6bb93a97fa5ed7e554c37e937553f14b8ff63d6804aa03860e27eb17c`.
The fix is shared by Ask and MCP. SSR/table alias regressions also passed.
State rows match by name within their scoped jurisdiction, rather than a
verified state-ID alias. Multiple matching names remain ambiguous. This is safe
for the measured records; future same-name people require source-ID review.

**Recent titles.** `vic-la-2026-08-27-5` showed `Other Matters) Bill 2026`
in 79 recent-vote rows; it now shows the full Education and Training Reform
Amendment bill title. Seven rows for `vic-la-2026-08-27-3` showed the reading
question instead of the Workplace Legislation Amendment bill title. Both now
use the existing reviewed division names, with provenance to cited pages
3639 and 3637 of the [27 August 2026 Hansard PDF](https://www.parliament.vic.gov.au/4a475c/globalassets/hansard-daily-pdfs/hansard-2145855009-37081/hansard-2145855009-37081.pdf).
The recent exporter now applies these same reviewed names. Its loss guard
permits only the exact reviewed title change; vote/date changes still fail.

## Validation and reproduction

Published shapes and types remain unchanged, including schema 1 voting
profiles and string questions on linked bill records. New records use the
existing shapes; provenance uses existing member/correction metadata forms.
All 279 intentionally withheld federal questions remain null on division
pages, and no null was introduced into a bill's string question field.

The 126 targeted Python tests (164 subtests), 81 Node tests and four nightly
fixture checks passed. Worker type generation and portal TypeScript checking
also passed; exact commands are in the JSON report. Regression coverage includes source teller
counts, changed/incomplete rolls, dated identity, guards, repeated refreshes,
retention and party metadata, NSW speech questions, state/federal aliases,
title propagation, and unchanged vote/date rejection.

The unmodified `mobile/tests/published-data.test.ts` was run against this
published tree with the actual decoder sources from `ios-1.1.3-b57`
(`4d3fd87c292505da5e7ce534e101efbed0c8c6b0`) and `ios-1.1.4-b73`
(`b2c7318e38054667645178ce8ee38642768eecf2`). Bills, votes, recent divisions
and guard regression cases passed under both pins. This was a targeted run;
unrelated data families were skipped. An isolated Jest 29 runner and esbuild
TypeScript transformer were used because the available mobile checkout's
native runner was missing `graceful-fs`; no app decoder or test was modified.

```sh
python3 scripts/audit_divisions.py --output /tmp/divisions-audit.json
python3 scripts/vote_member_evidence.py --verify-cache /path/to/nsw/frag
python3 scripts/division_tallies.py --cache /path/to/oa-feed --output /tmp/tallies-review.json
python3 scripts/export_bills.py --check-division-facts portal/public/bills
node scripts/validate_votes.mjs
```

The tally generator discovers remaining mismatches; after repairs it should
not reproduce already-corrected entries as new fixes. Keep the committed
reviewed manifest for future refreshes. Evidence publication uses
`export_division_pages.py --refresh-members`, followed by
`vote_member_evidence.py --refresh-profiles` and bill-fact reconciliation.
The profile refresh refuses an existing differing profile, requiring review
before later evidence is combined with it.

## Open items requiring review

- Fifty-two federal divisions have source/published roll conflicts or safety
  holds. They remain partial; the JSON includes source slots, OA roll counts and current member
  counts. Four are consecutive House divisions on 22 July 2019 and need
  explicit source-slot/identity review. Do not replace counts from arithmetic.
- Twenty-one NSW Council rows still lack a named voter after the held identity
  review ends. Obtain normally accessible dated official evidence before
  extending the recovery beyond 25 September 2026.
- Thirty-eight prose-question candidates and 52 generic Victorian question
  labels need source block/TOC or PDF matching. For example, the 27 November
  2025 fragment has identical named rolls on multiple blocks with different
  singular/plural amendment questions; a roll alone cannot select one.
- The 279 withheld federal questions are known coverage gaps, not new decoding
  failures. Historical party attribution remains limited by existing dated
  evidence; 30,968 member rows have unknown parties after the 32 recoveries.
- Re-fetching the two Victorian title source pages awaits normal source access.
  Existing reviewed provenance is retained; no new independent PDF verification
  is claimed.

The orchestrator should review these evidence gates and unresolved cases,
then decide whether to merge and deploy. This lane does not merge or deploy.

## CI follow-up — 6 December 2026

Merged `origin/main` at `072f6d21d` with a normal merge commit (`2f7c5cefa`),
without a rebase. Reproduced the failure from run `47452865108`, job
`portal (2/4)`, in `division-page.test.mjs`: six tests passed and one failed
with `6 !== 5`.

The mismatch-disclosure regression read the mutable published Senate division
1158 and required its old erroneous tally. The audit had correctly repaired
that record from 5–53 to 6–54, including one teller on each side. The held
[7 November 2006 Hansard XML](https://data.openaustralia.org.au/scrapedxml/senate_debates/2006-11-07.xml),
division `uk.org.publicwhip/lords/2006-11-07.73.1`, confirms 6–54. Its SHA-256 is
`b6bb47338d78dd72e2f9a57cd0ef2c245f500a29e07e65f04d932ffa9a0960e3`.

Archived the exact pre-repair published record from commit `790c23bac` as
`portal/test/fixtures/division-teller-mismatch.json`. Every existing mismatch
assertion remains: both renderers must distinguish six named ayes from tally
five, and retain all six names. Added the corresponding noes mismatch assertion
(54 named, tally 53). Added a separate regression requiring the
current published record and both renderers to use the reviewed 6–54 counts,
preserve every named vote, report complete coverage, and avoid fallback reads.
No production tally or renderer was changed to satisfy the old expectation.

The eight page tests and all 39 focused division tests pass. After the release
build with CI's metadata-only table setting, the merged branch's portal shard
2/4 passes all 1,500 tests, with zero failures or skips, using concurrency two
for the shared desktop. Worker type generation and TypeScript checking also
pass. Main added test files, changing shard membership from the original run;
the failing page test was reproduced and checked separately. The JSON
follow-up records these commands and results alongside the reproduction.

## Independent-review resolution — 6 December 2026

The 5 December review identified unsafe completeness claims in the first
manifest. The corrections below are withdrawn, restoring their pre-audit
headlines, removing their tally-correction metadata and retaining partial
coverage. The same gates now run during discovery, application of a stale
manifest and refresh-guard authorization. Accepted corrections number 3,609
(5,286 fields); 52 federal divisions remain open, and total federal/state
tally/list discrepancies are 73. Stored `result` values and federal named
votes remain unchanged; no count-based outcome claim is made for held rows.

**Speaker/casting-vote blocker.** The twelve review cases are House divisions
800, 784, 5708, 7618, 7222, 5468, 4272, 4707, 5064, 5416, 5601 and 5704.
The gate additionally holds 13 Speaker-containing rolls: 675, 676, 4565, 4682, 4689, 5101, 5107, 5267, 5419, 5707, 5773, 7511, 9007.
These use dated `SPK` offices in the already hash-pinned OpenAustralia
representatives.xml, resolved through people.xml. Published later office
labels are not treated as dated evidence. Date endpoints are inclusive: 7511
on 23 November 2021 is held because the source dates cannot distinguish the
incoming and outgoing Speaker. All 25 House rows stay partial. The held Katz/Alexander corpus supports a separate printed-total check for House 2006 to October 2011; this does not settle every casting-vote case.
The Jenkins (800) and Tony Smith (5708) member-tool regressions require unavailable
party-majority comparisons, preventing a casting vote from establishing dissent.

**Empty-side blocker.** House divisions 396 and 502 are removed. Any correction
with an empty side, and any roll with an empty side, is refused in both chambers.
The OA 396 extract is malformed according to the independent review; its
internal roll length is not proof of the actual ayes/noes. No side is guessed.

**Disputed total.** House division 536 is explicitly held. The independent
review reports 76 ayes against 75 listed names; only the OA extract was held
here. We withdraw the 75–59 correction rather than claiming a printed total
was verified or supplying an inferred replacement.

**Tie transitions.** All 15 initially proposed transitions below are held.
Eleven Senate recounts would create ties; two Senate and two House recounts
would remove ties. The old boolean `ayes > noes` check did not distinguish
a tie from a noes majority. The new gate refuses both directions in both chambers.
The table describes withdrawn proposals, not accepted new published tallies.

| Division | Pre-audit headline | Withdrawn OA roll recount |
| --- | --- | --- |
| `federal-representatives-4269` | 69–69 | 67–69 |
| `federal-representatives-5708` | 73–73 | 72–73 |
| `federal-senate-1656` | 33–34 | 34–34 |
| `federal-senate-1672` | 33–34 | 34–34 |
| `federal-senate-1678` | 33–34 | 34–34 |
| `federal-senate-1882` | 32–33 | 33–33 |
| `federal-senate-1894` | 31–32 | 32–32 |
| `federal-senate-1911` | 31–32 | 32–32 |
| `federal-senate-3301` | 36–37 | 36–36 |
| `federal-senate-3332` | 30–31 | 30–30 |
| `federal-senate-3432` | 33–34 | 33–33 |
| `federal-senate-3440` | 33–33 | 32–33 |
| `federal-senate-5238` | 34–36 | 34–34 |
| `federal-senate-5302` | 32–34 | 32–32 |
| `federal-senate-5354` | 36–36 | 34–36 |

**Evidence wording and nits.** The report, correction documentation and
manifest now identify OA `divisioncount` as parsed roll length, including
tellers, rather than an independently verified printed Hansard total.
The seven bills r5196, r5684, r6181, r6459, r6651, r6752 and r7212 retain
their compact one-line layout, and their writer preserves existing layout.
The state-row name-only match is disclosed in the code and report.

**Regression evidence.** The exact code from `899e976ed` fails both blocker
regressions (both empty sides) and all four chamber/tie-transition cases (seven failures across
three test methods). The tightened gates pass those tests, including stale
manifest and guard bypass attempts. All 42 held rows and all 3,609 remaining
proofs are checked against the published shards. Local validation results
and the portal 2/4 command are recorded in the adjacent JSON review section.

After the final normal merge of main's people audit (`711fc5767`, merge commit
`b3f76f31c`), validation passes: **175 Python tests plus 252 subtests**,
**90 division portal tests**, and **1,557 portal 2/4 tests with zero failures
or skips**. Both shipped app decoder pins pass 13 relevant tests each; the
release build and TypeScript check pass. All source gates, held metadata and
seven compact bill files were checked again. No force-push or deployment.
