# Nightly refresh (AWS EC2, starts itself, powers itself off)

> Access policy updated 10 Oct 2026: use the shared OPAX agent. Historical
> proxy approvals below are superseded; refused sources are paused and the last
> good data kept. See [SOURCES-ACCESS.md](../SOURCES-ACCESS.md).


The corpus is refreshed, published and deployed every night with no one at a keyboard. This
replaces the hand-run procedure (WSL desktop, then a laptop worktree, then a manual deploy).

Enrichment (topic labels, speech summaries) is **not** part of this: a Cloudflare Worker does that.
The nightly only brings new records in and publishes them.

## Senate 2014 to 2018 repair: approved bounded catch-up

Jake approved the bounded spend on 14 November 2026 at 13:10. The stage
defaults **on** once this branch, including the note-2 failure isolation,
is merged. No refresh-owner setting or deployment was changed from the
desktop. Defaults are `OPAX_SENATE_BACKFILL_DAYS=10` and
`OPAX_SENATE_BACKFILL_BUDGET_SECONDS=1200`, with a 21-minute outer timeout.
The day cap can be raised for supervised catch-up; counters are checked
every ten chamber-days regardless of that cap. The budget may be lowered
but cannot exceed 1,200 seconds. Normal sync also bounds its backfill work
to that budget. Its existing publisher releases held IDs below its normal
checkpoint. Enrichment runs independently through the Worker catalogue cursor.

**No backfill on weekly or monthly nights.** Before the refresh, the nightly
reads the periodic plan without writing it (`periodic_state.py preview`). On any
night that will run the weekly or monthly group, catch-up nights included, it
exports `OPAX_SENATE_BACKFILL=0` and `OPAX_NSW_BACKFILL=0` for that night only:
neither stage acquires and normal sync publishes no backfill resource (they wait
in the retry outbox). Both resume on the next ordinary night. The pace (Senate
10 sitting days, NSW 4 chamber-days) is per night the stages run, so in practice
six nights a week. An unreadable plan skips them too. `status.json.backfill`
then carries `skipped_tonight` with the reason; a skip is not a stop and keeps
the projection. A skip on any night other than Sunday means a periodic group is
still owed (catch-up): the nightly warns, and status withholds the finish dates
until the group clears, since every night skips while it stays owed. Thursday's
FRL night does not skip them; the cutoff below keeps it safe.

**The backfill cutoff.** `run-nightly.sh`'s 6 h limit kills the whole night,
publish included, so the nightly exports `OPAX_BACKFILL_NOT_AFTER` (epoch
seconds): the start (`OPAX_NIGHTLY_STARTED`, set by `run-nightly.sh`) plus the
limit, less a reserve for what follows the NSW stage:

| Reserve | Seconds | Covers |
| --- | ---: | --- |
| Every night (`OPAX_BACKFILL_POST_RESERVE_S`) | 7,200 | evidence export up to 21 min, the pre-commit gate up to its 75 min budget, corpus manifest, commit, push and deploy about 15 min (111 min, rounded up) |
| FRL nights, added (`OPAX_BACKFILL_FRL_RESERVE_S`) | 9,900 | the FRL crawl, 9,208 s measured on 18 Oct 2026 |

So the cutoff is 4 h after the start on an ordinary night and 1 h 15 min on a
Thursday. Each stage starts only if now + 22 min (its budget, outer timeout and
kill grace) is inside the cutoff, otherwise it warns (`senate_backfill(cutoff)`,
"NSW Hansard repair skipped") and resumes the next night. Normal-sync
publication of backfill rows stops at the cutoff too. On a Thursday the stages
run only if the daily refresh finished within about 53 minutes.

**Projected finish, first possible night Sunday 15 November 2026 (skipped):**

| Stage | Days | Nights | Last acquisition | Publication |
| --- | ---: | ---: | --- | --- |
| Senate, all manifest days | 284 | 29 | Fri 18 Dec 2026 | Sat 19 Dec 2026 |
| Senate, if the five early-2019 days are already held | 279 | 28 | Thu 17 Dec 2026 | Fri 18 Dec 2026 |
| NSW, live-confirmed scope | 161 | 41 | Fri 1 Jan 2027 | Sat 2 Jan 2027 |
| NSW, older local snapshot scope | 188 | 47 | Fri 8 Jan 2027 | Sat 9 Jan 2027 |

Without the Sunday skip these were 13/14 December (Senate) and 25 December
(NSW). Merge timing, missed nights, identity holds, budget stops and a growth
stop move them. Status recalculates every night from the cap and the days left,
counting only non-Sunday nights.

Set `OPAX_SENATE_BACKFILL=0` to stop both new acquisition and pending Senate
publication. The shared guard recognises `OPAX_NSW_BACKFILL=0` for NSW.
Ordinary publication and coverage checks continue. Removing the override
enables the stage again, subject to the shared stop file.

Both lanes must use `parli.ingest.backfill_guard.Guard` and the same
`OPAX_BACKFILL_STATE_DIR`, defaulting to
`~/.cache/autoresearch/pipeline`. `backfill-ledger.json` is locked and
atomically replaced. A baseline and every observation retain `index_size`
and `resources`. Whole-KB positive growth counts against both repairs;
ordinary additions count too and index shrinkage never refunds headroom.
Counters are read before acquisition, before queued backfill publication,
after every ten chamber-days, and at the end of shorter groups.

The shared implementation starts from NSW's `d92c41831` guard and tests.
The [alignment report](../reports/2026-11-14-senate-shared-guard.md) records
the common additions and identical-file hand-off. Receipt writers use
`nightly_fields()` for `backfill`, `backfill_failures` and growth warnings;
these fields never enter periodic-group failures. Senate supplies its
publication-aware coverage count through `progress(**details)`, keeping
Senate-specific coverage discovery outside the shared guard.

`backfill.STOP` holds both repairs and their queued publication. The guard
writes it if growth exceeds **5,500,000,000 bytes**, average growth exceeds
**59,280 bytes/resource** over at least **500 added resources**, either all-time
or over the latest check interval (widened back to 500 resources), or Progress
returns a 429, quota or billing error. Before each publication batch it also
projects the ledger, plus resources created since the last counters check, plus
the batch, at the current per-resource rate, and stops before a batch that
could cross 5.5 GB. Inside a guarded backfill request, any HTTP status of 400
or more stops both stages, except 409 (the slug exists, counted as done) and
404 (no account or spend signal): a 5xx stops them too, until the stop file is
reviewed and removed. A refusal in a 200 body counts: anything under an
error-like key (`error`, `message`, `reason`, `detail`, `msg` and similar) at
any depth, every string in an object whose `status` is "error" or whose
`success`/`ok` is false, or a plain-text body, that mentions quota, rate limit,
billing, payment, insufficient, exceeded, a reached limit, suspended, trial,
cap or subscription. A refused create is held, never recorded as published.
Ordinary refresh requests stop the repairs only on that wording.

Each stage also writes the coverage watchdog's sitting-day inventory,
`coverage-sitting-days/senate.json` (Senate 2014 to 2019, from the source-day
manifest) and `coverage-sitting-days/nsw.json` (both NSW chambers 2023 to 2025,
from the NSW calendar, on full-scope runs), in `OPAX_BACKFILL_STATE_DIR`. The
`lane` values are the ones the watchdog's reader expects. An unreadable ledger or unavailable
counters also holds repairs closed. Requests use the existing KB service
token, never log it, have a 20-second socket timeout and do not retry a
guarded refusal. Up to ten requests already in flight may finish. A stop
does not roll back committed days. Review the ledger and actual KB usage
before explicitly removing the stop file; deleting it does not reset the
baseline or cumulative totals.

The NSW lane can share the guard without a second publisher: call
`check(kb, 'nsw')` before its capped four-day acquisition, `ensure_running()`
between days, `check` every ten days and on completion, and
`progress('nsw', remaining=..., cap=4, stop=..., done=...)` for status.
Its existing `metadata.nsw_backfill` marker is recognised by normal sync.
Its stage wrapper must keep guard exceptions in its warning path. The NSW
acquisition code is maintained on its own branch and is not imported here.

All Senate repair resources, and NSW resources marked `nsw_backfill`, carry
the classification **`origin/backfill-2026-11`** (`labelset=origin`,
`label=backfill-2026-11`). They share Worker metadata
`enrichment_budget={run_id: "backfill-2026-11", max_usd: 30}`. The existing
Worker reserves model costs before calls, retries and escalations; the
US$30 ceiling applies to both cohorts together. This differs from the
unchanged local insertion ownership registry, whose original US$40 value
is retained for resumption compatibility and does not set the published
Worker budget. There is no enrichment-readiness wait in this stage.

Nightly `status.json.backfill` reports this night's and cumulative bytes
and resources (bytes, plus `gb_added`, `cumulative_gb_added`, `gb_ceiling` and
`gb_remaining` in decimal GB to 2 places), remaining bytes against the ceiling, average bytes per
resource, per-stage and total days remaining, and a projected publication
finish date. A stop or disabled stage suppresses its projection. A projection
assumes the configured cap is achieved each night; holds, budget stops and
missed nights extend it. The public coverage line always says
**"Senate Hansard for 2014 to 2018 is not yet held."** Each year disappears
only when every manifest day fills and its eligible rows are published.

Repair and coverage-check errors or outer timeouts are listed in
`BACKFILL_FAILURES`, published in `status.json` as `backfill_failures` and
warnings, and repeated by the refresh watchdog. They do not enter fatal
`FAILURES`, so successful weekly, monthly and FRL publication still records
completion. Genuine acquisition/publication failures retain their existing
retry rules. See the [approved guard report](../reports/2026-11-14-senate-backfill-approved.md)
and [retained spend estimate](../reports/2026-11-14-senate-sync.md).

## What happens each night

```
03:15 Sydney   EventBridge Scheduler "opax-refresh-start" starts the EC2 instance (opax-refresh)
   │
   ▼  boot → opax-nightly.service (oneshot, enabled at boot)
      run-nightly.sh   skips everything if ~/.config/opax/skip-nightly exists
      └─ scripts/vm/nightly.sh   (flock; log ~/.cache/autoresearch/pipeline/nightly-<date>.log)
   1  sync ~/opax with origin/main (drops any half-written data from a dead run)
   2  scripts/daily_refresh.sh with OPAX_SYNC_KB=1     ~1-2 h
        Hansards (federal, NSW, VIC, QLD, ACT, committees), federal interests (bounded Firecrawl), AusTender (legacy + the full OCDS feed), IPEA,
        NSW/QLD/VIC/Treasury/PM releases, GrantConnect awards (staged, reconciled by ext_apply), NSW/VIC state
        divisions → parli.db; new speeches, releases, divisions and awards → the knowledge box (KB);
        votes.json. `sa` always fails (source WAF) and is allowed to; so is `act_members` (the Assembly's
        members page may be redesigned without failing the night). ACT proofs are swapped for Finals by the same
        step, and `act_kb_patch` PATCHes the changed text into the KB after the push.
        Supplier/agency profiles now follow successful daily AusTender acquisition plus the local
        supplier registry rebuild. Federal grant profiles follow successful GrantConnect acquisition,
        guarded apply and recipient registry rebuild. A failed, paused or excluded prerequisite keeps
        the previous profiles. Monthly catch-up exports remain available for accepted source data.
  2b  scripts/weekly_refresh.sh weekly [monthly] | frl   Sundays (Sydney); the first Sunday adds monthly; Thursdays frl
        frl: the FRL in-force instrument crawl and its export alone (~2.6 h of spaced requests; off the Sunday since
        18 Oct 2026, when it left no time to test and publish inside the 6 h unit limit).
        Registers that change weekly (FRL Acts, state donations, lobbyists, FITS, QLD interests, NSW diaries,
        ACNC/ATO, ABN-linked suppliers), then their static exports; monthly: QLD contracts and diaries, IPEA,
        state rosters, grant recipients, and the big exports (suppliers, grants, discovery, pay, expenses).
        Every export goes through keep_if_unchanged, so a night on which nothing moved commits nothing.
  2c  bills: bills_fetch.py --parliaments 48 --refresh, then export_bills.py --out portal/public/bills
        Daily on the morning after reviewed sitting dates, Sunday otherwise, plus first-run catch-up; KB publication off.
        Retain regressed bills at HEAD; hold all on degraded coverage; fetch + export capped at 20 min.
  2d  evidence: export_evidence_layers.py to fresh staging, then audit_evidence_export.py
        Sunday plus first-run catch-up; matching source DB + four complete sidecars, all read-only; no KB access.
        Retention/count/asset guards, timestamp suppression, then install; capped at 20 min + 60 s kill grace.
        The inputs are rebuilt by the monthly connections rebuild on its own boot (below), not here;
        on other nights this step finds no standing sidecars and logs one info line.
   3  bills: export_bills.py --fill-briefs, then verify_bill_briefs.py (no brief lost vs HEAD),
        recheck bill retention and keep_if_unchanged; any failure puts the bills group back to HEAD
  3b  export_division_pages.py and export_recent_votes.py: Worker SEO projections from the refreshed
      OPAX DB, after bill verification. Division shards retain prior evidence on degraded coverage;
      recent votes use a separate file and never change the mobile votes.json contract.
   4  validate_data.py: bills, votes.json, and every periodic group whose files changed (a failing group is
      reverted to HEAD, the rest goes on); then the portal test suite (search catalog rebuilt and content stamps
      refreshed first, as the deploy job does) against the new files: if it is red, the groups to blame are found
      by halving inside a 75 min budget; only they are held back, so a data commit cannot block the deploy
   5  update_corpus_manifest.py: corpus.json from the LIVE KB counts + daily.log; checked_at stamped
   6  bump_cache_epoch.py → CACHE_EPOCH "<date>-nightly" in both places, only if the KB changed
   7  git commit (data files only) as "OPAX nightly"; git push to main over SSH (deploy key),
      rebase-and-retry on a race
   8  force-push {status, failures, warnings} to the `nightly-status` branch (one parentless commit)
   ▼  ExecStopPost (also after a failure or the 6 h limit): poweroff-if-idle.sh
      apply security updates, then `systemctl poweroff` unless ~/.config/opax/hold exists or
      someone is logged in / connected over ssh
10:30 Sydney   EventBridge Scheduler "opax-refresh-stop-backstop" stops the instance if still up

First Saturday of the month only (see "Connections rebuild"):
11:00 Sydney   EventBridge Scheduler "opax-refresh-evidence-start" starts the instance again
   ▼  run-nightly.sh sees that morning's nightly status (date today, run "nightly") and runs
      nightly.sh with OPAX_EVIDENCE_RUN=1: no acquisition; build the evidence bundle from the live
      parli.db, export, audit, guard, portal gate, commit, push; status run "evidence"; power off

the push (portal/ changed) ──► .github/workflows/deploy.yml
      npm ci · build:release (search/social/grants-map/analytics/voice, stamps, photos, privacy)
      npm test (Node 24) · wrangler types + tsc · `npm run deploy:built`
      mandatory privacy sweep before upload · commit restamped assets back with [skip ci], checked first
11:00 Sydney   .github/workflows/refresh-watchdog.yml reads https://opax.com.au/corpus.json and the
               nightly-status branch; a red run (GitHub emails the owner) means the chain broke
```

