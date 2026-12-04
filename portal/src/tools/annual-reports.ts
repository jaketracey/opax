/** Commonwealth annual report disclosures from the Transparency Portal (public/annual-reports). */
import { clip, fold, siteUrl } from './record-common'
import { fiscalYearValid, object, publishedResult, records, sourceUrl, wordsMatch, type RecordRow } from './published-records'
import { readToolAsset, type ToolCitation, type ToolDefinition, type ToolEnv, type ToolInputSchema } from './types'
import { isAgencyHead, remunerationName } from '../ask-remuneration'
import { tool as agencyReports } from './agency-reports'

const VIEWS = ['remuneration', 'agency_heads', 'bands', 'profile', 'compare', 'suppliers', 'kmp_counts', 'top_by_year'] as const
/** Ask's count of people paid at or above a threshold (min_total) in one year. */
const PAID_OVER = 'paid_over'
const METRICS = ['total_expenses', 'employee_benefits', 'suppliers_expense', 'consultancy_spend', 'non_consultancy_spend', 'consultancy_contracts', 'ongoing_staff', 'non_ongoing_staff'] as const
type Metric = typeof METRICS[number]
const METRIC: Record<Metric, { label: string; unit: string; get: (h: RecordRow) => unknown }> = {
  total_expenses: { label: 'departmental total expenses', unit: "$'000", get: h => object(h.income_statement).total_expenses },
  employee_benefits: { label: 'departmental employee benefits expense', unit: "$'000", get: h => object(h.income_statement).employee_benefits },
  suppliers_expense: { label: 'departmental suppliers expense', unit: "$'000", get: h => object(h.income_statement).suppliers },
  consultancy_spend: { label: 'reportable consultancy contract expenditure', unit: "$'000 GST inclusive", get: h => object(h.consultancy).expenditure_thousands },
  non_consultancy_spend: { label: 'reportable non-consultancy contract expenditure', unit: "$'000 GST inclusive", get: h => object(h.non_consultancy).expenditure_thousands },
  consultancy_contracts: { label: 'number of reportable consultancy contracts', unit: 'contracts', get: h => object(h.consultancy).contracts },
  ongoing_staff: { label: 'ongoing employees (headcount)', unit: 'people', get: h => object(h.ongoing_staff).headcount },
  non_ongoing_staff: { label: 'non-ongoing employees (headcount)', unit: 'people', get: h => object(h.non_ongoing_staff).headcount },
}
const COMPONENTS = ['base_salary', 'bonuses', 'other_benefits', 'superannuation', 'long_service_leave', 'other_long_term', 'termination', 'total'] as const
const ROW_ID = /^tp-(\d{4}-\d{2})-[0-9a-f]{32}$/
const HEADLINE_ID = /^tp-([a-z0-9_]{2,160})-(\d{4}-\d{2})$/
const API = 'https://previewapi.transparency.gov.au/delivery/items'
const NOTE = 'As published by each entity on the Transparency Portal (Department of Finance) under the PGPA Rule; OPAX does not audit or adjust them. Never add totals across tables, bands, bodies or years, and never multiply band averages by counts.'

const norm = (v: unknown) => fold(v).replace(/&/g, ' and ').replace(/^the\s+/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const num = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) ? v : null
const money = (v: unknown) => num(v) == null ? 'not published as a number' : '$' + Math.round(Number(v)).toLocaleString('en-AU')
const fromTo = (ys: string[]) => ys.length > 1 ? `${ys[0]} to ${ys[ys.length - 1]}` : ys[0] ?? 'no years'
const plural = (n: unknown, one: string, many: string) => `${n} ${Number(n) === 1 ? one : many}`
const list = (items: string[]) => items.length > 1 ? items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1] : items.join('')
const apiUrl = (codename: unknown) => typeof codename === 'string' && /^[a-z0-9_]+$/.test(codename) ? `${API}?system.codename=${codename}&depth=1` : null

async function index(env: ToolEnv) {
  const data = object(await readToolAsset(env, '/annual-reports/index.json')), meta = object(data.meta)
  const bodies = records(data.bodies), headline = records(data.headline), years = Array.isArray(object(meta.counts).years) ? (object(meta.counts).years as unknown[]).filter((y): y is string => typeof y === 'string') : []
  if (!bodies.length || !years.length || typeof meta.snapshot_at !== 'string') throw new Error('Annual report projection unavailable')
  const cov = object(object(meta.counts).coverage)
  const span = (k: string) => { const v = Array.isArray(cov[k]) ? (cov[k] as unknown[]).filter((y): y is string => typeof y === 'string') : []; return v.length ? v : years }
  const coverage = { remuneration: span('remuneration'), bands: span('bands'), suppliers: span('suppliers'), headline: span('headline') }
  return { meta, bodies, headline, years, coverage, byId: new Map(bodies.map(b => [String(b.id), b])) }
}
type Index = Awaited<ReturnType<typeof index>>

/** Bodies matching the words: an exact name or acronym wins over a words match. */
function matchBodies(ix: Index, query: unknown): RecordRow[] {
  if (!query) return ix.bodies
  const q = norm(query)
  const exact = ix.bodies.filter(b => norm(b.name) === q || String(b.acronyms ?? '').split(/[,;/]/).some(a => norm(a) === q) || b.id === query)
  return exact.length ? exact : ix.bodies.filter(b => wordsMatch(query, [b.name, b.acronyms]))
}

function reportUrl(body: RecordRow, year: unknown): string | null {
  return sourceUrl(object(object(body.reports)[String(year)]).url)
}

function rowOut(env: ToolEnv, ix: Index, file: RecordRow, r: RecordRow, detail: boolean): RecordRow {
  const t = object(object(file.tables)[String(r.table_id)]), body = ix.byId.get(String(t.body_id)) ?? {}
  const source = sourceUrl(t.source_url) ?? apiUrl(t.codename)
  const base: RecordRow = { record_id: r.record_id, kind: r.kind, body: t.body ?? body.name, body_type: t.body_type ?? body.type, year: file.year, table: t.title,
    report_url: reportUrl(body, file.year), source_url: source, licence: t.licence, follow_up: { view: r.kind === 'kmp' ? 'remuneration' : r.kind === 'consultancy' || r.kind === 'non_consultancy' ? 'suppliers' : 'bands', record_id: r.record_id } }
  if (r.kind === 'kmp') Object.assign(base, { name: remunerationName(r.name), ...(r.name_as_published != null || remunerationName(r.name) !== r.name ? { name_as_published: r.name_as_published ?? r.name } : {}), position: r.position, ...Object.fromEntries(COMPONENTS.map(c => [c, r[c] ?? null])), unit: 'dollars' })
  else if (r.kind === 'consultancy' || r.kind === 'non_consultancy') Object.assign(base, { organisation: r.organisation, abn: r.abn ?? null,
    ...('expenditure_dollars' in r ? { expenditure_dollars: r.expenditure_dollars ?? null, unit: 'dollars GST inclusive' } : { expenditure_thousands: r.expenditure_thousands ?? null, unit: "$'000 GST inclusive" }) })
  else Object.assign(base, { band: r.band, count: r.count ?? null, averages: detail ? r.averages : { total: object(r.averages).total ?? null, base_salary: object(r.averages).base_salary ?? null }, unit: 'dollars (averages per person in the band)' })
  if (Array.isArray(r.checks) && r.checks.length) base.checks = r.checks.map(c => c === 'components_do_not_sum_to_total' ? 'The published components do not add up to the published total; both are shown as published.' : String(c))
  if (r.as_published || r.count_as_published || r.expenditure_as_published) base.as_published = r.as_published ?? r.count_as_published ?? r.expenditure_as_published
  if (t.source_file) Object.assign(base, { source_file: t.source_file, source_row: r.source_row ?? null, ...(r.source_column ? { source_column: r.source_column } : {}), ...(t.entity_as_published !== base.body ? { entity_as_published: t.entity_as_published } : {}) })
  if (detail) Object.assign(base, { ...(t.source_file ? { source_page: t.source_page } : { source_table_last_modified: t.last_modified }), row_order: r.order, caveats: Array.isArray(ix.meta.caveats) ? ix.meta.caveats : [] })
  if (r.organisation_as_published) base.organisation_as_published = r.organisation_as_published
  base.full_record_url = base.report_url ?? source ?? siteUrl(env, `/annual-reports/remuneration-${file.year}.json`)
  return base
}

