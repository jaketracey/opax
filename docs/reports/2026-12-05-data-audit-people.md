# People, parties, seats and electorates audit — 5 December 2026

The audit fixes six duplicate spelling records, one stale party presentation, one provisional identity key, three lost service joins, two missing name lookups, and missing dated-party provenance in MCP. The roster falls from **1,559 to 1,553 rows**, preserving **669,758 indexed speeches**. No published field names or types change. Counts overlap and must not be added as unique people.

The [JSON report](2026-12-05-data-audit-people.json) records every before/after value, source URL/cell, dated-party observation, inventory and open item. Baseline is the commit recorded in that file. No new override file was added; the existing reviewed member-ID mapping and spelling rules were reused. `scripts/vm/gate_hold.txt` is unchanged.

## What was checked

Three agents independently inspected roster identity rules, electorate/photo joins, and public-tool consistency. The review traced `export_parliamentarians.py`, representation enrichment, `roster_fold.py`, the preservation/accept overlay, electorate import/export/republish, the party index, and the browser/server/Ask/MCP readers. Published `portal/public` assets and committed evidence under `scripts` supply this corpus; unrelated agency files under `data` were excluded.

The new offline `scripts/audit_people_surfaces.mjs` inventories duplicate names/IDs, current members without recorded seats, dated-party projections, catalogue-only names, conflicting namespaces, and service joins. Existing `audit_roster_changes.py`, `audit_roster_periods.py`, `audit_franklin_vote_parties.py`, `audit_bill_sponsor_parties.py`, `photo_identity.mjs` and electorate `check_people()` were reused. `audit_roster_gaps.py` was read but not rerun: its private DB/aggregate snapshot was unavailable in this lane.

Source verification used the repository's identifying HTTP client. Normally answering primary pages/CSVs were read; no user-agent change, proxy, browser workaround or paused-source retry was used. Chris Gatenby's APH page returned 403 and remains paused. WA, Tasmania, NT and Queensland state-list gaps remain untouched. Photo checks cover identity mappings and provenance, not an exhaustive visual comparison of faces.

## Counts

| Error class | Confirmed/fixed |
|---|---:|
| Numeric, scale, swapped-column or date parsing defects | 0 found |
| Stale party presentation | 1 |
| Provisional ID disagreement | 1 |
| Duplicate state spelling records folded | 6 |
| Service histories lost in a name/ID join | 3 |
| Names present on profiles but missing from Ask/MCP | 2 |
| MCP profiles missing dated-party provenance at baseline | 242 |
| Wrong electorate/chamber established by this audit | 0 |
| Current roster rows without any recorded seat | 0 |
| Duplicate nonempty roster IDs, before and after | 0 |
| Photo mapping defects: 1,060 mappings / 898 distinct keys | 0 |

Final MCP output dates **243** resolved profiles: 241 retained baseline profiles, Darren Cheeseman, and catalogue-only Maree Edwards. One baseline profile was a folded spelling duplicate. Raw roster profiles needing dated notes remain 242; Maree is supplemented from the catalogue.

## Fixes and provenance

### Historical party overriding dated seat evidence