With `OPAX_EVIDENCE_BUILD=1`, unexpected bundle build, receipt validation or newly built input readiness failures fail nightly status and the refresh watchdog; timeouts and publication guard refusals need investigation in `evidence-build.log`. The previous public evidence stays in place (the build has already dropped the old bundle, see "Connections rebuild"; the published tree is in git), and the pending marker keeps the next run due. Source writer locks and busy WAL checkpoints explicitly return 75 and defer with a warning. With building disabled, missing or mismatched existing sidecars still warn and wait for matching inputs.

**`corpus.json` is stamped every night.** `refresh.checked_at` is written when it is more than 12 hours
old, and always when anything else is being pushed. That makes every nightly commit change
`portal/public/corpus.json`, which the watchdog reads (any change under `portal/` starts the deploy). A night with
no new data therefore still makes a small commit and a deploy. Running the nightly again the same night
changes nothing.

**Only data files are ever committed:** the paths in `scripts/vm/data_groups.sh` and nothing else: `portal/public/bills/*`,
`votes.json`, `divisions/`, `seo/recent-votes.json`, `evidence/`, `corpus.json`, `portal/wrangler.jsonc` (the two `CACHE_EPOCH` values), and the periodic groups' exports
(`graph/money*.json`, `graph/grants.federal.json` + `grants/federal/`, `suppliers*`, `agencies*`, `access.json`,
`expenses.json`, `interests/`, `fits.json`, `speakers.json`, `parliamentarians.json`, `pay.json`, `discovery.json`,
`entities/tax-charity/`). Adding an exported file means adding its path to one group there (the path must already be in
`HEAD`) and, if it needs sanity checks, a `check_<group>` in `validate_data.py`.

There is no cache-warm step (deliberately).

The manifest reports named `refresh.source_access` pauses and retained
`refresh.latest_source_dates` independently of resource-count changes. Federal interests
warnings replace their previous warning rather than accumulating duplicate lines.
The refresh watchdog separates a current delivery chain from incomplete source coverage;
source pauses, retained-data warnings and pending periodic retries appear in its annotations
and job summary. It fails for broken delivery or an unreadable periodic state.

The daily refresh also runs `scripts/coverage_watchdog.py` after its normal work.
It opens the corpus read-only, counts plenary rows by chamber and date using the
covering `idx_speeches_coverage(chamber,date,hearing_type)` index, and writes
`coverage-snapshot-v1.json` and `coverage-report-v1.json` under
`~/.cache/autoresearch/pipeline/`. These files are runtime state, never repository
data. Normal `OPAX_ENSURE_INDEXES=1` housekeeping provisions that index once;
the watchdog refuses an unindexed table scan. Its SQLite budget is 40 seconds,
with an outer 50-second timeout and two-second kill grace.

`nightly.sh` reads the coverage receipt into separate `COVERAGE_FAILURES` and
the existing `WARNINGS`. Coverage fails soft: it never marks the refresh failed
or changes the nightly exit code, and coverage holds do not block periodic
completion or cause weekly, monthly and FRL acquisition to repeat nightly.
`nightly-status/status.json` keeps `status` and `failures` for the refresh and
publishes coverage alerts in their own `coverage_alerts` list. The scheduled
`refresh-watchdog.yml` run treats each coverage alert as a problem, so its
failure sends the existing GitHub email. Regressions, a missing receipt once a
baseline exists (the check failed or its timeout killed it), stale or malformed
receipts and a crashed status reader all take that alert path. The first night,
with neither a receipt nor a baseline, is a warning only. Known repair holes and
thin occupied days appear as warnings in the existing annotations and job
summary. A standalone daily run only logs and writes its receipt, as it has no
status publisher of its own. `scripts/vm/test_nightly.sh` runs the real check in
its fake refresh (`OPAX_TEST_FOCUS=coverage` runs only those scenarios).

The first successful night records a baseline without paging. Later nights
compare chamber and chamber-year rows and held speech-days with the previous
successful snapshot. A loss to zero or by more than 50% pages, even inside a
known repair interval. Same-day retries retain the prior-night comparison;
missing intervening snapshots are reported. A regression stays open until its
metric reaches the recorded recovery floor or a bounded, reviewed accepted
regression acknowledges that specific removal. Later drops cannot reuse the
acknowledgement. Completed dates use Australia/Sydney, not the host's UTC day.
New or longer runs of five zero expected dates page; unchanged runs are reported.
Positive days below 10% of the whole chamber's median are report-only.

Expected dates come from the committed federal calendar, optional local
`hansard/hansard-xml/all-sitting-days.csv`, cached `votes_state/nsw/year_*.json`,
optional `--expected-days chamber-date.csv` inputs, and filling-lane manifests
under `$PIPE/coverage-sitting-days/`. The backfill stages (`im/backfill-joint`) write `senate.json`
(2014-2019) and `nsw.json` (both chambers, 2023-2025).
The daily check explicitly reads that directory when files are present.
No calendar is acquired by the watchdog. Missing denominators are null, not
100% coverage. The bounded
reviewed exceptions, their reasons, end dates and repair lane tags are in
`scripts/coverage_allowlist.json`. Recesses remove expected dates; the WA,
Tasmanian and NT corpus boundaries page for review after 31 January 2027.
Known holes through 3 April 2019 (Senate), 21 November 2024 (NSW Assembly) and
10 February 2025 (NSW Council) remain visible until all evidenced dates in every
affected chamber-year are held. If any year
has no expected evidence, completion remains unverified and the warning stays.
Resolution is recorded automatically; subsequent loss of those dates pages.
Jake approved the backfill spend and both stages default on. Each known hole's
review date is its projected publication finish plus 14 days: Senate 2 January
2027 (finish 19 December 2026), both NSW chambers 23 January 2027 (finish
9 January 2027), with Sundays skipped. Known scheduled fills remain report-only
through their review dates; overdue unresolved holes page. The lane tag is
`im/backfill-joint`.
The [repair manifest and acknowledgement contract](coverage-watchdog.md) defines
the file format and accepted-regression fields. It recommends that the hub build
the covering index by hand on the box before merging, about four minutes once.

Offline reproduction, live sanity checks and index/runtime evidence are in
[`2026-11-14-coverage-watchdog.md`](../reports/2026-11-14-coverage-watchdog.md).

The `divisions` and `seovotes` groups have independent validation, rollback and staging.
Both exporters use a read-only database transaction. `divisions/index.json` has schema 2
and explicit `coverage.retained_count`, `retained_by_reason`, member coverage and source counts.
Each shard and index entry identify `refresh_retained` and its reason. A missing division,
lost named vote (including absent or paired members), or changed pinned source facts keeps
the previous complete record. Files are staged before replacement and the index is replaced last.
`--strict-refresh` rejects any degradation before writing. A normal nightly warns when records
were retained; an exporter failure reverts its group to HEAD and records a failed step.

The installed apps' `votes.json` remains schema 1 with its existing fields. The separate
`seo/recent-votes.json` contains only actual OPAX `ext_votes`/`ext_divisions` records, at most
ten per person, with its own schema and explicit coverage. It starts empty until the nightly
produces these records. Its exporter rejects lost identities, older snapshots and missing
events within the retained rolling window. The MP answer uses existing bill for/against
samples when no separate recent records exist, without a last-ten placeholder.

## Building missing evidence inputs

`scripts/vm/build_evidence_bundle.py` creates fresh serial sidecars and a reduced
four-table source snapshot under a unique incoming directory. It retains exact
source values and rowids, blocks competing source writers, closes/checkpoints only
new outputs, and verifies hashes, coverage, the full source audit and the existing
publication guard. Termination stops its child stages before releasing the source.
The protected disk reserve is 5 GiB plus 1 GiB allocation headroom.

Before a supervised build, stop source writers and perform the explicit idle WAL
checkpoint through `evidence_bundle_state.py checkpoint --source <live-db>`.
Run the builder with `--source <live-db> --bundle-root <pipeline>/evidence-bundles`.
The manual `--keep-audited-candidate` flag can retain a fully source-audited output
that fails publication guards for review. It exits 3 with `CANDIDATE.json`, no
`READY.json`, no activation and no public write. Automatic runs never use this flag.
The builder applies the same publication guard as the nightly (byte ceiling with stated
headroom, excerpt rotation only for growing entities); it has no relaxed mode of its own.

The optional nightly wrapper owns the daily/weekly locks while building and selects
a candidate only after readiness. Its active pointer lives outside git and advances
after accepted data is confirmed on main. Failed pushes, rejected exports and
`NO_PUSH` retain the old active pointer and catch-up work, including no-diff runs.
Before allocation it removes only older verified managed bundles while keeping the
active one; after publication it retains the new active plus its predecessor. Foreign
files, symlinks and unknown content never authorize deletion. Small receipts are archived.

Complete accepted evidence statistics now update the manifest's enrichment coverage;
structured source totals come from the read-only database and accepted supplier export.
Resource counts, collected rows and published supplier rows remain separate measures.

## The machine

| | |
| --- | --- |
| Instance | `i-0d725823966c827b9`, name `opax-refresh`, ap-southeast-2a, `t4g.large` (2 vCPU, 8 GB, unlimited credits), Ubuntu 24.04 arm64, 100 GiB gp3 root verified 19 October |
| Cost model | on for the refresh (1–2 h) only; the disk (about 40 GB used) is kept while it is stopped |
| Access | SSH key `~/.ssh/opax-refresh.pem` (on the Mac and the desktop), user `ubuntu`, security group SSH only from the home IP |
| Public IP | **changes at every stop/start**: `scripts/vm/ec2.sh ip` (or `aws ec2 describe-instances --region ap-southeast-2 --instance-ids i-0d725823966c827b9 --query 'Reservations[0].Instances[0].PublicIpAddress' --output text`) |
| Schedules | EventBridge Scheduler `opax-refresh-start` (03:15 Australia/Sydney), `opax-refresh-stop-backstop` (10:30) and `opax-refresh-evidence-start` (11:00 on the first Saturday of the month, `cron(0 11 ? * SAT#1 *)`, created 13 Nov 2026), role `opax-refresh-scheduler` (may only start/stop this instance). Created disabled: enable them after the first successful manual nightly |
| Shared account | the AWS account holds unrelated instances. Nothing here touches any resource other than the opax-refresh ones; `scripts/vm/ec2.sh` only names this instance |

**Disk is the tight resource** (58 GB): `parli.db` is 29 GB, the caches 3 GB, the Python environment 1.5 GB, the
OS and packages 6 GB, so about 18 GB stays free. The nightly refuses to start with less than 5 GB free
(`OPAX_MIN_FREE_GB`). Do not leave the compressed database snapshot on the disk after a transfer.

### Keeping the machine up for maintenance

The unit runs at **every boot**, so starting the instance by hand also starts a nightly. To log in without that:

```
scripts/vm/ec2.sh start --maintenance   # starts it, waits for ssh, then touches hold + skip-nightly and stops the run
scripts/vm/ec2.sh ssh                   # log in
scripts/vm/ec2.sh release               # remove hold and skip-nightly when you are done
scripts/vm/ec2.sh stop                  # or just stop it
```

* `~/.config/opax/hold`: after a run the machine does not power off (and skips the security updates).
* `~/.config/opax/skip-nightly`: the boot-time run is skipped (the machine still powers off afterwards unless held).
* Any interactive login, or any established connection on port 22 (ssh, scp, rsync), also stops the power-off, so an
  ssh session started while a nightly is running keeps the machine up when it ends. **Remember to log out** or
  the instance stays on until the 10:30 backstop.

## Where everything lives

| Thing | Where |
| --- | --- |
| Service | `/etc/systemd/system/opax-nightly.service` (template: `scripts/vm/systemd/`), enabled at cutover |
| Scripts | `~/opax/scripts/vm/{run-nightly.sh,nightly.sh,poweroff-if-idle.sh}` |
| Nightly log (one per date, appended if re-run) | `~/.cache/autoresearch/pipeline/nightly-YYYY-MM-DD.log` |
| Power-off / updates log | `~/.cache/autoresearch/pipeline/poweroff.log` |
| Last outcome, machine readable | `~/.cache/autoresearch/pipeline/nightly-last.json` (also published, see below) |
| Per-step refresh log / details | `~/.cache/autoresearch/pipeline/daily.log`, `<step>.log` |
| Database | `~/.cache/autoresearch/parli.db` (29 GB SQLite, WAL) |
| **KB push checkpoint** | `~/.cache/autoresearch/arag_sync_state.json` |
| Fetcher caches | `~/.cache/autoresearch/{hansard/modern,bills_v2,ipea,qld_parliament,nsw_hansard,sa_hansard,tvfy}` |
| Brief cache | `~/.cache/autoresearch/bill_speech_briefs.json` (+ `.checked.json`) |
| Evidence inputs (must be provisioned as a matching complete set) | `~/.cache/autoresearch/evidence-{layers-full,places,identity-decisions,additional-mentions}.sqlite`; source defaults to `parli.db` |
| Evidence catch-up state | `~/.cache/autoresearch/pipeline/evidence-refresh-v1.{pending,initialized}` (outside git) |
| Secrets | `~/opax/.env` (mode 600), `~/.ssh/opax_deploy` (deploy key). Nothing in git |
| Published run status | branch `nightly-status`, file `status.json` (public; a single force-pushed commit) |

`~/opax` is a normal clone of `github.com/jaketracey/opax` on `main` (fetch over HTTPS, push over SSH). Nobody edits it by hand.

## Credentials

The repository is **public**: nothing below is ever committed, logged or published.

* **GitHub from the machine: a deploy key only.** `~/.ssh/opax_deploy` has write access to `jaketracey/opax`;
  `~/.ssh/config` maps `github.com` to it. There is **no GitHub token** on the machine, so the nightly cannot dispatch
  workflows or open issues. It pushes over SSH and the pushes start the deploy (path filter on `portal/` and the other Worker inputs).
  Alerting is the watchdog workflow plus the published `nightly-status` branch (both need no credential).
  If `main` gets branch protection the deploy key must be allowed to push to it.
* **GitHub Actions secrets** (Settings → Secrets and variables → Actions), already set: `CLOUDFLARE_API_TOKEN`
  (account token "opax-github-actions-deploy": Workers Scripts, Routes, KV, R2, Tail, Observability write;
  Account Settings read) and `CLOUDFLARE_ACCOUNT_ID` (`459714503d7cbe9d0b7875e62526628b`). No Cloudflare credential lives on the VM.
