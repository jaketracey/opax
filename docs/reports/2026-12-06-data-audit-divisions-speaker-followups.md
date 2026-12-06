# Divisions and votes: Speaker follow-ups, 6 December 2026

Baseline: current main `541672555`, after merged #572; current main `cf75bfc8e` was subsequently merged normally. No source fetching, production writes or data-shape changes. Raw member votes and results are unchanged.

## Outcomes

Of the 14 previously recorded House divisions, 11 are now partial. Three remain recorded: Jenkins had resigned before all three votes on 24 November 2011; Slipper was acting chair, then elected Speaker. These are ordinary former-Speaker votes, rather than casting votes.

| House division | Date | Coverage before → after | Held XML finding |
| --- | --- | --- | --- |
| [1](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2013-03-14.xml) | 2013-03-14 | recorded → partial | explicit casting vote context; `uk.org.publicwhip/debate/2013-03-14.25.1` |
| [858](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2011-06-15.xml) | 2011-06-15 | recorded → partial | explicit casting vote context; `uk.org.publicwhip/debate/2011-06-15.6.1` |
| [902](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2011-08-25.xml) | 2011-08-25 | recorded → partial | explicit casting vote context; `uk.org.publicwhip/debate/2011-08-25.17.1` |
| [918](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2011-09-20.xml) | 2011-09-20 | recorded → partial | incumbent speaker also presides division source; `uk.org.publicwhip/debate/2011-09-20.124.1` |
| [956](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2011-11-24.xml) | 2011-11-24 | recorded → recorded | outgoing speaker votes after same day resignation; `uk.org.publicwhip/debate/2011-11-24.27.2` |
| [957](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2011-11-24.xml) | 2011-11-24 | recorded → recorded | outgoing speaker votes after same day resignation; `uk.org.publicwhip/debate/2011-11-24.29.1` |
| [958](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2011-11-24.xml) | 2011-11-24 | recorded → recorded | outgoing speaker votes after same day resignation; `uk.org.publicwhip/debate/2011-11-24.57.1` |
| [991](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2012-03-19.xml) | 2012-03-19 | recorded → partial | explicit casting vote context; `uk.org.publicwhip/debate/2012-03-19.121.1` |
| [1114](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2013-06-06.xml) | 2013-06-06 | recorded → partial | incumbent speaker also presides division source; `uk.org.publicwhip/debate/2013-06-06.117.1` |
| [2697](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2012-11-01.xml) | 2012-11-01 | recorded → partial | speaker explains own vote to continue debate; `uk.org.publicwhip/debate/2012-11-01.31.1` |
| [3786](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2015-05-28.xml) | 2015-05-28 | recorded → partial | incumbent speaker listed under different presiding chair; `uk.org.publicwhip/debate/2015-05-28.16.1` |
| [3821](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2015-06-22.xml) | 2015-06-22 | recorded → partial | incumbent speaker listed under different presiding chair; `uk.org.publicwhip/debate/2015-06-22.45.1` |
| [3822](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2015-06-22.xml) | 2015-06-22 | recorded → partial | incumbent speaker listed under different presiding chair; `uk.org.publicwhip/debate/2015-06-22.48.1` |
| [4199](https://data.openaustralia.org.au/scrapedxml/representatives_debates/2016-04-18.xml) | 2016-04-18 | recorded → partial | incumbent speaker also presides division source; `uk.org.publicwhip/debate/2016-04-18.145.1` |

Every row’s source URL, GID, office/person mapping, SHA-256, source excerpts, published roll hash and exact before/after values are in the JSON beside this report and `scripts/evidence/division-chair-review.json`. Headlines are preserved for all 14. In 1114, the OA roll is 67/68 while the published members/headline are 67/67; this stays open. Bishop’s 3786/3821/3822 show a different member presiding, but do not independently establish an ordinary Speaker vote; they stay partial.

## Rules and surfaces

`safety_reasons` rejects a sourced presiding member in a House roll, including Deputy/Acting/Temporary chairs, even when numerical totals match. It recognizes explicit, locally adjacent division chair labels mapped to dated House membership, plus the dated Speaker putting the question immediately before the division. An ordinary speech ID alone or someone addressing the Speaker is insufficient. Source discovery now precedes the matching-tally filter; see the [independent-review fixes](2026-12-06-data-audit-divisions-chair-review.md). Where no chair can be identified, House ties are held, and one-vote corrections require matching held printed totals. Empty-side and tie-transition gates remain. The producer applies the chair hold to every House division, not only tally corrections.

The shared page renderer (Worker and browser), `/api/resource`, Ask/MCP division and member tools, index party tallies and bill party splits exclude dated Speakers and source-identified chairs from party comparisons. Raw source votes remain visible. The original renderer scan used only dated SPK periods and 14 reviewed keys; it did not discover source chairs and missed Burke on 2622. The follow-up source scan checks 3,609 of 3,676 published House slots (67 lack usable slots); its separate renderer check excludes 46 dated/source/review rows without listing those rows as dissent. This is not an exhaustive claim about every true occupant of the chair. Existing false dissenters Harry Jenkins (800) and Tony Smith (5708) no longer appear in the page/API dissent section, including partial lists. Three source-ordered Jenkins resignation exceptions prevent over-exclusion of 956/957/958. The old hand stamps have been removed; consistent unversioned chair imports share one Worker module and the chair modules require cache revalidation.

The initial pass withdrew 33 corrections. Independent review established adjacent dated-Speaker/question evidence for 32, all absent from their rolls; those corrections are now restored. Only 806 remains held from that list. The current manifest has 3,608 corrections (5,284 fields) and 141 open items under the expanded scan. Ten additional recorded rolls (2622, 917, 3550, 2584, 2615, 2623, 2599, 2641, 2642, 2660) are now partial and exclude the reviewed chair. Exact before/after values, source hashes and open questions are recorded in the [follow-up report](2026-12-06-data-audit-divisions-chair-review.md) and its JSON. Seven bill files restore shared headlines, preserving their layout; the existing 15 bill split repairs remain unchanged.

## Held printed-source check

The independent review checked **675 corrected House tallies against printed totals, with no differences, for House 2006 to October 2011**, using the held [Katz and Alexander corpus](https://zenodo.org/records/17351233), DOI `10.5281/zenodo.17351233`. This corrects the prior report’s statement that no such source was held. The corpus preserves numerical AYES/NOES headings and page numbers; this is not a visual check of scanned PDFs.

That review’s exact 675-key selection was not held. This pass therefore adds a separate reproducible replay rather than reconstructing that selection: **689 matches out of 702 candidate corrections**, with 13 unverified because full-day division slots differ or numerical headings are absent. The strict matching range is House 2006–October 2011; actual matching correction dates run 7 February 2006 to 24 March 2011. One matched tie (806) is conservatively withdrawn, leaving 688 accepted printed matches. 24 retained one-vote House corrections have matching printed totals; the 32 restored later-House corrections instead carry dated-Speaker/question evidence with the Speaker absent. No Senate or later House correction is described as printed-verified.

The held Parquet SHA-256 is `e19ec503287cb837759810891edbc6ae38c2f3bced789925bd1fbe2b96e7690d`; its MD5 matches the published record. `scripts/evidence/division-printed-totals.json` pins row, page, date, division slot, heading fragments and body hash. Reproduce read-only with:

```sh
.venv/bin/python scripts/audit_division_printed_totals.py --parquet /path/to/corpus_1998_to_2025.parquet --oa /path/to/oa-feed
```

OpenAustralia `divisioncount` remains described as the OA roll length including tellers outside independently matched printed records. The tally evidence FINDING is renamed from `divisions-2026-12-05-primary-tallies` to `divisions-2026-12-05-roll-tallies`, including exact carried correction metadata without duplicates. Neither pinned app decoder enumerates this ID; both decode the changed files successfully. No published field names or types changed.

## Validation and open items

The counts below describe the first #598 head; current review-fix validation is maintained in the [follow-up report](2026-12-06-data-audit-divisions-chair-review.md).

Python division/export/audit tests: **214 passed and 1,446 subtests passed**. Pinned shipped decoder guards: **13 passed per version**, 1.1.3 (57) and 1.1.4 (73); unrelated tests skipped. Type generation and TypeScript checking pass. Node division tests: **99 passed**. The release build and asset stamps pass. The generated search manifest is refreshed alongside its catalog directory; the search/GET guard passes all 15 tests. **Full portal suite: 6,470 passed, 1 skipped, zero failures**, with `node --test --test-concurrency=2 test/*.test.mjs` from `portal/` (project venv on PATH). Regressions cover all 14 outcomes, former-Speaker chronology, Deputy-chair rejection, unknown-chair ties and one-vote margins, printed exceptions, cross-surface false dissent, exact ID migration and idempotent bill reconciliation.

The reusable audit examines 11,270 divisions and 886,126 member rows. Its former zero-chair claim was limited to the already-listed predicate and missed 2622. The new source-scan limits are reported above. The audit reports no cross-surface index/bill/recent-vote mismatches or incorrectly complete tally labels. Remaining candidates: 74 partial tally/roll mismatches, 16 member overcounts, 279 null questions, 52 generic state question labels and 38 possible question/speech mixtures. None is changed by guessing.

Human/source review remains necessary for the 11 original partial Speaker cases, ten new partial chair cases (four probable), 806, unavailable source slots and 13 printed-slot limitations. Handover-day 7511 remains held. The state-row match for dual-parliament people still uses the published name alone; this existing limitation is unchanged. The 32 Franklin rows remain without invented federal identity or party. Python exporter tests require `requests` (present in this run and CI); no unrelated environment was altered.
