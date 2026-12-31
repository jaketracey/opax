/** Commonwealth annual report disclosures from the Transparency Portal (public/annual-reports). */
import { contractCountIssue, contractSpending } from '../annual-contract-count.ts'
import { clip, fold, siteUrl } from './record-common'
import { fiscalYearValid, object, publishedResult, records, sourceUrl, wordsMatch, type RecordRow } from './published-records'
import { readToolAsset, type ToolCitation, type ToolDefinition, type ToolEnv, type ToolInputSchema } from './types'
import { isAgencyHead, remunerationName, remunerationPersonKey, governancePosition, implausibleRemuneration } from '../ask-remuneration'
import { bodyRemit } from '../body-remits'
import type { RemunerationRecord } from '../research-types'
import { tool as agencyReports } from './agency-reports'
import { REMUNERATION_FIELD_LABELS, parseRemunerationNote, remunerationNotes } from '../remuneration-notes.ts'

const VIEWS = ['remuneration', 'agency_heads', 'bands', 'profile', 'compare', 'suppliers', 'kmp_counts', 'top_by_year'] as const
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
const NOTE = 'Figures originate in Transparency Portal disclosures under the PGPA Rule. Documented source corrections and reference-mark repairs retain the original monetary cell. Never add totals across tables, bands, bodies or years, and never multiply band averages by counts.'
const CHECK_TEXT: Record<string, string> = {
  source_value_corrected: 'Documented source corrections identify each affected field, reason and supporting source.',
  numeric_cell_normalized: 'Published number formatting, signs or footnote symbols have been normalised; the original cell is retained.',
  band_aggregate_row: 'The source labels this as an aggregate across bands; it is not an additional band or head count.',
  band_matches_named_kmp_total: 'This one-person band matches a named KMP total in the same report and may overlap it. Check the population before adding counts.',
  total_matches_other_table_rows: 'This total equals the sum of the other rows in its table. It may be an aggregate; the published identity has been retained for review.',
  combined_population_average_not_published: 'The source publishes separate APS and ADF populations. Their averages were added in the Portal; no combined average is published, so the affected averages are unknown here.',
  band_average_is_named_sum: 'The Portal average is a sum of named KMP remuneration, rather than a published average for an additional population. The affected averages are unknown here.',
  source_population_count_corrected: 'The count is the sum of the separately published APS and ADF counts; the Portal count disagreed with those components.',
  total_dash_not_stated: 'The source total is a dash while other columns contain amounts. The total remains unknown; a column shift may be present.',
  source_correction_held: 'A source cell changed after review. Its correction is held, and the current source value is retained pending review.',
}

const norm = (v: unknown) => fold(v).replace(/&/g, ' and ').replace(/^the\s+/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const num = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) ? v : null
const money = (v: unknown) => num(v) == null ? 'not published as a number' : '$' + Math.round(Number(v)).toLocaleString('en-AU')
const fromTo = (ys: string[]) => ys.length > 1 ? `${ys[0]} to ${ys[ys.length - 1]}` : ys[0] ?? 'no years'
const plural = (n: unknown, one: string, many: string) => `${n} ${Number(n) === 1 ? one : many}`
const list = (items: string[]) => items.length > 1 ? items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1] : items.join('')
const apiUrl = (codename: unknown) => typeof codename === 'string' && /^[a-z0-9_]+$/.test(codename) ? `${API}?system.codename=${codename}&depth=1` : null
const aggregateBand = (r: RecordRow) => /^(?:(?:grand\s+)?totals?|all)$/i.test(String(r.band ?? '').trim())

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
// Preserve published fields when adding the existing typed ranking metadata.
type AnnualReportResultRow = RecordRow & Pick<RemunerationRecord, 'rank' | 'ranking_year' | 'historical' | 'latest_complete'>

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

/** Keep all pay components and notes, but leave repeated table context in the
 * detail call and report links in the comparison's shared citation. */
function comparisonRow(row: RecordRow): RecordRow {
  const result = Object.fromEntries(['record_id', 'body', 'year', 'name', 'name_as_published', 'position', ...COMPONENTS, 'unit', 'source_url', 'source_file', 'source_row', 'follow_up', 'as_published', 'checks']
    .filter(k => row[k] !== undefined).map(k => [k, row[k]]))
  return result
}