* **`~/opax/.env`** (copy of the desktop's; `transfer_state.sh --copy-env` does it over ssh):

  | Variable | Used by |
  | --- | --- |
  | `ARAG_ZONE`, `ARAG_ACCOUNT`, `ARAG_KB_ID`, `ARAG_KB_TOKEN` (`ARAG_NUA_KEY` optional) | arag_sync, words_sync, publish_bills, bill briefs, corpus manifest |
  | `OPENAUSTRALIA_API_KEY` | federal Hansard download |
  | `TVFY_API_KEY` | TheyVoteForYou refresh |
  | `FIRECRAWL_API_KEY` | Daily House/Senate interests indexes and HTML; PDF fallback only |

  Never set `DATABASE_URL` there: `parli.db.get_db()` would switch to PostgreSQL. The nightly refuses to run if it is set.
* `~/.config/opax/nightly.env` holds only optional `OPAX_*` overrides.

### Federal interests (authorised 3 October 2026)

The daily group runs `interests_federal`, then `x_interests`; Sunday's weekly group
runs `interests_qld`, then exports again after the weekly tie registers.

The Queensland PDF fetch retries HTTP 502 and 504 twice, waiting 10 and 30
seconds or the publisher's longer Retry-After. A requested wait above two
minutes defers the download. A persistent gateway error leaves the PDF cache
and database untouched. The runner reports the step as stale (exit 3) and
keeps the group due only if the database holds Queensland rows for this
Parliament. Missing prior data and invalid documents still fail the step.

The federal step uses `conduct_interests_federal refresh --db "$DB"`: Firecrawl for
www.aph.gov.au, the honest research UA for static/API PDFs, and raw-PDF Firecrawl
fallback. It never impersonates a browser. One shared budget reserves a credit before
each request: default/maximum **100**, lower with `OPAX_INTERESTS_CREDIT_CAP` in
`nightly.env`. A cold fetch has a base cost of 78 credits with the current 76-senator index and
direct PDFs, before retries; quiet cached runs use two index credits plus any still-unavailable pages.
Senate page caches compare the index's Last updated date, rather than file existence.

Store `FIRECRAWL_API_KEY` in `~/opax/.env`, mode **600**, like the existing credentials.
Transfer the value by stdin or a mode-600 file; never place it in a command argument,
shell history, log or git. `daily_refresh.sh` exports `.env` before the step. There is
no Mac config fallback in production. The key was installed on 3 October using stdin.
Bootstrap now installs `tesseract-ocr`, needed by the already-installed `pytesseract`;
that native dependency was absent at cutover and is installed on the instance now.
Unread scanned alterations keep warnings, OCR rows stay flagged, and unparseable
statements retain their previous disclosures.

The receipt `~/.cache/autoresearch/pipeline/interests-status.json` has chamber counts,
separate older-date holds, failed statement IDs, credits used/reserved/unknown, and safe
source limitations. Holds alone succeed and do not add an incomplete limitation. Only
a full two-chamber DB load defaults to the production receipt; manual `--chamber`,
`--dry-run` or fetch-only runs need explicit `--status` to write one. Date settling
uses Australia/Sydney. The federal step is limited to **45 minutes**. Exit
3 is a STALE warning, so QLD and exports continue. The manifest reads the latest daily
receipt every day, independent of KB changes. Missing credentials, exhausted credits,
blocked/empty responses and interrupted runs explicitly say that disclosures were
preserved. Missing/unreadable receipts do not clear old limitations.

For an interests-only rehearsal, start with `scripts/vm/ec2.sh start --maintenance`.
Copy the candidate code to a **scratch checkout**, copy only `members`,
`ext_interests_documents`, `ext_interests`, and `ext_ingest_log` from the production DB
opened read-only into a scratch SQLite database, and run only these steps:

```
# In the scratch checkout, with .env loaded without echoing it:
python -m parli.ingest.conduct_interests_federal refresh --db /scratch/interests.sqlite \
  --cache-dir /scratch/cache/federal --status /scratch/interests-status.json \
  --export-jsonl /scratch/federal.jsonl
OPAX_INTERESTS_CACHE=/scratch/cache/federal python -m parli.ingest.conduct_interests_qld \
  --fetch --db /scratch/interests.sqlite --export-jsonl /scratch/qld.jsonl
OPAX_DB=/scratch/interests.sqlite python scripts/export_interests.py --out /scratch/export \
  --money ~/opax/portal/public/graph/money.json --access ~/opax/portal/public/access.json \
  --fits ~/opax/portal/public/fits.json
```

Do not run a full nightly, commit/push from the instance or deploy for this rehearsal.
Compare with the committed/published interests tree, retain a receipt and spot checks,
then `scripts/vm/ec2.sh release`, `scripts/vm/ec2.sh stop`, and confirm `status` is
`stopped`. Read `opax-refresh-start` with `aws scheduler get-schedule`: it must remain
ENABLED at `cron(15 3 * * ? *)`, `Australia/Sydney`, targeting only this instance.
Schedules need no change for this feature. Full results are in
[the 3 October rehearsal](interests-refresh-2026-10-03.md).

## First-time setup

Everything is scripted and idempotent; nothing here is done implicitly.

1. **Provision** the instance (done). It needs the deploy key at `~/.ssh/opax_deploy` and an ssh config mapping `github.com` to it.
2. **Bootstrap** (on the machine, as `ubuntu`):
   ```
   ~/opax/scripts/vm/bootstrap.sh --fail2ban-ignore <your home IP>
   ```
   (from a fresh machine: `curl -fsSL https://raw.githubusercontent.com/jaketracey/opax/main/scripts/vm/bootstrap.sh | bash`).
   Installs packages, Australia/Sydney timezone, 4 GB swap, key-only SSH, fail2ban, `uv` and the locked
   Python environment, the clone (push url set to SSH), secret templates, and the systemd unit (**installed, not
   enabled**). Security updates are moved out of the background timers into the nightly power-off.
   `scripts/vm/bootstrap.sh --check` reports what is in place.
3. **Database and checkpoint**: `parli.db` and `arag_sync_state.json` must come from the same quiesced moment.
   The first cutover did this by hand (a consistent `sqlite3 .backup` snapshot on the desktop, zstd, rsync,
   decompress, `PRAGMA quick_check`, checkpoint copied at the same time). `scripts/vm/transfer_state.sh`
   automates the same thing (checkpoint, sha256, zstd, resumable rsync, verify, then move into place) and can top
   up later with `--mode delta`. It checks the free disk against the compressed file plus the database.
4. **Caches and the rest**: `SSH_OPTS="-i ~/.ssh/opax-refresh.pem -o IdentitiesOnly=yes" scripts/vm/transfer_state.sh --dest ubuntu@$(scripts/vm/ec2.sh ip) --only caches --copy-env`
   (run on the desktop), and from the Mac
   `scp -i ~/.ssh/opax-refresh.pem ~/.cache/autoresearch/bill_speech_briefs.json ubuntu@<ip>:.cache/autoresearch/`.
5. **Probe the sources** from the machine: `~/opax/.venv/bin/python ~/opax/scripts/vm/probe_sources.py`
   (see "Sources that may refuse a datacenter IP").
6. **Rehearse**: `OPAX_NIGHTLY_NO_PUSH=1 ~/opax/scripts/vm/nightly.sh`. Everything runs and commits locally; no
   `git push`, no status. **It does push new speeches to the KB**, so after this the desktop's pipeline must not run again.
7. **A real run**: `~/opax/scripts/vm/nightly.sh` (or `sudo systemctl start opax-nightly.service`), then check the deploy
   and `refresh-watchdog` (Actions → Refresh watchdog → Run workflow).
8. **Cut over**: on the desktop `scripts/vm/transfer_state.sh --mark-migrated`; on the machine
   `~/opax/scripts/vm/bootstrap.sh --enable` (it refuses if the state, secrets or deploy key are missing); then enable the
   two EventBridge schedules.

### The cutover rule

**After the machine's first successful nightly, the desktop must never run `daily_refresh.sh` with
`OPAX_SYNC_KB=1` again.** The KB push resumes from a per-machine checkpoint; two machines pushing
means duplicated resources and checkpoints that diverge. This is enforced: `--mark-migrated` writes
`~/.cache/autoresearch/MIGRATED_TO_VM` on the desktop, and `daily_refresh.sh` then exits 3 when
`OPAX_SYNC_KB=1` (a local-only refresh without it is still allowed). Only delete the marker to roll
back, and only if the machine has never pushed. `transfer_state.sh` also refuses to overwrite a machine
that has already run a nightly.

## Checking on it

The machine is off almost all day, so start with what needs no login:

* **The watchdog** (Actions → Refresh watchdog): green means `corpus.json` was stamped in the last 20 hours *and* the last
  nightly reported `ok`. Red means the VM did not run, did not push, the deploy failed, or the run reported problems (each
  problem is printed). GitHub emails the owner when a scheduled workflow fails.
* **`nightly-status`**: `git show origin/nightly-status:status.json` (or
  `https://raw.githubusercontent.com/jaketracey/opax/nightly-status/status.json`) →
  `{"date","status","started","finished","commit","deploy","summary","failures":[…]}`.
* **The deploy**: Actions → Deploy. A failed deploy opens a "Deploy failed <date>" issue.
* **The site**: `https://opax.com.au/corpus.json` → `version`, `refresh.checked_at`.

To read the logs, start the machine without triggering a run (`scripts/vm/ec2.sh start --maintenance`, then `ssh`):

```
systemctl status opax-nightly.service        # last run, exit status
journalctl -u opax-nightly.service --since yesterday
tail -n 80 ~/.cache/autoresearch/pipeline/nightly-$(TZ=Australia/Sydney date +%F).log
grep -E 'OK in|FAIL' ~/.cache/autoresearch/pipeline/daily.log | tail -20
tail ~/.cache/autoresearch/pipeline/poweroff.log
```

A source that is blocked for good will make the watchdog red every day; add its step to `OPAX_ALLOW_FAIL` (default `sa`) in
`~/.config/opax/nightly.env` once you have decided to live with the gap.

## Running it by hand

```
~/opax/scripts/vm/nightly.sh                              # the real thing (takes the lock)
sudo systemctl start opax-nightly.service                 # same, through systemd, including the power-off afterwards
OPAX_NIGHTLY_NO_PUSH=1 ~/opax/scripts/vm/nightly.sh       # everything but push and the status
OPAX_NIGHTLY_SKIP_REFRESH=1 ~/opax/scripts/vm/nightly.sh  # only the publish half (skips periodic groups and bill acquisition; retains catch-up)
OPAX_FORCE_GROUPS="weekly monthly" ~/opax/scripts/vm/nightly.sh   # run the periodic groups tonight whatever the day
OPAX_TODAY=2026-10-04 ~/opax/scripts/vm/nightly.sh        # pretend it is that (Sydney) date: Sunday 4th = weekly + monthly
~/opax/scripts/weekly_refresh.sh weekly                   # just the periodic loaders/exports, no publishing
OPAX_ONLY=fits_fetch,fits_apply,x_fits ~/opax/scripts/weekly_refresh.sh weekly   # debugging single periodic steps
OPAX_ONLY=nsw,vic scripts/daily_refresh.sh                # debugging one step (add OPAX_SYNC_KB=1 only on the VM)
gh workflow run deploy.yml --ref main                     # from anywhere with gh: deploy without a refresh
```

It is safe to run twice: a lock stops overlap, each fetch is incremental, the KB push resumes from
its checkpoint, and if nothing differs from `origin/main` (and `checked_at` is under 12 hours old) nothing is committed.

Periodic catch-up is stored outside git in `pipeline/periodic-refresh-v1.json`, alongside
`nightly-last.json`. On its first run it preserves the existing Sunday/first-Sunday/Thursday
calendar. Thereafter a missed scheduled date, interrupted or failed attempt, skipped acquisition,
or `NO_PUSH` rehearsal remains pending and is retried on the next ordinary acquisition night.
`OPAX_FORCE_GROUPS` overrides that night's selection while preserving other pending groups.
Ordinary catch-up keeps the slow FRL crawl separate from weekly/monthly work, within
the existing six-hour service limit. `last_attempt` is recorded just before a runner
starts; the least recently attempted family gets priority when both are pending, and
a newly due Thursday FRL run keeps its normal slot. A persistent register hold cannot
starve the other family; skipped acquisition does not count as an attempt.
The state records the Sydney date and confirmed commit only after all selected periodic exports
survive the nightly's validation and final publication, including a successful push (or verified
no changes against origin). Any failed final step or periodic stale/roster hold keeps all selected
groups pending conservatively. Approved source pauses retain their existing preservation policy.
The public nightly status includes this state under `periodic_state`; a fresh manifest alone does
not clear it. A damaged state file fails closed for inspection and is never silently reset.

Individual pieces (all run from `~/opax`, all read-only unless noted):

| Command | What it does |
| --- | --- |
| `python scripts/update_corpus_manifest.py --dry-run` | show the corpus.json diff against the live KB; writes nothing |
| `python scripts/update_corpus_manifest.py --always-stamp` / `--stamp-after-hours N` | also refresh `checked_at` |
| `python scripts/export_bills.py --fill-briefs portal/public/bills` | put speech briefs back (writes bill files) |
| `python scripts/verify_bill_briefs.py --base origin/main` | fail if any bill lost a brief |
| `python scripts/vm/validate_data.py bills votes corpus wrangler` | sanity-check what would be committed |
| `python scripts/bump_cache_epoch.py --date 2026-09-29` | set CACHE_EPOCH in both places |
| `python scripts/vm/probe_sources.py` | can this machine reach every source? |
| `scripts/vm/ec2.sh ip \| status \| start \| stop \| ssh \| release` | (laptop) find, start, stop, log in to the instance |

## How each piece behaves

**Periodic groups** (`scripts/weekly_refresh.sh`, contract in `docs/operations/periodic-refresh.md`). `nightly.sh` picks
the groups from the Sydney date: every Sunday runs `weekly`, the first Sunday of the month (day 1-7) also runs
`monthly`, and every Thursday runs `frl` (the instrument crawl alone, `OPAX_FRL_DOW`); `OPAX_FORCE_GROUPS` overrides the calendar and `OPAX_TODAY` pretends a date. They run right after
`daily_refresh.sh` (KB patches on: `OPAX_PERIODIC_SYNC_KB=0` turns that off for a rehearsal). Loaders that replace a whole
register write into a scratch file under `$PIPE/stage` and `scripts/ext_apply.py` reconciles them into `parli.db` (refuses an
empty or shrunken load, keeps row ids and reviewed labels, archives what it replaced under `~/.cache/opax/archive`).
Exports write to a temp file and `scripts/vm/keep_if_unchanged.py` installs it only when it differs from HEAD by more
than its timestamps. After the run the nightly validates each group whose files changed (`validate_data.py`) and reverts
just that group when the check fails; it also puts every periodic file back to HEAD if `weekly_refresh.sh` never reached
its end line (killed, lock held). A loader that exits 3 ("the source refused to change the register") is logged STALE, keeps
the last good rows, and shows up as a `warnings` entry in `status.json`, not as a failure. Time: see "How long it takes".

**QAO audit reports, phase 1 (`web/qao-audit-reports`).** Weekly Sundays only;
this wiring is inert until merged with the first accepted `portal/public/audit`
catalogue. `weekly_refresh.sh` checks HEAD before either step, so an untracked
bootstrap does not enable refresh. `qao_reports` runs
`python -m parli.ingest.qao_reports --quiet-hours` (20:00–08:00 Brisbane), then
`x_audit` runs `scripts/export_audit.py` through `export_step.sh dir` and its
keep-if-unchanged sweep. The `audit` data group owns only `portal/public/audit`;
`validate_data.py audit` verifies identity/count receipts, per-report licences,
recommendations, the attribution and the 40-file / 10 MB budget against HEAD.
All checkpoints, raw HTML receipts and the accepted snapshot are gitignored under
`scripts/state/qao/` inside the checkout. There are no database, KB or PDF-body
requests. Robots and the copyright grant are reread each run; minimum spacing is
two seconds or the publisher's longer crawl delay, with bounded 429/5xx backoff
and an 800-request ceiling. Any challenge stops acquisition without bypass.
An empty/incomplete acquisition, changed membership on any listing page, loss above 2%, licence
grant change or failed acquisition/export exits 3 and preserves the last good
published catalogue. Interrupted checkpoints resume within the same UTC day;
later days or completed runs reread membership and every report's licence.
Every run, including a resume, refetches all listing pages and reconciles rows
and paging edges before accepting the snapshot. Recommendation numbers and
stated counts reconcile within their source sections; discrepancies hold the
run. Unknown reuse notices and third-party captions withhold that report's
body-derived fields. Offline corrections use hash-verified saved report HTML;
`--reparse-cache --verify-listing` also refetches policies and full membership.
Unchanged report projections keep their original accepted timestamp; latest-run
counts and timing are separate operational receipts. PDF bodies, entity responses
and the app reader are phase 2, with document-level rights/redaction review.
Agency links require exact names and verified Queensland jurisdiction; a
same-named Commonwealth agency is not joined.

