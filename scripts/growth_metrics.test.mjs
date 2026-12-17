// Offline tests. The CLI child has no access to a configured home or live fetch.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { growthQueries, growthRows } from './growth_metrics.mjs'

const weekly = {
  columns: ['period', 'landing', 'channel', 'device', 'sessions', 'source_sessions', 'source_pct', 'citation_sessions', 'completed_sessions', 'completed_then_source', 'completed_then_source_pct'],
  results: [
    ['current', 'all', 'all', 'all', 4, 2, 50, 2, 2, 1, 50],
    ['current', 'ask', 'search', 'desktop', 2, 1, 50, 1, 2, 1, 50],
    ['current', 'vic_seat', 'direct', 'mobile', 2, 1, 50, 1, 0, 0, null],
  ],
}
const returns = {
  columns: ['browsers', 'returned', 'return_pct', 'previous_browsers', 'previous_returned', 'previous_return_pct'],
  results: [[4, 1, 25, 0, 0, null]],
}
function cli(args, replies = []) {
  const setup = `
    const replies = ${JSON.stringify(replies)}
    process.argv = ['node', 'insights.mjs', ...${JSON.stringify(args)}]
    globalThis.fetch = async (url, options) => {
      const reply = replies.shift()
      if (!reply || !url.startsWith('https://us.posthog.com/api/projects/') || !url.endsWith('/query/') ||
          options.method !== 'POST' || JSON.parse(options.body).query.kind !== 'HogQLQuery') process.exit(91)
      return Response.json(reply)
    }
    await import('./insights.mjs')
    if (replies.length) process.exit(92)
  `
  return spawnSync(process.execPath, ['--input-type=module', '-e', setup], {
    cwd: new URL('.', import.meta.url), encoding: 'utf8',
    env: { HOME: '/dev/null', ...(replies.length ? { POSTHOG_PERSONAL_API_KEY: 'offline-fixture' } : {}) },
  })
}

test('one fixed pasteable SELECT per report with no key, no user SQL and no live reads', () => {
  for (const [name, sql] of Object.entries(growthQueries)) {
    const out = cli(['--only', 'growth', '--sql', name])
    assert.equal(out.status, 0, out.stderr)
    assert.equal(out.stdout.trim(), sql)
    assert.match(sql, /^SELECT\b/)
    assert.doesNotMatch(sql, /;|\b(INSERT|DELETE|UPDATE|ALTER|DROP|UNION|JOIN)\b/i)
    assert.match(sql, /properties\.environment = 'production'.*properties\.\$lib = 'web'/)
    assert.match(sql, /properties\.likely_bot/)
    assert.match(sql, /toTimeZone\(timestamp, 'Australia\/Melbourne'\)/)
    assert.doesNotMatch(sql, /opax_outbound|\$pathname|\$current_url|properties\.host|properties\.title/)
    const projection = sql.split('\nFROM (')[0]
    assert.doesNotMatch(projection, /distinct_id|session_id|properties\./)
  }
  for (const args of [['--only','growth'], ['--only','growth','--days','1'], ['--sql','weekly'], ['--only','growth','--sql','constructor']]) {
    const invalid = cli(args)
    assert.equal(invalid.status, 2)
    assert.equal(invalid.stdout, '')
  }
})

test('weekly uses sessions, one landing and only an ordered completion before a confirmed source', () => {
  const {weekly: sql} = growthQueries
  assert.match(sql, /GROUP BY properties\.\$session_id\s+HAVING countIf\(event = '\$pageview'\) > 0/)
  assert.match(sql, /first_day BETWEEN 1 AND 14/)
  assert.match(sql, /argMinIf\(if\(properties\.page_family IN .*'election_2026', 'vic_seat'.*'unclassified'\), timestamp, event = '\$pageview'\)/)
  assert.match(sql, /event = 'opax_source_open' AND properties\.source_kind IN \('document', 'report', 'official'\)/)
  assert.match(sql, /opax_citation_jump/)
  assert.match(sql, /minIf\(timestamp, event IN \('opax_ask_completed', 'opax_search_completed'\)\)/)
  assert.match(sql, /last_source > first_complete\) AS completed_then_source/)
})

test('retention counts browser session days with full follow-up and disallows a same-day return', () => {
  const {returns: sql} = growthQueries
  assert.match(sql, /first_day BETWEEN 29 AND 35/)
  assert.match(sql, /first_day BETWEEN 36 AND 42/)
  assert.match(sql, /GROUP BY distinct_id, properties\.\$session_id/)
  for (const period of ['recent', 'prior']) assert.ok(sql.includes(`d < ${period} AND d >= ${period} - 28`))
  assert.equal(growthRows('returns', returns)[0].previous_return_pct, null)
})

test('reject unexpected labels, response columns, missing segments and unbounded numbers', () => {
  for (const [index, value] of [[0, 'next'], [1, '/doc/private'], [2, 'example.test'], [3, 'Anonymous'], [4, -3], [6, 300]]) {
    const malformed = structuredClone(weekly)
    malformed.results[1][index] = value
    assert.throws(() => growthRows('weekly', malformed), /unexpected aggregate/)
  }
  assert.throws(() => growthRows('weekly', {...weekly, results:weekly.results.slice(0,2)}))
  assert.throws(() => growthRows('returns', {...returns, columns:['distinct_id']}))
})

test('mocked read-only API prints only approved counts, fails closed on malformed data', () => {
  const args = ['--only','growth','--json']
  const out = cli(args, [weekly, returns])
  assert.equal(out.status, 0, out.stderr)
  const report = JSON.parse(out.stdout)
  assert.deepEqual(Object.keys(report), ['weekly','returns'])
  assert.equal(report.weekly[0].source_sessions, 2)
  assert.equal(report.weekly[2].completed_then_source_pct, null)
  assert.equal(report.returns[0].return_pct, 25)
  const broken = cli(args, [{columns:['private-field'],results:[['private-name']]}])
  assert.equal(broken.status, 1)
  assert.equal(broken.stdout, '')
  assert.doesNotMatch(broken.stderr, /private|offline-fixture/)
})