function rowOut(env: ToolEnv, ix: Index, file: RecordRow, r: RecordRow, detail: boolean): RecordRow {
  const t = object(object(file.tables)[String(r.table_id)]), body = ix.byId.get(String(t.body_id)) ?? {}
  const source = sourceUrl(t.source_url) ?? apiUrl(t.codename)
  const base: RecordRow = { record_id: r.record_id, kind: r.kind, body: t.body ?? body.name, body_type: t.body_type ?? body.type, year: file.year, table: t.title,
    report_url: reportUrl(body, file.year), source_url: source, licence: t.licence, follow_up: { view: r.kind === 'kmp' ? 'remuneration' : r.kind === 'consultancy' || r.kind === 'non_consultancy' ? 'suppliers' : 'bands', record_id: r.record_id } }
  if (r.kind === 'kmp') Object.assign(base, { name: remunerationName(r.name), ...(r.name_as_published != null || remunerationName(r.name) !== r.name ? { name_as_published: r.name_as_published ?? r.name } : {}), position: r.position, ...(bodyRemit(String(base.body)) ? {body_remit:bodyRemit(String(base.body))} : {}), ...Object.fromEntries(COMPONENTS.map(c => [c, r[c] ?? null])), unit: 'dollars' })
  else if (r.kind === 'consultancy' || r.kind === 'non_consultancy') Object.assign(base, { organisation: r.organisation, abn: r.abn ?? null,
    ...('expenditure_dollars' in r ? { expenditure_dollars: r.expenditure_dollars ?? null, unit: 'dollars GST inclusive' } : { expenditure_thousands: r.expenditure_thousands ?? null, unit: "$'000 GST inclusive" }) })
  else Object.assign(base, { band: r.band, count: r.count ?? null, averages: detail ? r.averages : { total: object(r.averages).total ?? null, base_salary: object(r.averages).base_salary ?? null }, unit: aggregateBand(r) ? 'source aggregate across bands; not a per-person average' : 'dollars (averages per person in the band)' })
  const completeParts = COMPONENTS.every(k => num(r[k]) != null)
  const reconciles = completeParts && Math.abs(COMPONENTS.filter(k => k !== 'total').reduce((sum, k) => sum + Number(r[k]), 0) - Number(r.total)) < 0.01
  const ibaTotal = r.record_id === 'tp-2020-21-96177e4ed16aa634bedd1a89e7d3d1a2'
  const detailedCorrections = remunerationNotes(r.checks).length > 0
  if (Array.isArray(r.checks) && r.checks.length) base.checks = r.checks.filter(c => !detailedCorrections || c !== 'source_value_corrected').map(c => c === 'components_do_not_sum_to_total' ? 'The available components do not add up to the total; check each cell’s source and correction notes.'
    : c === 'reference_mark_removed' ? `The data file ran a footnote or reference mark into ${Array.isArray(r.repaired) ? r.repaired.map(k => String(k).replace(/_/g, ' ')).join(' and ') : 'a figure'} (Portal cell: ${Array.isArray(r.repaired) ? r.repaired.map(k => `"${object(r.as_published)[String(k)]}"`).join(' and ') : 'shown'}); the mark is removed here${ibaTotal ? ', and the total then matches the key management personnel total in the body\'s financial statements. This does not establish that all components reconcile.' : reconciles ? ', and the row then adds up.' : '. This correction does not establish that all components reconcile.'}` : CHECK_TEXT[String(c)] || String(c))
  if (r.as_published || r.count_as_published || r.expenditure_as_published) base.as_published = r.as_published ?? r.count_as_published ?? r.expenditure_as_published
  if (t.source_file) Object.assign(base, { source_file: t.source_file, source_row: r.source_row ?? null, ...(r.source_column ? { source_column: r.source_column } : {}), ...(t.entity_as_published !== base.body ? { entity_as_published: t.entity_as_published } : {}) })
  if (detail) Object.assign(base, { ...(t.source_file ? { source_page: t.source_page } : { source_table_last_modified: t.last_modified }), row_order: r.order, caveats: Array.isArray(ix.meta.caveats) ? ix.meta.caveats : [] })
  if (r.organisation_as_published) base.organisation_as_published = r.organisation_as_published
  base.full_record_url = base.report_url ?? source ?? siteUrl(env, `/annual-reports/remuneration-${file.year}.json`)
  return base
}