Darren Cheeseman's person page, Ask and MCP could lead with **Labor**, while South Barwon's verified 9 September 2026 roster recorded **Independent**. His [Victorian parliamentary profile](https://www.parliament.vic.gov.au/members/darren-cheeseman/) answered 200 and records Independent for 2024–2026, formerly ALP for 2018–2024.

`rosterProfileParty` now supplies **Independent (parliamentary roster as at 9 Sep 2026)** consistently to browser/server profiles, Ask, MCP and the party index. Explicit `party_now` remains authoritative. Raw `party: Labor` remains historical speech evidence; the dated observation is not copied onto earlier speeches or votes. Regression tests cover the real record, unavailable/ambiguous rosters and an explicit current party. This does not assert that the old Victorian roster is current after the election.

### Provisional identity surviving republish

Vanessa Bleyer's roster uses **11065**, while the active electorate release used **aph_25813**. The pinned [OpenAustralia people CSV](https://raw.githubusercontent.com/openaustralia/openaustralia-parser/061ec16fdc68ef52544a35d8c4f6413e4622e6cb/data/people.csv), physical line **1098**, reads `1065,25813,Vanessa Bleyer`; OPAX's offset gives 11065. It answered 200. The Handbook PHID 25813 individual record also answered 200 and confirmed her identity.

Fresh builds already applied `scripts/corrections/member-ids.json`; republish did not. Republish now applies that existing reviewed mapping atomically to the person and its foreign keys, rejecting unexpected identity/party collisions. Release **818d9784805d1103 → 00647ffdd2ff4621** changes only Vanessa's identity values and the Tasmania roster reference. All previous immutable releases are retained. All **629** new release hashes validate; repeating republish changes nothing.

### Reviewed spelling twins restored by the overlay

The existing fold ran before an overlay that deliberately retained shipped rows. Installing the reviewed folds in the shipped baseline, with a `--twins-only` replay and Hugh's accepted count rebased, fixes the cause without weakening the overlay.

| Duplicate print → retained print | Retained speeches before | Duplicate speeches | After |
|---|---:|---:|---:|
| `D O'Brien` → `D O’Brien` | 264 | 16 | 280 |
| `M O'Brien` → `M O’Brien` | 272 | 14 | 286 |
| `Hugh Mcdermott` → `Hugh McDermott` | 956 | 13 | 969 |
| `Jodi Mckay` → `Jodi McKay` | 415 | 13 | 428 |
| `D'Ambrosio` → `D’Ambrosio` | 243 | 12 | 255 |
| `Scot Macdonald` → `Scot MacDonald` | 440 | 8 | 448 |

Old prints remain in `prints`, so retrieval and old links retain their speech names. The corpus total is unchanged; folded prints increase 160 → 166.

The primary class sample was the [VEC Gippsland South 2022 results](https://www.vec.vic.gov.au/results/state-election-results/2022-state-election-results/results-by-district/gippsland-south-district-results): HTTP 200, candidate/preference tables name Danny O'Brien; body SHA-256 `c324918b2781b60ebd739c7e187717f6a5928661dcdaaf9c710853cd99e83808`. Existing reviewed [Victorian Votes and Proceedings](https://www.parliament.vic.gov.au/495e92/contentassets/4e53fff3154a497daaed2fe9dcdf4475/votes_vol_1_combined.pdf) evidence identifies Michael O'Brien/Malvern and Lily D'Ambrosio/Mill Park (snapshot members[56] and [17]); the [NSW Assembly list No. 49](https://www.parliament.nsw.gov.au/_media/documents/members-and-electorates/downloadable-lists/List-of-Members-No-49.pdf) identifies Hugh McDermott/Prospect (snapshot members[48]). Jodi and Scot use the already reviewed exact casefold rule, matching published chamber/years/seats and catalogue names; no fresh NSW primary verification is claimed. The JSON gives paired published cells and evidence scope for every fold.

### Verified IDs losing service to same-name records

`personService` combined exact-ID and name matches, then discarded all service if more than one record matched. Separate federal/state namespaces therefore hid three verified House histories. Exact ID now precedes name fallback; ambiguous IDs/names still fail closed.

| Person | Before | Restored service |
|---|---|---|
| Darren Cheeseman, 10117 | Empty | Corangamite, 24 Nov 2007–7 Sep 2013 |
| Chris Crewther, 10879 | Empty | Dunkley, 2 Jul 2016–18 May 2019 |
| Janelle Saffin, 10555 | Empty | Page, 24 Nov 2007–7 Sep 2013 |

The pinned [OpenAustralia representatives CSV](https://raw.githubusercontent.com/openaustralia/openaustralia-parser/061ec16fdc68ef52544a35d8c4f6413e4622e6cb/data/representatives.csv) answered 200; parsed rows **101**, **703**, and **452**, respectively, confirm these names, seats and day/month/year dates. This fixes retrieval, without inventing state service dates or globally merging namespaces.

### Catalogue identities absent from Ask/MCP and lost party dates

**Chris Gatenby** and **Maree Edwards** existed on person pages but full-name Ask/MCP lookups returned `no_match`. Chris now resolves to his verified existing `Gatenby` speech identity, retaining **31 speeches** and one ID, with Senate chamber metadata. The pinned people CSV, parsed row **1096**, confirms `1064,324140,Chris Gatenby`. His refused APH profile was not bypassed.

Maree now resolves from the same catalogue the person page reads. Her [official profile](https://www.parliament.vic.gov.au/members/maree-edwards/) answered 200 and confirms Bendigo West, Assembly and Labor. A missing speech count stays **null**, and a September roster does not mark her sitting after the Victorian term ended. Name and slug lookups are tested.

MCP now carries dated party evidence in its existing `notes` array. It previously dropped dates supplied by Ask, including Sheena Watt's Labor observation on 9 September 2026 and Tania Mihailuk's Independent observation on 25 September. Actual MCP outputs for all **243** final resolved dated profiles were checked: **zero missing dates**. Item/output schemas are unchanged. Sheena's original Ask/profile party omission was already fixed in this checkout; this audit fixes the remaining MCP provenance loss.

## Validation and replay

- **97 targeted Node tests passed**, covering parties, roster identity, Ask/MCP, service joins, photos and preserved aliases.
- **92 targeted Python tests and 955 subtests passed**, covering folds, overlay/accept preservation, reviewed ID rekeying and immutable republish.
- The shipped app guard ran against source extracted from the exact pins: **1.1.3 (57)** `eb6fd2dce90364763fb59911205b8910f952fa20` and **1.1.4 (73)** `ade1bb3fb6e4d49db7ff6657df3f3f4c4f945b2d`. Both passed all **10 targeted roster/electorate checks**, including every retained release, with no refused/dropped/tolerated rows. The guard came from the app checkout because this data checkout has no `mobile` directory.
- Portal typecheck passed after generating Worker bindings; party-index, official-list and asset-stamp checks passed. Accept validation reports zero problems; the main-preservation audit reports zero unexplained clean-record changes. Photo identity checks pass.

Useful replay commands, run from repository root:

```sh
node scripts/audit_people_surfaces.mjs --output /tmp/people-surfaces.json
python3 scripts/roster_accept.py --check
python3 scripts/roster_fold.py --twins-only --rebase-accept scripts/roster_accept.json
python3 scripts/export_electorates.py --republish --as-of 2026-12-05
python3 scripts/audit_franklin_vote_parties.py
python3 scripts/audit_bill_sponsor_parties.py
python3 scripts/audit_roster_periods.py
node scripts/photo_identity.mjs
```

The two publication replay commands are idempotent on the fixed data. Preserve the committed review holds and use the exact CI decoder pins for app compatibility.

## Open items and human decisions

- **Source access and freshness:** keep WA, Tasmania, NT and Queensland list gaps paused. Load an authoritative post-election Victorian roster before clearing old observations. Cheeseman's live profile now gives 27 November as his service end, while committed general term-expiry handling uses 3 November; reconcile authoritative sources separately, without guessing dates here.
- **Identity consolidation:** the reusable inventory finds 56 same-jurisdiction normalized-name catalogue groups, each with at most one referenced record. Unused seeds and separate federal/state namespaces are not automatically errors. Consolidation needs a separate evidence review; no speculative merges were made. Published linking has 561 service people, 124 without legacy IDs, 513 linked candidacies and zero elected candidacies unlinked.
- **Held dated parties:** Franklin's 32 recovered votes remain unlabelled because held evidence cannot date a party. Of 689 eligible sponsor records among 2,989 bills, 390 agree, 19 are aliases, 6 are convention/rename cases and 274 lack held dated evidence; zero class-a corrections were found. Fraser Anning periods remain held for primary Senate evidence. The interval audit's 165 late starts include later affiliations and are candidates, not 165 confirmed errors.
- **Research publication:** the next authorised KB reconciliation should retire three duplicate roster-profile resources (`D'Ambrosio`, `Hugh Mcdermott`, `Jodi Mckay`) and update D’Ambrosio's reviewed identity name. This lane changes the data and reproducible projection only; it does not publish to the KB.
- **Interests identity (`aph_25813`):** Vanessa Bleyer's published interests index still files 16 records under `people.aph_25813` (`portal/public/interests/index.json`), with details in `portal/public/interests/aph_25813.json`. Her reviewed canonical roster/electorate ID is `11065`, but neither `people.11065` nor `interests/11065.json` is published. Reconcile these artifacts in the next authorised interests export and verify canonical-ID lookup. This remains open; no interests data is changed here.
- **Broader checks:** the general MCP record suite has a missing postcode fixture (`null.postcode` before the tool call): 36 other cases passed. The changed-code suites pass. A fresh private DB gap audit and exhaustive visual photo review remain outside the evidence available here.

One PR into `main`, left open for orchestrator review and deployment.

### Review wording follow-up — 6 December 2026

Darren Cheeseman's person page and directory now retain the dated Independent observation and explicitly label the historical affiliation **formerly Labor**. The underlying Labor speech record remains historical; no current Labor membership is added. The evidence is the [official Victorian profile](https://www.parliament.vic.gov.au/members/darren-cheeseman/) and the committed South Barwon roster dated 9 September 2026. Maree Edwards' MCP note changes “party is Labor” to “party recorded as Labor”, retaining that same roster date and the existing unknown/current-null MCP value after her term ended. These are presentation corrections, with regressions for both. The firsts export and published firsts data are untouched.

Follow-up validation: **111 portal tests passed** across the roster-party, people-surface-consistency, agentic-people, party-seat-roster and seo-render suites; **37 Python tests passed** across member IDs, dated state parties and electorate member IDs. No failures or skips. Portal typecheck, asset-stamp check and diff checks pass; public field names and types are unchanged.

## CI follow-up — 6 December 2026

Merged `origin/main` (`072f6d21d`) into the existing branch in merge commit `0ba1d13ce`; no rebase or force-push. The failures from run `47452088788` were reproduced locally before correction.

- **Portal shards 1 and 2:** `people/firsts.json` still contained `D O'Brien`, `M O'Brien` and `D'Ambrosio`, which the spelling folds had removed from the roster. Each was a later speech in the same chamber as its retained print's fact. Removed only these redundant sidecar entries: firsts people **1,499 → 1,496**, first speeches **1,487 → 1,484**, first divisions unchanged at **937**. Existing earliest facts, source dates, coverage and first markers are preserved. The original published-data contract test is unchanged and passes.
- **Exporter regression:** `claims()` deduplicated literal strings before casefolding, so a retained name and a case-only print could insert the same row twice and falsely appear ambiguous. It now deduplicates folded names within each row. A new regression builds firsts after both case-only and apostrophe spelling folds and requires the earlier fact to survive. Distinct people claiming the same name remain ambiguous.
- **Electorate assertion:** all **625 electorate IDs are unchanged**. The extra changed index row is Tasmania's Senate constituency, solely because Vanessa Bleyer's existing reviewed correction replaces her provisional person ID. The old expectation that only Brunswick changed is provably out of date: the pinned OpenAustralia record and reviewed mapping cited above establish this ID change. The regression now explicitly expects Tasmania and Brunswick and compares the **entire** Tasmania row and Vanessa person record against the old values with only the verified ID substitutions. It does not skip Tasmania or relax the other-seat assertion.
- **Senate refresh:** the isolated nightly fixture did not copy `scripts/member_ids.py`, newly imported by the electorate exporter. It now copies that module and `scripts/corrections/member-ids.json`. The isolated import checker remains enabled; a new regression proves the omission fails and adding the real dependency succeeds. The existing bills/people import fixture also receives its missing transitive modules and identity evidence file.

The JSON's `ci_followup` section records the removed/retained facts and final local check counts. These corrections add no schema changes or review-hold changes.

Local follow-up validation: portal shard 1 **1,474 passed / 1 existing skip**, shard 2 **1,557 passed**, **136 Python tests / 904 subtests passed**, and the full nightly sandbox **481 passed / 0 failed**. The focused firsts contract suite passes all five unchanged tests. Release assets were rebuilt sequentially, including canonical person paths and the search catalogue's 1,559 → 1,553 people, with dependent hashes restamped. Portal typecheck and stamp checks pass. The dissolution regression also follows the hub's shared expiry constant while retaining exact reviewed-date equality.

The expanded CI run `47608900910` also exposed three older assumptions about the six spelling merges. The browser fold invariant now validates exactly the six reviewed state spelling pairs, including exact targets, jurisdictions/chambers and Lily D'Ambrosio's full-name evidence; unknown names and committee/federal misjoins are explicitly rejected by new mutation tests. The general ID requirement for other full-name aliases remains. Danny O’Brien's affiliation regression now checks that both spellings resolve uniquely through one shipped row and retain Nationals, rather than requiring two physical rows. Finally, both frozen raw-export replay scenarios lack the full-name field copied onto D’Ambrosio in the review; they now require precisely `full: "Lily D'Ambrosio" → absent` and five exact identity differences. Their normal publication checks still require the entire shipped roster byte for byte. These expectation changes reflect proved spelling merges and an older fixture's exact field gap, not new identity guesses.

Further local checks passed: **7 browser fold tests**, **36 affiliation tests / 16 subtests**, and the complete export-wrapper suite **4 tests / 5 subtests** (both replay scenarios). Follow-up Python validation totals **176 tests / 925 subtests**. The originally failing portal shards retain their **3,031 passes / 1 existing skip**, and the nightly sandbox retains **481 passes / 0 failures**.
