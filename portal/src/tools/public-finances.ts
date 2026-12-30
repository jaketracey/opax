/** Source cells and published register rows, with the site's existing clearance checks. */
import { budgetDollars, clearedAggregates } from '../budget'
import { clearedSABudget } from '../sa-budget'
import { saGrantsRows } from '../sa-grants'
import { clearedGiftRegisters } from '../vic-gifts'
import { cleanTitle, clearedTaxExpenditures } from '../tax-expenditures'
import { clearedGovernmentFinance } from '../government-finance'
import { clearedGovernmentFunctions } from '../government-finance-functions'
import { clearedAdvertising } from '../gov-advertising'
import { advertisingTitle } from '../../public/register-tables.js'
import { clip, fold, siteUrl } from './record-common'
import { ASK_CHAMBERS } from '../ask-chamber'
import { boundedValue, fiscalYearValid, object, publishedResult, records, sourceUrl, wordsMatch, type RecordRow } from './published-records'
import { readToolAsset, type ToolDefinition, type ToolInputSchema } from './types'

const DATASETS = ['federal_budget', 'sa_budget', 'tax_expenditures', 'government_finance', 'advertising', 'sa_grants', 'vic_gifts'] as const
const PATHS = { federal_budget: 'budget', sa_budget: 'sa-budget', tax_expenditures: 'tax-expenditures', government_finance: 'government-finance', advertising: 'gov-advertising', sa_grants: 'sa-grants', vic_gifts: 'vic-gifts' }
type Dataset = typeof DATASETS[number]
const NOTES: Record<Dataset, string[]> = {
  federal_budget: ['Headline aggregates and cleared document links only. Individual budget measure lines are not in the public export. Keep release vintage, fiscal year, unit and actual/estimate/projection distinct; never sum releases.'],
  sa_budget: ['Historical 2015-16 Budget vintage only, not current SA budget coverage. Held cells with unverified scales are excluded.'],
  tax_expenditures: ['Treasury revenue forgone estimates, not spending or revenue that would necessarily be collected if a concession ended. Markers and nulls are not zero; items and totals overlap and must not be summed.'],
  government_finance: ['ABS published cells. Keep level of government, jurisdiction, sector, consolidation and function hierarchy distinct; overlapping cells must not be summed.'],
  advertising: ['Published advertising categories, totals, media, advertiser and campaign rows can overlap. Keep GST and reporting basis; do not sum these rows into a total.'],
  sa_grants: ['Grants SA 2016-17 and 2017-18 only, not all SA grants or current coverage. Award announcements are not proof of payment. Unavailable and held files are excluded.'],
  vic_gifts: ['Victorian ministerial and parliamentary secretary register periods only. Dates and estimated values are often not published; null is not zero. A gift does not establish a conflict or influence.'],
}
const yearOf = (r: RecordRow) => r.fiscal_year ?? r.measure_year ?? r.reference_year ?? r.financial_year ?? r.year
const fields = ['title', 'metric', 'measure', 'measure_as_published', 'function_as_published', 'division', 'group', 'category', 'item_id', 'campaign', 'entity', 'recipient', 'project_title', 'project_description', 'programme', 'region', 'office_holder', 'portfolio', 'description', 'giver', 'period', 'record_kind', 'level_of_government', 'jurisdiction', 'sector', 'consolidation', 'vintage', 'paper', 'release', 'table_id', 'basis', 'source_value', 'source_marker']

// Use the individual status, not source_basis, which can mention actuals,
// estimates and projections together for a whole table.
function budgetBasis(r: RecordRow) {
  switch (r.status ?? r.estimate_or_actual) {
    case 'actual': return 'actuals'
    case 'estimate': return 'estimates estimated'
    case 'projection': return 'projections projected'
  }
}

// Match codes against whole Treasury identifiers. A1 differs from A10, and
// C2+C3 is its own published row. An "included in B72" reference points to
// another item and must not select B72 itself.
function treasuryFilter(terms: string) {
  const reference = /\bincluded in ([a-h]\d+)\b/.exec(terms)
  const includedIn = reference?.[1].toUpperCase()
  const codes = (reference ? terms.replace(reference[0], '') : terms).match(/\b[a-h]\d+\b/g)
  const itemId = codes && [...new Set(codes)].sort().join('+').toUpperCase()
  const marker = ['*', '..', '-'].includes(terms) ? terms : undefined
  return (r: RecordRow) => (!itemId || r.item_id === itemId) && (!includedIn || r.included_in === includedIn)
    && (!marker || r.source_value === marker)
}