function citeRow(r: RecordRow): ToolCitation {
  const url = String(r.report_url ?? r.source_url ?? r.full_record_url)
  const where = r.source_file ? `${r.body}, ${r.year} annual report data (Transparency Portal data file "${r.source_file}", row ${r.source_row})` : `${r.body}, ${r.year} annual report on the Transparency Portal`
  if (r.kind === 'kmp') {
    const components = Object.fromEntries(COMPONENTS.filter(c => c !== 'total').map(c => [c, num(r[c])]))
    const checks = Array.isArray(r.checks) ? r.checks.map(String) : []
    const ranking = r.rank ? ` Ranked ${r.rank} among the published agency-head rows for ${r.year}.${r.latest_complete ? ' This is the latest largely tabled reporting year in this snapshot.' : ''}` : ''
    return { kind: 'record', url, remuneration: {record_id:String(r.record_id),name:String(r.name ?? 'Unnamed'),body:String(r.body),position:String(r.position ?? 'position not published'),year:String(r.year),total:num(r.total),components,checks,...(r.ranking_year ? {ranking_year:String(r.ranking_year),historical:r.historical===true,latest_complete:r.latest_complete===true,...(r.rank ? {rank:Number(r.rank)} : {})} : {})}, value: num(r.total) ?? undefined,
      text: `${r.name ?? 'Unnamed'} (${r.position ?? 'position not published'}), ${where}: total remuneration ${money(r.total)} (base salary ${money(r.base_salary)}, bonuses ${money(r.bonuses)}, other benefits ${money(r.other_benefits)}, superannuation ${money(r.superannuation)}, long service leave ${money(r.long_service_leave)}, other long-term benefits ${money(r.other_long_term)}, termination ${money(r.termination)}). Reported for the period the person held the role.${ranking}${checks.length ? ' ' + checks.join(' ') : ''}` }
  }
  if (r.kind === 'consultancy' || r.kind === 'non_consultancy') return { kind: 'record', url, text: clip(`${r.organisation}${r.abn ? ' (ABN ' + r.abn + ')' : ''} received ${'expenditure_dollars' in r ? (num(r.expenditure_dollars) == null ? 'an amount not published as a number' : '$' + Number(r.expenditure_dollars).toLocaleString('en-AU')) : num(r.expenditure_thousands) == null ? 'an amount not published as a number' : '$' + Number(r.expenditure_thousands).toLocaleString('en-AU') + ",000"} (GST inclusive) of ${r.kind === 'consultancy' ? 'reportable consultancy' : 'reportable non-consultancy'} contract expenditure, ${where}.`, 600) }
  return { kind: 'record', url, text: clip(`${r.kind === 'senior_executive_band' ? 'Senior executives' : 'Other highly paid staff'} in the ${r.band} band, ${where}: ${r.count == null ? 'count not published' : plural(r.count, 'person', 'people')}, average total remuneration ${money(object(r.averages).total)}.`, 600) }
}

async function yearFile(env: ToolEnv, kind: 'remuneration' | 'suppliers', year: string): Promise<RecordRow> {
  const data = object(await readToolAsset(env, `/annual-reports/${kind}-${year}.json`))
  if (data.year !== year || !Array.isArray(data.rows)) throw new Error('Annual report year file unavailable')
  return data
}

const PARTS = ['base_salary', 'bonuses', 'other_benefits', 'superannuation', 'long_service_leave', 'other_long_term', 'termination'] as const
/** A component as a number: the parsed cell, or the published text where it is a number with a stray mark ("772059&nbsp;", "244217-", "$420040", "-" for nil). */
function part(r: RecordRow, key: string): number | null {
  const parsed = num(r[key])
  if (parsed != null) return parsed
  const text = object(r.as_published)[key]
  if (text == null) return r[key] === null && !(key in object(r.as_published)) ? 0 : null
  const cell = String(text).replace(/&nbsp;| /g, ' ').replace(/[$,\s]/g, '').replace(/(?:[*^†‡]+|\(\w\)|\[\d+\])$/, '').replace(/[-–—]$/, '')
  return cell === '' ? 0 : /^-?\d+(?:\.\d+)?$/.test(cell) ? Number(cell) : null
}
/** A misprinted total: $1 million or more, with every component a number, and more than five times what the components add to
 *  ($68,310,806 against $284,528). A smaller gap, or a component that cannot be read, leaves the row as published. */
function misprintedTotal(r: RecordRow): number | null {
  const total = num(r.total), parts = PARTS.map(k => part(r, k))
  if (total == null || total < 1_000_000 || parts.some(v => v == null)) return null
  const sum = parts.reduce<number>((n, v) => n + v!, 0)
  return sum > 0 && total > 5 * sum ? sum : null
}
/** A table's total line published as if it were a person ("Toal", position "-"): its total is the sum of the other rows' totals. */
function totalLines(rows: RecordRow[]): Set<unknown> {
  const byTable = new Map<string, RecordRow[]>(), found = new Set<unknown>()
  for (const r of rows) if (r.kind === 'kmp' && num(r.total) != null) byTable.set(String(r.table_id), [...byTable.get(String(r.table_id)) ?? [], r])
  for (const table of byTable.values()) {
    if (table.length < 3) continue
    const all = table.reduce((n, r) => n + Number(r.total), 0)
    for (const r of table) if (Math.abs(all - 2 * Number(r.total)) <= 2 && Number(r.total) > 0) found.add(r.record_id)
  }
  return found
}
/** A published band: both ends ("$1,020,001 - $1,045,000"), a floor only ("520,001 and over", "$495,001- …"), or ends printed the wrong way round. */
function bandEnds(band: unknown): { low: number; high: number } | 'reversed' | null {
  const text = String(band ?? ''), m = text.match(/\d[\d,]*/g)?.map(n => Number(n.replace(/,/g, ''))) ?? []
  if (m.length >= 2 && m[1] >= 10_000) return m[1] > m[0] ? { low: m[0], high: m[1] } : 'reversed'
  if (m.length === 1 && m[0] >= 10_000 && (/\b(?:and|or)\s+(?:over|above|more)\b|\+\s*$/i.test(text) || /[-–—]\s*[.…]*\s*$/.test(text))) return { low: m[0], high: Infinity }
  return null
}
interface PaidOver { named: { file: RecordRow; row: RecordRow; body: string }[]; senior: number; other: number; byBody: Map<string, { named: number; staff: number }>
  /** Left out, and why: misprinted named totals, total lines, and bands whose label and average disagree (rows and people, by body). */
  misprints: string[]; totals: string[]; bands: { rows: number; people: number; byBody: Map<string, number> }; unreadable: number }
