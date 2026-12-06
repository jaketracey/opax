# Divisions: independent-review fixes, 6 December 2026

Reviewed head: `eb63ea74e` of #598. Current main `b87d912f9` (which already contains #598) was merged normally into the requested existing branch. No sources fetched, raw votes or results changed, published field names/types changed, or review holds edited.

## B1 and additional chair-containing rolls

The blocker was a real defect: chair discovery ran only after matching roll lengths had been skipped. Burke on 2622 therefore still appeared as a dissenter. Discovery now checks each published House source slot before the tally-correction filter. Explicit local division labels are mapped to dated House members; a separate narrow rule recognizes a dated Speaker putting the question in the immediately preceding speech. It requires procedural question wording and a dated SPK office, not an ordinary speech ID alone. Sourced chair-in-roll evidence is carried independently of tally corrections, so the exporter and generated shared module can hold already-recorded rolls.

| Division | Date | Headline preserved | Coverage | Source evidence |
| --- | --- | --- | --- | --- |
| [2622](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2012-06-20.xml) | 2012-06-20 | 69–70 | recorded → partial | procedural question by reviewed presiding deputy; `uk.org.publicwhip/debate/2012-06-20.124.1` |
| [917](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2011-09-20.xml) | 2011-09-20 | 67–69 | recorded → partial | explicit chair label; `uk.org.publicwhip/debate/2011-09-20.122.1` |
| [3550](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2014-10-22.xml) | 2014-10-22 | 78–52 | recorded → partial | explicit chair label; `uk.org.publicwhip/debate/2014-10-22.123.1` |
| [2584](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2012-05-08.xml) | 2012-05-08 | 72–73 | recorded → partial | procedural question by reviewed presiding deputy; `uk.org.publicwhip/debate/2012-05-08.12.1` |
| [2615](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2012-05-31.xml) | 2012-05-31 | 71–70 | recorded → partial | procedural question by reviewed presiding deputy; `uk.org.publicwhip/debate/2012-05-31.64.1` |
| [2623](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2012-06-21.xml) | 2012-06-21 | 68–69 | recorded → partial | procedural question by reviewed presiding deputy; `uk.org.publicwhip/debate/2012-06-21.40.1` |
| [2599](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2012-05-24.xml) | 2012-05-24 | 70–71 | recorded → partial | probable chair unresolved source attribution; `uk.org.publicwhip/debate/2012-05-24.35.1` |
| [2641](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2012-08-16.xml) | 2012-08-16 | 71–72 | recorded → partial | probable chair unidentified in extract; `uk.org.publicwhip/debate/2012-08-16.12.2` |
| [2642](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2012-08-16.xml) | 2012-08-16 | 71–72 | recorded → partial | probable chair unidentified in extract; `uk.org.publicwhip/debate/2012-08-16.13.2` |
| [2660](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2012-09-17.xml) | 2012-09-17 | 65–66 | recorded → partial | probable chair unidentified in extract; `uk.org.publicwhip/debate/2012-09-17.100.1` |

All ten exclude the reviewed chair from party comparisons. For 2622 the raw Burke no vote and 69–70 headline remain visible, qualified as partial. The four probable Burke cases are conservative holds, not claims of proven casting votes. Their XML extracts do not consistently name Burke: 2599 attributes the procedural text to Andrew Leigh; 2641/2642 lack an adjacent chair passage; 2660 ends an ordinary speech with an unattributed question put. The ledger states that uncertainty rather than converting it to proof.

Regressions cover the recorded/equal-tally discovery path and Burke on the page, browser renderer, `/api/resource`, Ask, and the actual public MCP division/member handlers. Raw votes are asserted intact. The pre-fix data run failed the new B1 checks; after repair they pass. The three Jenkins resignation exceptions 956/957/958 remain recorded.

## Restore corrections supported by the chair evidence

**32 of the original 33 withdrawals are restored.** Each has a dated Speaker putting the question immediately before the division, and that Speaker is absent from its roll. The exact speech GID, excerpt, source hash, absent chair ID, and before/after tallies are in the JSON beside this report. This restores the source-supported correction without requiring later-House printed totals that were not checked.