function cleared(dataset: Dataset, raw: unknown): RecordRow[] {
  switch (dataset) {
    case 'federal_budget': return clearedAggregates(raw as Parameters<typeof clearedAggregates>[0]) as unknown as RecordRow[]
    case 'sa_budget': return clearedSABudget(raw as Parameters<typeof clearedSABudget>[0])
    case 'sa_grants': return saGrantsRows(raw as Parameters<typeof saGrantsRows>[0])
    case 'vic_gifts': return clearedGiftRegisters(raw as Parameters<typeof clearedGiftRegisters>[0]).flatMap(register => register.rows as unknown as RecordRow[])
    case 'tax_expenditures': return clearedTaxExpenditures(raw as Parameters<typeof clearedTaxExpenditures>[0])
      .map(r => ({ ...r, title: cleanTitle(r.title) }))
    case 'government_finance': return [...clearedGovernmentFinance(raw as Parameters<typeof clearedGovernmentFinance>[0]), ...clearedGovernmentFunctions(raw as Parameters<typeof clearedGovernmentFunctions>[0])] as unknown as RecordRow[]
    case 'advertising': return clearedAdvertising(raw as Parameters<typeof clearedAdvertising>[0]) as unknown as RecordRow[]
  }
}
function advertisingLabel(r: RecordRow) {
  if (r.record_kind === 'advertiser') return 'Advertiser total across campaigns via MAMS'
  if (r.record_kind === 'published total') return `Published total · ${r.table_heading} · ${r.campaign}`
  if (r.record_kind === 'campaign cost') return `${r.campaign} · ${r.category}`
  return [r.record_kind, r.campaign].filter(Boolean).join(' · ')
}

function summary(r: RecordRow, dataset: Dataset): string {
  const label = dataset === 'advertising' ? advertisingLabel(r) : dataset === 'tax_expenditures' ? `${r.item_id} · ${r.title}`
    : r.title ?? r.project_title ?? r.campaign ?? r.description ?? r.measure ?? r.metric ?? r.category ?? r.record_kind ?? 'Published record'
  const amount = r.value ?? r.amount ?? r.estimated_value
  const money = typeof r.total_cents === 'number' ? `${r.total_cents / 100} AUD` : typeof amount === 'number' ? `${amount} ${r.unit ?? r.units ?? 'AUD'}` : `no numeric value published${r.source_value != null || r.source_marker != null ? ' (' + (r.source_value ?? r.source_marker) + ')' : ''}`
  // ABS rows retain a numeric HTTP status for provenance.
  const basis = typeof r.status === 'string' ? r.status : r.estimate_or_actual ?? r.estimate_status
  const report = dataset === 'advertising' && r.report_year ? `report ${r.report_year}` : null
  const release = dataset === 'government_finance' ? `release ${r.release}` : dataset === 'tax_expenditures' ? `statement ${r.statement}` : r.release
  const stockDate = dataset === 'government_finance' && r.as_of ? `as at ${r.as_of}` : null
  const column = dataset === 'sa_budget' && r.status_as_published && fold(r.status_as_published) !== basis ? `${basis} (${r.status_as_published})` : basis
  const dimensions = [r.office_holder, r.giver, r.recipient, r.entity, r.level_of_government, r.jurisdiction, r.sector, r.function_as_published, yearOf(r), stockDate, r.period, r.vintage, release, report, column, r.basis].filter(v => v != null && v !== '')
  if (dataset === 'advertising' && r.record_kind === 'campaign cost') {
    if (r.campaign_period) dimensions.push(`campaign period ${r.campaign_period}`)
    if (r.period_note) dimensions.push(`report note “${r.period_note}”`)
    if (r.period_warning) dimensions.push(`OPAX date check — ${String(r.period_warning).replace(/\.$/, '')}`)
    if (String(r.source_value).endsWith('(print costs included)')) dimensions.push('print costs included')
  }
  const locator = r.source_locator ?? r.locator ?? (r.sheet && r.cell ? `${r.sheet}!${r.cell}` : r.pdf_page ? `PDF page ${r.pdf_page}, ${r.table_id}` : '')
  return clip(`${String(label).replace(/_/g, ' ')}: ${money}. ${dimensions.join('; ')}${locator ? '. Source: ' + locator : ''}.`, 1200)
}