/** Everyone one year's reports disclose at or above the threshold: named key management personnel, and the head counts of the pay bands. */
async function paidOver(env: ToolEnv, ix: Index, year: string, min: number, bodyIds: Set<string> | null, max = Infinity): Promise<PaidOver> {
  const file = await yearFile(env, 'remuneration', year), tables = object(file.tables), rows = records(file.rows)
  const out: PaidOver = { named: [], senior: 0, other: 0, byBody: new Map(), misprints: [], totals: [], bands: { rows: 0, people: 0, byBody: new Map() }, unreadable: 0 }
  const tally = (id: string, key: 'named' | 'staff', n: number) => { const b = out.byBody.get(id) ?? { named: 0, staff: 0 }; b[key] += n; out.byBody.set(id, b) }
  const lines = totalLines(rows)
  // Each body's named totals: a band of one whose average is exactly a named person's total is that person again, not someone else.
  const namedTotals = new Map<string, Set<number>>()
  for (const r of rows) if (r.kind === 'kmp' && num(r.total) != null) { const id = String(object(tables[String(r.table_id)]).body_id); namedTotals.set(id, (namedTotals.get(id) ?? new Set()).add(Math.round(Number(r.total)))) }
  for (const r of rows) {
    const t = object(tables[String(r.table_id)]), id = String(t.body_id), body = String(t.body ?? ix.byId.get(id)?.name ?? id)
    if (bodyIds && !bodyIds.has(id)) continue
    if (r.kind === 'kmp') {
      const total = num(r.total)
      if (total == null || total < min || total > max) continue
      if (lines.has(r.record_id)) { out.totals.push(`"${r.name}", ${body} (${money(total)})`); continue }
      const sum = misprintedTotal(r)
      if (sum != null) { out.misprints.push(`${remunerationName(r.name) ?? 'an unnamed row'}, ${body}: ${money(total)} against components that add to ${money(sum)}`); continue }
      out.named.push({ file, row: r, body }); tally(id, 'named', 1)
    } else if (r.kind === 'senior_executive_band' || r.kind === 'highly_paid_band') {
      const count = num(r.count), ends = bandEnds(r.band), average = num(object(r.averages).total)
      if (!count) continue
      if (count === 1 && average != null && namedTotals.get(id)?.has(Math.round(average))) continue
      let over: boolean
      if (ends === 'reversed') over = average != null && average >= min
      else if (!ends) { if (average != null && average >= min) out.unreadable += count; continue }
      else {
        // The band says what each person was paid and the average confirms it. A band that straddles the threshold is counted
        // on its average. Where the average is outside the band, both must clear the threshold, or the row is left out.
        const agree = average == null || average >= ends.low - 1 && average <= ends.high + 1
        over = agree ? (average ?? ends.low) >= min : ends.low >= min && average! >= min
        if (!over && !agree && (ends.low >= min || average! >= min)) { out.bands.rows++; out.bands.people += count; out.bands.byBody.set(body, (out.bands.byBody.get(body) ?? 0) + count) }
      }
      // With a ceiling, a band is inside the range on its average, or on its floor where no average is published.
      if (!over || (average ?? (ends === 'reversed' || !ends ? 0 : ends.low)) > max) continue
      if (r.kind === 'senior_executive_band') out.senior += count; else out.other += count
      tally(id, 'staff', count)
    }
  }
  out.named.sort((a, b) => Number(b.row.total) - Number(a.row.total))
  return out
}

const STATES = ['nsw', 'vic', 'qld', 'wa', 'sa', 'tas', 'act', 'nt']
const STATE_METRIC: Record<string, string> = { total_expenses: 'total_expenses', employee_benefits: 'employee_expenses', consultancy_spend: 'consultancy_total', ongoing_staff: 'staff_headcount', non_ongoing_staff: 'staff_headcount' }
/** State and territory bodies: figures read from each agency's own annual report (the agency_reports data), by body name or jurisdiction. */
async function stateReports(env: ToolEnv, args: Record<string, unknown>) {
  const ranked = args.view === 'agency_heads' || args.view === 'compare'
  const counting = args.view === PAID_OVER
  const metric = args.view === 'agency_heads' || counting ? 'head_remuneration' : STATE_METRIC[String(args.metric)]
  const group = metric ? undefined : ['remuneration', 'bands', 'kmp_counts', 'top_by_year'].includes(String(args.view)) ? 'pay' : args.view === 'suppliers' ? 'finance' : undefined
  const query = { view: 'facts', ...(args.body ? { agency: args.body } : {}), ...(args.jurisdiction ? { jurisdiction: args.jurisdiction } : {}), ...(metric ? { metric } : group ? { group } : {}),
    ...(ranked && !args.body ? { rank: 'highest' } : {}), ...(counting ? { min_value: Number(args.min_total ?? 1_000_000) } : {}), ...(args.person ?? args.position ? { query: args.person ?? args.position } : {}), limit: Math.min(Number(args.limit) || 6, 10), ...(args.offset ? { offset: args.offset } : {}) }
  let out = await agencyReports.handler(env, { ...query, ...(args.year ? { year: args.year } : {}) })
  const notes: string[] = ['State and territory figures are read from each agency\'s own annual report, each with its page and quote; OPAX holds a growing set of these reports, not every agency.']
  if (counting && !args.year) notes.push('Each agency is counted once, on the highest figure in the reports held for it; most are 2025-26 reports, and a few agencies are held for another year. Pass year to count one year only.')
  // The reports held are mostly the latest year: a year with none falls back to the years held, and says so.
  if (!out.rows.length && args.year) {
    const any = await agencyReports.handler(env, query)
    if (any.rows.length) { out = any; notes.push(`No ${args.year} report is held for this selection; these figures are from the reporting years shown on each row.`) }
  }
  // A name or position that matches no figure still gets the body's figures.
  if (!out.rows.length && query.query) { const { query: _words, ...rest } = query; const any = await agencyReports.handler(env, rest); if (any.rows.length) out = any }
  const asked = norm(args.body ?? ''), got = [...new Set(out.rows.map(r => String(object(r).agency)))]
  if (asked && got.length && !got.some(name => norm(name) === asked)) notes.unshift(`"${clip(args.body, 60)}" matched ${got.slice(0, 3).join('; ')} by its words: name the body as the row does, and say so if it is not the body asked about.`)
  if (!out.rows.length && !args.jurisdiction) notes.unshift('No Commonwealth entity or company on the Transparency Portal matches that name either.')
  return { ...out, notes: [...notes, ...out.notes], source: 'agency_reports' }
}