**FRL instruments, phase 1 (`web/frl-instruments`).** Jake approved the source on
9 October; the orchestrator owns the merge and catalogue promotion. The `frl` group (Thursdays; it was part of the
Sunday weekly until 18 Oct 2026, when its 9,208 s crawl left that night no room to test and publish) runs
`frl_instruments` (`python -m parli.ingest.frl_instruments`), then `x_instruments`
(`scripts/export_instruments.py`) only after complete count reconciliation. This wiring
is inert until the orchestrator merges the branch and the first accepted catalogue
is tracked on main. `weekly_refresh.sh` checks HEAD for `portal/public/instruments`
and skips both steps when it is unpublished, even if an untracked export exists.
The first catalogue was accepted locally on 9 October: 24,143 fully expanded titles
against 24,150 listed, with seven evidenced API gaps and a complete tail sweep.
The normal quiet guard, 468 attempts and ten-second minimum spacing applied;
there were no 429/503 or Retry-After waits. See [the acquisition receipt and gates](../coverage/frl-phase1.md).
The first acquisition/export is performed in the separate lane and committed there;
the weekly job cannot leave a first untracked export that obstructs a fast-forward.
The loader uses a persistent, gitignored checkpoint and snapshot under
`scripts/state/frl/` in the checkout. It never opens `parli.db`. A failed or empty acquisition, excessive count drift, or shrinkage above 2%
exits 3 and keeps the last good export.
The checkpoint fingerprints the filter, field/expand set, ordering, page size and
recovery strategy. The initial count is a separate anchor: observations may drift
by at most 50 in either direction. Counts are recorded at start, after each page
(from its returned `@odata.count`), throughout recovery and at the end. Repeated
boundary rows are deduplicated by id. A completed, mismatched or legacy checkpoint
rotates to `<checkpoint>.previous`; valid interrupted checkpoints survive later
quiet windows. On a later window the loader re-reads every plain membership page,
reusing complete expansion metadata only when that same id's source fields match.
This prevents a same-count membership change from reviving stale ids. The previous
schema-3 fully specified query can migrate its expanded metadata with the same
fresh membership pass; its offsets and gap allowances are not trusted.
The current API's
unbounded/bulk filtered version expansions time out. The phase 1 query bounds
`versions` to one returned row per title, retaining every field and the source's
current/latest flags without asserting the returned version is either. Detail pages
link the authoritative FRL latest version when a latest row was not returned.
Plain title pages and expanded metadata pages are read independently with
`$orderby=id`, `$top=100` and fixed `$skip` increments of 100. FRL's expanded
pages can omit a parent title. Navigation metadata is matched by explicit FRL id;
any omitted parent, wrong membership or absent expansion field is retried up to
three reads. A valid page that still omits parents then recovers each missing id
through its own single-title endpoint with the same expansion and transport guards.
Each response must match that id and the plain title metadata. An individual failure
holds publication; more than 50 recovery ids also holds as a systemic fault. This
limit is retained across resumes of the same checkpoint. `individual-fetches.json`
records requested ids, responses and completion/failure, and the final run receipt
lists `individual_fetch_ids`. Other malformed or mismatched pages still hold the run.
Explicit empty arrays returned for a title are legitimate source metadata. The final unique row count must cover the final listed count minus the permitted,
explicit plain-page gaps. After primary paging, a tail sweep rereads at least two
whole pages plus the drift margin, projected to ids. Any newly discovered id is
fetched through its own expanded entity response. A short final plain page is deferred to this
sweep and must be retrieved; it does not create a gap allowance. If totals remain short, the
sweep scans earlier id pages to find insertions before the current offset. It is
initially allotted 100 requests including retries and individual reads. If a
far-back insertion requires more prefix pages, that work is re-costed and logged,
with at most 300 tail attempts and 900 attempts overall. Explicit lower caller
caps remain binding. A count change at
the last receipt requires another sweep (at most three rounds); unresolved totals
or excessive drift hold publication. Short non-final plain pages use overlapping
ten-row windows, single-position reads and explicit neighbour boundaries, followed
by an alternative reverse-id listing projected to id. Candidate ids come only from
publisher responses and are read individually with the same expansion and scope
checks. Gap probing, including retries and candidate reads, is capped at 40 attempts
across a checkpoint. The gap strategy and limits are included in its fingerprint.
Publication permits at most ten unresolved plain titles and at most 0.05% of the
source count. Above either limit the run holds. Every exported title still needs
complete expansion fields; the allowance never covers missing version/department
metadata on an exported title. The snapshot records full probe evidence, and the
manifest/readiness flag carry `count` (FRL listed), `count_start`, `count_end`,
`drift`, `exported`, `unresolved_gap`, `gap_pages` (offset and shortfall) and a compact
`tail_sweep` completion/request summary. Full response/id evidence remains in the
checkpoint and snapshot. Only `/instruments` shows the small note
"FRL listed N; M could not be retrieved from its API" when a gap remains. Detail
pages stay unchanged, and the sitemap contains only exported FRL ids.
Full version history and complete current/latest supplementation remain phase 2.

The `instruments` data group owns `portal/public/instruments`. Its year chunks and
manifest and tiny `ready.json` flag are validated before publication, capped at
400 files / 25,000,000 bytes,
and wrapped with `export_step.sh dir` / `keep_if_unchanged.py --sweep`. Timestamp-only
refreshes retain HEAD's bytes for unchanged chunks. The attribution line carries the
latest full download date, so a new download day updates the manifest even when titles
are unchanged. Source metadata and OPAX-derived canonical links are separate. The portal gate rebuilds crawl assets from the new
manifest; sitemap URLs contain FRL ids only. It creates no instrument person entities,
joins or person search rows. The schema-1 `votes.json` contract is unaffected.
Navigation reads only the tiny `ready.json` counts/drift/sweep flag and adds its
desktop/drawer entry only for a complete flag. Shipped HTML contains no static link.
Nightly staging re-reads the tracked group roots before committing, so new chunks,
the readiness flag and deleted chunks within a published directory are all included.
`scripts/vm/test_frl_refresh.py` exercises the weekly guard and actual commit block
with offline Git fixtures: absent/untracked catalogue skips both steps; tracked
catalogue runs acquisition then export; held acquisition skips export; new/deleted
chunks are staged without unrelated edits; no tracked roots stages nothing.

The instruments cap is `ceil(count/100) × 2 + 40 gap probes + 100 tail requests
+ 8 policy/count receipts + ceil(10% of that subtotal)`, with a hard ceiling of
900. At 24,149 listed titles it is initially **696 attempts**, logged before paging.
A longer prefix backfill can recompute the same formula, capped at 900. Every
publisher request, including robots, terms, API pages and individual/retry reads,
is spaced by at least **10 seconds**. Larger robots delays are honoured. Backoff
honours Retry-After; a second 429/503 or a third Retry-After demand stops cleanly.
Policy reads are repeated each run. The loader compares an 18-second-per-attempt
bootstrap estimate with the remaining quiet interval and logs a warning if it is
shorter. Its per-request deadline is authoritative: the 45-second curl timeout
and 60-second end margin ensure acquisition stops before 08:00 Melbourne, keeping
its checkpoint for the next quiet window. A resume uses the same scope fingerprint
when the anchored count drift stays within 50; current membership is checked again.
Before every publisher request, including robots and terms, acquisition blocks
08:00–20:00 in **both fixed UTC+10 and Australia/Melbourne**. It stops if either busy
period begins mid-run. Their quiet-window intersection is 21:00–08:00 Melbourne
during AEDT and 20:00–08:00 during AEST. The pre-existing weekly `frl_acts` loader
uses the same guarded FRL transport and quiet-window function. Its first check is
before database access; each request/retry checks again, including after spacing.
Busy hours exit 3 and report STALE while preserving existing Acts. This is scoped API title/version metadata; consult the publisher before
a full-site/document crawl. Bodies and a public history reader require a later licence
review, source approval and a separate lane. The later app lane adds an iOS instruments
list and detail with its own static-export contract and device validation.

FRL catalogue availability is optional in routine builds and `node --test test/*.test.mjs`.
Absent/incomplete catalogues return noindex 404s and have no navigation or sitemap type.
The orchestrator must separately run `cd portal && npm run check:instruments-release`
before source promotion. That explicit gate fails until a complete, fully expanded,
reconciled export exists; it is deliberately outside nightly/deploy routine tests.
With no group arguments, `validate_data.py` reports `SKIP instruments (no catalogue)`
for a missing, unpublished catalogue. Explicit `instruments` validation still fails;
a deleted catalogue tracked in HEAD also fails instead of being skipped.

**Roster KB reconciliation.** After final data validation and the portal gate,
`reconcile_roster_profiles.py` previews changes to owned `roster-profile-*`
resources. It is **dry-run by default**. Only explicit `OPAX_ROSTER_SYNC_KB=1`
selects apply; the broader `OPAX_PERIODIC_SYNC_KB` switch cannot enable it.
Apply aborts above **30 combined retirements/replacements**, backs up originals
under `$PIPE/roster-profile-backups`, and verifies ownership, concurrent changes
and read-back. A failure is reported and retried next night. The first native
inventory and publication require supervised reviewed batches; see
[the roster audit and exact commands](../ROSTER-MIXUPS.md#4-kb-reconciler-safety-and-supervised-first-run).
Native reads use `~/opax/.env` on this box. The Mac currently has no usable KB
credentials and can run only the public GET preview or an offline captured plan.

**Reviewed holds (`scripts/vm/gate_hold.txt`).** One line per data group: the group, an expiry date (Sydney) and the
reason. The daily watchdog warns from 7 days before an expiry and goes red from 2 days before, so a hold is
renewed or removed in a reviewed change before the night fails on it. Before validation and the portal gate, the nightly puts each listed group that changed back to HEAD and reports it
as a status warning, so the gate's first full run tests only what may be published. A held export is not a publication,
so the weekly and monthly groups stay owed and run again each night until the hold is lifted. Use it when an export is known to need
a review: on 15 Nov 2026 the money, interests and speakers exports turned 17 test files red, one full suite took 2,598 s
of the 75 min budget, the blame search could not start, and every other group (the 2026Q3 expenses among them) was held
for the night. A hold past its expiry, a line without a date and reason, an unknown group, or a group with its own
acceptance state (bills, votes, divisions, evidence ...) fails the night loudly, and a dated group stays held: a hold
never lapses or lingers in silence. A group whose exporter reads a held group's files has to be listed too
(`scripts/vm/test_gate_hold.py` reads the exporters' source and fails otherwise; `test_nightly.sh` section 27b covers
the behaviour). Remove a line in the reviewed change that fixes its cause.

**A merged nightly fix applies the same night.** Bash has read `nightly.sh`, and sourced `data_groups.sh`, before the
run's own sync pulls `main`, so until 15 Nov 2026 a fix to either first ran on the second night after its merge. Now,
when the sync changed either file, the run starts again once with the new copy (`OPAX_NIGHTLY_REEXEC=1` marks the
restarted run, which never restarts again). The process, and so the unit's time limit, the lock (the same descriptor,
which a detached `git gc` left by the fetch may also hold), the start time in the status and the backfill cutoff's start
all carry over, and so does the environment the first copy exported (`PATH`, the git identity and `GIT_SSH_COMMAND`,
anything `nightly.env` set): a pulled change to the default of an exported variable applies from the next night. A pulled copy
that fails `bash -n` is not started, and a restart whose `exec` fails returns (`shopt -s execfail`; `OPAX_NIGHTLY_SHELL`
names the shell, default `bash`): either way the night goes on with the loaded copy and the status says so. Every other
script and `gate_hold.txt` are read after the sync and need no restart. `test_nightly.sh` section 2c covers it.

**Tracing a failed run.** A step that times out (124) or is killed (137) records the exit code
and elapsed seconds in its own log. When the portal checks hold back a group, the status
includes up to three failing line numbers per test file if the first JUnit report contains
matching stack frames. Use the file and line at the revision tested. Assertion text and
stack traces stay on the updater.

**Why a step failed, from the status.** When the daily or periodic refresh reports failed steps, `status.json` carries
`failed_step_logs`: for each failed step, the end of `pipeline/<step>.log` (`scripts/vm/step_tails.py`; on 16 Nov 2026
the status said `ipea (rc=1)` and nothing else, and the log is only on the box). A step's log is written afresh each
time the step runs, and six step names are used by both the daily and the periodic refresh (`ipea`,
`contract_suppliers`, `grant_recipients`, `x_suppliers`, `x_interests`, `x_grants`), so the nightly copies the end of
each named log when the refresh that ran the step returns (`keep_step_logs`, into `pipeline/step-logs-kept`, emptied at
the start of each night) and the tails are read from the copies: a daily step is `<step>`, a periodic step is
`periodic_<step>`. A group that fails validation is there too, as `validate_<group>`, with the validator's own
`FAIL <group>: ...` line. The validator runs before that log is written: a log that cannot be written is a status warning and
no tail, and the group is published or put back on the validator's verdict alone. `stale_step_logs` carries the same for each step a source refused (exit 3): a periodic group
stays owed while one of its steps is stale, and the reason is the last line of that log (`frl_instruments` ends
`FRL HELD: <reason>`). Failed steps are placed first, so when the tails run out of room the stale ones are left out.
A repair stage the growth guard holds (`senate_backfill` in the backfill warnings) is there as well, cut to the
exception lines of its log: the guard reports any error in its counters check with one fixed message, and the error
itself sits above the last traceback.
The status branch is public, so the
tail is treated as published: at most 15 lines and 2 KB per step, failed steps only; every value `.env` and
`nightly.env` give a step (bash sources them in a clean shell and its environment is read, so quotes, comments and
`export` mean what they mean to the steps) and every credential-named environment variable is replaced, raw and
percent-encoded; then anything shaped
like a secret is masked (authorisation headers, `key=value` secrets, URL credentials and query strings, email and IP
addresses, home directories (the prefix becomes `~`), internal host names (`<host>`: EC2 `ip-...` and `ec2-...`
names, anything under `.internal`, `.local`, `.lan` or `.localdomain`, and the box's own name unless it is a plain
word; the public hosts the steps fetch from are left), long hex or base64 runs). It errs towards masking: a commit hash goes too. Known values
are also matched as JSON or repr prints them and line by line when they span lines. Residual risk, not covered: a
value under 6 characters, an all-digit value under 8, and a value a step wraps across two lines or transforms before
printing. A tail that
cannot be made is left out and never costs the night its status. The status itself is built beside
`nightly-last.json` and moved over it: if it cannot be built with the tails it is built without them, and failing that
a short `failed` status says the status could not be built. Last night's file is never published again. `scripts/vm/test_step_tails.py` and `test_nightly.sh`
section 3b (a step that prints every credential it can see) cover it.

