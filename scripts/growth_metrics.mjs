// Fixed HogQL reports only. Raw event values stay inside the aggregate queries.
const families = ['home', 'election_2026', 'vic_seat', 'ask', 'search', 'document', 'report',
  'supplier', 'grant_recipient', 'donor', 'member', 'electorate', 'state_contract', 'explainer', 'edition', 'other']
const devices = ['desktop', 'mobile', 'tablet']
const channels = ['direct', 'search', 'social', 'email', 'campaign', 'internal', 'referral']
const list = values => '(' + values.map(v => "'" + v + "'").join(', ') + ')'
const age = "dateDiff('day', toTimeZone(timestamp, 'Australia/Melbourne'), toTimeZone(now(), 'Australia/Melbourne'))"
const production = `properties.app = 'opax' AND properties.environment = 'production' AND properties.$lib = 'web'
      AND coalesce(toString(properties.likely_bot), '') NOT IN ('true', '1')
      AND coalesce(toString(properties.$session_id), '') != ''`
const device = 'lower(coalesce(toString(properties.$device_type), \'\'))'
const domain = 'lower(coalesce(toString(properties.$referring_domain), \'\'))'
const medium = 'lower(coalesce(toString(properties.utm_medium), \'\'))'
const channel = `multiIf(
        ${medium} IN ('social', 'social-media', 'social_network', 'paid_social'), 'social',
        ${medium} IN ('email', 'newsletter'), 'email',
        ${medium} IN ('search', 'organic', 'paid_search'), 'search',
        ${medium} != '' OR coalesce(toString(properties.utm_source), '') != '', 'campaign',
        match(${domain}, '(^|[.])(google[.][a-z.]+|bing[.]com|duckduckgo[.]com|search[.]yahoo[.]com|ecosia[.]org|search[.]brave[.]com)$'), 'search',
        match(${domain}, '(^|[.])(facebook[.]com|instagram[.]com|bsky[.]app|linkedin[.]com|threads[.](net|com)|reddit[.]com|x[.]com|twitter[.]com|t[.]co|youtube[.]com|tiktok[.]com)$'), 'social',
        ${domain} IN ('', '$direct', '(direct)', 'direct'), 'direct',
        ${domain} IN ('opax.com.au', 'www.opax.com.au'), 'internal', 'referral')`
const source = "event = 'opax_source_open' AND properties.source_kind IN ('document', 'report', 'official')"
const complete = "event IN ('opax_ask_completed', 'opax_search_completed')"
const rate = (numerator, denominator) => `round(100.0 * ${numerator} / nullIf(${denominator}, 0), 2)`

// A one-day lookback avoids moving sessions which cross midnight into the next
// week. Age 0 (today in Melbourne) is never included in any numerator.
const weekly = `SELECT
  if(first_day <= 7, 'current', 'previous') AS period,
  if(grain = 'total', 'all', entry_family) AS landing,
  if(grain = 'total', 'all', entry_channel) AS channel,
  if(grain = 'total', 'all', entry_device) AS device,
  count() AS sessions,
  countIf(last_source >= first_view) AS source_sessions,
  ${rate('countIf(last_source >= first_view)', 'count()')} AS source_pct,
  countIf(last_jump >= first_view) AS citation_sessions,
  countIf(first_complete >= first_view) AS completed_sessions,
  countIf(first_complete >= first_view AND last_source > first_complete) AS completed_then_source,
  ${rate('countIf(first_complete >= first_view AND last_source > first_complete)', 'countIf(first_complete >= first_view)')} AS completed_then_source_pct
FROM (
  SELECT *, arrayJoin(['total', 'segment']) AS grain FROM (
    SELECT
      maxIf(${age}, event = '$pageview') AS first_day,
      minIf(timestamp, event = '$pageview') AS first_view,
      argMinIf(if(properties.page_family IN ${list(families)}, properties.page_family, 'unclassified'), timestamp, event = '$pageview') AS entry_family,
      argMinIf(if(${device} IN ${list(devices)}, ${device}, 'other'), timestamp, event = '$pageview') AS entry_device,
      argMinIf(${channel}, timestamp, event = '$pageview') AS entry_channel,
      maxIf(timestamp, ${source}) AS last_source,
      maxIf(timestamp, event = 'opax_citation_jump') AS last_jump,
      minIf(timestamp, ${complete}) AS first_complete
    FROM events
    WHERE ${production}
      AND timestamp >= now() - INTERVAL 17 DAY AND ${age} BETWEEN 1 AND 15
      AND event IN ('$pageview', 'opax_source_open', 'opax_citation_jump', 'opax_ask_completed', 'opax_search_completed')
    GROUP BY properties.$session_id
    HAVING countIf(event = '$pageview') > 0
  ) AS visits
  WHERE first_day BETWEEN 1 AND 14
) AS segments
GROUP BY period, landing, channel, device
ORDER BY period, landing = 'all' DESC, sessions DESC, landing, channel, device
LIMIT 1500`