const PROPS: ToolInputSchema['properties'] = {
  view: { type: 'string', enum: [...VIEWS] },
  body: { type: 'string', minLength: 2, maxLength: 160, description: 'Entity or company name or acronym, e.g. "Department of Finance", "CSIRO", "NBN Co".' },
  person: { type: 'string', minLength: 2, maxLength: 120, description: 'Words in a key management person\'s published name.' },
  position: { type: 'string', minLength: 2, maxLength: 120, description: 'Words in the published position title, e.g. "Secretary", "Chief Executive".' },
  year: { type: 'string', pattern: '^\\d{4}-\\d{2}$', description: 'Reporting year. agency_heads ranks heads in the latest settled year by default, compare and kmp_counts likewise; remuneration searches all years.' },
  first_year: { type: 'string', pattern: '^\\d{4}-\\d{2}$', description: 'top_by_year only: first reporting year to include.' },
  last_year: { type: 'string', pattern: '^\\d{4}-\\d{2}$', description: 'top_by_year only: last reporting year to include.' },
  metric: { type: 'string', enum: [...METRICS] },
  organisation: { type: 'string', minLength: 2, maxLength: 200 },
  abn: { type: 'string', pattern: '^\\d{11}$' },
  min_total: { type: 'integer', minimum: 0, maximum: 100000000 },
  band_kind: { type: 'string', enum: ['senior_executives', 'highly_paid', 'all'] },
  record_id: { type: 'string', pattern: '^tp-(?:\\d{4}-\\d{2}-[0-9a-f]{32}|[a-z0-9_]{2,160}-\\d{4}-\\d{2})$', description: 'Copy from a row.' },
  limit: { type: 'integer', minimum: 1, maximum: 8 }, offset: { type: 'integer', minimum: 0, maximum: 100000 },
}
const EXAMPLES = [{ view: 'remuneration', body: 'Department of Finance', year: '2024-25' }, { view: 'compare', metric: 'consultancy_spend', year: '2024-25' }, { view: 'profile', body: 'CSIRO' }, { view: 'top_by_year', body: 'Department of Health', first_year: '2018-19', last_year: '2024-25' }]