function citeRow(r: RecordRow, compact = false): ToolCitation {
  const url = String(r.report_url ?? r.source_url ?? r.full_record_url)
  const where = r.source_file ? `${r.body}, ${r.year} annual report data (Transparency Portal data file "${r.source_file}", row ${r.source_row})` : `${r.body}, ${r.year} annual report on the Transparency Portal`
  if (r.kind === 'kmp') {
    const components = Object.fromEntries(COMPONENTS.filter(c => c !== 'total').map(c => [c, num(r[c])]))
    const checks = Array.isArray(r.checks) ? r.checks.map(String) : []
    // Full field-level provenance stays once in row.checks. Citations keep a
    // readable field summary so duplicate evidence cannot crowd out records.
    const fields = remunerationNotes(checks).flatMap(note => note.fields)
    const proseChecks = checks.filter(c => !parseRemunerationNote(c))
    if (fields.length) proseChecks.push(`Correction notes cover ${list([...new Set(fields)].map(f => REMUNERATION_FIELD_LABELS[f].toLowerCase()))}; each gives its reason and source.`)
    const ranking = r.rank ? ` Ranked ${r.rank} among the published agency-head rows for ${r.year}.${r.latest_complete ? ' This is the latest largely tabled reporting year in this snapshot.' : ''}` : ''
    return { kind: 'record', url, remuneration: {record_id:String(r.record_id),name:String(r.name ?? 'Unnamed'),body:String(r.body),position:String(r.position ?? 'position not published'),year:String(r.year),total:num(r.total),...(bodyRemit(String(r.body))?{body_remit:bodyRemit(String(r.body))}:{}),components,checks:proseChecks,...(r.ranking_year ? {ranking_year:String(r.ranking_year),historical:r.historical===true,latest_complete:r.latest_complete===true,...(r.rank ? {rank:Number(r.rank)} : {})} : {})}, value: num(r.total) ?? undefined,
      text: compact ? `${r.name ?? 'Unnamed'} (${r.position ?? 'position not published'}), ${r.body}, ${r.year} annual report: total remuneration ${money(r.total)}. Reported for the period the person held the role. Component amounts and source notes are provided with this record.${ranking}` : `${r.name ?? 'Unnamed'} (${r.position ?? 'position not published'}), ${where}: total remuneration ${money(r.total)} (base salary ${money(r.base_salary)}, bonuses ${money(r.bonuses)}, other benefits ${money(r.other_benefits)}, superannuation ${money(r.superannuation)}, long service leave ${money(r.long_service_leave)}, other long-term benefits ${money(r.other_long_term)}, termination ${money(r.termination)}). Reported for the period the person held the role.${ranking}${proseChecks.length ? ' ' + proseChecks.join(' ') : ''}` }
  }
  if (r.kind === 'consultancy' || r.kind === 'non_consultancy') {
    const dollars = 'expenditure_dollars' in r
    const value = num(dollars ? r.expenditure_dollars : r.expenditure_thousands)
    const printed = value?.toLocaleString('en-AU', { maximumFractionDigits: 15 })
    const amount = value == null ? 'no numeric amount' : dollars ? '$' + printed : `${printed} (column labelled in thousands of dollars, check the unit before converting)`
    return { kind: 'record', url, text: clip(`${r.organisation}${r.abn ? ' (ABN ' + r.abn + ')' : ''} is listed with ${amount} for reportable ${r.kind === 'consultancy' ? 'consultancy' : 'non-consultancy'} contract expenditure (GST inclusive), ${where}.`, 600) }
  }
  if (aggregateBand(r)) return { kind: 'record', url, text: clip(`Source aggregate row labelled ${r.band}, ${where}: count ${r.count ?? 'not stated'}, reported total field ${money(object(r.averages).total)}. This overlaps its component bands; it is not an additional head count or per-person average.`, 600) }
  const checks = Array.isArray(r.checks) ? r.checks.map(String) : []
  const fields = remunerationNotes(checks).flatMap(note => note.fields)
  const proseChecks = checks.filter(c => !parseRemunerationNote(c))
  if (fields.length) proseChecks.push(`Correction notes in the row cover ${list([...new Set(fields)].map(f => REMUNERATION_FIELD_LABELS[f].toLowerCase()))}; each gives its reason and source.`)
  return { kind: 'record', url, text: clip(`${r.kind === 'senior_executive_band' ? 'Senior executives' : 'Other highly paid staff'} in the ${r.band} band, ${where}: ${r.count == null ? 'count not published' : plural(r.count, 'person', 'people')}, average total remuneration ${money(object(r.averages).total)}.${proseChecks.length ? ' ' + proseChecks.join(' ') : ''}`, 1000) }
}

async function yearFile(env: ToolEnv, kind: 'remuneration' | 'suppliers', year: string): Promise<RecordRow> {
  const data = object(await readToolAsset(env, `/annual-reports/${kind}-${year}.json`))
  if (data.year !== year || !Array.isArray(data.rows)) throw new Error('Annual report year file unavailable')
  return data
}