**Portal test gate.** The deploy job runs the whole portal suite before it ships, and the suite reads the generated files
(grant shards, money graph, suppliers, pay, parliamentarians ...). So after validation the nightly rebuilds the search
catalog (`npm run build:search`, ~50 s), refreshes the content stamps (`scripts/stamp_assets.mjs`, as the deploy's
`build:release` does: a rebuilt `person-paths.js` is a new `?v=` in `canonical-urls.js` and up the import chain) and runs
`node --test test/*.test.mjs` against the new data. If it is red, the groups to blame are found inside `OPAX_GATE_BUDGET`
(default 75 min since 10 Nov 2026, counted from the first run): every changed group is backed up and put back to HEAD, the test files that
failed (read from the run's JUnit report) are re-run on that baseline, and the groups are added back in halves, re-running
only those files; a green half is kept, a red half is split until each culprit is alone. Culprits stay at HEAD; groups the
budget did not reach are held too; the kept groups get a closing full run (which also rebuilds their derived files) and are
published. If the failing files are red even with everything reverted, it is red on `main` itself: nothing but `corpus.json`
is published and the deploy job will report it. The status names each held group. Before each focused trial the gate reserves
the trial's own cost plus the closing full run; the first trial's cost is estimated from the build and stamp time plus the
failing files' times in the JUnit report, not another whole suite (until 10 Nov 2026 it reserved two full runs, so a 23 min
suite inside the 45 min budget never started the search and held every group for a fingerprint test that one weekly export
had tripped). On 18 Oct 2026 the old loop (each group
alone, then cumulatively, the whole suite every time) re-ran six identical ~15 min suites until the 6 h unit limit, with two
culprits (the roster export and the instruments test) and the divisions catch-up waiting behind them. Every tracked file a
night writes belongs to one group (`scripts/vm/data_groups.sh`), including what the build derives from it: `person-paths.js`
and `growth/sponsors` travel with the roster, the donor index and `growth/donors.json` with money, `growth/agencies` with
suppliers; the uncapped `money-receipts.json` and `money-industry-totals.json` that `x_money` writes with the map are money's too
(until 15 Nov 2026 no group owned them and the export wrote them in place, so the gate could neither put them back nor
commit them: a blame trial would have tested HEAD's map against the night's receipts; `export_step.sh json --also` now
installs all three together and `scripts/vm/test_export_step.py` checks every portal file the refresh scripts name has a group); `seo-links.json` (written by the stamp step from bills and roster) with people; the search manifest and party-member
index read every group and are put back to HEAD after the gate. Some derived files read more than their owner
(`growth/sponsors` and `seo-links.json` read the bills too), so when a red gate ends without a green build of exactly
the data that stays (budget spent, closing run skipped or red), every derived file goes back to HEAD with the groups, and
so does every other file the gate's builds changed (compared with what differed before the gate), so a step cut mid-write
cannot leave half a file under a group the night never changed. Every build, stamp and test command runs under `timeout`
with what is left of the budget; any failure that ends at or after the deadline (124, or 137 after a TERM the step
ignored) is a cut, so its trial proves nothing and its groups are held untried, never blamed. The closing full run only
starts if its last measured duration still fits; otherwise nothing new is published and the status says so. When a kept
group changed a stamped generated module, the restamped importers are committed with the data, so `main` passes
`stamp_assets --check`; only files whose whole diff is `?v=` stamps qualify, anything else the build wrote outside the
data paths goes back to HEAD. Needs Node 24 and `portal/node_modules` (bootstrap installs them; `npm ci` is re-run
when `package-lock.json` changes); without them the gate is skipped with a warning. `OPAX_TEST_GATE=0` turns it off. It found
its first real coupling in the VM rehearsal: `export_parliamentarians.py` on its own drops every person's `representation`
(added by `enrich_profile_jurisdictions.py`), which turned `grants-research.test.mjs` red; the weekly `x_people` step now runs
`scripts/vm/export_people.sh` (export + enrichment). Two tests used to pin generated data (`grant-recipient.test.mjs` a single
recipient, `program-notes.test.mjs` the top-500 ranking): the first samples the export now and `export_grants.py` always lists
the programs `program-notes.json` describes.

**Failure policy.** The data steps fail soft; the nightly reports everything that went wrong at the
end (in `status.json`, so the watchdog can email) and keeps publishing whatever is still good.
- A refresh step that fails (other than `sa`) is recorded and the run continues.
- The KB push (`arag_sync`) is capped at `OPAX_PUSH_TIMEOUT` (default 2 h) so a big catch-up push (the KB takes ~12-30k
  resources an hour) cannot use up the unit's limit and stop the night before it commits and deploys. A push cut by that limit
  is logged PARTIAL, resumes from its checkpoint next run and reaches `status.json` as a warning, not a failure.
- `link_speakers` or `classify` failing **blocks the KB push** (`OPAX_SYNC_GATE`): the push is permanent
  and moves the checkpoint, so it must not run on half-processed rows. It resumes next night.
- Bills whose fetch/export fails or times out, whose count shrinks, that lose any existing bill or brief,
  or that fail validation, are reverted to HEAD; the other groups and manifest still go.
- The manifest updater refusing (KB reports >1% fewer resources than the manifest, or a kind that
  will not answer) leaves `corpus.json` and `CACHE_EPOCH` alone. The other data under `portal/` still goes out and
  still starts the deploy; the status reports the manifest failure.
- The run stops outright only if the checkout cannot be synced, or `daily_refresh.sh` did not actually complete a run.
- Push race with a human: `git rebase origin/main` and retry, five times. A refused push (deploy key, network) leaves the
  commit local and it goes out on the next run.
- The power-off always happens (unless held), even if the run crashed or hit the 6 hour limit, so a hung run cannot leave a
  paid instance on all day. The 10:30 EventBridge backstop is the second guard.

**`corpus.json`** is written by `scripts/update_corpus_manifest.py` from three sources only: the live KB
(`counters()['resources']` and one `POST /catalog` per `kind` and `source` label), the last block of
`daily.log` (row deltas and the newest-date table), and the repo/DB (bill counts from `bills/index.json`,
newest NSW release from `parli.db`, read-only). When the KB changed since the manifest was written it updates
`version` (Sydney date), `expected_resources`, the breakdown (previous total plus what each kind gained, so it always
sums), `collected_speeches`, the matching `sources[].docs`, `resource_counts`, `raw_source_updates`, the
"Federal Hansard is current to …" line and `checked_at`. If the KB did not change it only moves the bill-derived and
newest-release fields when they moved, plus the daily `checked_at` stamp. Rows that report a slice rather than a whole
kind or source (GrantConnect notices, MLCI awards, AEC donations) and every hand-kept section (`known_defects`,
`enrichment`, `grants_research`, `structured_sources`, …) are never touched. It was checked by reproducing the 28 September
commit (`9e668760`) from the 21 September manifest against the live KB: identical except `checked_at`.
`corpus-stats.test.mjs` asserts structure (breakdown sums, ISO date, the PM and NSW rows), not numbers.

**Federal bill acquisition and full export.** Step 2c sources `scripts/vm/bills_refresh.sh` and runs
`scripts/refresh_bills.sh` with `OPAX_SYNC_KB=0`. This replaces the former unconditional `bills` step in
`daily_refresh.sh`, so it cannot run twice or inherit that script's KB publication switch. The wrapper runs
`scripts/bills_registry/bills_fetch.py --parliaments 48 --refresh`, then the full
`scripts/export_bills.py --out portal/public/bills`. `OPAX_BILL_PARLIAMENT` overrides 48 at a future turnover.
Only the current parliament is fetched; the full export reads every parliament already in the registry and
the reviewed exposure drafts, which also lands the optional division `title` and `sponsor_person_id` fills.
No bill schema or mobile `votes.json` changes are part of this step.

The fetcher uses Python's standard library and writable `~/.cache/autoresearch/parli.db` (its path is fixed in
`bills_common.py`, independent of `OPAX_DB`). Step 2c pins the export's `OPAX_DB` to the same file. The box needs
the existing `bills_v2`, `bill_events`, `bill_sources` and `bill_links` tables, plus the usual exporter evidence
tables (`speeches`, `members`, `ext_divisions`, `ext_votes`; `members` also enables sponsor matching). The lane does not create
or migrate the database. Listings come from `parlinfo.aph.gov.au` in pages of 100, followed by each billhome;
the fetcher upserts bills, progress events and billhome source rows, records EM references, and commits after
each bill so it releases the writer before the next request. It does not acquire EM/bill text or generate
summaries/links. HTML is cached under `~/.cache/autoresearch/bills_v2/{listing,billhome}`; `--refresh` bypasses
old cache contents. No APH credentials are needed. Egress HTTPS to ParlInfo, DNS and writeable cache space are
required. The measured VM source probe below already answered from AWS; this lane has only been tested with
fixtures, so a full-volume fetch has not been re-probed.

Requests are spaced at **0.7/second**, with 45-second request timeouts, three attempts and exponential
backoff; 20 consecutive 403 responses stop the fetcher. A failed/unrecognised listing or any failed homepage
exits nonzero. The wrapper has one combined **20-minute** GNU timeout (`OPAX_BILLS_TIMEOUT`, plus a 60-second
kill grace) for fetch and full export. A failure can leave additive DB/cache progress, but the static bills
are restored and nothing from that failed export is published. The next scheduled acquisition resumes via
the same upserts; pending catch-up retries on the very next acquisition-enabled night.