Restored House divisions: 4273, 4274, 4275, 4276, 4277, 4471, 4490, 4491, 4492, 4734, 4799, 4800, 4801, 5021, 5022, 5023, 5024, 5025, 5376, 5441, 5456, 5540, 5602, 5603, 6083, 6732, 6733, 6784, 7017, 7166, 7209, 7619.

806 stays partial: its immediate question-putting passage has no speaker ID. A dated Speaker speaks one node earlier, but the rule deliberately does not jump across the unattributed passage. Its held printed 71–71 counts do not establish the chair under the unknown-tie gate. Empty sides, changes into/out of a tie and a chair actually in the roll remain refused.

The test for this rule builds a one-vote correction from local dated-Speaker/question evidence, rejects an ordinary speech or ordinary member as fallback evidence, checks all 32 restored proofs and verifies that Christensen (4734) and Archer (7619) again have eligible member-tool dissent comparisons. The manifest now has **3,608 accepted corrections, 5,284 fields and 141 open items**. The open-item scope grew because source discovery now includes already-matching House rolls and 67 unusable House source slots.

## Exact scan scope and remaining uncertainty

The old zero-presiding-dissent claim was too broad. It scanned the shared renderer using only the then-existing 17 dated SPK periods and 14 reviewed divisions. It did not discover all source chairs and missed 2622.

The new discovery pass reads **all 3,676 published House records**. It checks **3,609 held XML division slots**; **67** records have no usable source slot. It recognizes **2,186** local explicit-chair or dated-Speaker/question passages; **24** of these source-identified chair IDs occur in their published rolls. The per-division review separately covers the 14 original cases and ten additional cases, including four probable cases. This does not establish a chair for every extract lacking recognized context.

A separate renderer scan of all 3,676 House records finds **46 rows excluded by the dated/source/review predicate and zero of those excluded rows in its dissent output**. This is a scoped assertion about that predicate, not proof that every true chair has been discovered. The reusable audit still reads all 11,270 federal/state divisions and 886,126 members. Remaining candidates include 74 partial tally/roll mismatches, 16 member overcounts, 279 null questions, 52 generic state questions and 38 possible question/speech mixtures. No index/bill/recent-vote mismatch is reported.

## Bundle, cache and released apps

The browser helper and Worker tools import the identical unversioned `division-chairs.js` path. The bundle regression asserts exactly one chair-module input. Both old hand stamps are removed. The single `/division-*.js` header rule detaches the general JS cache rule and requires revalidation; generated asset headers remain within the platform limit. Regeneration therefore changes the source read at that stable URL without maintaining hand versions.

Current merged main already pins **1.1.3 (57)** in CI alongside 1.1.4 (73). Its annotated tag resolves to `eb6fd2dce90364763fb59911205b8910f952fa20`, as configured. Both pinned division/bill/data guards pass 13 checks locally. No decoder or published data shape was weakened. The previously cited independent printed check remains 675 House matches for 2006–October 2011; the reproducible accepted-subset replay remains 688 matches with 13 unverified slots. These later 32 corrections are described as held-XML/source-roll checks, not printed verification.

## Validation

Python division/vote/export checks: **217 passed and 1,490 subtests passed**. Node division/member checks: **102 passed**. `tsc --noEmit`, release build, generated chair check and byte-identical manifest replay pass. **Full portal suite: 6,492 passed, 1 skipped, zero failures** (`node --test --test-concurrency=2 test/*.test.mjs` from `portal/`, project venv on PATH). The skipped test is the existing opt-in real-rasteriser CPU check (`OPAX_SOCIAL_CPU=1`). Pinned app guards: **13 passed each** for 1.1.3 (57) and 1.1.4 (73), with unrelated tests skipped.

Human/source review remains for the probable chair cases, 806, the original unresolved Speaker/536/7511 records, unavailable source slots and printed-source-slot mismatches. The state name-only matching limitation remains unchanged.
