import {industryName} from './money-scope.js';
import {shortDate} from './format.js';
import {donorDisclosure,donorLookup,donorDisplayText,receiptGraph,receiptGraphScope,receiptSplit} from './donor-disclosure.js?v=2fc9bfa365';
import {subjectUrl} from './canonical-urls.js?v=3248d0175f';
import { filterMoneyEdges } from "./money-records.js?v=ia-ux-20260908-2";
import { sourceLineHTML } from './labels.js?v=3d4c26573f';
/**
 * OPAX Ledger — an analyst-grade table over the donor→party money flows.
 *
 * The 3D money map shows the shape of the network; the Ledger is the
 * reference-desk view: every disclosed flow as a row you can filter, sort
 * and take away as CSV. Plain browser ES module, no dependencies.
 *
 *   import { mountLedger } from '/ledger.js'
 *   const lg = mountLedger(container)   // renders into container
 *   mountLedger(container, { jurisdiction: 'qld' })  // open on a state file
 *   lg.destroy()                        // removes DOM + aborts loads
 *
 * Data source (same-origin): GET /graph/money-receipts.json, or one state file per
 * jurisdiction (/graph/money.qld.json, .vic, .tas) in the same shape
 *   nodes: donors + parties (label, industry, colour, lifetime totals)
 *   edges: aggregated donor→party flows (total, count, firstYear, lastYear)
 *   meta:  state files carry jurisdiction, commission, licence, threshold
 * The jurisdiction switch loads ONE file at a time. State and federal returns
 * are never summed: AEC returns already include state branch receipts.
 *
 * Two views over the same filtered set of flows:
 *   Flows    — one row per selected donor→party flow
 *   By donor — one row per donor, aggregated over the flows that pass the
 *              current filters, so "party = Labor, sort by Total" reads as
 *              "the biggest disclosed funders of Labor", not "big donors
 *              who ever gave Labor anything".
 *
 * Honesty rule: AEC returns only capture donations above the disclosure
 * threshold, so every total here is a floor, not a ceiling. The fineprint
 * and the CSV header both carry that caveat.
 */

const JURISDICTIONS = {
  federal: { label: 'Federal', file: '/graph/money-receipts.json' },
  qld: { label: 'Queensland', file: '/graph/money.qld.json' },
  vic: { label: 'Victoria', file: '/graph/money.vic.json' },
  tas: { label: 'Tasmania', file: '/graph/money.tas.json' },
}
/** Text into the source line's HTML fields (labels.js escapes only its own text fields). */
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const NOT_SUMMED =
  'State and federal returns are not summed: AEC returns already include state branch receipts.'
const YEAR_MIN = 1998
const YEAR_MAX = 2026
const STYLE_ID = 'lg-styles'

const AUD = new Intl.NumberFormat('en-AU', {
  style: 'currency', currency: 'AUD', maximumFractionDigits: 0,
})
const NUM = new Intl.NumberFormat('en-AU')