`scripts/vm/bills_guard.py` selects the cadence from **yesterday's Sydney date**, overridable by `OPAX_TODAY`
for rehearsals (the override is the morning's date). `SITTING_RANGES` records the actual sitting days:
**12–15 and 26–29 October, 16–19 and 23–26 November 2026**. The 03:15 refresh therefore includes the final
Thursday's introductions on Friday morning. Sundays also run the weekly refresh.

| Actual sitting dates | 03:15 Sydney acquisition/export dates | Monday morning for that sitting |
| --- | --- | --- |
| 12–15 Oct 2026 | 13, 14, 15, 16 Oct | 12 Oct skipped |
| 26–29 Oct 2026 | 27, 28, 29, 30 Oct | 26 Oct skipped |
| 16–19 Nov 2026 | 17, 18, 19, 20 Nov | 16 Nov skipped |
| 23–26 Nov 2026 | 24, 25, 26, 27 Nov | 23 Nov skipped |

There is no APH calendar request. Before the 2027 sittings, extend `scripts/hubs/sitting-2026.json` with the **actual sitting
dates** (set `refresh_bills` for the shared bill/division refresh cadence), not the following mornings: the scheduler subtracts one Sydney calendar day itself, including
across daylight saving changes. Unlisted dates retain the Sunday cadence. Catch-up overrides these skips.
`OPAX_NIGHTLY_SKIP_REFRESH=1` skips acquisition while the existing fill/verify publication half still runs.

Federal divisions now share this exact calendar through `scripts/vm/divisions_guard.py` and
`scripts/vm/divisions_refresh.sh`. The reviewed refresh fetches TVFY, maps the legacy federal
tables into `ext_divisions` / `ext_votes`, and retains mobile `votes.json` schema 1 before the
existing web division/SEO exports. It has a 20-minute budget, automatic one-time catch-up from
20 August, loss guards, keep-if-unchanged, rollback and retry markers outside git.
Division rollback also restores each bill's `divisions` list and its index count to HEAD,
retaining independent bill updates. Validation and permanent portal-gate rollbacks restore
these dependencies before the final publication guard and summaries. The final guard
refuses a bill relationship or SEO entry pointing to an unpublished division page.
TVFY office markers (`PRES`, `DPRES`, `SPK`, `DSPK`, `CWM`, etc.) are missing party
evidence; dated membership may supply the affiliation, otherwise it stays unknown. No separate
box scheduler or new dependency is needed. Source publication may arrive later than the
following-morning check; use the actual coverage date in sitting hubs. Diagnosis, rollout and
source-delay limits are in [the federal divisions report](../reports/2026-10-10-federal-divisions-gap.md).

The guard compares the working export with HEAD's index and bill files. It refuses a smaller count,
duplicate/inconsistent index keys, missing indexed files, a changed file identity, any absent old index key
(even if replaced by a new key at the same count), or any deleted committed bill JSON. It runs after the
full export, again after fill/brief verification, and before staging. Any failure restores **only**
`portal/public/bills` to HEAD and cleans new bill files. The existing data validation and portal test gate
can also hold the whole bills group. `keep_if_unchanged --sweep` restores byte-identical committed JSON for
stamp-only changes after briefs are filled. Acquisition/export/guards never write or revert `votes.json`.

The freshness guard holds an existing bill at its **byte-identical HEAD document and HEAD index row** if
its latest recorded stage date or `status_as_of` goes backwards or disappears, its status/lifecycle rank
goes backwards, the number of stage events or divisions decreases, or any division key disappears.
Changing a stage event's label or date is accepted when none of those regressions occurs. Each accepted
correction logs `bill X: stage event corrected: …` with the changed stage/house/date signatures; event
reordering, new events and URL/title enrichment alone do not count as corrections. The shared export
vocabulary in `scripts/bills_registry/bills_stages.py` orders unknown, exposure draft, before parliament,
introduced/first reading, second reading, committee, third reading, passed one house, passed both houses,
and royal assent. Lapsed, rejected and withdrawn are terminal. Repeated stages in the second chamber do not reset progress:
the guard takes the furthest recorded stage, with third readings in one/two chambers counting as passage
through one/both houses. Status is checked separately from stage history, so retained old DB events
cannot hide the review's `passed` (9 Oct) → `before_parliament` (1 Oct) degraded page.

Each held bill and all its reasons are logged; isolated holds add a nightly warning while other bills
continue. If **more than five bills OR more than 2% of HEAD bills** regress, the guard logs
`WARNING: HOLD ALL BILLS` and the entire bills group reverts, including new files. Exactly five bills and
exactly 2% are allowed only when neither limit is exceeded. Threshold refusal retains catch-up. Accepted
stage corrections do not count toward either threshold.

**First-run catch-up.** On the first acquisition-enabled run after this lane merges, step 2c creates
`~/.cache/autoresearch/pipeline/bills-refresh-v1.pending` and `bills-refresh-v1.initialized`. The pending
marker forces fetch and full export even on a non-sitting weekday or Saturday, landing the title/sponsor
fields that night. It is deleted only after the export survives bill/brief verification and the later data
gates, and the data commit succeeds (or no commit is needed). The initialized marker stays outside git,
so checkout sync cannot re-arm it. A fetch/export/brief failure, bills rollback, interrupted run or commit
failure keeps catch-up pending for the next night. During portal test attribution, a temporary bills
rollback restores its acceptance state with its backup; two unrelated failing groups cannot leave
catch-up pending after the restored bills successfully commit. A permanent bills rollback still retains
the marker. A push failure leaves the accepted commit locally for
the nightly's existing retry path. To request another catch-up, create the pending marker on the box:
`touch ~/.cache/autoresearch/pipeline/bills-refresh-v1.pending`.

After the final data gates, the nightly log, status summary and summary commit message include
`bills: N new, M changed, T titles filled, S sponsor IDs filled`. New counts compare index keys; changed
counts are existing bill documents that differ from HEAD, excluding `index.json` and newly added bills.
Titles count bill/division pairs gaining an optional title; sponsor IDs count bills gaining an ID,
including new bills. Counts describe retained data, so a reverted group reports zero gains.

**Bill KB sync stays off.** It should remain off for this lane: `publish_bills.py` would write before the
static bill retention and brief/data gates, and reverting JSON cannot undo those KB writes. The sitting-week
hubs consume the static files. Enabling bill KB publication belongs in a separate reviewed change after
the final gates, with its own budget/retry policy. The existing speech-brief phase still reads the KB and
cache, and the unrelated daily/periodic KB sync keeps its current settings.

**Bill speech briefs.** The exporter retains briefs for unchanged speech identities and leaves new ones
empty; `--fill-briefs` restores missing briefs from the
brief cache, asks the KB about speeches it has not seen, and **re-asks about empty ones** (the enrichment Worker
writes briefs onto recent speeches after the first export): every empty speech dated in the last 60 days, and the
1,500 least-recently-checked older ones, each at most once per 20 hours (`--recheck-hours/-limit/--recent-days`).
Failed fetches never blank an existing brief. `index.json` is written in the committed layout
(`indent=1`) and keeps its old `generated_at` when nothing else changed, so a quiet night leaves no diff.

**Deploy workflow** (`.github/workflows/deploy.yml`): starts on a push to `main` that changes what the Worker is built from (`portal/`
except tests and markdown, `scripts/`, the Python version and lock, the ACT invoice release, the ingest user agent and
the design tokens; the full list is the workflow's `paths`), so merged portal and data PRs deploy themselves (a push that only changes portal tests or markdown does not deploy; run it by hand if needed), or by hand (Actions → Deploy → Run workflow); never on pull_request (the repo is public and the job holds the Cloudflare
token). Concurrency group `deploy-production`, no cancellation. The restamp commit it pushes back is pushed with
the job's `GITHUB_TOKEN` (whose pushes start no workflows), carries `[skip ci]`, and the job refuses to run for the bot's own pushes, so it cannot loop. The restamp
(`scripts/restamp_commit.sh`) commits every file `stamp_assets.mjs` writes or hashes that the build changed, as listed by
`node scripts/stamp_assets.mjs --files` (the pages, `spa-shell.js`, `seo-links.json`, `_headers`, the module importers, the
stamped bundles and `search-catalog/manifest.json`, whose report count the coverage table shows), then checks that commit
out on its own, before the first push and again after every rebase onto a newer main: if `stamp_assets.mjs --check` fails
there or stamping leaves it dirty, nothing is pushed on that or any later attempt and the job fails (13 Nov 2026: a fixed
file pattern committed `index.html` without `spa-shell.js`).
`voice.js` and `chunks/` are never committed because esbuild bakes the absolute checkout path into their hashes, so a CI
build never matches the committed one. The `skip_tests` input is an
emergency escape hatch. It always uses `npm run deploy`, never a bare `wrangler deploy`.

**Watchdog** (`.github/workflows/refresh-watchdog.yml`): daily 11:00 Sydney (01:00 UTC; 12:00 in daylight saving). Fails if the live `corpus.json`'s
`refresh.checked_at` is older than 20 hours (a healthy night leaves it a few hours old, a missed night about 28), if the
status branch cannot be read or its last run is older than 30 hours, or if the last run's status is not `ok`. Run it by
hand from the Actions tab to test. The status receipt must also finish no more than five minutes before the live
manifest's `refresh.checked_at`; this grace permits publication timing but rejects an old `ok` receipt after a failed status push.

**Security updates** are applied by `poweroff-if-idle.sh` once per night (`apt-get update` then `unattended-upgrade`, 25 minute
limit) because the machine is off when the usual background timers would fire; those timers are switched off. The
power-off after them is the reboot, so a new kernel takes effect at the next start.

## Evidence refresh (weekly and first-run catch-up)

`scripts/vm/evidence_refresh.sh` follows the bills marker/acceptance pattern and owns only
the `evidence` data group. On acquisition-enabled runs it exports on Sunday in
Australia/Sydney, or any day while `evidence-refresh-v1.pending` exists. The first such run
creates both pending and initialized markers. Pending is removed only after the export,
source audit, publication guard, data validation and portal gate succeed for evidence and
the data commit succeeds (or no commit is needed). Initialized remains outside git, so a
checkout sync cannot re-arm catch-up. A permanent evidence rollback, failed commit or
interrupted run retains pending. An innocent trial rollback restores the evidence acceptance
state with its backup, so unrelated test failures do not prevent completed catch-up.
A failed push leaves the accepted local commit for the existing nightly retry path.
`OPAX_NIGHTLY_SKIP_REFRESH=1` and `OPAX_NIGHTLY_SKIP_PERIODIC=1` skip the step and preserve
pending; forced weekly/monthly groups do not alter its Sunday/catch-up cadence.

**Inputs and readiness.** This is an export of already completed sidecars, with no mention
rescan or sidecar update. The exporter reads `speeches` and `ext_press_releases`, and counts
`government_grants`, from the corpus DB. The source audit additionally reads grants and
`postcode_electorates`. The main sidecar supplies `entities`, `evidence`, `progress`,
`identities` and `aliases`; places supplies `entities`, `evidence`, `progress`, `meta` and
optional `representatives`; identity decisions supplies `decisions`; additional mentions
supplies `entities`, `evidence` and `progress`. `passage_text.py` reads the committed
`portal/public/parliamentarians.json` roster. Each SQLite input is opened with `mode=ro`;
joins use temporary SQLite tables/views and may need temporary sorting disk space. No KB
read or write is needed, and the step does not load credentials.

The default source is `~/.cache/autoresearch/parli.db`. Override it with
`OPAX_EVIDENCE_SOURCE` to use a frozen matching corpus snapshot. Sidecar defaults are
`evidence-layers-full.sqlite`, `evidence-places.sqlite`, `evidence-identity-decisions.sqlite`
and `evidence-additional-mentions.sqlite` in the same cache; their overrides are
`OPAX_EVIDENCE_LAYERS`, `OPAX_EVIDENCE_PLACES`, `OPAX_EVIDENCE_DECISIONS` and
`OPAX_EVIDENCE_ADDITIONAL`. All five files must exist. The exporter must satisfy exact
source/progress counts, grant programme rowid, identity review and additional coverage;
there is no incomplete override. Before creating staging or invoking export,
`evidence_inputs.py` opens available inputs read-only and checks the same coverage
requirements within **60 seconds plus a 5-second kill grace**, configurable with
`OPAX_EVIDENCE_READINESS_TIMEOUT`. A timed-out probe reports waiting and cannot block
later groups indefinitely. Unreadable coverage or a growing source with old sidecars
produce **one warning per attempted night**, return success and preserve catch-up; the
status summary says `evidence: waiting for inputs (mismatch: …)` and names the affected
files. Missing sidecars (none were ever provisioned on the box; see
[the 13 Nov report](../reports/2026-11-13-evidence-layers.md)) are one info line instead:
the status says `evidence layers: snapshot 8 Sep 2026; rebuild pending a decision`, the
day read from the shipped `portal/public/evidence/stats.json`, and the log line also names
the missing files. Either way no export retry occurs that night. Shards stay unchanged.
Coverage counts alone do not prove source text provenance; the full export/source audit
still gates publication after readiness. See [evidence-provisioning.md](evidence-provisioning.md)
for the five-file inventory, exact-size receipts, WAL-safe snapshots and match verification.
The checked-in transfer inventory does not provision the sidecars: the orchestrator must
supply a reviewed matching set before catch-up can succeed. This lane has not inspected or
changed the refresh box, any real DB or KB. Python's standard library and the existing
GNU timeout/git tools suffice, so the export can run on the box once these inputs exist.

**Publication guard.** The fresh export and full source audit run in
`pipeline/evidence-stage.<random>/export`, never over the shipped tree. The guard rejects
incomplete/malformed output, inconsistent index/shard/stat totals, missing related IDs,
invalid lookup entries, more than **2% loss** of either content or lookup shard counts or published entity/record
connections, **any lost public entity**, and **any lost excerpt ID** (including removal from
its prior entity) except a rotation (below). Counts compare to HEAD, with exactly 98% allowed.

*Byte ceiling (rule set 13 Nov 2026).* The tree on main when the rebuild was approved,
**164,138,847 bytes**, plus **25% headroom**: the whole tree must stay at or below
**205,173,558 bytes** (`SHIPPED_BYTES` and `HEADROOM_PERCENT` in `evidence_guard.py`). It is
not tied to HEAD, so new entities, aliases and year buckets can grow the tree up to the
ceiling; past it the export is held until a reviewed edit of those two numbers. Each file
must also stay within Cloudflare's **25 MiB** static asset limit.

*Excerpt rotation.* The exporter shows each entity's 12 newest excerpts. An old excerpt may
leave that window only when its entity's record count grew, by no more excerpts than the
count grew, the entity still shows at least as many excerpts, and the excerpt is no newer
than every excerpt now shown (undated excerpts sort last). Any other excerpt that vanishes
is a loss and holds the whole export.

The existing keep-if-unchanged semantics suppress timestamp-only changes in staging
before the budget check, and sweep the installed tree. Metadata must reconcile as well.
Ambiguous lookup aliases keep unpublished candidate IDs alongside a published target,
matching the exporter's existing protection against attaching the wrong entity.
All inputs remain read-only. On export/audit/guard/install/validation/test/commit failure,
the evidence group returns to HEAD and newly written shards are cleaned. The staging
directory is removed; an uncatchable kill is cleaned by the next checkout sync. Other data
groups continue, with a failed step recorded in the nightly status.

**Logs and budget.** The step logs elapsed seconds and its exit status for the combined
export/audit/guard/install operation. `OPAX_EVIDENCE_TIMEOUT` defaults to **20 minutes**, plus
GNU timeout's 60-second kill grace. After the final data gates, the log, status summary and
commit message describe retained changes as `evidence: N changed shards, M records with
text changed, F cleaned fields`, with `, E new entities, R excerpts rotated out by newer
records` appended when either is non-zero. Shards include content and lookup JSON, excluding metadata.
Records are distinct retained excerpt IDs whose `text` changed; fields count changed `text`
and `details.excerpt` display fields, including whole-word window rebuilding, entity decoding,
whitespace and join repairs. New excerpt IDs do not count as cleaned old fields.

Full export/audit runtime is **unmeasured**. The earlier desktop text-only benchmark was
29.985 seconds for 109,533 excerpts; it excluded source reads, million-row SQLite
grouping/sorting, window reconstruction and auditing. Budgeting 20 minutes is a protective
cap, not a timing claim. The old tree plus staging needs about 312 MiB, plus sidecars,
SQLite temporary space and guard memory. The first retained content diff may be broad.
Sidecars absent or stale retain catch-up and report waiting as a warning; the night stays
green if its other steps succeed. Provisioning may remain undecided indefinitely.
The byte ceiling can still hold a correct export once the tree outgrows its 25% headroom;
re-baseline it by review, not automatically.

## Connections rebuild (monthly evidence run)

The connections layer (`portal/public/evidence`, the `/connections` pages, profile "Across the record" panels and
the connection tools) is rebuilt as a whole from the live `parli.db` once a month. Decided 13 Nov 2026 (rebuild,
not freeze; [the diagnosis](../reports/2026-11-13-evidence-layers.md)). The first rebuild, a supervised run on
13 Nov 2026, was **not published**: the publication guard held it because 226 entity IDs and 1,822
excerpts vanished ([the hold report](../reports/2026-11-13-connections-rebuild-hold.md)). Leave the schedule
off until a rebuild passes the guard; until then every rebuild would hold the same way.

**What runs.** `scripts/vm/build_evidence_bundle.py` builds four sidecars in order (primary mentions, places,
identity decisions, additional mentions), copies the four source tables it needs into the bundle, verifies
the databases, exports, runs the full source audit and applies the publication guard. It holds
`BEGIN IMMEDIATE` on `parli.db` for the whole build, so no source writer can run beside it. The nightly's
evidence step then exports from the bundle again into staging, audits and guards it and installs it; the
portal gate, corpus manifest, commit, push, bundle activation and status follow as on any night.

**Measured, 13 Nov 2026** (t4g.large; 1,626,175 speeches, 22,505 releases, 230,007 grants; the scans
are CPU-bound on one core, about 1.7 µs per character of speech text):

| Builder stage | Time |
| --- | --- |
| primary mentions (first speech scan) | 2 h 58 min (10,714 s) |
| places | 7 min (428 s) |
| identity decisions | 40 s |
| additional mentions (second scan) | 1 h 11 min (4,287 s) |
| copy of the source tables | 4 min 37 s (277 s) |
| export | 13 min 38 s (818 s) |
| full source audit | 8 min 25 s (505 s) |
| **whole build** (`receipt.json` `seconds`) | **5 h 7 min (18,442 s)** |

The nightly's evidence step then exports and audits again from the bundle (about 22 min, from the export
and audit rows above), and the portal gate takes about 15 to 23 min.

**Why its own boot.** About 5 h 7 min with parli.db frozen does not fit beside acquisition, nor in the
03:15 boot's window (6 h nightly limit, 10:30 backstop, 11:00 freshness watchdog). So:

- EventBridge `opax-refresh-evidence-start`, `cron(0 11 ? * SAT#1 *)` Australia/Sydney, same role, target,
  retry policy and window as `opax-refresh-start`, starts the box at 11:00 on the first Saturday. Saturday
  has no weekly, monthly or FRL group, and the morning's nightly has finished by then (it ends by 09:15 at
  the latest; the backstop stops the box at 10:30).
- `run-nightly.sh` (with `OPAX_EVIDENCE_MONTHLY=1` in `~/.config/opax/nightly.env`) treats a first-Saturday
  boot as the rebuild when `pipeline/nightly-last.json` is dated today and its `run` is `nightly`. The 03:15
  boot finds no status for today and runs the nightly; a boot after the rebuild (`run` `evidence`) runs
  an ordinary nightly, never a second rebuild.
- The rebuild is `nightly.sh` with `OPAX_EVIDENCE_RUN=1`: `OPAX_NIGHTLY_SKIP_REFRESH=1` (no daily refresh,
  bills, divisions or Senate video; periodic groups stay owed) and `OPAX_EVIDENCE_BUILD=1`.
- Limits: the build budget `OPAX_EVIDENCE_BUILD_TIMEOUT` (default 7 h on the rebuild, about 37% over the measured build, now passed to
  the builder as `--timeout-seconds`; before 13 Nov the builder kept its own 90 minutes whatever the
  variable said), the export/audit/guard limit `OPAX_EVIDENCE_TIMEOUT` (45 min on the rebuild, about twice the measured 22 min), the
  whole run `OPAX_EVIDENCE_RUN_LIMIT` (8 h 30 min, `510m`, `run-nightly.sh`: build plus export plus gate with room to spare; expected about 6 h), and the unit's `TimeoutStartSec=9h`
  outside all of them. ExecStopPost powers the box off as after any night.
- The build grows with the corpus (about linearly in speech text). Re-measure from the rebuild's
  `receipt.json` stage seconds and raise the budgets before they bind.

**Disk.** A bundle is about 12.75 GB, 11.9 GiB (sidecars 3.9 GB, the 8.7 GB copy of the source tables and the 0.17 GB export). The box keeps one bundle between
rebuilds, the published one (`pipeline/evidence-bundle-active.json` names it). The build first drops it and its
pointer (`evidence_bundle_state.py prepare`; receipts stay in `pipeline/evidence-bundle-history`), so the disk
never holds two. Peak use during a build was 15.8 GiB above the starting use on 13 Nov (19.3 GiB free at the lowest, during the export), against 35.1 GiB free before it; the builder also
keeps 5 GiB plus 1 GiB free. The published tree itself is in git.