const PROPS: ToolInputSchema['properties'] = {
  dataset: { type: 'string', enum: [...DATASETS] },
  query: { type: 'string', minLength: 2, maxLength: 200 },
  record_id: { type: 'string', pattern: '^v[0-9]{8,14}-[0-9]{1,6}$', description: 'Copy from a row. Identifies a row in this export snapshot.' },
  financial_year: { type: 'string', pattern: '^\\d{4}-\\d{2}$' },
  release: { type: 'string', minLength: 2, maxLength: 80, description: 'Exact publication vintage/release, separate from the measured financial year.' },
  entity: { type: 'string', minLength: 2, maxLength: 160, description: 'Words in recipient, office holder, giver, advertiser or government jurisdiction.' },
  chamber: { type: 'string', enum: ASK_CHAMBERS },
  since: { type: 'string', format: 'date' },
  until: { type: 'string', format: 'date' },
  view: { type: 'string', enum: ['rows', 'documents'], description: 'Default rows; documents lists cleared federal budget source papers.' },
  limit: { type: 'integer', minimum: 1, maximum: 8 }, offset: { type: 'integer', minimum: 0, maximum: 100000 },
}
const EXAMPLES = [{ dataset: 'sa_grants', query: 'Aboriginal Legal Rights' }, { dataset: 'federal_budget', query: 'net debt', financial_year: '2025-26' }, { dataset: 'vic_gifts', entity: 'Jacinta Allan' }]

