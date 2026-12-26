# scripts/lib/refresh_lib.sh -- the step runner shared by daily_refresh.sh and weekly_refresh.sh.
#
# Source it after setting these (the callers do):
#   PIPE          directory for logs (created here)
#   LOG           the one-line-per-step log this run appends to (daily.log / weekly.log)
#   PY            the python to run steps with (also used to count rows)
#   STEP_TIMEOUT  GNU timeout per step (default 3h)
#   ONLY          comma-separated step names to run, empty = all (debugging: OPAX_ONLY)
#   ALLOW_FAIL    ",step,step," -- failures that are logged but do not make the run incomplete
#   STALE_OK      ",step,step," -- steps for which exit status 3 means "the source refused to change the register
#                 (empty or shrunken upstream): the last good rows are kept". Logged STALE, listed in STALE_STEPS,
#                 not a failure (docs/operations/periodic-refresh.md, exit codes and section 6).
#   PARTIAL_OK    ",step,step," -- steps that resume from their own checkpoint (the KB push): a timeout there is
#                 logged PARTIAL, listed in PARTIAL_STEPS, and is a warning, not a failure.
#   BACKFILL_STEPS ",step,step," -- repair/check failures are warnings in BACKFILL_FAILURES;
#                 they must not prevent successful periodic groups recording completion.
# It defines log, count, run_step and the FAILED_STEPS / STEP_DELTA it fills in.
#
# Count SQL is read-only against ~/.cache/autoresearch/parli.db. A step's log goes to $PIPE/<name>.log.
# shellcheck shell=bash

declare -A STEP_DELTA=()   # step name -> rows it added ("?" when the table could not be counted)
FAILED_STEPS=()
STALE_STEPS=()
PARTIAL_STEPS=()
PAUSED_STEPS=()
BACKFILL_FAILURES=()
mkdir -p "$PIPE"

ts() { date '+%F %T'; }
log() { echo "$(ts) $*" | tee -a "$LOG"; }

# Read-only row count. $1 is a SQL statement returning one number; empty $1
# (steps with no natural table) prints "-".
count() {
  if [ -z "$1" ]; then echo "-"; return; fi
  "$PY" - "$1" <<'PYEOF' 2>/dev/null || echo "-"
import os, sqlite3, sys
db = sqlite3.connect("file:" + os.path.expanduser("~/.cache/autoresearch/parli.db") + "?mode=ro", uri=True)
print(db.execute(sys.argv[1]).fetchone()[0] or 0)
PYEOF
}

# run_step NAME COUNT_SQL CMD... : runs CMD under timeout, logs OK/FAIL, delta.
run_step() {
  local name=$1 sql=$2; shift 2
  if [ -n "${ONLY:-}" ] && ! printf ',%s,' "$ONLY" | grep -q ",$name,"; then
    return 0
  fi
  case "$name" in
    senate_backfill|nsw_backfill|nsw_hansard_backfill)
      if [ -f "${OPAX_BACKFILL_STATE_DIR:-$PIPE}/backfill.STOP" ]; then
        BACKFILL_FAILURES+=("$name(shared-stop)")
        log "[$name] WARNING: shared backfill.STOP exists; acquisition held"
        return 3
      fi
      # The nightly's cutoff (nightly.sh section 1z): skip a stage that could still be running past it.
      if [ -n "${OPAX_BACKFILL_NOT_AFTER:-}" ] && { ! [[ "$OPAX_BACKFILL_NOT_AFTER" =~ ^[0-9]+$ ]] \
          || [ $(( $(date +%s) + 1320 )) -gt "$OPAX_BACKFILL_NOT_AFTER" ]; }; then
        BACKFILL_FAILURES+=("$name(cutoff)")
        log "[$name] WARNING: within 22 min of the nightly backfill cutoff; acquisition skipped tonight"
        return 3
      fi ;;
  esac
  local before after rc t0 dur delta status
  before=$(count "$sql")
  t0=$(date +%s)
  log "[$name] start"
  mkdir -p "$PIPE/source-access"
  rm -f "$PIPE/source-access/$name.json"
  if OPAX_SOURCE_NAME="$name" OPAX_SOURCE_STATUS_FILE="$PIPE/source-access/$name.json" timeout --kill-after=60 "${STEP_TIMEOUT:-3h}" "$@" >"$PIPE/$name.log" 2>&1; then
    rc=0
  else
    rc=$?
  fi
  after=$(count "$sql")
  dur=$(( $(date +%s) - t0 ))
  if [ "$before" != "-" ] && [ "$after" != "-" ]; then
    delta="rows $before -> $after (+$((after - before)))"
    STEP_DELTA[$name]=$((after - before))
  else
    delta="(no row count)"
    STEP_DELTA[$name]="?"
  fi
  case $rc in
    0)   status=OK ;;
    4)   status="PAUSED: honest agent refused (awaiting permission); last good data kept"; PAUSED_STEPS+=("$name") ;;
    124|137)
      status="FAIL(timeout ${STEP_TIMEOUT:-3h})"
      # Nightly publishes the end of the step log, not this runner's log. A
      # terminated collector may have printed nothing since its last request.
      local reason=timeout
      [ "$rc" != 137 ] || reason=SIGKILL
      printf '\n[refresh] %s (rc=%d) after %ds\n' "$reason" "$rc" "$dur" >>"$PIPE/$name.log" || true
      ;;
    *)   status="FAIL(rc=$rc)" ;;
  esac
  if [ "$rc" -ne 0 ] && [ "$rc" -ne 4 ]; then
    if [[ ",${BACKFILL_STEPS:-}," == *",$name,"* ]]; then
      status="WARNING(rc=$rc: repair incomplete)"
      BACKFILL_FAILURES+=("$name(rc=$rc)")
    elif { [ "$rc" -eq 124 ] || [ "$rc" -eq 137 ]; } && [[ ",${PARTIAL_OK:-}," == *",$name,"* ]]; then
      status="PARTIAL(timeout ${STEP_TIMEOUT:-3h}: resumes from its checkpoint next run)"
      PARTIAL_STEPS+=("$name")
    elif [ "$rc" -eq 3 ] && [[ ",${STALE_OK:-}," == *",$name,"* ]]; then
      status="STALE(rc=3: refused, last good rows kept)"
      STALE_STEPS+=("$name")
    elif [[ "$ALLOW_FAIL" == *",$name,"* ]]; then
      status="$status (allowed)"
    else
      FAILED_STEPS+=("$name")
    fi
  fi
  log "[$name] $status in ${dur}s; $delta; log $PIPE/$name.log"
  return $rc
}