**Alerting.** The rebuild publishes its own status (`run: evidence`) to `nightly-status`, but Sunday's
nightly overwrites it before the watchdog reads it. So with `OPAX_EVIDENCE_MONTHLY=1`, the evidence step
fails the night once the shipped export is more than 40 days old (`OPAX_EVIDENCE_STALE_DAYS`): one missed
rebuild turns the watchdog red on the next Sunday after that. On other nights the status says `evidence
layers: built <day>; rebuilt on the first Saturday of the month`.

**Turning it on (after the code is on main and on the box).**
1. Install the unit with its 9 h bound (bootstrap's step, by hand):
   `sed -e "s|@USER@|ubuntu|g" -e "s|@REPO@|$HOME/opax|g" -e "s|@HOME@|$HOME|g" ~/opax/scripts/vm/systemd/opax-nightly.service | sudo tee /etc/systemd/system/opax-nightly.service >/dev/null && sudo systemctl daemon-reload`
2. Add `OPAX_EVIDENCE_MONTHLY=1` to `~/.config/opax/nightly.env`.
3. Enable the schedule: `aws scheduler update-schedule --region ap-southeast-2 --cli-input-json file://<get-schedule output with State ENABLED>`
   (the update replaces the whole definition: keep Name, GroupName, expression, timezone, window, target, description).

**Turning it off.** Disable `opax-refresh-evidence-start` first (otherwise its boot runs a second ordinary nightly),
then remove `OPAX_EVIDENCE_MONTHLY`. To delete it: `aws scheduler delete-schedule --region ap-southeast-2
--name opax-refresh-evidence-start --group-name default`.

**By hand.** `OPAX_EVIDENCE_RUN=1 ~/opax/scripts/vm/run-nightly.sh` in a held maintenance window runs one
rebuild with its limits (close SSH sessions or keep `hold` until it ends). For a supervised measurement without
publication, run the builder alone with `--keep-audited-candidate` (see "Building missing evidence inputs").

## How long it takes (measured on the VM)

| Night | Steps | Time |
| --- | --- | --- |
| Every night | daily refresh (Hansards, votes, links, KB push when new rows) | Previous ~17 min quiet-night measurement included a ~9 min bill step (2026-09-29); that bill work now follows the separate cadence below. A large push adds up to `OPAX_PUSH_TIMEOUT` (2 h) |
| Mornings after sitting dates, Sundays, first-run catch-up | current-parliament bill fetch + full static export, then existing brief fill/verify | **Estimated 9–12 min** healthy-source addition; acquisition + export capped at **20 min + 60 s kill grace**. Estimate uses 296 current-parliament bills (~300 requests, >=7.1 min at 0.7/s), the earlier ~9 min bill-step measurement and 1–3 min export headroom; no live timing in this lane |
| First Saturday, 11:00 boot: connections rebuild | evidence bundle build (four sidecars, source copy, export, audit, guard), then export/audit/guard again from the bundle, the portal gate, commit and push | Measured 13 Nov 2026: build 5 h 7 min, export/audit again ~22 min, gate ~15–23 min; about 6 h in all. Limits: build 7 h, export 45 min, whole run 8 h 30 min inside the unit's 9 h |
| Sunday and evidence catch-up | readiness probe only (no standing sidecars): one info line, or a failure once the layer is over 40 days old with the monthly rebuild on | seconds |
| Every night, additional federal interests | fresh indexes, changed HTML/PDFs, cached PDF parsing/OCR, then export | ~5–10 min warm; `STEP_TIMEOUT=45m` for `interests_federal`, plus GNU timeout's 60-second kill grace |
| Sunday: weekly | loaders 30 min (lobbyists 22 min, `frl_acts` 3 min, ABN-linked `contract_suppliers` 7 min, ACNC/ATO 1 min once loaded) + exports 8 min (`x_speakers` and `x_people` a speeches scan each, ~3 min) | ~40 min |
| First Sunday: monthly, on top | `qld_contracts` 7 min, `diaries_qld` 10-13 min, IPEA 2 min, `speaker_hygiene` 11 min (a full `speeches` read), `grant_recipients` 4 min, exports 5 min | ~40 min |
| Thursday: frl | `frl_instruments` (in-force instrument crawl, ≥10 s between requests) + `x_instruments` 12 s | 9,208 s measured on the box, 18 Oct 2026 (~2.6 h) |
| Ordinary nights only: Senate backfill | 10 sitting days, local work plus reserved normal-sync publication; one publication budget shared with NSW per sync run | at most 20 min plus 60 s outer timeout and 60 s kill grace (~22 min) |
| Ordinary nights only: NSW backfill | 4 chamber-days after the daily refresh | at most 20 min plus 60 s outer timeout and 60 s kill grace (~22 min) |
| Weekly, monthly or catch-up nights | both backfill stages skipped | 0 |
| Pre-commit test gate | search catalog build + stamps + the suite | ~15 min a full run on the box (18 Oct 2026); a red gate's blame search is capped by `OPAX_GATE_BUDGET` (75 min from the first run; the suite took 23 min on 10 Nov 2026) |

A first-Sunday night conservatively budgets about 20 + 40 + 40 + 5 min plus a push of up to 2 h,
and up to 45 min (plus 60-second kill grace) for interests: budget roughly 5 h, which is why the
nightly's limit is 6 h and the EventBridge stop backstop is at 10:30 (moved from 08:00 on 2026-09-29; a run that
starts at 03:15 and uses the whole limit ends at 09:15). Since 13 Nov 2026 that 6 h is `run-nightly.sh`'s
`timeout` (`OPAX_NIGHTLY_LIMIT`); the unit's `TimeoutStartSec=9h` is the outer bound for the monthly
connections rebuild's boot, which has its own limit (see "Connections rebuild"). The freshness watchdog (11:00) reads `corpus.json`'s `checked_at`, which
the nightly stamps near the end of the run: a Sunday run that ends after 11:00 would look stale to it. Runs measured with the
loaders competing for the disk and CPU with a backfill were up to twice as slow.

Conservatively adding the new bill phase's full 21-minute timeout allowance to that existing ~5-hour budget
still fits the 6-hour unit window. The previous estimate included bill work in the daily step, so this is
deliberate extra headroom rather than a new measured nightly duration. A source outage holds bills and is
reported as a failed night while the other groups continue; a slow/export query or a growing parliament
could need a reviewed budget adjustment. Brief filling retains its existing bounds and gate policy.
Evidence adds at most another 21 minutes per attempted run: the two new timeout allowances
bring the conservative ~5-hour budget to ~5 h 42 min. This leaves limited headroom under
the 6-hour unit limit; source/audit disk contention and repeated portal attribution runs
remain risks. An evidence timeout holds only evidence and lets the nightly continue.

The Senate and NSW backfill stages add about 22 + 22 minutes. On a first Sunday that would
have been about 6 h 26 min, over the limit, so they never run on a weekly, monthly or catch-up
night (see "Senate 2014 to 2018 repair" above): the first-Sunday budget stays at ~5 h 42 min.
An ordinary night drops the weekly and monthly 80 minutes and adds the 44, about 5 h 6 min.

## Why the refresh is written for a small, slow disk

The refresh was built on a desktop with NVMe and 16 GB free. The instance has 8 GB of RAM and a gp3 volume that
reads about 130 MB/s (3,000 IOPS). `speeches` is a 29 GB table, so **one full scan costs about 3.5 minutes**, and any
query that reads every speech's text into Python needs GBs of RAM. The first real run choked on three such things;
each is fixed and measured on the box:

| Was | Cost on the box | Now |
| --- | --- | --- |
| Every loader (federal, NSW, SA, QLD, committees) read **all** stored speeches' text into a Python set to dedup | 1.3M rows, 4.6 GB text, 6.4 GB resident, swapping | `parli/ingest/dedup.py`: only stored rows a run could match (the key includes the date, and a run writes only rows dated in its own window): `WHERE source = ? AND date >= ?`, streamed. Committees load each hearing date's keys when first needed. Federal read 5,531 keys, 99 MB peak |
| Every loader ended with a full FTS5 `rebuild` of all 1.3M speeches | over 30 min, random-I/O bound, per loader | off by default (`--rebuild-fts` / `OPAX_FTS_REBUILD=1`); **one** `scripts/fts_sync.py` step after the loaders indexes only rows past the newest indexed one (2 s when nothing is new) |
| `arag_sync` partitioned and sorted every speech's text since 1993 (window function) to exclude duplicates | 2 min on NVMe, a night of temp-file I/O here | runs over the dates that hold rows past the push checkpoint only (same exclusions for those rows; unit-tested) |
| `daily_refresh.sh` counted `speeches WHERE source = ?` before and after every step, and closed with a `GROUP BY source, MAX(date)` | 210-217 s each, a dozen per run | index on `(source, date)`: 0.0-0.2 s |
| `classify_state_speeches.py` re-read the text of every speech that matches no topic, every run (no topic row = "unclassified" for ever) | a large part of a night | only speeches past the newest classified one minus 100,000 (`--full` after editing the topic keywords); the per-source join report is opt-in (`--report`) |
| `export_bills.py` PartyTimeline: every federal speech's person/date/party, grouped and ordered | full scan and sort | covering index `(state, person_id, date, party_canonical)`: 0.3 s |
| Committee loader's "which hearings are already in" (`SELECT DISTINCT hearing_id`), VIC's two per-chamber counts | full scans | partial index on `hearing_id` (0.03 s); the VIC counts (informational) were dropped |

The indexes come from `scripts/ensure_db_indexes.py` (run as the first refresh step when `OPAX_ENSURE_INDEXES=1`, which
`nightly.sh` sets; about 1.5 to 4 minutes each, once, and they are additive). If `parli.db` is ever re-synced from the
desktop they are rebuilt automatically at the next run.

**Finding the next one.** `scripts/vm/scan_audit.py -m parli.ingest.<step> …` (or a script path) runs the step for real
under a sqlite trace callback and lists every distinct statement whose `EXPLAIN QUERY PLAN` is a full scan of `speeches`
(or any table named with `--tables`), with how often it ran. Run it on the box, not the desktop, when a step is slow;
it is how the list above was checked, and a clean run of every daily step reports none.

**Full-text search.** Nothing in the nightly or the site reads `speeches_fts` (the site searches the knowledge box), so
the incremental sync only keeps the old local search current. It cannot notice edited or deleted speeches; a
`python scripts/fts_sync.py --rebuild` (or `OPAX_FTS_REBUILD=1` on a loader) is the way to repair that, best from the
desktop; once a month is plenty.

**Committee hearings** (`docs/COMMITTEE-WITNESSES.md`): the `committees` step lists every federal committee hearing of the
last 45 days on ParlInfo (Senate estimates, references, legislation and select committees, House, Joint), syncs the new
ones, and fetches again any hearing still at Proof status once a week for 60 days (`OPAX_COMMITTEES_SINCE` /
`OPAX_COMMITTEES_DAYS` change the window; a Proof transcript that the Final replaces has its rows updated in place, and,
with `OPAX_SYNC_KB=1`, the knowledge-box text patched, and turns a Final drops deleted, through the same queue loop the ACT Hansard loader uses). `link_speakers` skips committee rows it must not surname-link. When the
step adds rows, `daily_refresh.sh` runs `committee_witnesses fetch` and `resolve` right after `link_speakers` and before the
knowledge-box push, and the push waits for them (`OPAX_SYNC_GATE`). `resolve` links House and Joint members by the Parliamentary
Handbook id in the transcript, never by surname. Draining the speaker-field patch queue (`scripts/arag_patch_speakers.py`) is
not part of the nightly; it read-merge-writes the classifications, so the Worker's topic labels survive it.

**Local-PDF committee rounds** (`docs/COMMITTEE-WITNESSES.md`): while ParlInfo refuses the honest agent, a round of
Senate estimates transcripts saved by hand is staged under `data/staged/committee-pdf/<round>/` and the `committee_pdf`
step (right after `committees`) applies it: every staged sha256 is checked first (a mismatch fails the step with exit 2
and writes nothing), the rows go in in one checked transaction, an applied hearing is left alone, and a hearing the
HTML ingest holds is never touched. No request to APH. The rows are typed and resolved already, so the attendance fetch
is not triggered and the KB gate is unaffected. If a later staged copy (an Official) changes rows the box already holds,
the step prints `COMMITTEE_PDF_QUEUED n` and `committee_kb_patch` sends the PATCH/DELETEs after the push.

## Recovery

| Symptom | What to do |
| --- | --- |
| Watchdog red: "last nightly run: daily_refresh.sh reported failed steps: X" | Start the machine for maintenance and read `~/.cache/autoresearch/pipeline/X.log`. Usually a source outage (retries itself tomorrow: fetchers look back 30 days) or a WAF (next section). Nothing is lost. |
| Watchdog red: "live corpus.json was last stamped N h ago" | The instance did not start (check the EventBridge schedule and the instance), or the run failed before pushing, or the push happened but the Deploy workflow failed: check Actions → Deploy and `nightly-status`. |
| Watchdog red: "cannot read the nightly status" | The `nightly-status` branch is missing: the nightly has never finished a run with pushing enabled, or the deploy key cannot push branches. |
| Same step failing every night | `scripts/vm/probe_sources.py --only <name>` on the machine. If blocked, see below. |
| "did not complete a run" | `daily_refresh.sh` crashed or another run holds `daily_refresh.lock`. Look at the tail of `daily.log`. |
| "bill briefs lost … reverted" | The KB or the brief cache was unreachable/stale. Re-run `OPAX_NIGHTLY_SKIP_REFRESH=1 scripts/vm/nightly.sh`; if it repeats, `python scripts/verify_bill_briefs.py` names the speeches. |
| "update_corpus_manifest.py failed / REFUSED" | The KB answered oddly. Run it with `--dry-run` and read the message; rerun the publish half when the KB is healthy. `--allow-shrink` only after checking the KB really lost resources. |
| "could not push" | The commit stays local and the next run pushes it. Check the deploy key (`ssh -T git@github.com`) and branch protection. |
| "the deploy workflow did not start" | Run Actions → Deploy → Run workflow. |
| Deploy fails on a permission error | The Cloudflare token lacks a permission the Worker's bindings/routes need; the error names it. Add it to the token "opax-github-actions-deploy". |
| Disk filling (< 5 GB free: the nightly refuses) | `du -sh ~/.cache/autoresearch/*`; the WAL and `qld_parliament/pdfs/` grow; `sqlite3 parli.db 'PRAGMA wal_checkpoint(TRUNCATE)'` when idle. The disk can be grown in EC2 (then `sudo growpart /dev/nvme0n1 1 && sudo resize2fs /dev/root`). |
| Instance will not power off | `~/.config/opax/hold` exists, or something is connected to ssh (`who`, `ss -tn sport = :22`). |
| The instance is lost | New instance, `bootstrap.sh`, then restore `parli.db` and **`arag_sync_state.json`** from the same moment (a backup or the desktop copy). If the checkpoint is lost, do not run the push until it is rebuilt: `daily_refresh.sh` refuses `--full` without a sane checkpoint. |
| Roll back to the desktop | Only if the machine has never pushed to the KB: delete `MIGRATED_TO_VM` and disable the schedules. Otherwise copy the machine's `parli.db` and `arag_sync_state.json` back first. |
| After a merge of the nightly scripts to `main` | On the machine: `cd ~/opax && git fetch origin && git reset --hard origin/main` (the first checkout was made from a bundle of the same commits). |

## Sources that may refuse a datacenter IP