export const tool: ToolDefinition = {
  name: 'annual_reports',
  description: 'Annual reports of Commonwealth, state and territory bodies: executive pay, staffing and spending as each body reported it. A state or territory body (pass its name in body, or jurisdiction nsw, vic, qld, wa, sa, tas, act or nt) returns page-cited figures from the agency\'s own report: head and executive pay, staff, expenses, consultancies. view=paid_over counts the people paid min_total or more in a year (how many earn over $1 million), with the top names and bodies. Commonwealth entities and companies come from the Transparency Portal, from 2018-19, with these views: view=remuneration finds named key management personnel with salary, bonuses, super and total (filter body, person, position, year, min_total); view=agency_heads ranks agency heads by reported total in a year; view=bands lists senior executive and other highly paid staff bands for a body; view=profile gives one body\'s expenses, staff headcounts and consultancy spend by year; view=compare ranks bodies by a metric in one year; view=suppliers lists organisations paid under reportable consultancy and non-consultancy contracts (filter organisation, abn, body); view=kmp_counts counts key management personnel rows by body (rows, not distinct people); view=top_by_year gives one body\'s largest key management personnel total in each year (optional position, first_year, last_year). Follow a row\'s record_id for detail. Amounts are as published: remuneration in dollars for the period each person held the role (part-year amounts are not annual salaries); spend in each row\'s stated unit. Keep each body, table, band and year’s published measure separate. agency_reports has more on state and territory reports (operational counts, audits).',
  inputSchema: { type: 'object', additionalProperties: false, properties: PROPS, required: ['view'], examples: EXAMPLES },
  // Ask can name a state or territory; the public schema is unchanged (a state body is still found by its name).
  askInputSchema: { type: 'object', additionalProperties: false, properties: { ...PROPS,
    view: { type: 'string', enum: [...VIEWS, PAID_OVER] },
    max_total: { type: 'integer', minimum: 0, maximum: 100000000, description: 'remuneration, paid_over: a ceiling, for a range with min_total.' },
    jurisdiction: { type: 'string', enum: ['federal', ...STATES], description: 'Default federal.' },
  }, required: ['view'], examples: [EXAMPLES[0], EXAMPLES[1], { view: 'profile', body: 'Bendigo Health' }] },
  identifierFields: ['body'],
  validate: args => STATES.includes(String(args.jurisdiction)) ? fiscalYearValid(args.year) && !args.record_id : fiscalYearValid(args.year) && fiscalYearValid(args.first_year) && fiscalYearValid(args.last_year) &&
    (args.view === 'top_by_year' ? !!args.body && !args.year && !args.record_id && (!args.first_year || !args.last_year || String(args.first_year) <= String(args.last_year)) : !args.first_year && !args.last_year) &&
    (args.view !== 'kmp_counts' || !args.record_id && !args.person && !args.position) &&
    (args.view === 'compare' ? !!args.metric && !args.person && !args.position && !args.organisation && !args.abn : !args.metric) &&
    (args.view === 'profile' ? !!args.body || !!args.record_id : true) &&
    (['remuneration', 'bands'].includes(String(args.view)) || !args.person && (!args.position || args.view === 'top_by_year') && (args.min_total === undefined || args.view === PAID_OVER)) &&
    (args.max_total === undefined || ['remuneration', PAID_OVER].includes(String(args.view)) && (args.min_total === undefined || Number(args.min_total) <= Number(args.max_total))) &&
    (args.view !== 'agency_heads' || !args.record_id) &&
    (args.view === 'bands' || !args.band_kind) && (args.view === 'suppliers' || !args.organisation && !args.abn) &&
    (!args.record_id || args.view !== PAID_OVER && ['body', 'person', 'position', 'metric', 'organisation', 'abn', 'min_total', 'offset', 'band_kind'].every(k => args[k] === undefined)),
  stepLabel: args => ({ label: 'Checking annual reports', arg: clip(args.person ?? args.body ?? args.organisation ?? args.metric ?? args.view, 40) }),
  async handler(env, args) {
    const ix = await index(env)
    if (STATES.includes(String(args.jurisdiction))) {
      const state = await stateReports(env, args)
      // A state is never answered with a Commonwealth body of the same name; the result says that one exists.
      const federal = !state.rows.length && args.body ? matchBodies(ix, args.body) : []
      return federal.length ? { ...state, notes: [`A Commonwealth body named ${federal[0].name} reports on the Transparency Portal; it is not the ${String(args.jurisdiction).toUpperCase()} body.`, ...state.notes] } : state
    }
    const offset = Number(args.offset) || 0, limit = args.record_id ? 1 : Number(args.limit) || 5
    const notes = [NOTE]
    const snapshot = ix.meta.snapshot_at, indexUrl = siteUrl(env, '/annual-reports/index.json')
    const latest = ix.years[ix.years.length - 1]
    if (args.year && !ix.years.includes(String(args.year))) {
      return { rows: [], citations: [{ kind: 'export', url: indexUrl, text: `The published annual report projection covers reporting years ${ix.years.join(', ')}.` }], notes: [`No ${args.year} reports are in this projection. Coverage is ${fromTo(ix.years)}; the Portal holds no annual report data before 2018-19.`], total: 0, snapshot }
    }
    const bodies = matchBodies(ix, args.body), bodyIds = new Set(bodies.map(b => String(b.id)))
    // In Ask, a body that is not on the Commonwealth Portal is looked for among the state and territory reports. Other callers keep the Commonwealth answer.
    if (args.body && !bodies.length && env.ask && !args.record_id) return stateReports(env, args)
    if (args.body && !bodies.length) return { rows: [], citations: [{ kind: 'export', url: indexUrl, text: `${ix.bodies.length} Commonwealth entities and companies are in the published Transparency Portal projection; none matches "${clip(args.body, 80)}".` }], notes: ['No Commonwealth entity or company on the Transparency Portal matches that name. State and territory agencies are not covered by this tool; some of their annual report figures are in the agency_reports dataset.'], total: 0, snapshot }
    const bodyNote = args.body && bodies.length > 1 ? [`"${clip(args.body, 60)}" matches ${bodies.length} bodies: ${bodies.slice(0, 6).map(b => b.name).join('; ')}${bodies.length > 6 ? '…' : ''}. Use the exact name to narrow.`] : []
    const settled = ix.years.length > 1 ? ix.years[ix.years.length - 2] : latest

    // How many people were paid at or above a threshold in one year, who leads, and where they work.
    if (args.view === PAID_OVER) {
      const max = typeof args.max_total === 'number' ? args.max_total : Infinity, min = Number(args.min_total ?? (max === Infinity ? 1_000_000 : 0)), year = String(args.year ?? settled), scoped = args.body ? bodyIds : null
      // "$500,000 or more", or "between $500,000 and $1,000,000" where the question gives a ceiling.
      const atLeast = (amount: number) => max === Infinity ? `of ${money(amount)} or more` : `between ${money(amount)} and ${money(max)}`
      const range = max === Infinity ? `at ${money(min)} or more` : `between ${money(min)} and ${money(max)}`
      const main = await paidOver(env, ix, year, min, scoped, max), people = main.named.length + main.senior + main.other
      const reported = (y: string) => Number(object(object(object(ix.meta.counts).by_year)[y]).kmp_bodies) || 0
      const where = args.body ? (bodies.length === 1 ? String(bodies[0].name) : `${bodies.length} bodies matching "${clip(args.body, 40)}"`) : `${main.byBody.size} of the ${reported(year)} Commonwealth entities and companies that reported`
      const split = `${plural(main.named.length, 'named key management person', 'named key management personnel')}, ${plural(main.senior, 'senior executive', 'senior executives')} and ${plural(main.other, 'other highly paid staff member', 'other highly paid staff')}`
      const listUrl = siteUrl(env, '/official-reports/annual-reports')
      const citations: ToolCitation[] = [{ kind: 'count', url: listUrl, value: people,
        text: `In ${year} annual reports, ${plural(people, 'person was', 'people were')} disclosed with total remuneration ${atLeast(min)}, at ${where}. They are ${split}; executives and staff other than key management personnel are published as head counts in pay bands, without names.` }]
      // A year whose reports are still arriving is not the headline: the latest full year leads, and the part-year says how far it has got.
      if (year === latest && latest !== settled) {
        const full = await paidOver(env, ix, settled, min, scoped, max), fullPeople = full.named.length + full.senior + full.other
        citations[0].text = citations[0].text.replace(`In ${year} annual reports, `, `In the ${year} annual reports loaded so far, `)
        citations.unshift({ kind: 'count', url: listUrl, value: fullPeople, text: `${settled} is the latest full year of annual reports, and ${plural(fullPeople, 'person was', 'people were')} disclosed in it with total remuneration ${atLeast(min)} (${full.named.length} of them named). The ${year} count is incomplete, because only ${reported(year)} of about ${reported(settled)} bodies' ${year} reports have been loaded.` })
        notes.push(`${year} is incomplete (${reported(year)} of about ${reported(settled)} bodies): give the ${settled} figure as the full-year count and the ${year} figure as a count so far.`)
      }
      const ranked = [...main.byBody.entries()].map(([id, c]) => ({ body: String(ix.byId.get(id)?.name ?? id), named: c.named, band_staff: c.staff, people: c.named + c.staff })).sort((a, b) => b.people - a.people || a.body.localeCompare(b.body))
      if (ranked.length > 1) citations.push({ kind: 'count', url: listUrl, text: clip(`${ranked[0].body} had the most people ${range} in ${year}, with ${ranked[0].people}, followed by ${ranked.slice(1, 10).map(b => `${b.body} (${b.people})`).join(', ')}.`, 900) })
      // The same count in the years around it, so a trend or a newer part-year can be stated.
      if (!args.year || args.year === settled) {
        const others = ix.coverage.remuneration.filter(y => y !== year).slice(-4)
        const counts: { year: string; named: number; people: number }[] = []
        // One year file at a time: each is over a megabyte.
        for (const y of others) { const o = await paidOver(env, ix, y, min, scoped, max); counts.push({ year: y, named: o.named.length, people: o.named.length + o.senior + o.other }) }
        if (counts.length) citations.push({ kind: 'count', url: listUrl, text: `Against ${people} in ${year} (${main.named.length} of them named), the same count ${range} was ${list(counts.map(c => `${c.people} in ${c.year} (${c.named} named)${c.year === latest && c.year !== year ? `, so far, from ${reported(c.year)} of about ${reported(settled)} bodies` : ''}`))}.` })
        if (year !== latest) notes.push(`${year} is the latest year whose reports have largely been tabled; ${latest} reports are still arriving (${reported(latest)} bodies so far), so its count will rise.`)
      }
      const picked = main.named.slice(offset, offset + limit).map(m => rowOut(env, ix, m.file, m.row, false))
      // Plain record sentences: the answer here is the count, with these as its leading examples.
      citations.push(...picked.map(citeRow).map(({ remuneration: _record, ...cite }) => cite))
      notes.push('Total remuneration as each body published it, for the period the person held the role: it includes superannuation, bonuses, leave accruals, termination payments and, for staff posted overseas, allowances, so it is more than salary. Bodies include government companies and corporations (Australia Post, NBN Co, Snowy Hydro, the Future Fund) whose staff are not all public servants under the Public Service Act.')
      notes.push('A pay band that straddles the threshold is counted on its published average. A band of one whose average is exactly a named person\'s total is that person, and is counted once.')
      if (main.misprints.length) notes.push(clip(`Left out as misprinted totals (${main.misprints.length}): ${main.misprints.slice(0, 6).join('; ')}.`, 600))
      if (main.totals.length) notes.push(clip(`Left out as a table's total line published like a person: ${main.totals.slice(0, 4).join('; ')}.`, 300))
      if (main.bands.rows) {
        const most = [...main.bands.byBody.entries()].sort((a, b) => b[1] - a[1])
        notes.push(clip(`Not counted: ${plural(main.bands.rows, 'band row', 'band rows')} covering ${plural(main.bands.people, 'person', 'people')} whose printed band and published average disagree, with one of the two below ${money(min)} (${most.slice(0, 4).map(([body, n]) => `${body} ${n}`).join('; ')}${most.length > 4 ? `; ${plural(most.length - 4, 'more body', 'more bodies')}` : ''}). Some of these are misprinted band labels; others, such as bands whose averages sit well above them, may be a different way of presenting the table, so the true count could be higher.`, 700))
      }
      if (main.unreadable) notes.push(`Not counted: ${plural(main.unreadable, 'person', 'people')} in rows whose band cannot be read, though the average is ${money(min)} or more.`)
      return publishedResult(picked, citations, { view: args.view, total: main.named.length, people, named: main.named.length, senior_executives_in_bands: main.senior, other_highly_paid_in_bands: main.other, min_total: min, by_body: ranked.slice(0, 10),
        offset, next_offset: offset + picked.length < main.named.length ? offset + picked.length : null, years: [year], snapshot, list: listUrl, notes: [...bodyNote, ...notes] })
    }

    // How many key management personnel rows each body published in one year, most first.
    if (args.view === 'kmp_counts') {
      const year = String(args.year ?? settled), file = await yearFile(env, 'remuneration', year), tables = object(file.tables)
      const by = new Map<string, { body: string; body_type: unknown; rows: number; source: string | null; file?: unknown }>()
      for (const r of records(file.rows)) {
        if (r.kind !== 'kmp') continue
        const t = object(tables[String(r.table_id)]), id = String(t.body_id)
        if (args.body && !bodyIds.has(id)) continue
        const b = ix.byId.get(id) ?? {}, entry = by.get(id) ?? { body: String(t.body ?? b.name), body_type: t.body_type ?? b.type, rows: 0, source: sourceUrl(t.source_url) ?? apiUrl(t.codename), file: t.source_file }
        entry.rows++; by.set(id, entry)
      }
      const ranked = [...by.entries()].sort((a, b) => b[1].rows - a[1].rows || a[1].body.localeCompare(b[1].body))
      const rankOf = (n: number) => 1 + ranked.filter(([, e]) => e.rows > n).length, tied = (n: number) => ranked.filter(([, e]) => e.rows === n).length > 1
      const picked = ranked.slice(offset, offset + limit).map(([id, e]) => {
        const body = ix.byId.get(id) ?? {}
        return { rank: rankOf(e.rows), tied: tied(e.rows), body: e.body, body_type: e.body_type ?? null, year, kmp_rows: e.rows, unit: 'published key management personnel rows',
          report_url: reportUrl(body, year), source_url: e.source, ...(e.file ? { source_file: e.file } : {}), full_record_url: reportUrl(body, year) ?? e.source ?? siteUrl(env, `/annual-reports/remuneration-${year}.json`),
          follow_up: { view: 'remuneration', body: e.body, year } } as RecordRow
      })
      const lead = `This ranks the ${ranked.length} ${ranked.length === 1 ? 'body' : 'bodies'} that published key management personnel rows for ${year} by the number of rows each published, most first. A row is one published disclosure, not necessarily a distinct person: someone who acted in or changed roles can have more than one row, and bodies differ in whom they list (some include board members).`
      const citations: ToolCitation[] = [{ kind: 'count', url: indexUrl, text: lead }, ...picked.map(r => ({ kind: 'count' as const, url: String(r.full_record_url),
        text: `${r.body}: ${plural(r.kmp_rows, 'key management personnel disclosure row', 'key management personnel disclosure rows')} published for ${year} (rank ${r.rank} of ${ranked.length} bodies${r.tied ? ', tied' : ''}).` }))]
      notes.push('Counts of published key management personnel rows per body, not counts of people. Table total lines and lines that name no one are not counted. Follow a row\'s follow_up for the named rows.')
      if (!args.year) notes.push(`Defaulted to ${year}, the latest reporting year whose reports have largely been tabled; ${latest} reports are still being tabled.`)
      if (!ix.coverage.remuneration.includes(year)) notes.push(`Key management personnel are covered for ${fromTo(ix.coverage.remuneration)}.`)
      if (!picked.length) notes.push('No matching body published key management personnel rows for this year in this projection. This does not establish that it had none.')
      return publishedResult(picked, citations, { view: args.view, total: ranked.length, offset, next_offset: offset + picked.length < ranked.length ? offset + picked.length : null, years: [year], snapshot, notes: [...bodyNote, ...notes] })
    }

    // One body's largest key management personnel total in each year: a comparison, never a sum.
    if (args.view === 'top_by_year') {
      const exact = bodies.filter(b => norm(b.name) === norm(args.body) || String(b.acronyms ?? '').split(/[,;/]/).some(a => norm(a) === norm(args.body)))
      if (bodies.length !== 1 && exact.length !== 1) return { rows: [], citations: [{ kind: 'export', url: indexUrl, text: `"${clip(args.body, 80)}" matches ${bodies.length} bodies in the published Transparency Portal projection, so no single body's yearly comparison is shown.` }], notes: [...bodyNote], total: 0, snapshot }
      const base = exact.length === 1 ? exact[0] : bodies[0]
      // Bodies whose names extend this one ("Department of Health and Aged Care") fill years it has no rows for, never years it has.
      const longer = ix.bodies.filter(b => b.id !== base.id && norm(b.name).startsWith(norm(base.name) + ' '))
      const span = ix.coverage.remuneration.filter(y => (!args.first_year || y >= String(args.first_year)) && (!args.last_year || y <= String(args.last_year)))
      const top = new Map<string, Map<string, { file: RecordRow; row: RecordRow }>>()
      for (const year of span) {
        const file = await yearFile(env, 'remuneration', year), tables = object(file.tables), ids = new Set([base, ...longer].map(b => String(b.id)))
        for (const r of records(file.rows)) {
          const id = String(object(tables[String(r.table_id)]).body_id)
          if (r.kind !== 'kmp' || !ids.has(id) || num(r.total) == null || args.position && !wordsMatch(args.position, [r.position])) continue
          const byBody = top.get(id) ?? new Map(), held = byBody.get(year)
          if (!held || Number(r.total) > Number(held.row.total)) byBody.set(year, { file, row: r })
          top.set(id, byBody)
        }
      }
      const included = [base], held = new Set(top.get(String(base.id))?.keys() ?? [])
      for (const b of longer.sort((x, y) => String([...(top.get(String(x.id))?.keys() ?? [])].sort()[0] ?? '9').localeCompare(String([...(top.get(String(y.id))?.keys() ?? [])].sort()[0] ?? '9')))) {
        const ys = [...(top.get(String(b.id))?.keys() ?? [])]
        if (ys.length && ys.every(y => !held.has(y))) { included.push(b); ys.forEach(y => held.add(y)) }
      }
      const picks = span.flatMap(year => included.flatMap(b => { const hit = top.get(String(b.id))?.get(year); return hit ? [hit] : [] }))
      const rows = picks.map(m => rowOut(env, ix, m.file, m.row, false))
      const yearsOf = (b: RecordRow) => span.filter(y => top.get(String(b.id))?.has(y))
      const label = included.length === 1 ? String(base.name) : list(included.map(b => `${b.name} (${fromTo(yearsOf(b))})`))
      const role = args.position ? ` for positions matching "${clip(args.position, 40)}"` : ''
      // One citation: a lead, then one "Name (Position), Body, year annual report: $N total remuneration." sentence per year,
      // so a written answer reads it as a side-by-side comparison and each figure keeps its own person, body and year.
      const yearly = rows.map(r => `${r.name ?? 'Name not published'} (${r.position ?? 'position not published'}), ${r.body}, ${r.year} annual report: ${money(r.total)} total remuneration.`)
      const summary = rows.length ? `Largest key management personnel total remuneration row in each year's table${role}, ${label}, ${fromTo(rows.map(r => String(r.year)))}, shown year by year and never added. ${yearly.join(' ')} Each is the largest single row that year, for the period that person held the role, so the rows can be different people and part-year amounts rather than one person's pay history.` : ''
      const links = rows.flatMap(r => { const url = r.report_url ?? r.source_url; return url ? [{ label: `${r.body}, ${r.year} annual report`, url: String(url) }] : [] })
      if (included.length > 1) notes.push(`${list(included.slice(1).map(b => String(b.name)))} ${included.length > 2 ? 'are' : 'is a'} separate Portal ${included.length > 2 ? 'entities' : 'entity'} whose name extends "${base.name}" and whose rows fill years "${base.name}" has none for. The Portal lists them separately; this comparison does not establish that one body succeeded the other.`)
      notes.push('One row per year: the largest published total remuneration among the body\'s key management personnel rows. Table total lines are excluded. Compare years side by side; never add them.')
      if (span.includes(latest)) notes.push(`${latest} reports are still being tabled.`)
      const missing = span.filter(y => !rows.some(r => r.year === y))
      if (missing.length && rows.length) notes.push(`No key management personnel row with a numeric total for ${missing.join(', ')} in this projection. This does not establish that the body published none.`)
      if (!rows.length) notes.push('No matching key management personnel row in this projection. This does not establish that none was published.')
      const citations: ToolCitation[] = summary ? [{ kind: 'record', url: links[links.length - 1]?.url ?? indexUrl, text: clip(summary, 2400), related: links }] : [{ kind: 'export', url: indexUrl, text: `No key management personnel row with a numeric total matches ${base.name}${role} in ${fromTo(span)}.` }]
      return publishedResult(rows, citations, { view: args.view, total: rows.length, offset: 0, next_offset: null, years: span, snapshot, notes: [...bodyNote, ...notes] })
    }

    // Headline rows (profile / compare)
    if (args.view === 'profile' || args.view === 'compare' || (args.record_id && HEADLINE_ID.test(String(args.record_id)))) {
      const headlineOut = (h: RecordRow): RecordRow => {
        const body = ix.byId.get(String(h.body_id)) ?? {}
        const pick = (part: unknown) => { const o = object(part); return Object.keys(o).length ? Object.fromEntries(Object.entries(o).filter(([k]) => !['source_item_id', 'codename', 'source_last_modified'].includes(k))) : null }
        const sources = ['income_statement', 'consultancy', 'non_consultancy', 'ongoing_staff', 'non_ongoing_staff'].map(k => apiUrl(object(h[k]).codename)).filter(Boolean)
        return { record_id: h.record_id, body: body.name, body_type: body.type, portfolio: object(object(body.reports)[String(h.year)]).portfolio ?? body.portfolio ?? null, year: h.year,
          income_statement: pick(h.income_statement), consultancy: pick(h.consultancy), non_consultancy: pick(h.non_consultancy),
          ongoing_staff: object(h.ongoing_staff).headcount ?? null, non_ongoing_staff: object(h.non_ongoing_staff).headcount ?? null,
          austender_agency_id: body.austender_agency_id ?? null, report_url: reportUrl(body, h.year), source_urls: sources,
          full_record_url: reportUrl(body, h.year) ?? sources[0] ?? indexUrl, follow_up: { view: 'profile', record_id: h.record_id } }
      }
      let picked: RecordRow[], total: number, countText: string
      if (args.record_id) {
        const h = ix.headline.find(r => r.record_id === args.record_id)
        picked = h ? [headlineOut(h)] : []; total = picked.length; countText = h ? 'One body-year record.' : 'No body-year record has this id in the current snapshot.'
      } else if (args.view === 'profile') {
        const rows = ix.headline.filter(h => bodyIds.has(String(h.body_id)) && (!args.year || h.year === args.year)).sort((a, b) => String(b.year).localeCompare(String(a.year)))
        total = rows.length; picked = rows.slice(offset, offset + (Number(args.limit) || 4)).map(headlineOut)
        countText = `${rows.length} body-year headline records for ${bodies.length === 1 ? bodies[0].name : bodies.length + ' matching bodies'}${args.year ? ' in ' + args.year : ''}.`
      } else {
        const metric = METRIC[args.metric as Metric], year = String(args.year ?? settled)
        const part = (h: RecordRow) => object(args.metric === 'consultancy_spend' || args.metric === 'consultancy_contracts' ? h.consultancy : args.metric === 'non_consultancy_spend' ? h.non_consultancy : {})
        const candidates = ix.headline.filter(h => h.year === year && (!args.body || bodyIds.has(String(h.body_id))) && num(metric.get(h)) != null)
        const flagged = candidates.filter(h => part(h).scale_check)
        const ranked = candidates.filter(h => !part(h).scale_check).sort((a, b) => Number(metric.get(b)) - Number(metric.get(a)))
        if (flagged.length) notes.push(`Left out of this ranking because the published figure looks like dollars entered in a thousands-of-dollars field (shown as published in each body's profile): ${flagged.map(h => `${ix.byId.get(String(h.body_id))?.name} (${metric.get(h)})`).join('; ')}.`)
        total = ranked.length
        picked = ranked.slice(offset, offset + limit).map((h, i) => ({ rank: offset + i + 1, metric: args.metric, value: metric.get(h), unit: metric.unit, ...headlineOut(h) }))
        countText = `${ranked.length} bodies published ${metric.label} for ${year}; ranked highest first.`
        if (!args.year) notes.push(`Defaulted to ${year}, the latest reporting year whose reports have largely been tabled; ${latest} reports are still being tabled.`)
        if (args.metric === 'total_expenses' || args.metric === 'employee_benefits' || args.metric === 'suppliers_expense') notes.push('Departmental statement of comprehensive income only; administered expenses (grants, benefits and other payments an entity administers for the government) are excluded.')
      }
      const citations: ToolCitation[] = [{ kind: 'count', url: indexUrl, text: countText }, ...picked.map(r => ({ kind: 'record' as const, url: String(r.full_record_url),
        text: clip(r.metric ? `${r.body}, ${r.year}: ${METRIC[r.metric as Metric].label} ${r.value} (${r.unit}), as published in its annual report.` : `${r.body}, ${r.year} annual report: departmental total expenses ${object(r.income_statement).total_expenses ?? 'not published'} ($'000); ongoing staff ${r.ongoing_staff ?? 'not published'}, non-ongoing ${r.non_ongoing_staff ?? 'not published'} (headcount); consultancy spend ${object(r.consultancy).expenditure_thousands ?? 'not published'} ($'000 GST inc).`, 600) }))]
      if (args.year && !ix.coverage.headline.includes(String(args.year))) notes.push(`Headline figures (expenses, staff numbers, contract spend) are loaded for ${fromTo(ix.coverage.headline)} only; earlier years were published as wide data files that are not yet loaded.`)
      if (!picked.length) notes.push(`No matching record. This does not establish that the entity published no such figure: headline coverage is ${fromTo(ix.coverage.headline)} and some reports are still being tabled.`)
      return publishedResult(picked, citations, { view: args.view, total, offset, next_offset: offset + picked.length < total ? offset + picked.length : null, snapshot, notes: [...bodyNote, ...notes] })
    }

    // Row files (remuneration / bands / suppliers)
    const kind = args.view === 'suppliers' ? 'suppliers' : 'remuneration'
    const headRanking = args.view === 'agency_heads', headYear = String(args.year ?? settled)
    let years: string[]
    if (args.record_id) { const m = ROW_ID.exec(String(args.record_id)); years = m && ix.years.includes(m[1]) ? [m[1]] : [] }
    else years = args.year ? [String(args.year)] : [...ix.years].reverse().filter(y => !headRanking || y <= headYear)
    // In Ask, "everyone paid over X" with no year, person or body is the latest largely tabled year, not eight years of rows.
    const thresholdOnly = env.ask && args.view === 'remuneration' && args.min_total !== undefined && !args.year && !args.person && !args.body && !args.record_id
    if (thresholdOnly) { years = [settled]; notes.push(`Defaulted to ${settled}, the latest reporting year whose reports have largely been tabled; pass year for another. view=paid_over counts everyone at or above the threshold.`) }
    const contradicted: string[] = [], lineCache = new Map<RecordRow, Set<unknown>>()
    const matches: { file: RecordRow; row: RecordRow }[] = []
    for (const year of years) {
      const file = await yearFile(env, kind, year), tables = object(file.tables)
      for (const r of records(file.rows)) {
        if (args.record_id) { if (r.record_id === args.record_id) matches.push({ file, row: r }); continue }
        const t = object(tables[String(r.table_id)])
        if (args.body && !bodyIds.has(String(t.body_id))) continue
        if (args.view === 'remuneration' || headRanking) {
          if (r.kind !== 'kmp') continue
          if (headRanking && (!isAgencyHead(r.position) || num(r.total) == null)) continue
          if (args.person && !norm(args.person).split(' ').every(word => norm(remunerationName(r.name)).split(' ').includes(word))) continue
          if (args.position && !wordsMatch(args.position, [r.position])) continue
          if (args.min_total !== undefined && !(num(r.total) != null && Number(r.total) >= Number(args.min_total))) continue
          if (args.max_total !== undefined && !(num(r.total) != null && Number(r.total) <= Number(args.max_total))) continue
          // A misprinted total, or a table's total line, does not lead a list of the highest paid.
          if (env.ask && args.min_total !== undefined && !args.person) {
            const sum = misprintedTotal(r)
            if (sum != null) { contradicted.push(`${remunerationName(r.name)}, ${t.body} (${file.year}): a published total of ${money(r.total)} against components that add to ${money(sum)}`); continue }
            if ((lineCache.get(file) ?? lineCache.set(file, totalLines(records(file.rows))).get(file)!).has(r.record_id)) { contradicted.push(`"${r.name}", ${t.body} (${file.year}): the table's total line`); continue }
          }
        } else if (args.view === 'bands') {
          if (!String(r.kind).endsWith('_band') || args.band_kind === 'senior_executives' && r.kind !== 'senior_executive_band' || args.band_kind === 'highly_paid' && r.kind !== 'highly_paid_band') continue
        } else {
          if (args.organisation && !wordsMatch(args.organisation, [r.organisation])) continue
          if (args.abn && r.abn !== args.abn) continue
        }
        matches.push({ file, row: r })
      }
    }
    if ((args.view === 'remuneration' || headRanking) && !args.record_id) matches.sort((a, b) =>
      (args.person ? String(b.file.year).localeCompare(String(a.file.year)) : 0) || (num(b.row.total) ?? -1) - (num(a.row.total) ?? -1))
    // Ordering only: each row is still shown in its own published unit.
    const dollars = (r: RecordRow) => num(r.expenditure_dollars) ?? (num(r.expenditure_thousands) == null ? -1 : Number(r.expenditure_thousands) * 1000)
    if (args.view === 'suppliers' && !args.record_id && !args.body) matches.sort((a, b) => dollars(b.row) - dollars(a.row))
    const ranked = headRanking ? matches.filter(m => m.file.year === headYear) : matches
    const picked = ranked.slice(offset, offset + limit).map((m,i) => ({...rowOut(env, ix, m.file, m.row, !!args.record_id), ...(headRanking ? {rank:offset+i+1,ranking_year:headYear,historical:false,latest_complete:!args.year} : {})}))
    if (headRanking && !args.year && offset === 0 && ranked.length) {
      // A historical outlier is context, never a competitor in the current-year ranking.
      const older = matches.find(m => String(m.file.year) < headYear && Number(m.row.total) > Number(ranked[0].row.total) * 1.25)
      if (older) picked.push({...rowOut(env, ix, older.file, older.row, false),ranking_year:headYear,historical:true})
    }
    const scope = ['body', 'person', 'position', 'year', 'organisation', 'abn', 'min_total', 'band_kind'].filter(k => args[k] !== undefined).map(k => `${k} ${args[k]}`).join(', ') || 'all bodies'
    const what = args.view === 'remuneration' ? 'key management personnel rows' : args.view === 'bands' ? 'remuneration band rows' : 'supplier rows'
    const count: ToolCitation = { kind: 'count', url: indexUrl, text: `${matches.length} ${what} match ${scope} in reporting years ${years.join(', ') || 'none'} of the published Transparency Portal projection (snapshot ${snapshot}).` }
    if (headRanking) {
      count.text = `${ranked.length} published agency-head remuneration rows for ${headYear}, ranked by total remuneration, highest first.${!args.year ? ` This is the latest reporting year whose reports have largely been tabled in this snapshot; ${latest} reports are still being tabled.` : ''}`
      notes.push('Agency heads only, excluding deputies, assistants and functional chiefs. Published total remuneration for the period in the role, not necessarily an annual salary. Any materially larger older row is labelled separately with its year and published component caveats.')
    }
    if (contradicted.length) notes.push(clip(`Left out as misprinted (${contradicted.length}): ${contradicted.slice(0, 5).join('; ')}.`, 600))
    if (args.view === 'remuneration') notes.push(`One row per person per reporting year as the entity published it; a person who held a role for part of the year shows the part-year amount, and a person can appear for more than one body or year. Sorted ${args.person ? 'by reporting year, latest first, then total remuneration' : 'by total remuneration, highest first'}.`)
    if (args.view === 'bands') notes.push('Each band row is a count of people and their average remuneration components. The averages are per person in that band.')
    if (args.view === 'suppliers') notes.push('Organisations receiving a share of reportable contract expenditure, GST inclusive, in each row\'s stated unit (2020-21 rows are in dollars, later years in thousands of dollars), as each entity listed them (entities list their largest recipients, not all of them). A row does not show what the work was. Never add amounts across rows with different units.')
    const span = args.view === 'suppliers' ? ix.coverage.suppliers : args.view === 'bands' ? ix.coverage.bands : ix.coverage.remuneration
    if (args.year && !span.includes(String(args.year))) notes.push(`${args.view === 'suppliers' ? 'Organisations paid' : args.view === 'bands' ? 'Remuneration bands' : 'Key management personnel'} are covered for ${fromTo(span)}; the Portal published no such table for ${args.year}.`)
    if (!matches.length) notes.push(`No matching row in this projection. This does not establish that no such person, band or payment exists: coverage is ${fromTo(span)}, the latest year's reports are still being tabled, and an entity that did not publish a table is not listed.`)
    return publishedResult(picked, [count, ...picked.map(citeRow)], { view: args.view, total: ranked.length, offset,
      next_offset: offset + Math.min(limit,ranked.length-offset) < ranked.length ? offset + limit : null, years: headRanking ? [headYear] : years, snapshot, notes: [...bodyNote, ...notes] })
  },
}