export const tool: ToolDefinition = {
  name: 'public_finances',
  description: 'Search and open published federal budget aggregates and papers, historical SA budget cells, Treasury tax expenditures, ABS government finances and spending by function, government advertising (all row kinds), historical SA grants, and Victorian ministerial gifts (chamber and since/until filters apply only to these gifts). Choose dataset, then query words and optional financial_year, release or entity. Returns original units, source cells, dated snapshot and row citations. Follow a row with dataset + record_id for detail; use offset to page. For federal budget papers use view=documents. Nulls and suppression markers are not zero. Use each published non-overlapping measure with its release vintage and hierarchy level.',
  inputSchema: { type: 'object', additionalProperties: false, properties: PROPS, required: ['dataset'], examples: EXAMPLES },
  // Ask can also rank the matched rows by value; the public schema is unchanged.
  askInputSchema: { type: 'object', additionalProperties: false, properties: { ...PROPS,
    rank: { type: 'string', enum: ['largest', 'smallest'], description: 'Order rows by published value within one financial year, e.g. the largest tax expenditures.' },
  }, required: ['dataset'], examples: [EXAMPLES[1], EXAMPLES[2], { dataset: 'tax_expenditures', rank: 'largest', financial_year: '2025-26' }] },
  validate: args => fiscalYearValid(args.financial_year) && (!args.view || args.view === 'rows' || args.dataset === 'federal_budget') &&
    (args.dataset === 'vic_gifts' || !['chamber','since','until'].some(k => args[k] !== undefined)) && (!args.since || !args.until || String(args.since) <= String(args.until)) &&
    (!args.record_id || !['query', 'entity', 'financial_year', 'release'].some(k => args[k] !== undefined)),
  stepLabel: args => ({ label: 'Reading public finances', arg: clip(args.dataset, 40) }),
  async handler(env, args) {
    const dataset = args.dataset as Dataset, raw = await readToolAsset(env, '/' + PATHS[dataset] + '/data.json'), data = object(raw)
    if (!Object.keys(data).length) throw new Error('Register unavailable')
    const documents = args.view === 'documents'
    const all = documents ? records(data.documents).filter(d => d.status === 'cleared' && object(d.licence).status === 'open' && sourceUrl(d.url)) : cleared(dataset, raw)
    const roster = dataset === 'vic_gifts' && args.chamber ? records(object(await readToolAsset(env, '/parliamentarians.json')).people) : []
    if (dataset === 'vic_gifts' && args.chamber && !roster.length) throw new Error('Parliamentary chamber roster unavailable')
    const chamberFor = (r: RecordRow) => {
      const name = fold(object(r.official).name ?? r.office_holder).replace(/^hon(?:ourable)?\.?\s+/, '')
      const chambers = roster.filter(p => fold(p.name) === name).flatMap(p => Array.isArray(p.chambers) ? p.chambers.map(String) : [])
      return chambers.find(c => c === args.chamber || args.chamber === 'legislative_council' && c === 'vic_lc' || args.chamber === 'legislative_assembly' && c === 'vic_la')
    }
    const inPeriod = (r: RecordRow) => {
      if (dataset !== 'vic_gifts' || !(args.since || args.until)) return true
      const date = typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : null
      const period = /vic-gifts-(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})/.exec(String(r.register_id ?? ''))
      const since = date ?? period?.[1], until = date ?? period?.[2]
      return !!since && !!until && (!args.since || since >= String(args.since)) && (!args.until || until <= String(args.until))
    }
    const version = 'v' + String(data.generated_at ?? '').replace(/\D/g, '').slice(0, 14)
    if (!/^v\d{8,14}$/.test(version)) throw new Error('Register snapshot unavailable')
    const budgetRows = !documents && (dataset === 'federal_budget' || dataset === 'sa_budget')
    const taxRows = dataset === 'tax_expenditures'
    // For budgets, Treasury, ABS and advertising, a bare year refers to the measured period. A release identifier
    // such as 2025-26-fbo remains searchable across its entire history.
    const adTitle = dataset === 'advertising' ? advertisingTitle(all, args.query) : null
    const period = !adTitle && (budgetRows || taxRows || dataset === 'government_finance' || dataset === 'advertising') && typeof args.query === 'string' ? /\b(?:FY\s*)?(\d{4})[-–/](\d{2})\b(?!-\w)/i.exec(args.query) : null
    const queryYear = period ? `${period[1]}-${period[2]}` : undefined
    const financialYear = args.financial_year ?? queryYear
    const query = period && financialYear === queryYear ? String(args.query).replace(period[0], '').trim() : args.query
    // One FBO table caption names receipts, payments and the cash balance.
    // A query for one of those measures should only return its own cells.
    const terms = fold(query).replace(/_/g, ' ')
    const namedMetrics = budgetRows && dataset === 'federal_budget' && terms
      ? [...new Set(all.map(r => r.metric))].filter(metric => terms.includes(fold(metric).replace(/_/g, ' '))) : []
    const matchesTreasury = taxRows ? treasuryFilter(terms) : null
    const matchesQuery = (r: RecordRow) => {
      if (adTitle) return r.campaign === adTitle || r.table_heading === adTitle
      if (namedMetrics.length === 1 && r.metric !== namedMetrics[0]) return false
      if (matchesTreasury && !matchesTreasury(r)) return false
      const values = fields.map(k => r[k])
      if (budgetRows) values.push(budgetBasis(r), r.status_as_published)
      if (taxRows) values.push(r.estimate_status, r.estimate_basis, r.tax_expenditure_type)
      return wordsMatch(query, values)
    }
    let matched = all.map((r, index) => ({ r, record_id: `${version}-${index}` })).filter(({ r, record_id }) =>
      (!args.chamber || !!chamberFor(r)) && inPeriod(r) && (!args.record_id || args.record_id === record_id) && (!financialYear || yearOf(r) === financialYear) &&
      (!args.release || [r.release, r.vintage, r.statement].includes(args.release) || dataset === 'advertising' && r.report_year === args.release) &&
      (!args.entity || wordsMatch(args.entity, [r.recipient, r.office_holder, r.giver, r.entity, r.jurisdiction, r.level_of_government])) &&
      (!query || matchesQuery(r)))
    // A ranking compares like with like: one measure, one year, one unit, without the total rows.
    let rankNote: string | undefined
    if (args.rank && !documents && !args.record_id) {
      const unitOf = (r: RecordRow) => String(r.unit ?? r.units ?? 'AUD')
      const money = (r: RecordRow) => typeof r.total_cents === 'number' || /AUD|\$/.test(unitOf(r))
      const scale = (r: RecordRow) => /billion/i.test(unitOf(r)) ? 1e9 : /million/i.test(unitOf(r)) ? 1e6 : /thousand|'000/i.test(unitOf(r)) ? 1e3 : 1
      const amount = (r: RecordRow) => {
        if (typeof r.total_cents === 'number') return r.total_cents / 100
        const v = [r.value, r.amount, r.estimated_value].find((n): n is number => typeof n === 'number')
        if (v === undefined) return null
        if (dataset === 'federal_budget') return budgetDollars(v, unitOf(r))
        return money(r) ? v * scale(r) : v
      }
      // The ABS education series uses its division as the overall total.
      // In the all-function series a division is comparable to other divisions.
      const total = (r: RecordRow) => /total/i.test(String(r.record_kind ?? ''))
        || dataset === 'tax_expenditures' && r.record_kind !== 'item'
        || dataset === 'government_finance' && (r.function_level === 'total'
          || r.measure === 'education_operating_expenses' && r.function_level === 'division')
      const measure = (r: RecordRow) => {
        let name = r.metric ?? r.measure ?? dataset
        if (dataset === 'advertising') name = r.record_kind === 'campaign cost' ? `${r.record_kind}: ${r.category}` : `advertising by ${r.record_kind}`
        if (dataset === 'government_finance' && r.function_level) name = `${name} (${r.function_level})`
        return [name, money(r) ? 'AUD' : unitOf(r)].join(' in ')
      }
      let pool = matched.filter(m => amount(m.r) !== null && !total(m.r))
      if (!pool.length) rankNote = matched.length ? 'None of the matching rows publishes a number to rank by (or only total rows do), so they are listed in published order.' : undefined
      else {
        let year = typeof financialYear === 'string' ? financialYear : undefined
        if (!year) {
          const years = (rows: typeof pool) => [...new Set(rows.map(m => yearOf(m.r)).filter((y): y is string => typeof y === 'string'))].sort()
          const actual = years(pool.filter(m => [m.r.status, m.r.estimate_or_actual].includes('actual')))
          year = actual.at(-1) ?? (typeof data.statement === 'string' && years(pool).includes(data.statement) ? data.statement : years(pool).at(-1))
          if (year) pool = pool.filter(m => yearOf(m.r) === year)
        }
        const groups = new Map<string, typeof pool>()
        for (const m of pool) groups.set(measure(m.r), [...groups.get(measure(m.r)) ?? [], m])
        // The measure the query names, else the one with the most rows.
        const named = (key: string) => query && wordsMatch(query, [key]) ? 1 : 0
        const [chosen, rows] = [...groups.entries()].sort((x, y) => named(y[0]) - named(x[0]) || y[1].length - x[1].length)[0]
        matched = rows.sort((x, y) => (args.rank === 'smallest' ? 1 : -1) * (amount(x.r)! - amount(y.r)!))
        const actualYear = !financialYear && year && rows.some(m => [m.r.status, m.r.estimate_or_actual].includes('actual'))
        const bases = budgetRows ? [...new Set(rows.map(m => m.r.status ?? m.r.estimate_or_actual))].sort() : []
        const yearNote = financialYear ? '' : actualYear ? ' (the latest year with actual figures)'
          : taxRows && year === data.statement ? ' (the statement year)' : ' (the latest year held)'
        rankNote = `Ranked ${args.rank} first by published value, in one unit, for ${String(chosen).replace(/_/g, ' ')}${year ? ` in ${year}${yearNote}` : ''}: ${rows.length} ${rows.length === 1 ? 'row' : 'rows'}. Total rows and rows without a number are left out.`
          + (bases.length > 1 ? ` The ranking includes multiple types of figures (${bases.join(', ')}). Check the status and release before comparing them.` : '')
          + (groups.size > 1 ? ` ${groups.size - 1} other ${groups.size === 2 ? 'measure' : 'measures'} matched (${[...groups.keys()].filter(k => k !== chosen).slice(0, 4).map(k => k.replace(/_/g, ' ')).join('; ')}): pass query words to rank one of those.` : '')
      }
    }
    const offset = Number(args.offset) || 0, limit = Number(args.limit) || 5
    const rows = matched.slice(offset, offset + limit).map(({ r, record_id }) => {
      const url = sourceUrl(r.source_url ?? r.url)!
      const safe = Object.fromEntries(Object.entries(r).filter(([key, v]) => v == null || typeof v !== 'object' || ['official', 'last_action'].includes(key)))
      return { ...boundedValue(safe, args.record_id ? 1400 : 350) as RecordRow, ...(args.chamber ? { chamber: chamberFor(r) } : {}), record_id, dataset, view: args.view ?? 'rows',
        summary: documents ? clip(r.title, 300) : summary(r, dataset), source_url: url,
        full_record_url: url, follow_up: { dataset, record_id, ...(documents ? { view: 'documents' } : {}) } }
    })
    const citations = rows.map(row => ({ kind: 'record' as const, url: row.source_url, text: String(row.summary) }))
    if (!rows.length && args.chamber) citations.push({ kind: 'record', url: siteUrl(env, '/' + PATHS[dataset] + '/data.json'), text: `The published Victorian ministerial gifts preview has no matching rows for ${args.chamber}${args.since || args.until ? ` from ${args.since ?? 'the start of the record'} to ${args.until ?? 'the present'}` : ''}. These register previews do not establish that no gifts were declared.` })
    return publishedResult(rows, citations, {
      notes: [...NOTES[dataset], ...(matched.length ? [] : ['No published row matches these filters. This does not establish a zero amount.']),
        ...(rankNote ? [rankNote] : []),
        'Record identifiers are scoped to this export snapshot; repeat the search after a refresh.'],
      total: matched.length, offset, next_offset: offset + rows.length < matched.length ? offset + rows.length : null,
      truncated: offset + rows.length < matched.length, snapshot: data.generated_at,
      ...(dataset === 'vic_gifts' && (args.since || args.until) ? { coverage: { since: args.since ?? null, until: args.until ?? null, as_of: null, note: 'Gift dates where recorded, otherwise the explicitly declared register period; register periods crossing a requested boundary are excluded.' } } : {}),
    })
  },
}