// Exports retain the source vocabulary; on screen every view uses the shared label map.
export const industryLabel = industryName;
function sourceIndustryLabel (industry) {
  const s = String(industry || 'other').replace(/_/g, ' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/**
 * The money map's cluster hues are the --chart-industry-* tokens (tokens.css):
 * donor nodes in money.json carry a `group` but no colour. The value is a CSS
 * colour for an inline style (`var(--chart-industry-finance)`), so the palette
 * lives in one place and no literal is needed.
 */
const INDUSTRY_GROUPS = new Set([
  'parties', 'unions', 'finance', 'individuals', 'property', 'mining & energy',
  'hospitality', 'media & tech', 'health & pharma', 'gambling', 'legal & lobbying',
  'defence & security', 'agriculture', 'retail', 'tobacco & alcohol', 'other',
])

export function groupColour (group) {
  const key = INDUSTRY_GROUPS.has(group) ? group : 'other'
  return `var(--chart-industry-${key.replace(/ & /g, '-')})`
}

/**
 * A party's dot is the site's party colour (--party-*), whatever hue the
 * export carries, so the ledger matches every other party label. Party
 * colour is only ever a dot beside the party's name.
 */
const PARTY_KEYS = {
  labor: 'alp', 'australian labor party': 'alp', liberal: 'lib', 'liberal party': 'lib',
  nationals: 'nat', 'the nationals': 'nat', 'country liberal party': 'nat', lnp: 'lnp',
  greens: 'grn', 'australian greens': 'grn', 'one nation': 'onp', "pauline hanson's one nation": 'onp',
  independent: 'ind',
}

export function partyColour (party) {
  return `var(--party-${PARTY_KEYS[String(party || '').toLowerCase()] || 'oth'})`
}

// ---------------------------------------------------------------------------
// Pure data layer (node-testable: nothing here touches the DOM)
// ---------------------------------------------------------------------------

// This retained TEC graph predates the exporter's unique node IDs. A shared
// key collapses two single-gift returns and gives both the last reference.
// Pair only unambiguous cells. The original ID still scopes links and filters.
function retainedReturns (graph, byId) {
  if (graph.meta?.jurisdiction !== 'tas' || graph.meta.generated !== '2026-10-18' ||
      byId.size !== graph.nodes.length - 1) return
  const id = graph.nodes.find(n => byId.get(n.id) !== n)?.id
  const records = graph.nodes.filter(n => n.id === id)
  const edges = graph.edges.filter(e => e.source === id || e.target === id)
  if (!id || records.length !== 2 || edges.length !== 2) return
  const single = row => row.count === 1 && row.firstYear === row.lastYear &&
    Number.isInteger(row.firstYear) && row.total > 0 && Object.keys(row.byYear || {}).length === 1 &&
    row.byYear[row.firstYear]?.[0] === row.total && row.byYear[row.firstYear]?.[1] === 1
  const matched = new Map()
  for (const record of records) {
    const ref = record.returnReferences?.[0]
    const year = record.firstYear
    if (record.kind !== 'donor' || !single(record) || record.returnReferences?.length !== 1 ||
        !ref?.transaction_id || ref.year !== `${year}-${String(year + 1).slice(-2)}`) return
    const candidates = edges.filter(e => e.source === id && byId.get(e.target)?.kind === 'party' &&
      !e.flow && !e.grant && single(e) && e.firstYear === year && e.total === record.total)
    if (candidates.length !== 1) return
    matched.set(candidates[0], record)
  }
  if (matched.size === 2 && records[0].returnReferences[0].transaction_id !== records[1].returnReferences[0].transaction_id) return matched
}

// Group the two disclosure records separately without creating new public IDs.
const sourceKey = flow => flow.distinctReturn ? flow.donorRecord : flow.donorId

// Use the same AEC classifications and returned-gift exclusions as Ask. Rebuild
// the year cells too, so changing the period never adds other receipts back in.
function donationFigures (edge) {
  const split = receiptSplit(edge)
  if (!split || !split.donations[1]) return null
  const [total, count] = split.donations
  const byYear = {}, undated = [total, count]
  let firstYear = null, lastYear = null
  for (const key of Object.keys(edge.typeCells)) {
    const year = Number(key)
    if (!Number.isInteger(year)) continue
    const cell = receiptSplit(edge, year, year).donations
    if (!cell[1]) continue
    byYear[key] = cell
    undated[0] -= cell[0]
    undated[1] -= cell[1]
    firstYear = firstYear == null ? year : Math.min(firstYear, year)
    lastYear = lastYear == null ? year : Math.max(lastYear, year)
  }
  return { total, count, byYear, undated, firstYear, lastYear }
}

/** Join edges to their donor/party nodes → flat flow rows. */
export function buildFlows (raw, { donationsOnly = false } = {}) {
  // Each flow read through its typed cells (receiptGraph): each receipt once, from the
  // party's own return, as on the donor and party pages. State files keep their figures.
  const data = receiptGraph(raw)
  const byId = new Map(data.nodes.map((n) => [n.id, n]))
  const returns = retainedReturns(data, byId)
  return filterMoneyEdges(data, { type: "receipts" }).map((e) => {
    const figures = donationsOnly ? donationFigures(e) : e
    if (!figures) return null
    const donor = returns?.get(e) || byId.get(e.source) || {}
    const party = byId.get(e.target) || {}
    const partyName = party.label || e.target.replace(/^party:/, '')
    return {
      donorId: e.source,
      ...(returns?.has(e) ? {distinctReturn:true} : {}),
      donor: donor.label || e.source.replace(/^donor:/, ''),
      donorHref:donorDisclosure(donor).href,
      return_reference:donorDisclosure(donor).reference,
      donorRecord:donor,
      industry: donor.industry || 'other',
      colour: donor.colour || groupColour(donor.group),
      party: partyName,
      partyColour: partyColour(partyName),
      total: figures.total,
      count: figures.count,
      firstYear: figures.firstYear,
      lastYear: figures.lastYear,
      byYear: figures.byYear,
      undated: figures.undated,
    }
  }).filter(Boolean)
}

/** One row per donor, aggregated over the given (already filtered) flows. */
export function aggregateDonors (flows) {
  const byDonor = new Map()
  for (const f of flows) {
    const key = sourceKey(f)
    let d = byDonor.get(key)
    if (!d) {
      d = {
        donorId: f.donorId,
        donor: f.donor,
        donorHref:f.donorHref,return_reference:f.return_reference,donorRecord:f.donorRecord,
        industry: f.industry,
        colour: f.colour,
        total: 0,
        count: 0,
        parties: 0,
        firstYear: Infinity,
        lastYear: -Infinity,
        byParty: new Map(),
      }
      byDonor.set(key, d)
    }
    d.total += f.total
    d.count += f.count
    d.firstYear = Math.min(d.firstYear, f.firstYear)
    d.lastYear = Math.max(d.lastYear, f.lastYear)
    const p = d.byParty.get(f.party) || { total: 0, colour: f.partyColour }
    p.total += f.total
    d.byParty.set(f.party, p)
  }
  const out = []
  for (const d of byDonor.values()) {
    let topName = ''
    let top = null
    for (const [name, p] of d.byParty) {
      if (!top || p.total > top.total) { top = p; topName = name }
    }
    d.parties = d.byParty.size
    d.topParty = topName
    d.topPartyColour = top ? top.colour : partyColour('')
    d.topShare = d.total > 0 && top ? top.total / d.total : 0
    delete d.byParty
    out.push(d)
  }
  return out
}

const datedCell = (key, cell) => /^\d{4}$/.test(key) && Array.isArray(cell) &&
  Number.isFinite(cell[0]) && cell[0] >= 0 && Number.isInteger(cell[1]) && cell[1] >= 0 &&
  (cell[0] > 0 || cell[1] > 0)

// Use the ledger's recipient-side cells before any search or measure filter.
// The graph's general coverage can extend beyond these annual disclosures.
function receiptYears (data) {
  const years = new Set()
  for (const edge of filterMoneyEdges(data, { type: 'receipts' })) {
    for (const [key, cell] of Object.entries(edge.byYear || {})) {
      if (datedCell(key, cell)) years.add(Number(key))
    }
  }
  return [...years].sort((a, b) => a - b)
}

const financialYear = year => `${year}–${String(year + 1).slice(-2)}`
function yearList (years) {
  const ranges = []
  for (let i = 0; i < years.length; i++) {
    const first = years[i]
    while (years[i + 1] === years[i] + 1) i++
    ranges.push(first === years[i] ? financialYear(first) : `${financialYear(first)} to ${financialYear(years[i])}`)
  }
  return ranges.join(', ')
}

function ledgerPeriod (years, { yearFrom, yearTo, jur }) {
  const rounding = jur === 'federal' ? '' : ' Yearly amounts and overall totals are rounded separately.'
  const coverage = years.length ? `This ledger covers ${yearList(years)}.` : 'This ledger has no dated receipts.'
  if (yearFrom == null && yearTo == null) {
    return { text: `${coverage} Includes undated records where available.${rounding}` }
  }
  const first = yearFrom ?? years[0] ?? yearTo
  const last = yearTo ?? years.at(-1) ?? yearFrom
  const included = [], missing = []
  for (let year = first; year <= last; year++) {
    if (years.includes(year)) included.push(year)
    else missing.push(year)
  }
  if (!included.length) {
    const requested = yearFrom == null ? `up to ${financialYear(yearTo)}`
      : yearTo == null ? `from ${financialYear(yearFrom)}` : `for ${yearList(missing)}`
    const alternative = years.find(year => year > last) ?? years.at(-1)
    return { unavailable: true, alternative, text: `No dated receipts are available ${requested}. ${coverage}` }
  }
  const note = missing.length ? ` only. No dated receipts are available for ${yearList(missing)}.` : '.'
  return { text: `Totals cover ${yearList(included)}${note} Undated records are excluded.${rounding}` }
}

/** Recalculate a flow from dated cells; lifetime totals are only for all years. */
export function windowFlow (row, yearFrom, yearTo) {
  if (yearFrom == null && yearTo == null) return row
  let total = 0, count = 0, firstYear = Infinity, lastYear = -Infinity
  for (const [key, cell] of Object.entries(row.byYear || {})) {
    if (!datedCell(key, cell)) continue
    const year = Number(key), [amount, records] = cell
    if (yearFrom != null && year < yearFrom || yearTo != null && year > yearTo) continue
    total += amount
    count += records
    firstYear = Math.min(firstYear, year)
    lastYear = Math.max(lastYear, year)
  }
  // Missing yearly data cannot establish a selected-period amount.
  return firstYear === Infinity ? null : { ...row, total, count, firstYear, lastYear }
}

/**
 * Filter and window flows before sorting, donor aggregation or minimum amounts.
 * The caller applies the minimum per flow or per aggregated donor.
 */
export function filterFlows (flows, f) {
  const q = (f.q || '').trim().toLowerCase()
  return flows.filter((r) => {
    if (q &&
        !r.donor.toLowerCase().includes(q) &&
        !r.party.toLowerCase().includes(q) &&
        !industryLabel(r.industry).toLowerCase().includes(q)) return false
    if (f.industry && r.industry !== f.industry) return false
    if (f.party && r.party !== f.party) return false
    if (f.focusDonorId && r.donorId !== f.focusDonorId) return false
    return true
  }).map((r) => windowFlow(r, f.yearFrom, f.yearTo)).filter(Boolean)
}

/** Parse a shareable receipts URL against the loaded graph using exact IDs. */
export function parseLedgerParams (params, data) {
  const p = params instanceof URLSearchParams ? params : new URLSearchParams(params || '')
  const supported = new Set(['jur', 'type', 'receipt', 'focus', 'party', 'industry', 'from', 'to', 'q', 'min', 'view', 'sort', 'dir', 'page'])
  for (const key of p.keys()) {
    if (!supported.has(key)) return { ok: false, error: 'This link uses an unsupported filter. Clear filters to choose a new selection.' }
    if (p.getAll(key).length > 1) return { ok: false, error: 'This link contains more than one selection for the same filter. Clear filters to choose a new selection.' }
  }
  const jur = p.get('jur') || 'federal'
  if (!Object.hasOwn(JURISDICTIONS, jur)) return { ok: false, error: 'Unknown jurisdiction. Clear filters, then choose Federal, Queensland, Victoria or Tasmania.' }
  const type = p.get('type')
  if (type && type !== 'receipts') return { ok: false, error: 'This link asks for an unsupported kind of record. This list shows political receipts. Clear filters to start again.' }
  if (p.has('receipt') && (jur !== 'federal' || p.get('receipt') !== 'donations')) return { ok: false, error: 'Unsupported receipt filter. Donations only is available for federal returns. Clear filters to start again.' }
  const view = p.get('view') || 'flows'
  if (!Object.hasOwn(COLUMNS, view)) return { ok: false, error: 'This link uses an unsupported view. Clear filters to start again.' }
  const sort = p.get('sort') || 'total', dir = p.get('dir') || 'desc'
  if (!COLUMNS[view].some((c) => c.key === sort) || !['asc', 'desc'].includes(dir)) return { ok: false, error: 'This link uses unsupported sorting. Clear filters to start again.' }
  const page = p.get('page') ?? '1'
  if (!/^[1-9]\d*$/.test(page) || !Number.isSafeInteger(Number(page))) return { ok: false, error: 'Invalid page. Clear filters to start again.' }
  const presentation = { page: Number(page), view, sort: { key: sort, dir }, donationsOnly: p.get('receipt') === 'donations' }
  const readYear = (key) => {
    const raw = p.get(key)
    if (raw == null || raw === '') return null
    if (!/^\d{4}$/.test(raw) || Number(raw) < YEAR_MIN || Number(raw) > YEAR_MAX) return { error: `The ${key} year must be between ${YEAR_MIN} and ${YEAR_MAX}.` }
    return Number(raw)
  }
  const yearFrom = readYear('from'); if (yearFrom?.error) return { ok: false, error: yearFrom.error }
  const yearTo = readYear('to'); if (yearTo?.error) return { ok: false, error: yearTo.error }
  if (yearFrom != null && yearTo != null && yearFrom > yearTo) return { ok: false, error: 'The start year must be the same as or earlier than the end year.' }
  const minRaw = p.get('min')
  const allowedMin = new Set([0, 100000, 1000000, 10000000])
  const min = minRaw == null || minRaw === '' ? 0 : Number(minRaw)
  if (!Number.isInteger(min) || !allowedMin.has(min)) return { ok: false, error: 'This minimum amount is not supported. Choose Any amount, $100K+, $1M+ or $10M+.' }
  if (!data) return { ok: true, jurisdiction: jur, ...presentation, filters: { q: p.get('q') || '', yearFrom, yearTo, min, partyId: p.get('party') || '', industryId: p.get('industry') || '', focusDonorId: p.get('focus') || '' } }
  const nodes = new Map((data.nodes || []).map((n) => [n.id, n]))
  const exact = (key, kind, label) => {
    const id = p.get(key)
    if (!id) return { id: '', label: '' }
    const node = nodes.get(id)
    if (!node || node.kind !== kind) return { error: `This link names an unknown ${label}. Clear filters to choose a new selection.` }
    return { id, label: node.label }
  }
  const party = exact('party', 'party', 'party')
  if (party.error) return { ok: false, error: party.error }
  const focus = exact('focus', 'donor', 'donor')
  if (focus.error) return { ok: false, error: focus.error }
  const industryId = p.get('industry') || ''
  if (industryId && !nodesExistsIndustry(data, industryId)) return { ok: false, error: 'This link names an unknown industry. Clear filters to choose a new selection.' }
  return { ok: true, jurisdiction: jur, ...presentation, filters: { q: p.get('q') || '', industry: industryId, industryId, party: party.label, partyId: party.id, focusDonorId: focus.id, focusDonor: focus.label, yearFrom, yearTo, min } }
}

/** Encode the same selection shown in the list, preserving exact graph IDs. */
export function serializeLedgerParams (state, data) {
  const p = new URLSearchParams({ jur: state.jur, type: 'receipts' })
  if (state.donationsOnly) p.set('receipt', 'donations')
  if (state.page > 1) p.set('page', String(state.page))
  if (state.focusDonorId) p.set('focus', state.focusDonorId)
  if (state.party) {
    const party = (data?.nodes || []).find((n) => n.kind === 'party' && n.label === state.party)
    if (!party) return null
    p.set('party', party.id)
  }
  if (state.industry) p.set('industry', state.industry)
  if (state.q) p.set('q', state.q)
  if (state.yearFrom != null) p.set('from', String(state.yearFrom))
  if (state.yearTo != null) p.set('to', String(state.yearTo))
  if (state.min) p.set('min', String(state.min))
  if (state.view !== 'flows') p.set('view', state.view)
  const sort = state.sort[state.view]
  if (sort.key !== 'total') p.set('sort', sort.key)
  if (sort.dir !== 'desc') p.set('dir', sort.dir)
  return parseLedgerParams(p, data).ok ? p : null
}

function nodesExistsIndustry (data, industry) {
  return (data.nodes || []).some((n) => n.kind === 'donor' && (n.industry || 'other') === industry)
}

const TEXT_KEYS = new Set(['donor', 'industry', 'party', 'topParty'])

export function sortRows (rows, key, dir) {
  const mul = dir === 'asc' ? 1 : -1
  const byName = (a, b) => a.donor.localeCompare(b.donor, 'en')
  const sorted = rows.slice()
  if (key === 'years') {
    sorted.sort((a, b) =>
      mul * ((a.firstYear - b.firstYear) || (a.lastYear - b.lastYear)) ||
      byName(a, b))
  } else if (TEXT_KEYS.has(key)) {
    sorted.sort((a, b) =>
      mul * String(a[key]).localeCompare(String(b[key]), 'en') ||
      (b.total - a.total))
  } else {
    sorted.sort((a, b) => mul * (a[key] - b[key]) || byName(a, b))
  }
  return sorted
}

function csvCell (v) {
  const s = String(v)
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

/**
 * CSV of the current view. Totals go out as raw integers (analysable),
 * the year range as two columns, and the comment header carries the
 * active filters plus the floor-not-ceiling caveat. Return references go
 * out here (and in Sources), never inline beside a name.
 */
export function buildCSV (view, rows, commentLines) {
  const lines = commentLines.map((l) => '# ' + l)
  if (view === 'flows') {
    lines.push(['Source', 'Industry', 'Party', 'Total (AUD)', 'Records',
      'First year', 'Last year', 'Return reference'].join(','))
    for (const r of rows) {
      lines.push([
        csvCell(r.donor), csvCell(sourceIndustryLabel(r.industry)), csvCell(r.party),
        r.total, r.count, r.firstYear, r.lastYear, csvCell(r.return_reference || ''),
      ].join(','))
    }
  } else {
    lines.push(['Source', 'Industry', 'Total (AUD)', 'Recipient parties',
      'Records', 'First year', 'Last year', 'Top recipient',
      'Top recipient share (%)', 'Return reference'].join(','))
    for (const r of rows) {
      lines.push([
        csvCell(r.donor), csvCell(sourceIndustryLabel(r.industry)),
        r.total, r.parties, r.count, r.firstYear, r.lastYear,
        csvCell(r.topParty), Math.round(r.topShare * 100), csvCell(r.return_reference || ''),
      ].join(','))
    }
  }
  return lines.join('\r\n') + '\r\n'
}

// ---------------------------------------------------------------------------
// Column models (shared by the table header and aria-sort handling)
// ---------------------------------------------------------------------------

const PAGE_SIZE = 25

export function ledgerPage (rows, requested) {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const page = Math.max(1, Math.min(requested, pages))
  const start = (page - 1) * PAGE_SIZE
  return { page, pages, start, items: rows.slice(start, start + PAGE_SIZE) }
}

const COLUMNS = {
  flows: [
    { key: 'donor', label: 'Source', numeric: false },
    { key: 'industry', label: 'Industry', numeric: false },
    { key: 'party', label: 'Party', numeric: false },
    { key: 'total', label: 'Total', numeric: true },
    { key: 'count', label: 'Records', numeric: true },
    { key: 'years', label: 'Return years', numeric: true },
  ],
  donors: [
    { key: 'donor', label: 'Source', numeric: false },
    { key: 'industry', label: 'Industry', numeric: false },
    { key: 'total', label: 'Total', numeric: true },
    { key: 'parties', label: 'Parties', numeric: true },
    { key: 'years', label: 'Return years', numeric: true },
    { key: 'topParty', label: 'Top recipient', numeric: false },
  ],
}

// ---------------------------------------------------------------------------
// Styles — .lg- prefix, site tokens (no fallbacks: every host page loads
// tokens.css or style.css), light-only. Buttons, chips, fields and the
// segmented view switch are the shared ui-* classes (ui-controls.css).
// ---------------------------------------------------------------------------

const CSS = `
.lg-root { container-type: inline-size; min-width: 0; font-family: var(--sans); color: var(--ink); }
.lg-root a { text-decoration-color: currentColor; }
.lg-root [hidden] { display: none !important; }

/* Filters: the shared filter bar (ui-controls.css). The return years are one
   field of two short inputs, labelled; the hint for them sits under the bar. */
.lg-years { display: inline-flex; align-items: center; gap: var(--space-tight); }
.lg-years-label { font: var(--type-label); color: var(--ink-soft); }
.lg-root .lg-year { width: max(9ch, calc(var(--size-control) * 2)); padding-block: 0; font-variant-numeric: tabular-nums; }
.lg-years > span[aria-hidden] { color: var(--ink-faint); }
.lg-years > label { display: none; font: var(--type-label); color: var(--ink-soft); }
.lg-root > .lg-filter-bar:first-child { margin-top: 0; }
.lg-scope { display: flex; flex-wrap: wrap; gap: var(--space-tight); margin: var(--space-heading) 0 0; }

/* Above the table: the view switch, then the block's actions. */
.lg-results-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-tight) var(--space-block); margin: var(--space-block) 0 0; }
.lg-results-tools > .ui-actions { margin: 0; }
.lg-root .lg-views { flex-wrap: wrap; max-width: 100%; }
.lg-views > .lg-view { flex-grow: 1; }
.lg-copy-status { margin: var(--space-tight) 0 0; font: var(--type-fine); color: var(--ink-soft); }
.lg-root .lg-copy-fallback { width: 100%; margin: var(--space-tight) 0 0; }

/* What the table shows: the selection, the count and total, the years. */
.lg-selection { margin: var(--space-block) 0 0; font: var(--type-strong); color: var(--ink); overflow-wrap: anywhere; }
.lg-summary { margin: var(--space-line) 0 var(--space-heading); font: var(--type-metadata); color: var(--ink-soft); font-variant-numeric: tabular-nums; }
.lg-summary b { font-weight: var(--weight-strong); color: var(--ink); }
.lg-period { display: block; margin-top: var(--space-line); font: var(--type-fine); }

/* Let the page scroll and use the available ledger width, including in the explorer. */
.lg-tablewrap { border-bottom: var(--border-hairline) solid var(--divider-subtle); }
.lg-table { width: 100%; }
.lg-table :is(th, td):not(.ui-num) { overflow-wrap: anywhere; }
.lg-table .lg-cell-label { max-width: 100%; }
.lg-table .lg-cell-label > a { min-width: 0; }
.lg-table td, .lg-table th > button { padding-inline: var(--space-tight); }
.lg-table th.ui-num > button { white-space: normal; }
.lg-pagination { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-tight); padding-block: var(--space-row); font: var(--type-metadata); font-variant-numeric: tabular-nums; scroll-margin-top: var(--header-h); }
.lg-pagination > div { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-tight); }
.lg-pagination .ui-button { min-height: var(--size-target); }
.lg-pagination .ui-button:disabled { opacity: .55; cursor: default; }
.lg-page-number { white-space: nowrap; }
.lg-table thead th { position: sticky; top: 0; z-index: 2; border-bottom: 0; background: var(--paper); box-shadow: inset 0 calc(-1 * var(--border-hairline)) 0 var(--divider-default); }
.lg-arrow { color: var(--bronze-ink); }
.lg-table tbody tr:hover td { background: var(--paper-sunken); }
.lg-cell-label { display: inline-flex; align-items: baseline; gap: var(--space-tight); }
/* A dot beside its name: the industry's chart hue, or the party's own colour. */
.lg-dot {
  flex: none; align-self: center; width: var(--size-party-dot); height: var(--size-party-dot); border-radius: var(--radius-round);
  box-shadow: var(--ring-inset-hairline) color-mix(in srgb, var(--ink) 25%, transparent);
}
.lg-table a, .lg-cards a { color: inherit; text-decoration: underline; text-decoration-color: currentColor; text-underline-offset: 3px; }
.lg-table a:hover, .lg-cards a:hover { color: var(--bronze-ink); }
.lg-share { color: var(--ink-faint); }
.lg-empty { padding: var(--space-group) var(--space-row); text-align: center; color: var(--ink-soft); }
.lg-status { padding: var(--space-group) 0; font: var(--type-body); color: var(--ink-soft); }
.lg-root .lg-status .ui-button { margin-left: var(--space-tight); }
.lg-fineprint { margin-top: var(--space-block); }

.lg-visually-hidden {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0;
  overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
}

/* Narrower than the table: one row per record (ui-list), its figure in the
   strong role beside the payer, and a sort control in place of the headers. */
.lg-cards, .lg-root .lg-compact-sort { display: none; }
@container (max-width: 960px) {
  .lg-table { display: none; }
  .lg-pagination > div { flex: 1 1 auto; justify-content: space-between; }
  .lg-root .lg-compact-sort { display: flex; flex: 1 1 100%; margin: 0; }
  .lg-sort-label { font: var(--type-label); color: var(--ink-soft); }
  .lg-cards:not([hidden]) { display: block; }
  .lg-card-top { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--space-line) var(--space-block); align-items: start; }
  .lg-card-label { display: block; font: var(--type-fine); color: var(--ink-soft); }
  .lg-card-donor { max-width: 100%; display: inline-flex; align-items: center; min-height: var(--size-target); font: var(--type-strong); overflow-wrap: anywhere; }
  .lg-card-top > *, .lg-card-recipient a { min-width: 0; }
  .lg-card-value { text-align: right; }
  .lg-card-value strong { display: block; padding-top: var(--space-line); font: var(--type-heading); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .lg-card-recipient { margin-top: var(--space-tight); }
  .lg-card-recipient .lg-cell-label { display: flex; align-items: center; min-width: 0; }
  .lg-card-recipient a { display: inline-flex; align-items: center; min-height: var(--size-target); overflow-wrap: anywhere; }
  .lg-card-share { display: block; font: var(--type-fine); color: var(--ink-soft); }
  .lg-card-meta { display: flex; flex-wrap: wrap; gap: var(--space-line) var(--space-block); margin-top: var(--space-tight); font: var(--type-fine); color: var(--ink-soft); }
}
@container (max-width: 32rem) {
  .lg-years { flex-wrap: wrap; }
  .lg-years-label { flex-basis: 100%; }
  .lg-root .lg-year { flex: 1 1 0; }
  .lg-fineprint .ui-sheet, .lg-fineprint .ui-sheet-facts { grid-template-columns: minmax(0, 1fr); overflow-wrap: anywhere; }
}
@container (max-width: 430px) {
  .lg-card-top { grid-template-columns: minmax(0, 1fr); }
  .lg-card-value { text-align: left; }
  .lg-card-value strong { padding-top: 0; }
  .lg-pagination > div { width: 100%; gap: var(--sp-4); }
  .lg-pagination .ui-button { padding-inline: var(--sp-8); }
}
@container (max-width: 12rem) {
  .lg-filter-bar .lg-years { display: grid; grid-template-columns: auto minmax(0, 1fr); width: 100%; }
  .lg-years-label { grid-column: 1 / -1; }
  .lg-years > label { display: block; }
  .lg-years > span[aria-hidden] { display: none; }
  .lg-root .lg-year { width: 100%; padding-inline: var(--sp-8); }
  .lg-root .lg-filter-bar select.ui-input { font: var(--type-label); padding-left: var(--sp-8); padding-right: var(--sp-32); }
  .lg-root .lg-search { padding-inline: var(--sp-8); }
  .lg-root .lg-search::placeholder { font: var(--type-label); }
  .lg-root .lg-views { border-radius: var(--radius-md); }
  .lg-card-value strong { font: var(--type-strong); font-variant-numeric: tabular-nums; white-space: normal; overflow-wrap: anywhere; }
}
`

function injectStyles () {
  if (document.getElementById(STYLE_ID)) return
  const tag = document.createElement('style')
  tag.id = STYLE_ID
  tag.textContent = CSS
  document.head.appendChild(tag)
}

// ---------------------------------------------------------------------------
// DOM helpers (all row data goes through textContent — never innerHTML)
// ---------------------------------------------------------------------------

function el (tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

function dotLabel (colour, node) {
  const wrap = el('span', 'lg-cell-label')
  const dot = el('span', 'lg-dot')
  dot.style.background = colour
  wrap.append(dot, node)
  return wrap
}

function subjectLink (kind, label, donor) {
  const record=kind==='donor' ? donor : null
  const presentation=record ? donorDisclosure(record) : {name:label,href:kind==='donor' ? null : subjectUrl(kind,label)}
  const node=el(presentation.href ? 'a' : 'span',null,label)
  if(presentation.href) node.href=presentation.href
  return node
}

function yearsText (r) {
  if (!Number.isFinite(r.firstYear) || !Number.isFinite(r.lastYear)) return 'Undated'
  return r.firstYear === r.lastYear ? String(r.firstYear) : `${r.firstYear}–${r.lastYear}`
}

// ---------------------------------------------------------------------------
// mountLedger
// ---------------------------------------------------------------------------

export function mountLedger (container, opts = {}) {
  injectStyles()

  const routeParams = opts.params instanceof URLSearchParams ? opts.params : new URLSearchParams(opts.params || '')
  const routeJur = routeParams.get('jur')

  const state = {
    jur: Object.hasOwn(JURISDICTIONS, routeJur) ? routeJur : (Object.hasOwn(JURISDICTIONS, opts.jurisdiction) ? opts.jurisdiction : 'federal'),
    page: 1,
    view: 'flows',                 // 'flows' | 'donors'
    donationsOnly: false,
    q: '',
    industry: '',
    party: '',
    focusDonorId: '',
    focusDonor: '',
    yearFrom: null,
    yearTo: null,
    min: 0,
    sort: {                        // remembered per view
      flows: { key: 'total', dir: 'desc' },
      donors: { key: 'total', dir: 'desc' },
    },
  }

  let flows = []                   // joined edge rows, set once data lands
  let years = []
  let loadedData = null
  let donors = new Map()
  let editGroup = null
  let pendingUserLoad = false
  let meta = {}                    // the loaded file's meta block (state files describe themselves)
  let currentRows = []             // all sorted matches, including other pages, for export
  let loading = true
  let loadError = false
  let paramError = ''
  let initialParamsApplied = false
  let loadSeq = 0                  // a switch mid-load must not let the old file land
  const cache = new Map()          // jurisdiction -> parsed export
  const aborter = new AbortController()

  // ---- static chrome (no data passes through this template) ---------------
  const root = el('section', 'lg-root')
  root.setAttribute('aria-label', 'Political receipts: disclosed records, payer by payer')
  const pager = label => `
    <nav class="lg-pagination" aria-label="Receipt pages ${label}" data-ui-size="compact" hidden>
      <span class="lg-range"></span>
      <div>
        <button type="button" class="ui-button" data-step="-1">Previous</button>
        <span class="lg-page-number"></span>
        <button type="button" class="ui-button" data-step="1">Next</button>
      </div>
    </nav>`
  root.innerHTML = `
    <div class="ui-filter-bar lg-filter-bar" role="group" aria-label="Receipt filters" data-ui-size="compact">
      <label class="ui-filter-search"><span class="lg-visually-hidden">Filter source or party</span>
        <input class="ui-input lg-search" id="lg-q" type="search" autocomplete="off" placeholder="Source or party" /></label>
      <label class="ui-filter-field"><span class="lg-visually-hidden">Jurisdiction</span>
        <select class="ui-input" id="lg-jur">${Object.entries(JURISDICTIONS).map(([k, j]) =>
          `<option value="${k}"${k === state.jur ? ' selected' : ''}>${j.label}</option>`).join('')}</select></label>
      <label class="ui-filter-field" hidden><span class="lg-visually-hidden">Receipt type</span>
        <select class="ui-input" id="lg-receipt">
          <option value="all">All receipts</option>
          <option value="donations">Donations</option>
        </select></label>
      <label class="ui-filter-field"><span class="lg-visually-hidden">Industry</span>
        <select class="ui-input" id="lg-industry"><option value="">All industries</option></select></label>
      <label class="ui-filter-field"><span class="lg-visually-hidden">Party</span>
        <select class="ui-input" id="lg-party"><option value="">All parties</option></select></label>
      <label class="ui-filter-field"><span class="lg-visually-hidden">Minimum total</span>
        <select class="ui-input" id="lg-min">
          <option value="0">Any amount</option>
          <option value="100000">$100K+</option>
          <option value="1000000">$1M+</option>
          <option value="10000000">$10M+</option>
        </select></label>
      <div class="ui-filter-field lg-years" role="group" aria-labelledby="lg-years-label">
        <span class="lg-years-label" id="lg-years-label">Financial years starting in</span>
        <label for="lg-year-from">From</label>
        <input class="ui-input lg-year" id="lg-year-from" type="number" inputmode="numeric"
               min="${YEAR_MIN}" max="${YEAR_MAX}" aria-label="From return year" />
        <span aria-hidden="true">–</span>
        <label for="lg-year-to">To</label>
        <input class="ui-input lg-year" id="lg-year-to" type="number" inputmode="numeric"
               min="${YEAR_MIN}" max="${YEAR_MAX}" aria-label="To return year" />
      </div>
      <div class="ui-filter-actions">
        <button type="button" class="ui-button" data-variant="quiet" id="lg-clear" hidden>Clear filters</button>
      </div>
    </div>
    <div class="lg-scope" id="lg-scope-chip" hidden></div>
    <div class="lg-results-tools" data-ui-size="compact">
      <div class="lg-views ui-segmented" role="group" aria-label="View">
        <button type="button" class="ui-button lg-view" data-view="flows" aria-pressed="true">Flows</button>
        <button type="button" class="ui-button lg-view" data-view="donors" aria-pressed="false">By source</button>
      </div>
      <div class="ui-actions">
        <button type="button" class="ui-button" id="lg-copy" disabled>Copy link</button>
        <button type="button" class="ui-button lg-export" id="lg-export" disabled>Export CSV</button>
      </div>
      <div class="lg-compact-sort ui-filter-bar">
        <span class="lg-sort-label" aria-hidden="true">Sort by</span>
        <select class="ui-input" id="lg-compact-sort" aria-label="Sort by" disabled></select>
        <button type="button" class="ui-button" id="lg-sort-direction" disabled>High to low</button>
      </div>
    </div>
    <p class="lg-copy-status" role="status" hidden></p>
    <input class="ui-input lg-copy-fallback" aria-label="Link to these receipts" readonly hidden />
    <p class="lg-selection"></p>
    <p class="lg-summary" aria-live="polite" aria-atomic="true"></p>
    <button type="button" class="ui-button" id="lg-use-year" hidden></button>
    ${pager('above results')}
    <div class="lg-tablewrap" role="region" aria-label="Political receipts">
      <div class="lg-status" role="status">Loading the ledger…</div>
      <ul class="lg-cards ui-list" hidden></ul>
      <table class="lg-table ui-table" hidden>
        <caption class="lg-visually-hidden"></caption>
        <thead><tr></tr></thead>
        <tbody></tbody>
      </table>
    </div>

    ${pager('below results')}
    <div class="lg-fineprint"></div>
  `

  const $ = (sel) => root.querySelector(sel)
  const selectionEl = $('.lg-selection')
  const jurEl = $('#lg-jur')
  const receiptEl = $('#lg-receipt')
  const copyBtn = $('#lg-copy')
  const copyStatus = $('.lg-copy-status')
  const copyFallback = $('.lg-copy-fallback')
  const fineEl = $('.lg-fineprint')
  const searchEl = $('#lg-q')
  const industryEl = $('#lg-industry')
  const partyEl = $('#lg-party')
  const yearFromEl = $('#lg-year-from')
  const yearToEl = $('#lg-year-to')
  const minEl = $('#lg-min')
  const clearBtn = $('#lg-clear')
  const exportBtn = $('#lg-export')
  const summaryEl = $('.lg-summary')
  const useYearBtn = $('#lg-use-year')
  const scopeEl = $('#lg-scope-chip')
  const statusEl = $('.lg-status')
  const tableEl = $('.lg-table')
  const captionEl = $('caption')
  const headRow = $('thead tr')
  const bodyEl = $('tbody')
  const cardsEl = $('.lg-cards')
  const pagers = [...root.querySelectorAll('.lg-pagination')]
  const hidePagers = () => { for (const pager of pagers) pager.hidden = true }
  const compactSortEl = $('#lg-compact-sort')
  const directionBtn = $('#lg-sort-direction')

  // ---- filters → rows -----------------------------------------------------

  const hasFilters = () =>
    state.donationsOnly || state.q.trim() !== '' || state.industry !== '' || state.party !== '' ||
    state.focusDonorId !== '' || state.yearFrom != null || state.yearTo != null || state.min > 0

  function computeRows () {
    const passing = filterFlows(flows, state)
    const rows=state.view==='flows' ? passing.filter(r=>r.total>=state.min) : aggregateDonors(passing).filter(d=>d.total>=state.min)
    const sort = state.sort[state.view]
    return { flowCount: passing.length, rows: sortRows(rows, sort.key, sort.dir) }
  }

  // ---- table header -------------------------------------------------------

  function renderHead () {
    headRow.textContent = ''
    compactSortEl.textContent = ''
    for (const col of COLUMNS[state.view]) {
      const option = el('option', null, col.label)
      option.value = col.key
      compactSortEl.appendChild(option)
      const th = el('th', col.numeric ? 'ui-num' : null)
      th.scope = 'col'
      const btn = el('button', 'lg-sort')
      btn.type = 'button'
      btn.dataset.key = col.key
      btn.append(el('span', null, col.label), el('span', 'lg-arrow'))
      btn.querySelector('.lg-arrow').setAttribute('aria-hidden', 'true')
      th.appendChild(btn)
      headRow.appendChild(th)
    }
    syncSortMarkers()
  }

  function syncSortMarkers () {
    const sort = state.sort[state.view]
    compactSortEl.value = sort.key
    const col = COLUMNS[state.view].find((c) => c.key === sort.key)
    const labels = col.key === 'years' ? ['Oldest first', 'Newest first']
      : col.numeric ? ['Low to high', 'High to low'] : ['A to Z', 'Z to A']
    directionBtn.textContent = labels[sort.dir === 'asc' ? 0 : 1]
    directionBtn.setAttribute('aria-label', `${col.label}: ${directionBtn.textContent}. Change to ${labels[sort.dir === 'asc' ? 1 : 0]}.`)
    for (const th of headRow.children) {
      const btn = th.querySelector('.lg-sort')
      const arrow = th.querySelector('.lg-arrow')
      if (btn.dataset.key === sort.key) {
        th.setAttribute('aria-sort', sort.dir === 'asc' ? 'ascending' : 'descending')
        arrow.textContent = sort.dir === 'asc' ? '▲' : '▼'
      } else {
        th.removeAttribute('aria-sort')
        arrow.textContent = ''
      }
    }
  }

  // ---- table body ---------------------------------------------------------

  function renderCellsFlows (tr, r) {
    tr.appendChild(el('td')).appendChild(subjectLink('donor',r.donor,r.donorRecord))
    tr.appendChild(el('td'))
      .appendChild(dotLabel(r.colour, document.createTextNode(industryLabel(r.industry))))
    tr.appendChild(el('td'))
      .appendChild(dotLabel(r.partyColour, subjectLink('party', r.party)))
    tr.appendChild(el('td', 'ui-num', AUD.format(r.total)))
    tr.appendChild(el('td', 'ui-num', NUM.format(r.count)))
    tr.appendChild(el('td', 'ui-num', yearsText(r)))
  }

  function renderCellsDonors (tr, r) {
    tr.appendChild(el('td')).appendChild(subjectLink('donor',r.donor,r.donorRecord))
    tr.appendChild(el('td'))
      .appendChild(dotLabel(r.colour, document.createTextNode(industryLabel(r.industry))))
    tr.appendChild(el('td', 'ui-num', AUD.format(r.total)))
    tr.appendChild(el('td', 'ui-num', NUM.format(r.parties)))
    tr.appendChild(el('td', 'ui-num', yearsText(r)))
    const cell = tr.appendChild(el('td'))
    const wrap = dotLabel(r.topPartyColour, subjectLink('party', r.topParty))
    wrap.appendChild(el('span', 'lg-share', ` · ${Math.round(r.topShare * 100)}%`))
    cell.appendChild(wrap)
  }

  // The compact list uses the same calculated rows as the table and export.
  // CSS exposes one presentation at a time, including to assistive technology.
  function renderCard (r) {
    const card = el('li', 'lg-card')
    const top = el('div', 'lg-card-top')
    const payer = el('div')
    payer.appendChild(el('span', 'lg-card-label', 'From'))
    const donor = subjectLink('donor',r.donor,r.donorRecord)
    donor.className = 'lg-card-donor'
    payer.appendChild(donor)
    const amount = el('div', 'lg-card-value')
    const measure = state.donationsOnly ? 'Donations' : 'Disclosed receipts'
    amount.append(el('span', 'lg-card-label', state.view === 'flows' ? measure : 'Total shown'), el('strong', null, AUD.format(r.total)))
    top.append(payer, amount)
    const recipient = el('div', 'lg-card-recipient')
    recipient.append(el('span', 'lg-card-label', state.view === 'flows' ? 'Received by' : 'Largest recipient'),
      dotLabel(state.view === 'flows' ? r.partyColour : r.topPartyColour,
        subjectLink('party', state.view === 'flows' ? r.party : r.topParty)))
    if (state.view === 'donors') recipient.appendChild(el('span', 'lg-card-share', `${Math.round(r.topShare * 100)}% of the shown total · ${NUM.format(r.parties)} ${r.parties === 1 ? 'party' : 'parties'}`))
    const details = el('div', 'lg-card-meta')
    details.append(el('span', null, `Return years: ${yearsText(r)}`),
      el('span', null, `${NUM.format(r.count)} ${r.count === 1 ? 'record' : 'records'}`),
      el('span', null, industryLabel(r.industry)))
    card.append(top, recipient, details)
    return card
  }

  function renderPage () {
    const { page, pages, start, items } = ledgerPage(currentRows, state.page)
    state.page = page
    for (const pager of pagers) {
      pager.hidden = pages <= 1
      pager.querySelector('.lg-range').textContent = `Showing ${NUM.format(start + 1)}–${NUM.format(start + items.length)} of ${NUM.format(currentRows.length)}`
      pager.querySelector('.lg-page-number').textContent = `Page ${NUM.format(page)} of ${NUM.format(pages)}`
      pager.querySelector('[data-step="-1"]').disabled = page === 1
      pager.querySelector('[data-step="1"]').disabled = page === pages
    }
    const frag = document.createDocumentFragment()
    const cards = document.createDocumentFragment()
    const renderCells = state.view === 'flows' ? renderCellsFlows : renderCellsDonors
    for (const r of items) {
      const tr = document.createElement('tr')
      renderCells(tr, r)
      frag.appendChild(tr)
      cards.appendChild(renderCard(r))
    }
    if (!items.length) {
      const tr = document.createElement('tr')
      const td = el('td', 'lg-empty', 'Nothing matches these filters.')
      td.colSpan = COLUMNS[state.view].length
      tr.appendChild(td)
      frag.appendChild(tr)
      cards.appendChild(el('li', 'lg-empty', 'Nothing matches these filters.'))
    }
    bodyEl.textContent = ''
    bodyEl.appendChild(frag)
    cardsEl.replaceChildren(cards)
  }

  for (const pager of pagers) {
    pager.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-step]')
      if (!button || button.disabled || pager.hidden) return
      state.page += Number(button.dataset.step)
      editGroup = null
      copyBtn.textContent = 'Copy link'
      copyStatus.hidden = copyFallback.hidden = true
      renderPage()
      publishParams()
      const top = pagers[0]
      const same = top.querySelector(`[data-step="${button.dataset.step}"]`)
      const next = same.disabled ? top.querySelector('button:enabled') : same
      next.focus({ preventScroll: true })
      top.scrollIntoView({ block: 'start' })
    })
  }
  pagers[0].querySelector('.lg-range').setAttribute('role', 'status')

  function render () {
    hidePagers()
    useYearBtn.hidden = true
    copyStatus.hidden = copyFallback.hidden = true
    copyBtn.textContent = 'Copy link'
    const measure = state.jur === 'federal' ? (state.donationsOnly ? 'Donations only' : 'All receipt types') : 'Selected sources'
    selectionEl.textContent = [JURISDICTIONS[state.jur].label, measure, state.party ? `To ${state.party}` : 'All parties', state.industry ? industryLabel(state.industry) : '', state.q ? `Matching “${state.q}”` : '', state.min ? `${AUD.format(state.min)} or more` : ''].filter(Boolean).join(' · ')
    if (loading || loadError || paramError) {
      copyBtn.disabled = exportBtn.disabled = true
      compactSortEl.disabled = directionBtn.disabled = true
      tableEl.hidden = true
      cardsEl.hidden = true
      scopeEl.hidden = true
      currentRows = []
      if (paramError) {
        statusEl.hidden = false
        statusEl.textContent = paramError
        clearBtn.hidden = false
        selectionEl.textContent = 'Check the filters in this link'
      }
      return
    }
    const invalidFrom = !yearFromEl.validity.valid
    const invalidTo = !yearToEl.validity.valid
    const reversed = state.yearFrom != null && state.yearTo != null && state.yearFrom > state.yearTo
    yearFromEl.setAttribute('aria-invalid', String(invalidFrom || reversed))
    yearToEl.setAttribute('aria-invalid', String(invalidTo || reversed))
    const error = invalidFrom || invalidTo ? `Enter a return year between ${YEAR_MIN} and ${YEAR_MAX}.`
      : reversed ? 'The start year must be the same as or earlier than the end year.' : ''
    copyBtn.disabled = exportBtn.disabled = !!error
    statusEl.hidden = !error
    tableEl.hidden = !!error
    cardsEl.hidden = !!error
    compactSortEl.disabled = directionBtn.disabled = !!error
    if (error) {
      currentRows = []
      summaryEl.textContent = error
      statusEl.textContent = 'Update the years to see matching receipts.'
      clearBtn.hidden = false
      return
    }
    clearBtn.hidden = !hasFilters()
    renderScope()
    const period = ledgerPeriod(years, state)
    if (period.unavailable) {
      currentRows = []
      exportBtn.disabled = compactSortEl.disabled = directionBtn.disabled = true
      tableEl.hidden = cardsEl.hidden = true
      summaryEl.textContent = period.text
      if (period.alternative != null) {
        useYearBtn.textContent = `Show ${financialYear(period.alternative)}`
        useYearBtn.hidden = false
      }
      return
    }
    const { flowCount, rows } = computeRows()
    currentRows = rows
    renderPage()

    const shown = rows.reduce((sum, r) => sum + r.total, 0)
    summaryEl.textContent = ''
    const b = el('b', null, state.view === 'flows'
      ? `${NUM.format(rows.length)} ${rows.length === 1 ? 'flow' : 'flows'} · ${AUD.format(shown)}`
      : `${NUM.format(rows.length)} ${rows.length === 1 ? 'source' : 'sources'} · ${AUD.format(shown)}`)
    summaryEl.appendChild(b)
    summaryEl.appendChild(document.createTextNode(state.view === 'flows'
      ? ' across all matches'
      : ` across all matches, aggregated from ${NUM.format(flowCount)} ${flowCount === 1 ? 'flow' : 'flows'}`))

    const snapshot = state.jur !== 'federal' && meta.generated ? ` Snapshot from ${shortDate(meta.generated)}.` : ''
    summaryEl.appendChild(el('span', 'lg-period', period.text + snapshot))

    captionEl.textContent = state.view === 'flows'
      ? 'Disclosed source to party flows matching the current filters'
      : 'Sources aggregated over the flows matching the current filters'
    cardsEl.setAttribute('aria-label', captionEl.textContent)
  }

  function renderScope () {
    scopeEl.hidden = !state.focusDonorId
    scopeEl.replaceChildren()
    if (state.focusDonorId) {
      // A filter chip (ui-controls.css): "Exact donor Name ✕", the whole chip removes it.
      const remove = el('button', 'ui-filter-chip')
      remove.type = 'button'; remove.setAttribute('aria-label', `Remove source filter: ${state.focusDonor}`)
      const text = el('span', 'ui-filter-chip__text')
      text.append(el('span', 'ui-filter-chip__key', 'Exact source'), el('span', 'ui-filter-chip__value', state.focusDonor))
      const svgNS = 'http://www.w3.org/2000/svg'
      const cross = document.createElementNS(svgNS, 'svg')
      cross.setAttribute('viewBox', '0 0 16 16')
      cross.setAttribute('aria-hidden', 'true')
      const path = document.createElementNS(svgNS, 'path')
      path.setAttribute('d', 'm4 4 8 8M12 4l-8 8')
      cross.appendChild(path)
      remove.append(text, cross)
      remove.addEventListener('click', () => { state.focusDonorId = ''; state.focusDonor = ''; paramError = ''; changed(); searchEl.focus() })
      scopeEl.appendChild(remove)
    }
  }

  // ---- CSV export ---------------------------------------------------------

  function describeFilters () {
    const parts = []
    if (state.q.trim()) parts.push(`text ~ "${state.q.trim()}"`)
    if (state.industry) parts.push(`industry = ${industryLabel(state.industry)}`)
    if (state.party) parts.push(`party = ${state.party}`)
    if (state.focusDonorId) parts.push(`source = ${state.focusDonor}`)
    if (state.yearFrom != null || state.yearTo != null) {
      parts.push(`return years ${state.yearFrom ?? "any"}–${state.yearTo ?? "any"}; only dated amounts`)
    }
    if (state.min > 0) parts.push(`min total ${AUD.format(state.min)}`)
    return parts.length ? parts.join('; ') : 'none'
  }

  function exportCSV () {
    const sort = state.sort[state.view]
    const file = JURISDICTIONS[state.jur].file
    const comments = [
      state.view === 'flows'
        ? 'OPAX — Political receipts: disclosed source→party flows'
        : 'OPAX — Political receipts: sources aggregated over the filtered flows',
      state.jur !== 'federal'
        ? `Source: ${meta.commission} disclosures (${meta.sourceShort}), top disclosed receipt sources, via opax.com.au${file}`
        : `Source: AEC annual returns ${yearList(years)} (uncapped selected party receipts), via opax.com.au${file}`,
      ...(meta.generated ? [`Source snapshot: ${shortDate(meta.generated)}`] : []),
      ledgerPeriod(years, state).text,
      `Exported ${new Date().toISOString().slice(0, 10)} · ${currentRows.length} rows · filters: ${describeFilters()} · sorted by ${sort.key} ${sort.dir}`,
      state.jur !== 'federal'
        ? `Caveat: ${meta.threshold} Totals are a floor, not a ceiling.`
        : 'Caveat: donations under the AEC disclosure threshold are not reported: totals are a floor, not a ceiling.',
      state.jur !== 'federal'
        ? 'Only records assigned to a party are included. Excluded: public funding and internal party transfers.'
        : 'Excluded: public electoral funding and internal party transfers.',
      meta.not_summed || NOT_SUMMED,
      'Year columns use the first year of each financial year; election returns may use the polling year. Year filters sum only dated yearly amounts and exclude undated records.',
    ]
    const measured = measureLabel(loadedData)
    if (measured) comments.push(`Measure: ${measured}`)
    if (meta.licence) comments.push(`Licence: ${meta.licence}`)
    const csv = buildCSV(state.view, currentRows, comments)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `opax-ledger-${state.jur}-${state.view}-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    // Safari fetches the blob URL asynchronously after the click.
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }

  // ---- events -------------------------------------------------------------

  function publishParams (replace = false) {
    if (copyBtn.disabled || loading || loadError || paramError) return
    const params = serializeLedgerParams(state, loadedData)
    return params ? opts.onParamsChange?.(params, { replace }) === true : false
  }
  function changed (input = null) {
    state.page = 1
    render()
    const published = publishParams(input != null && editGroup === input)
    if (published || input == null) editGroup = input
  }
  for (const input of [searchEl, yearFromEl, yearToEl]) input.addEventListener('blur', () => { editGroup = null })
  searchEl.addEventListener('input', () => { state.q = searchEl.value; changed(searchEl) })
  industryEl.addEventListener('change', () => { state.industry = industryEl.value; changed() })
  partyEl.addEventListener('change', () => { state.party = partyEl.value; changed() })
  receiptEl.addEventListener('change', () => {
    state.donationsOnly = receiptEl.value === 'donations'
    applyMeasure()
    changed()
  })
  minEl.addEventListener('change', () => { state.min = Number(minEl.value) || 0; changed() })

  const readYear = (input) => {
    if (!input.value.trim()) return null
    const n = Number(input.value)
    return Number.isFinite(n) ? n : null
  }
  yearFromEl.addEventListener('input', () => { state.yearFrom = readYear(yearFromEl); changed(yearFromEl) })
  yearToEl.addEventListener('input', () => { state.yearTo = readYear(yearToEl); changed(yearToEl) })

  useYearBtn.addEventListener('click', () => {
    const { alternative } = ledgerPeriod(years, state)
    if (alternative == null) return
    state.yearFrom = state.yearTo = alternative
    yearFromEl.value = yearToEl.value = String(alternative)
    changed()
    yearFromEl.focus()
  })

  clearBtn.addEventListener('click', () => {
    if (state.donationsOnly) {
      state.donationsOnly = false
      applyMeasure()
    }
    state.q = ''; searchEl.value = ''
    state.industry = ''; industryEl.value = ''
    state.party = ''; partyEl.value = ''
    state.focusDonorId = ''; state.focusDonor = ''
    state.yearFrom = null; yearFromEl.value = ''
    state.yearTo = null; yearToEl.value = ''
    state.min = 0; minEl.value = '0'
    paramError = ''
    changed()
    searchEl.focus()
  })

  copyBtn.addEventListener('click', async () => {
    const params = serializeLedgerParams(state, loadedData)
    if (!params || copyBtn.disabled) return
    const url = new URL('/money/receipts?' + params.toString(), location.origin).href
    try {
      await navigator.clipboard.writeText(url)
      if (destroyed || copyBtn.disabled || serializeLedgerParams(state, loadedData)?.toString() !== params.toString()) return
      copyBtn.textContent = 'Link copied'
      copyStatus.textContent = 'Link copied with this page, filters and sort order.'
      copyStatus.hidden = false
    } catch {
      if (destroyed || copyBtn.disabled || serializeLedgerParams(state, loadedData)?.toString() !== params.toString()) return
      copyFallback.value = url; copyFallback.hidden = false
      copyStatus.textContent = 'Copy this link to share these receipts.'; copyStatus.hidden = false
      copyFallback.focus(); copyFallback.select()
    }
  })
  exportBtn.addEventListener('click', exportCSV)
  compactSortEl.addEventListener('change', () => {
    const col = COLUMNS[state.view].find((c) => c.key === compactSortEl.value)
    state.sort[state.view] = { key: col.key, dir: col.numeric ? 'desc' : 'asc' }
    syncSortMarkers()
    changed()
  })
  directionBtn.addEventListener('click', () => {
    const sort = state.sort[state.view]
    sort.dir = sort.dir === 'asc' ? 'desc' : 'asc'
    syncSortMarkers()
    changed()
  })

  jurEl.addEventListener('change', () => {
    if (state.jur === jurEl.value) return
    pendingUserLoad = true
    editGroup = null
    load(jurEl.value)
  })

  for (const btn of root.querySelectorAll('.lg-view')) {
    btn.addEventListener('click', () => {
      if (state.view === btn.dataset.view) return
      state.view = btn.dataset.view
      for (const b of root.querySelectorAll('.lg-view')) {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false')
      }
      renderHead()
      changed()
    })
  }

  headRow.addEventListener('click', (e) => {
    const btn = e.target.closest('.lg-sort')
    if (!btn) return
    const sort = state.sort[state.view]
    const col = COLUMNS[state.view].find((c) => c.key === btn.dataset.key)
    if (sort.key === col.key) {
      sort.dir = sort.dir === 'asc' ? 'desc' : 'asc'
    } else {
      sort.key = col.key
      sort.dir = col.numeric ? 'desc' : 'asc' // numbers biggest-first, text A–Z
    }
    syncSortMarkers()
    changed()
  })

  // ---- data ---------------------------------------------------------------

  function measureLabel (data) {
    const measured = receiptGraphScope(data)
    return state.donationsOnly && measured
      ? 'Donations only. Counts AEC Donation Received entries, excluding returned or refunded gifts.'
      : measured
  }

  function applyMeasure () {
    receiptEl.parentElement.hidden = state.jur !== 'federal'
    receiptEl.value = state.donationsOnly ? 'donations' : 'all'
    flows = buildFlows(loadedData, state)
    renderFineprint(loadedData)
  }

  function populateSelects (data) {
    industryEl.length = 1 // keep "All industries"; the rest belong to the previous file
    partyEl.length = 1
    const industries = [...new Set(
      data.nodes.filter((n) => n.kind === 'donor').map((n) => n.industry || 'other'),
    )].sort((a, b) => a.localeCompare(b, 'en'))
    for (const ind of industries) {
      const opt = el('option', null, industryLabel(ind))
      opt.value = ind
      industryEl.appendChild(opt)
    }
    const parties = data.nodes
      .filter((n) => n.kind === 'party')
      .map((n) => n.label)
      .sort((a, b) => a.localeCompare(b, 'en'))
    for (const party of parties) {
      const opt = el('option', null, party)
      opt.value = party
      partyEl.appendChild(opt)
    }
    // A filter survives a jurisdiction switch only if the new file offers it.
    if (![...industryEl.options].some((o) => o.value === state.industry)) state.industry = ''
    industryEl.value = state.industry
    if (![...partyEl.options].some((o) => o.value === state.party)) state.party = ''
    partyEl.value = state.party
  }

  /** The block's one source line (labels.js, ui-source.css), from the file
   *  itself: state exports name their commission, threshold and licence in
   *  meta; the federal file predates those fields. The line carries the date,
   *  the source and the floor caveat; its sheet keeps every other word: the
   *  coverage, the threshold, the exclusions, the licence and the ways in. */
  function renderFineprint (data) {
    const m = data.meta || {}
    const donors = new Set(flows.map(sourceKey)).size
    const measured = measureLabel(data)
    const register = state.jur !== 'federal'
      ? { label: m.commission, href: /^https?:\/\//i.test(m.source_url || '') ? m.source_url : '/methods' }
      : { label: 'AEC Transparency Register', href: 'https://transparency.aec.gov.au/' }
    fineEl.innerHTML = sourceLineHTML({
      updated: m.generated || '',
      source: state.jur !== 'federal' ? (m.sourceShort || m.commission) : 'AEC annual returns',
      state: 'totals are a floor',
      originals: [{ label: 'Download the data (JSON)', href: JURISDICTIONS[state.jur].file }, register, { label: 'Methodology', href: '/methods' }],
      facts: [
        ...(state.jur !== 'federal' ? [['Register', esc(`${m.commission} (${m.sourceShort}), ${m.coverage}`)]] : []),
        ['Dated receipts', esc(yearList(years))],
        ['Shown', esc(m.uncapped ? `All ${NUM.format(donors)} selected receipt sources` : `Top ${NUM.format(donors)} disclosed receipt sources`)],
        ...(measured ? [['Measured as', esc(measured)]] : []),
      ],
      notes: [
        'Totals are a floor, not a ceiling.',
        esc(state.jur !== 'federal'
          ? `${m.threshold} Only records assigned to a party are included; public funding and internal party transfers excluded. ${m.not_summed || NOT_SUMMED}`
          : `Donations under the disclosure threshold are not reported. Public electoral funding and internal party transfers excluded. ${NOT_SUMMED}`),
      ],
      licence: m.licence ? esc(`Licence: ${m.licence}.`) : '',
    })
  }

  async function fetchData (jur) {
    if (cache.has(jur)) return cache.get(jur)
    const url = JURISDICTIONS[jur].file
    const res = await fetch(url, { signal: aborter.signal, cache:"no-cache" })
    if (!res.ok) throw new Error(`${url} → ${res.status}`)
    const data = await res.json()
    cache.set(jur, data)
    return data
  }

  async function load (jur = state.jur) {
    const previousJur = state.jur
    state.jur = Object.hasOwn(JURISDICTIONS, jur) ? jur : 'federal'
    const switchedJurisdiction = previousJur !== state.jur
    jurEl.value = state.jur
    const token = ++loadSeq
    loading = true
    loadError = false
    // A deliberate jurisdiction switch must never leave an exact donor from the old file.
    hidePagers()
    if (switchedJurisdiction) {
      state.donationsOnly = false
      state.page = 1
      state.focusDonorId = ''; state.focusDonor = ''; paramError = ''
      // A newer explicit selection wins even if the first file is pending.
      initialParamsApplied = true
    }
    scopeEl.hidden = true
    copyStatus.hidden = copyFallback.hidden = true
    receiptEl.parentElement.hidden = true
    selectionEl.textContent = JURISDICTIONS[state.jur].label
    copyBtn.disabled = exportBtn.disabled = true
    compactSortEl.disabled = directionBtn.disabled = true
    cardsEl.hidden = true
    cardsEl.replaceChildren()
    currentRows = []
    summaryEl.textContent = ''
    useYearBtn.hidden = true
    fineEl.textContent = ''
    statusEl.hidden = false
    statusEl.textContent = 'Loading the ledger…'
    tableEl.hidden = true
    try {
      const data = await fetchData(state.jur)
      // A slower answer for an earlier jurisdiction must not replace the newer file's donor lookup.
      if (token !== loadSeq) return
      donors=donorLookup(data.nodes.filter(n=>n.kind==='donor'))
      loading = false
      loadedData = receiptGraph(data)
      years = receiptYears(loadedData)
      yearFromEl.placeholder = String(years[0] ?? '')
      yearToEl.placeholder = String(years.at(-1) ?? '')
      meta = data.meta || {}
      if (!initialParamsApplied && routeParams.toString()) {
        const parsed = parseLedgerParams(routeParams, data)
        initialParamsApplied = true
        if (!parsed.ok) {
          paramError = parsed.error
        } else {
          paramError = ''
          state.page = parsed.page
          state.view = parsed.view
          state.donationsOnly = parsed.donationsOnly
          state.sort[state.view] = parsed.sort
          for (const btn of root.querySelectorAll('.lg-view')) btn.setAttribute('aria-pressed', String(btn.dataset.view === state.view))
          state.q = parsed.filters.q
          state.industry = parsed.filters.industry
          state.party = parsed.filters.party
          state.focusDonorId = parsed.filters.focusDonorId
          state.focusDonor = parsed.filters.focusDonor
          state.yearFrom = parsed.filters.yearFrom
          state.yearTo = parsed.filters.yearTo
          state.min = parsed.filters.min
          searchEl.value = state.q
          yearFromEl.value = state.yearFrom ?? ''
          yearToEl.value = state.yearTo ?? ''
          minEl.value = String(state.min)
        }
      }
      const focus=data.nodes.find(n=>n.id===state.focusDonorId);
      populateSelects(data)
      applyMeasure()
      statusEl.hidden = true
      tableEl.hidden = false
      renderHead()
      render()
      if (pendingUserLoad) { publishParams(); pendingUserLoad = false }
    } catch (err) {
      if (aborter.signal.aborted || token !== loadSeq) return
      loading = false
      loadError = true
      statusEl.hidden = false
      statusEl.textContent = 'The ledger could not be loaded.'
      const retry = el('button', 'ui-button', 'Try again')
      retry.type = 'button'
      retry.dataset.uiSize = 'compact'
      retry.addEventListener('click', () => load(state.jur))
      statusEl.appendChild(retry)
    }
  }

  container.appendChild(root)
  load(state.jur)

  let destroyed = false
  return {
    destroy () {
      if (destroyed) return
      destroyed = true
      aborter.abort()
      root.remove()
    },
  }
}