// Each cohort starts on the browser's first session day *in that week*.
// Age decreases as time passes. Require another session on a later date.
const returns = `SELECT
  countIf(recent > 0) AS browsers,
  countIf(recent > 0 AND arrayExists(d -> d < recent AND d >= recent - 28, visit_days)) AS returned,
  ${rate('countIf(recent > 0 AND arrayExists(d -> d < recent AND d >= recent - 28, visit_days))', 'countIf(recent > 0)')} AS return_pct,
  countIf(prior > 0) AS previous_browsers,
  countIf(prior > 0 AND arrayExists(d -> d < prior AND d >= prior - 28, visit_days)) AS previous_returned,
  ${rate('countIf(prior > 0 AND arrayExists(d -> d < prior AND d >= prior - 28, visit_days))', 'countIf(prior > 0)')} AS previous_return_pct
FROM (
  SELECT
    maxIf(first_day, first_day BETWEEN 29 AND 35) AS recent,
    maxIf(first_day, first_day BETWEEN 36 AND 42) AS prior,
    groupUniqArray(first_day) AS visit_days
  FROM (
    SELECT distinct_id, max(${age}) AS first_day
    FROM events
    WHERE ${production}
      AND event = '$pageview' AND distinct_id != ''
      AND timestamp >= now() - INTERVAL 45 DAY AND ${age} BETWEEN 1 AND 43
    GROUP BY distinct_id, properties.$session_id
  ) AS visits
  WHERE first_day BETWEEN 1 AND 42
  GROUP BY distinct_id
) AS browsers_by_week`

export const growthQueries = { weekly, returns }

const labels = {
  period: ['current', 'previous'],
  landing: ['all', ...families, 'unclassified'],
  channel: ['all', ...channels],
  device: ['all', ...devices, 'other'],
}
const columns = {
  weekly: [...Object.keys(labels), 'sessions', 'source_sessions', 'source_pct', 'citation_sessions', 'completed_sessions', 'completed_then_source', 'completed_then_source_pct'],
  returns: ['browsers', 'returned', 'return_pct', 'previous_browsers', 'previous_returned', 'previous_return_pct'],
}

// Fail closed. Never pass through a raw response, an unexpected property,
// or partial segments (including a paginated response) as an aggregate.
export function growthRows(name, reply) {
  const keys = columns[name]
  const check = ok => { if (!ok) throw new Error('Incomplete or unexpected aggregate report') }
  check(Array.isArray(keys) && Array.isArray(reply?.columns) && JSON.stringify(keys) === JSON.stringify(reply.columns))
  check(Array.isArray(reply.results) && (name !== 'returns' || reply.results.length === 1))
  const rows = reply.results.map(row => {
    check(Array.isArray(row) && row.length === keys.length)
    return Object.fromEntries(keys.map((key, i) => {
      const value = row[i]
      if (labels[key]) check(labels[key].includes(value))
      else if (key.endsWith('_pct')) check(value === null || (Number.isFinite(value) && value >= 0 && value <= 100))
      else check(Number.isSafeInteger(value) && value >= 0)
      return [key, value]
    }))
  })
  if (name === 'weekly') {
    for (const period of labels.period) {
      const week = rows.filter(r => r.period === period)
      if (!week.length) continue
      const totals = week.filter(r => r.landing === 'all')
      const segments = week.filter(r => r.landing !== 'all')
      check(totals.length === 1 && totals[0].channel === 'all' && totals[0].device === 'all')
      check(segments.every(r => r.channel !== 'all' && r.device !== 'all'))
      for (const key of keys.filter(k => !labels[k] && !k.endsWith('_pct'))) {
        check(segments.reduce((sum, r) => sum + r[key], 0) === totals[0][key])
      }
    }
  }
  return rows
}