const STATES = ['nsw', 'vic', 'qld', 'wa', 'sa', 'tas', 'act', 'nt']
const STATE_METRIC: Record<string, string> = { total_expenses: 'total_expenses', employee_benefits: 'employee_expenses', consultancy_spend: 'consultancy_total', ongoing_staff: 'staff_headcount', non_ongoing_staff: 'staff_headcount' }
/** State and territory bodies: figures read from each agency's own annual report (the agency_reports data), by body name or jurisdiction. */
async function stateReports(env: ToolEnv, args: Record<string, unknown>) {
  const ranked = args.view === 'agency_heads' || args.view === 'compare'
  const metric = args.view === 'agency_heads' ? 'head_remuneration' : STATE_METRIC[String(args.metric)]
  const group = metric ? undefined : ['remuneration', 'bands', 'kmp_counts', 'top_by_year'].includes(String(args.view)) ? 'pay' : args.view === 'suppliers' ? 'finance' : undefined
  const query = { view: 'facts', ...(args.body ? { agency: args.body } : {}), ...(args.jurisdiction ? { jurisdiction: args.jurisdiction } : {}), ...(metric ? { metric } : group ? { group } : {}),
    ...(ranked && !args.body ? { rank: 'highest' } : {}), ...(args.person ?? args.position ? { query: args.person ?? args.position } : {}), limit: Math.min(Number(args.limit) || 6, 10), ...(args.offset ? { offset: args.offset } : {}) }
  let out = await agencyReports.handler(env, { ...query, ...(args.year ? { year: args.year } : {}) })
  const notes: string[] = ['State and territory figures are read from each agency\'s own annual report, each with its page and quote; OPAX holds a growing set of these reports, not every agency.']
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
  remit: { type:'string', enum:['first_nations'], description:'Commonwealth bodies with a documented remit in First Nations affairs; never identifies the ethnicity of their staff.' },
  latest_per_person: { type:'boolean', description:'remuneration only: select the latest plausible year per person and body before ranking and pagination.' },
  executives_only: { type:'boolean', description:'remuneration only: exclude board and committee fees, retaining subsidiary executives such as Voyages.' },
  highest_per_body: { type:'boolean', description:'remuneration only: retain the highest eligible total at each body, after latest_per_person selection when requested.' },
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
  description: 'Annual reports of Commonwealth, state and territory bodies: executive pay, staffing and spending as each body reported it. A state or territory body (pass its name in body, or jurisdiction nsw, vic, qld, wa, sa, tas, act or nt) returns page-cited figures from the agency\'s own report: head and executive pay, staff, expenses, consultancies. Commonwealth entities and companies come from the Transparency Portal, from 2018-19, with these views: view=remuneration finds named key management personnel with salary, bonuses, super and total (filter body, person, position, year, min_total); view=agency_heads ranks agency heads by reported total in a year; view=bands lists senior executive and other highly paid staff bands for a body; view=profile gives one body\'s expenses, staff headcounts and consultancy spend by year; view=compare ranks bodies by a metric in one year; view=suppliers lists organisations paid under reportable consultancy and non-consultancy contracts (filter organisation, abn, body); view=kmp_counts counts key management personnel rows by body (rows, not distinct people); view=top_by_year gives one body\'s largest key management personnel total in each year (optional position, first_year, last_year). Follow a row\'s record_id for detail. Amounts are as published: remuneration in dollars for the period each person held the role (part-year amounts are not annual salaries); spend in each row\'s stated unit. Keep each body, table, band and year’s published measure separate. agency_reports has more on state and territory reports (operational counts, audits).',
  inputSchema: { type: 'object', additionalProperties: false, properties: PROPS, required: ['view'], examples: EXAMPLES },
  // Ask can name a state or territory; the public schema is unchanged (a state body is still found by its name).
  askInputSchema: { type: 'object', additionalProperties: false, properties: { ...PROPS,
    jurisdiction: { type: 'string', enum: ['federal', ...STATES], description: 'Default federal.' },
  }, required: ['view'], examples: [EXAMPLES[0], EXAMPLES[1], { view: 'profile', body: 'Bendigo Health' }] },
  identifierFields: ['body'],
  validate: args => (args.remit === undefined || args.remit === 'first_nations' && args.view === 'remuneration' && !args.record_id && !STATES.includes(String(args.jurisdiction))) && (!args.latest_per_person && !args.executives_only && !args.highest_per_body || args.view === 'remuneration') && (STATES.includes(String(args.jurisdiction)) ? fiscalYearValid(args.year) && !args.record_id : fiscalYearValid(args.year) && fiscalYearValid(args.first_year) && fiscalYearValid(args.last_year) &&
    (args.view === 'top_by_year' ? !!args.body && !args.year && !args.record_id && (!args.first_year || !args.last_year || String(args.first_year) <= String(args.last_year)) : !args.first_year && !args.last_year) &&
    (args.view !== 'kmp_counts' || !args.record_id && !args.person && !args.position) &&
    (args.view === 'compare' ? !!args.metric && !args.person && !args.position && !args.organisation && !args.abn : !args.metric) &&
    (args.view === 'profile' ? !!args.body || !!args.record_id : true) &&
    (['remuneration', 'bands'].includes(String(args.view)) || !args.person && (!args.position || args.view === 'top_by_year') && args.min_total === undefined) &&
    (args.view !== 'agency_heads' || !args.record_id) &&
    (args.view === 'bands' || !args.band_kind) && (args.view === 'suppliers' || !args.organisation && !args.abn) &&
    (!args.record_id || ['body', 'person', 'position', 'metric', 'organisation', 'abn', 'min_total', 'offset', 'band_kind'].every(k => args[k] === undefined))),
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
    const bodies = matchBodies(ix, args.body).filter(b=>!args.remit||bodyRemit(String(b.name))?.id===args.remit), bodyIds = new Set(bodies.map(b => String(b.id)))
    // In Ask, a body that is not on the Commonwealth Portal is looked for among the state and territory reports. Other callers keep the Commonwealth answer.
    if (args.body && !bodies.length && env.ask && !args.record_id && !args.remit) return stateReports(env, args)
    if (args.body && !bodies.length) return { rows: [], citations: [{ kind: 'export', url: indexUrl, text: `${ix.bodies.length} Commonwealth entities and companies are in the published Transparency Portal projection; none matches "${clip(args.body, 80)}".` }], notes: ['No Commonwealth entity or company on the Transparency Portal matches that name. State and territory agencies are not covered by this tool; some of their annual report figures are in the agency_reports dataset.'], total: 0, snapshot }
    const bodyNote = args.body && bodies.length > 1 ? [`"${clip(args.body, 60)}" matches ${bodies.length} bodies: ${bodies.slice(0, 6).map(b => b.name).join('; ')}${bodies.length > 6 ? '…' : ''}. Use the exact name to narrow.`] : []
    const settled = ix.years.length > 1 ? ix.years[ix.years.length - 2] : latest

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
      const fullRows = picks.map(m => rowOut(env, ix, m.file, m.row, false))
      const rows = fullRows.map(comparisonRow)
      const yearsOf = (b: RecordRow) => span.filter(y => top.get(String(b.id))?.has(y))
      const label = included.length === 1 ? String(base.name) : list(included.map(b => `${b.name} (${fromTo(yearsOf(b))})`))
      const role = args.position ? ` for positions matching "${clip(args.position, 40)}"` : ''
      // One citation: a lead, then one "Name (Position), Body, year annual report: $N total remuneration." sentence per year,
      // so a written answer reads it as a side-by-side comparison and each figure keeps its own person, body and year.
      const yearly = rows.map(r => `${r.name ?? 'Name not published'} (${r.position ?? 'position not published'}), ${r.body}, ${r.year} annual report: ${money(r.total)} total remuneration.`)
      const summary = rows.length ? `Largest key management personnel total remuneration row in each year's table${role}, ${label}, ${fromTo(rows.map(r => String(r.year)))}, shown year by year and never added. ${yearly.join(' ')} Each is the largest single row that year, for the period that person held the role, so the rows can be different people and part-year amounts rather than one person's pay history.` : ''
      const links = fullRows.flatMap(r => { const url = r.report_url ?? r.source_url; return url ? [{ label: `${r.body}, ${r.year} annual report`, url: String(url) }] : [] })
      if (included.length > 1) notes.push(`${list(included.slice(1).map(b => String(b.name)))} ${included.length > 2 ? 'are' : 'is a'} separate Portal ${included.length > 2 ? 'entities' : 'entity'} whose name extends "${base.name}" and whose rows fill years "${base.name}" has none for. The Portal lists them separately; this comparison does not establish that one body succeeded the other.`)
      notes.push('One row per year: the largest published total remuneration among the body\'s key management personnel rows. Table total lines are excluded. Compare years side by side; never add them.')
      notes.push('The comparison includes all pay components and their correction notes. Each row’s follow_up opens the full table and source context.')
      if (span.includes(latest)) notes.push(`${latest} reports are still being tabled.`)
      const missing = span.filter(y => !rows.some(r => r.year === y))
      if (missing.length && rows.length) notes.push(`No key management personnel row with a numeric total for ${missing.join(', ')} in this projection. This does not establish that the body published none.`)
      if (!rows.length) notes.push('No matching key management personnel row in this projection. This does not establish that none was published.')
      const citations: ToolCitation[] = summary ? [{ kind: 'record', url: links[links.length - 1]?.url ?? indexUrl, text: clip(summary, 2400), related: links }] : [{ kind: 'export', url: indexUrl, text: `No key management personnel row with a numeric total matches ${base.name}${role} in ${fromTo(span)}.` }]
      const result = { rows, citations, view: args.view, total: rows.length, offset: 0, next_offset: null, years: span, snapshot, notes: [...bodyNote, ...notes] }
      // The single citation describes every year. Generic row pagination would
      // remove it with the first dropped row, so never silently trim this view.
      if (new TextEncoder().encode(JSON.stringify(result)).length > 13_700) return {
        ...result, rows: [], truncated: true,
        citations: [{ kind: 'export', url: indexUrl, text: `The ${rows.length}-year comparison for ${base.name} exceeds the response limit with its correction evidence. Narrow first_year and last_year to read the complete cited figures.` }],
        notes: [...result.notes, 'No comparison rows were omitted silently: narrow the reporting-year range to fit all figures and correction notes in one response.'],
      }
      return publishedResult(rows, citations, { view: args.view, total: rows.length, offset: 0, next_offset: null, years: span, snapshot, notes: result.notes })
    }

    // Headline rows (profile / compare)
    if (args.view === 'profile' || args.view === 'compare' || (args.record_id && HEADLINE_ID.test(String(args.record_id)))) {
      const headlineOut = (h: RecordRow): RecordRow => {
        const body = ix.byId.get(String(h.body_id)) ?? {}
        const pick = (part: unknown) => { const o = object(part); return Object.keys(o).length ? Object.fromEntries(Object.entries(o).filter(([k]) => !['source_item_id', 'codename', 'source_last_modified'].includes(k))) : null }
        const contracts = (part: unknown) => {
          const value = pick(part)
          if (!value) return null
          const issue = contractCountIssue(value)
          const spending = contractSpending(value)
          if (issue) value.count_note = issue.detail || issue.warning
          if (spending?.differs) value.expenditure_note = spending.detail
          return value
        }
        const sources = ['income_statement', 'consultancy', 'non_consultancy', 'ongoing_staff', 'non_ongoing_staff'].map(k => apiUrl(object(h[k]).codename)).filter(Boolean)
        return { record_id: h.record_id, body: body.name, body_type: body.type, portfolio: object(object(body.reports)[String(h.year)]).portfolio ?? body.portfolio ?? null, year: h.year,
          income_statement: pick(h.income_statement), consultancy: contracts(h.consultancy), non_consultancy: contracts(h.non_consultancy),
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
        // A warning about the scale of a dollar amount does not invalidate the count.
        const part = (h: RecordRow) => object(args.metric === 'consultancy_spend' ? h.consultancy : args.metric === 'non_consultancy_spend' ? h.non_consultancy : {})
        const candidates = ix.headline.filter(h => h.year === year && (!args.body || bodyIds.has(String(h.body_id))) && num(metric.get(h)) != null)
        const flagged = candidates.filter(h => part(h).scale_check)
        const ranked = candidates.filter(h => !part(h).scale_check).sort((a, b) => Number(metric.get(b)) - Number(metric.get(a)))
        if (flagged.length) notes.push(`Left out of this ranking because the published figure looks like dollars entered in a thousands-of-dollars field (shown as published in each body's profile): ${flagged.map(h => `${ix.byId.get(String(h.body_id))?.name} (${metric.get(h)})`).join('; ')}.`)
        total = ranked.length
        picked = ranked.slice(offset, offset + limit).map((h, i) => ({ rank: offset + i + 1, metric: args.metric, value: metric.get(h), unit: metric.unit, ...headlineOut(h) }))
        countText = `${ranked.length} bodies published ${metric.label} for ${year}; ranked highest first.`
        if ((args.metric === 'consultancy_spend' || args.metric === 'non_consultancy_spend') &&
            ranked.some(h => contractSpending(part(h))?.differs)) {
          notes.push('Ranked by published totals. Some differ from new and ongoing contract spending by more than one printed unit. Check expenditure_note and the source table before comparing those figures.')
        }
        if (args.metric === 'consultancy_contracts') {
          countText = `${ranked.length} bodies reported a consultancy contract count for ${year}. Ranked by the published total.`
          if (ranked.some(h => contractCountIssue(object(h.consultancy)))) {
            notes.push('Some published totals differ from the sum of new and ongoing contracts. Check the breakdown and count_note for each affected body.')
          }
        }
        if (!args.year) notes.push(`Defaulted to ${year}, the latest reporting year whose reports have largely been tabled; ${latest} reports are still being tabled.`)
        if (args.metric === 'total_expenses' || args.metric === 'employee_benefits' || args.metric === 'suppliers_expense') notes.push('Departmental statement of comprehensive income only; administered expenses (grants, benefits and other payments an entity administers for the government) are excluded.')
      }
      const citations: ToolCitation[] = [{ kind: 'count', url: indexUrl, text: countText }, ...picked.map(r => {
        const consultancy = object(r.consultancy)
        const other = object(r.non_consultancy)
        const summary = r.metric
          ? `${r.body}, ${r.year}: ${METRIC[r.metric as Metric].label} ${r.value} (${r.unit}), as published in its annual report.`
          : `${r.body}, ${r.year} annual report: departmental total expenses ${object(r.income_statement).total_expenses ?? 'not published'} ($'000); ongoing staff ${r.ongoing_staff ?? 'not published'}, non-ongoing ${r.non_ongoing_staff ?? 'not published'} (headcount); consultancy spend ${consultancy.expenditure_thousands ?? 'not published'} (${consultancy.scale_check ? 'as published, unit unclear' : "$'000 GST inc"}).`
        const text = [
          summary,
          (!r.metric || r.metric === 'consultancy_contracts') && consultancy.count_note && `Consultancy contracts. ${consultancy.count_note}`,
          !r.metric && other.count_note && `Non-consultancy contracts. ${other.count_note}`,
          (!r.metric || r.metric === 'consultancy_spend') && consultancy.expenditure_note && `Consultancy spending. ${consultancy.expenditure_note}`,
          (!r.metric || r.metric === 'non_consultancy_spend') && other.expenditure_note && `Non-consultancy spending. ${other.expenditure_note}`,
        ].filter(Boolean).join(' ')
        return { kind: 'record' as const, url: String(r.full_record_url), text: clip(text, 600) }
      })]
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
    const matches: { file: RecordRow; row: RecordRow }[] = []
    for (const year of years) {
      const file = await yearFile(env, kind, year), tables = object(file.tables)
      for (const r of records(file.rows)) {
        if (args.record_id) { if (r.record_id === args.record_id) matches.push({ file, row: r }); continue }
        const t = object(tables[String(r.table_id)])
        if ((args.body || args.remit) && !bodyIds.has(String(t.body_id))) continue
        if (args.view === 'remuneration' || headRanking) {
          if (r.kind !== 'kmp') continue
          if (args.executives_only && governancePosition(String(r.position),String(t.body))) continue
          if (headRanking && (!isAgencyHead(r.position) || num(r.total) == null)) continue
          if (args.person && !norm(args.person).split(' ').every(word => norm(remunerationName(r.name)).split(' ').includes(word))) continue
          if (args.position && !wordsMatch(args.position, [r.position])) continue
          if (args.min_total !== undefined && !(num(r.total) != null && Number(r.total) >= Number(args.min_total))) continue
        } else if (args.view === 'bands') {
          if (!String(r.kind).endsWith('_band') || args.band_kind === 'senior_executives' && r.kind !== 'senior_executive_band' || args.band_kind === 'highly_paid' && r.kind !== 'highly_paid_band') continue
        } else {
          if (args.organisation && !wordsMatch(args.organisation, [r.organisation])) continue
          if (args.abn && r.abn !== args.abn) continue
        }
        matches.push({ file, row: r })
      }
    }
    if (args.latest_per_person && !args.record_id) {
      const row = (m:typeof matches[number]):RemunerationRecord => ({record_id:String(m.row.record_id),name:remunerationName(m.row.name),body:String(object(object(m.file.tables)[String(m.row.table_id)]).body),position:String(m.row.position),year:String(m.file.year),total:num(m.row.total),checks:Array.isArray(m.row.checks)?m.row.checks.map(String):[]})
      const all=matches.map(row), latest=new Map<string,string>()
      const key=(r:RemunerationRecord)=>[remunerationPersonKey(r.name),norm(r.body)].join('|')
      for(const r of all)if(r.total!=null&&!implausibleRemuneration(r,all)&&r.year>(latest.get(key(r))??''))latest.set(key(r),r.year)
      for(let i=matches.length-1;i>=0;i--)if(all[i].year!==latest.get(key(all[i]))||implausibleRemuneration(all[i],all))matches.splice(i,1)
    }
    if(args.highest_per_body) {
      matches.sort((a,b)=>(num(b.row.total)??-1)-(num(a.row.total)??-1))
      const seen=new Set<string>()
      for(let i=0;i<matches.length;){const m=matches[i],id=String(object(object(m.file.tables)[String(m.row.table_id)]).body_id);if(seen.has(id))matches.splice(i,1);else{seen.add(id);i++}}
    }
    if ((args.view === 'remuneration' || headRanking) && !args.record_id) matches.sort((a, b) =>
      (args.person ? String(b.file.year).localeCompare(String(a.file.year)) : 0) || (num(b.row.total) ?? -1) - (num(a.row.total) ?? -1))
    // Supplier tables can contain dollars in a thousands column. Retain source
    // order within each year instead of ranking across uncertain units.
    if (args.view === 'suppliers' && !args.record_id && !args.body) matches.sort((a, b) => String(b.file.year).localeCompare(String(a.file.year)))
    const ranked = headRanking ? matches.filter(m => m.file.year === headYear) : matches
    const picked = ranked.slice(offset, offset + limit).map((m,i): AnnualReportResultRow => {
      const row = rowOut(env, ix, m.file, m.row, !!args.record_id)
      if (!headRanking) return row
      const id = String(object(object(m.file.tables)[String(m.row.table_id)]).body_id)
      const report = object(ix.byId.get(id)?.reports)[headYear]
      // Match the report catalogue's body-year slug so voice can link the individual report.
      const slug = id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
      return { ...row, rank: offset+i+1, ranking_year: headYear, historical: false, latest_complete: !args.year,
        ...(report && slug ? { opax_url: siteUrl(env, '/report/annual-report-' + slug + '-' + headYear) } : {}) }
    })
    if (headRanking && !args.year && offset === 0 && ranked.length) {
      // A historical outlier is context, never a competitor in the current-year ranking.
      const older = matches.find(m => String(m.file.year) < headYear && Number(m.row.total) > Number(ranked[0].row.total) * 1.25)
      if (older) picked.push({...rowOut(env, ix, older.file, older.row, false),ranking_year:headYear,historical:true})
    }
    const scope = ['body', 'remit', 'person', 'position', 'year', 'organisation', 'abn', 'min_total', 'band_kind'].filter(k => args[k] !== undefined).map(k => `${k} ${args[k]}`).join(', ') || 'all bodies'
    const what = args.view === 'remuneration' ? 'key management personnel rows' : args.view === 'bands' ? 'remuneration band rows' : 'supplier rows'
    const count: ToolCitation = { kind: 'count', url: indexUrl, text: `${matches.length} ${what} match ${scope} in reporting years ${years.join(', ') || 'none'} of the published Transparency Portal projection (snapshot ${snapshot}).` }
    if (headRanking) {
      count.text = `${ranked.length} published agency-head remuneration rows for ${headYear}, ranked by total remuneration, highest first.${!args.year ? ` This is the latest reporting year whose reports have largely been tabled in this snapshot; ${latest} reports are still being tabled.` : ''}`
      notes.push('Agency heads only, excluding deputies, assistants and functional chiefs. Published total remuneration for the period in the role, not necessarily an annual salary. Any materially larger older row is labelled separately with its year and published component caveats.')
    }
    if (args.remit) notes.push('These are executives at bodies whose remit is First Nations affairs, not a list of First Nations people. OPAX does not record whether a person is Aboriginal or Torres Strait Islander. Latest-per-person selection takes place before ranking and pagination. When highest_per_body is true, compare the best-paid executive at each body, rather than an exhaustive ranking of all individuals.');
    if (args.view === 'remuneration') notes.push(`One row per person per reporting year as the entity published it; a person who held a role for part of the year shows the part-year amount, and a person can appear for more than one body or year. Sorted ${args.person ? 'by reporting year, latest first, then total remuneration' : 'by total remuneration, highest first'}.`)
    if (args.view === 'bands') notes.push('Each band row is a count of people and their average remuneration components. The averages are per person in that band.')
    if (args.view === 'suppliers') notes.push('Bodies list their largest recipients of reportable contract expenditure, GST inclusive. These are not complete payment lists and do not identify the work. Tables for 2020-21 use dollars. Later tables are labelled in thousands of dollars but some figures may be in dollars. Check the source unit before comparing or converting amounts. Do not add or rank across uncertain units.')
    const span = args.view === 'suppliers' ? ix.coverage.suppliers : args.view === 'bands' ? ix.coverage.bands : ix.coverage.remuneration
    if (args.year && !span.includes(String(args.year))) notes.push(`${args.view === 'suppliers' ? 'Organisations paid' : args.view === 'bands' ? 'Remuneration bands' : 'Key management personnel'} are covered for ${fromTo(span)}; the Portal published no such table for ${args.year}.`)
    if (!matches.length) notes.push(`No matching row in this projection. This does not establish that no such person, band or payment exists: coverage is ${fromTo(span)}, the latest year's reports are still being tabled, and an entity that did not publish a table is not listed.`)
    const remits=new Map<string,string[]>()
    if(args.remit)for(const b of bodies){const remit=bodyRemit(String(b.name));if(remit)remits.set(remit.source,[...(remits.get(remit.source)??[]),String(b.name)])}
    const remitCitations:ToolCitation[]=[...remits].map(([url,names])=>({kind:'record',url,text:`${names.join('; ')}: Commonwealth bodies whose remit is First Nations affairs. This describes the institutions, not the identity of any person.`}))
    const meta = { view: args.view, total: ranked.length, offset,
      next_offset: offset + Math.min(limit,ranked.length-offset) < ranked.length ? offset + limit : null, years: headRanking ? [headYear] : years, snapshot, notes: [...bodyNote, ...notes] }
    let citations = [count, ...remitCitations, ...picked.map(r => citeRow(r))]
    // Dense corrected pages retain their complete rows, structured components
    // and source evidence before shortening repeated citation prose.
    const overBudget = () => new TextEncoder().encode(JSON.stringify({ ...meta, rows: picked, citations })).length > 13_700
    if (overBudget()) citations = [count, ...remitCitations, ...picked.map(r => citeRow(r, true))]
    if (overBudget() && !args.record_id && picked.length > 1) {
      // The detail follow-up retains table metadata. Keep every displayed
      // component, raw cell, correction note and exact source reference here.
      for (const row of picked) if (row.kind === 'kmp')
        for (const field of ['body_type', 'table', 'licence', 'entity_as_published', 'full_record_url', 'report_url']) delete row[field]
    }
    return publishedResult(picked, citations, meta)
  },
}