The fetchers all work from the desktop (a residential address). EC2 addresses are datacenter addresses, which WAFs
treat differently. `scripts/vm/probe_sources.py` sends one small request per source, shaped like the fetcher's, so this
is settled on the machine before cutover instead of by a red night.

**Measured from the instance itself (AWS ap-southeast-2, public IP in Amazon's Sydney range), 29 September 2026: every
source answered.**

| Step | Host | Fronted by | From the AWS Sydney IP |
| --- | --- | --- | --- |
| `fed_download` | www.openaustralia.org.au/api | Cloudflare | OK (API with key, 0.7 s) |
| `qld` | data.parliament.qld.gov.au, documents.parliament.qld.gov.au | Azure Front Door | OK (JSON API and a Hansard PDF range request) |
| `bills`, `committees` | parlinfo.aph.gov.au, www.aph.gov.au | Azure Front Door | OK (0.2–0.8 s) |
| `vic` | www.parliament.vic.gov.au | Cloudflare | OK |
| `nsw` | api.parliament.nsw.gov.au | Cloudflare | OK |
| `tvfy_refresh` | theyvoteforyou.org.au | Cloudflare (API key) | OK |
| `austender` | api.tenders.gov.au | CloudFront | OK |
| `releases_nsw` | www.nsw.gov.au | CloudFront | OK |
| `ipea` | data.gov.au | CloudFront | OK |
| KB push / read | *.progress.cloud | not a WAF | OK (630,777 resources) |
| `sa` | hansardsearch.parliament.sa.gov.au | Azure Front Door | 403, as from everywhere; allowed to fail |

That is one request per source. A WAF can still turn on a burst: `bills_fetch` sends about 300 ParlInfo requests per scheduled bill refresh
(it stops itself after a run of 403s), QLD downloads a PDF per sitting day, and Cloudflare and Azure rules can react to
volume or to a datacenter's reputation changing later. If a source starts refusing, the options are an egress through a
residential/AU proxy for that step only, running that one fetcher on the desktop and rsyncing its cache to the machine, or
accepting the gap and listing it in `source_limitations`. Re-run `scripts/vm/probe_sources.py` after any change of address
(the public IP changes at every start, though it stays inside Amazon's ranges).

## Tests

```
# unit tests (Python 3.11+, run in the pipeline venv or with `requests` installed)
python3 -m unittest scripts/test_update_corpus_manifest.py scripts/test_export_briefs.py scripts/test_export_drafts.py scripts/vm/test_validate_data.py scripts/vm/test_keep_if_unchanged.py scripts/vm/test_export_step.py scripts/vm/test_gate_hold.py scripts/vm/test_step_tails.py

# bills step: fixture git checkout, stubbed acquisition/export/fill, real guards/verifier/sweep
python3 -m unittest scripts.vm.test_bills_refresh scripts.test_export_bills_sponsors tests.test_export_bill_divisions tests.test_bill_refresh_briefs
PYTHONPATH=scripts/bills_registry python3 -m unittest scripts/bills_registry/test_refresh.py
bash -n scripts/vm/nightly.sh scripts/vm/bills_refresh.sh scripts/vm/evidence_refresh.sh scripts/vm/data_groups.sh scripts/daily_refresh.sh scripts/vm/test_nightly.sh

# evidence: fixture SQLite source + four sidecars, complete export/audit and read-only proof
python3 -m pytest -q scripts/vm tests/test_passage_text.py parli/tests/test_evidence_layers.py
bash scripts/vm/test_nightly.sh

# end-to-end scripts in a throwaway Ubuntu 24.04 (no network, no GitHub, no real KB)
docker run --rm -v "$PWD":/src:ro ubuntu:24.04 bash -c \
  'apt-get update -qq && apt-get install -y -qq git python3 python3-requests util-linux iproute2 sqlite3 >/dev/null && bash /src/scripts/vm/test_nightly.sh'
docker run --rm -v "$PWD":/src:ro ubuntu:24.04 bash -c \
  'apt-get update -qq && apt-get install -y -qq openssh-server openssh-client rsync zstd sqlite3 procps python3 >/dev/null && bash /src/scripts/vm/test_transfer.sh'

# portal (Node 24)
cd portal && npm run build:search && npm run build:social && npm run build:grants-map && npm run build:analytics && npm run build:voice && node --test test/*.test.mjs
```

`test_nightly.sh` runs `nightly.sh` against a bare "origin", a fake refresh and a KB snapshot: the happy night (main and the
status branch), an idempotent rerun, failed steps, lost briefs, a refresh that never ran, a push race, a quiet night that
still stamps, `NO_PUSH`, a failing manifest step, a refused push that heals on the next run (with and without a human commit
in between), `run-nightly.sh` and its skip file, `poweroff-if-idle.sh` (idle, hold, login, ssh connection, updates that
take long enough for someone to log in, failing updates), and the `daily_refresh.sh` allow-fail, KB-push gate and
cutover-marker behaviour, the new daily steps (releases, AusTender, GrantConnect, state votes, ACT, committee gate), the
weekly/monthly group script (order, staging, exit 3 = stale, failures), `export_step.sh`, the group calendar and forcing, and
the pre-commit gate (validation revert per group, red suite blamed on one group, never-completed run, lock held, node missing,
partial push): 191 checks, including the isolated 45-minute interests limit and export timeout scope
(offline Ubuntu 24.04 gate, 3 October). It can also run on the VM (`OPAX_TEST_SRC=~/checkout bash scripts/vm/test_nightly.sh` with the venv on
`PATH`). The unit itself was also run under real systemd in a container (ok, failing, held, skipped and hung
runs, with a shortened time limit).

`test_bills_refresh.py` covers every following-morning refresh date and boundary, Sydney UTC conversions
across both daylight saving transitions, Sunday/other-day selection, a Saturday catch-up
and consumption/retry of its marker, count shrinkage, same-count vanished keys, missing files, inconsistent
counts, stale status and stage dates, lifecycle regression, removed stage/division history, accepted and
logged stage-label/date corrections (including a repeat run after committing them), the review's
degraded-page parser/upsert/export reproduction, per-bill document/index retention, both whole-update
threshold boundaries, lost briefs, fetch/export failure, timeout, stamp-only retention, final rollback/commit
failure, KB-sync suppression, DB path pinning, untouched votes and retained delta logs/commit messages.
`test_nightly.sh` also covers two unrelated failing groups with temporary bills rollback and successful
bill commit/catch-up consumption. No source
fetch or production database/KB access is needed.

The evidence additions cover Saturday catch-up and consumption, initialized weekdays,
Sunday export, timestamp-only retention, missing/mismatched readiness with a green status,
one warning, no export/staging and retained catch-up (including repeat runs), a slow
readiness probe cut off without failing the night or blocking later groups,
export/audit failure, timeout,
incomplete/malformed output, lost entity/excerpt IDs, shard/record shrink, asset overflow,
partial installation cleanup, publish-only/skip-periodic preservation, permanent and
innocent portal trial rollback, and failed-commit restoration/status counts.
`test_evidence_refresh.py` checks the exact 98% boundaries and both byte ceilings with
fixture data, and preserves ambiguous lookup candidates. `test_passage_text.py` runs the
real exporter and source audit against a complete fixture source/four-sidecar set, proves
the two known clipped rows are cleaned, and compares all five SQLite files byte for byte.
There is no real source export or production access in these checks.
The local evidence lane gate, including the readiness timeout fix (10 October 2026),
passed 259 nightly harness checks with 0 failures, 197 Python tests plus 290 subtests,
the search build and all 1,105 Node tests, plus shell syntax checks. Node integration
tests ran in a network namespace with only loopback enabled. No public evidence data
changed during this validation.

## Not covered by the nightly

The daily refresh covers Hansards (federal, NSW, VIC, QLD, ACT, committees), releases, AusTender, GrantConnect awards,
IPEA and votes; nightly step 2c adds federal bills on mornings after sitting dates and Sundays. The Sunday and first-Sunday groups cover state donations, lobbyist registers, FITS, interests, diaries,
ABN-linked suppliers and grants, ACNC/ATO, contracts and the exports built from them. Still manual: the federal AEC donation
reload (`donations.py` deletes every source's rows unless `--no-clear`; see `docs/operations/periodic-refresh.md`), the MLCI
grant research, bill texts and other one-off research builds, and any source that needs a browser or a licence gate. The
manifest's hand-kept sections describe those and are left alone. `docs/operations/2026-09-21-corpus-refresh.md` is the
last full manual refresh.

**QAO phase 2 (`data/qao-phase2`).** The weekly `audit` group runs the body
loader only when both `parli/ingest/qao_bodies.py` and a phase-2 audit manifest
are tracked in HEAD. It stays inert on phase-1 main until this lane is merged.
After successful HTML acquisition, `qao_bodies --quiet-hours --with-html-run` verifies the
live listing, fetches newly tabled full PDFs, and reuses hash-checked local text
receipts. It reads document imprints and third-party notices before any body
projection; document terms govern PDF material. HTML recommendations retain the
separate report-page CC BY 4.0 grant and original two page exceptions. Existing
rights holds remain held. There is no OCR, model, database or remote KB client.
Any missing report, empty catalogue, source refusal, challenge, incomplete
acquisition or body-stage failure preserves the last accepted export. The
body loader rejects **any** loss of accepted report IDs; its request transport
counts each retry, uses at least two seconds between requests, observes robots,
and backs off on 429/5xx. The body step reconciles the preceding HTML run receipt
and uses only the remaining allowance, so both steps together stay within 800
requests. The locked Python dependency `pymupdf==1.28.2` supplies text-layer and
redaction-geometry inspection; the standard `uv sync --frozen` installs it.

Reviewed recommendations carry `html` or `pdf p.N` provenance; simultaneous
HTML/PDF differences are receipts, never silently merged. Responses are
separate public-body source records with PDF page ranges and explicit-only
recommendation links. Their chunks are read on report details; the directory
uses only a boolean. `validate_data.py audit` checks phase 1 or 2, the
**150 files / 30,000,000 bytes** ceiling, body and response counts, response
identity, source pages and permitted fields. `export_step.sh dir` retains its
keep-if-unchanged behavior. The group owns only `portal/public/audit`.
The exporter applies the shared donor publication boundary before writing assets.
Filtered metadata titles and HTML recommendation text are marked. PDF donor-text
holds stay local to PDF material; they do not suppress cleared HTML pages.
PDF source text stays held if the boundary would change it.

Full PDFs are temporary files in ignored `staging/pdfs/`. Text receipts remain
in `scripts/state/qao/pdf-text/`, with document and extracted-text SHA-256s.
The local reviewed snapshot is `scripts/state/qao/bodies.json`. KB resource
JSONL is staged in `staging/kb/qao-bodies.jsonl` with `counts.json`, then retained
under `scripts/state/qao/kb/` before temporary PDF cleanup. Neither weekly
refresh nor this loader uploads KB documents; the orchestrator reviews and
publishes authorised units separately. With the current document-level
rights holds, the KB JSONL is empty. Full body publication requires clearance
of those specific report terms first; the website's CC BY 4.0 policy alone
does not clear them.

## NSW historical Hansard repair and shared growth guard

The owner approved the bounded repair spend on 14 November 2026 at 13:10 Sydney time.
Merge the NSW attribution and periodic-completion fixes with this runner before
activation. The default is on; `OPAX_NSW_BACKFILL=0` stops acquisition and every
publication/retry entry. The former separate acquisition/publication switches
are superseded. No desktop rehearsal publishes to the KB.

NSW runs after normal refresh through `parli.ingest.nsw_hansard`, with
`OPAX_BACKFILL_NSW_CAP=4` (hard maximum four chamber-days) and
`OPAX_BACKFILL_NSW_BUDGET_S=1200` (may be lowered, hard maximum 1,200 seconds).
Publication recovery also releases at most four chamber-days per run, leaving
the rest pending. The shell adds an outer `timeout` of budget plus 60 seconds and a 60-second kill
grace. Each fully processed day commits independently; fragments checkpoint
before parsing. Acquisition is limited to 2023-01-01 through 2025-02-28 and only
zero-row owner-DB days or tracked unresolved/error days are eligible. A resolver
revision retries held turns, including wholly held days, without guessing IDs.

Both lanes use `parli.ingest.backfill_guard.Guard`, default state directory
`~/.cache/autoresearch/pipeline`, configurable as `OPAX_BACKFILL_STATE_DIR`.
The single `backfill-ledger.json` uses atomic replacement under a file lock;
`backfill.STOP` blocks both stages and their publication queues. Each stage
checks counters before acquisition; publication checks before its first write,
after every ten chamber-days and at the end, including short runs. NSW's hard
four-day acquisition cap cannot reach a ten-day interval. The shared interface
is `Guard.check(kb, stage)`, `ensure_running()`, `request_scope()` and
`progress(stage, remaining=..., cap=..., stop=..., done=...)`. The Senate lane
uses the same interface and ledger, without importing NSW code.

The final shared `nightly_fields()` writer emits `backfill`,
`backfill_failures` and repair warnings outside fatal `failures`. NSW supplies
`acquisition_days_remaining` separately from queued publication. Unresolved-only
work uses `identity-holds` and leaves the finish date unknown. The canonical
guard holds requests in memory if stop-file persistence fails, and recognises
quota error envelopes in successful HTTP responses too. Exact shared-file
checksums are retained in `docs/reports/2026-11-14-nsw-shared-files.sha256`.

Counters use read-only `GET /counters` with normal sync's existing KB service
account. The first observation establishes the baseline; positive changes in
`index_size` and `resources` accumulate across both sources and Sydney nights.
Index shrinkage does not refund headroom. Whole-KB background growth is counted
conservatively. Stop conditions are more than 5,500,000,000 bytes, or more than
59,280 bytes per added resource once at least 500 resources have been observed
(1.2 times 49.4 decimal KB, displayed as 59.3 KB). A Progress 429, quota or
billing refusal writes the stop file before retry/backpressure handling can
hide it. Unavailable counters or a corrupt ledger also hold repairs closed.
No service token or response body is retained in receipts.

Inspect the ledger and stop reason before removing `backfill.STOP`; removing it
does not reset accumulated growth or bypass a threshold. Do not delete/reset
the ledger to restore headroom. Repair failures and unreadable receipts use
nightly warnings, outside `FAILURES`, so periodic completion is independent.
Nightly `status.json.backfill` includes tonight's and cumulative bytes/resources,
the ceiling and remaining headroom, each source's remaining days, held/publication
counts and a cap-based projected finish date including one publication night.
The estimate is conditional on budgets, identity holds and stops. A stop also
reaches the existing refresh watchdog's alert path while periodic groups can
complete normally.

Every backfilled document carries classification **`origin/backfill-2026-11`**
and `extra.metadata.backfill_stage` (`nsw` or `senate`). Its shared enrichment
metadata is `{run_id: "backfill-2026-11", max_usd: 30}`. Sync does not wait for
or start enrichment tasks. The opax-enrich Worker discovers resources by its
catalog cursor and applies its own Workers AI budget.

NSW's public coverage receipt is `/nsw-hansard-coverage.json`. The independent
watchdog can read `portal/public/nsw-hansard-coverage.json`, or call the offline
`nsw_backfill.known_gaps(calendar, counts, nsw_publication.progress(db, state))`.
Each chamber-year retains hole/incomplete wording until missing days, held
turns, publication acknowledgements and failures all clear. Enabling a repair
makes no promise in coverage copy that days are being added.
