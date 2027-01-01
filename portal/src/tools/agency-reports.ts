/** Figures read from Commonwealth, state and territory agency annual report PDFs (public/agency-reports). */
import { agencyFigureAnchor, scanSource } from '../agency-report-figures.ts'
import { clip, fold, siteUrl } from './record-common'
import { object, publishedResult, records, sourceUrl, wordsMatch, type RecordRow } from './published-records'
import { readToolAsset, type ToolCitation, type ToolDefinition, type ToolEnv, type ToolInputSchema } from './types'

const VIEWS = ['coverage', 'documents', 'facts'] as const
const JURISDICTIONS = ['Cth', 'NSW', 'Vic', 'Qld', 'WA', 'SA', 'Tas', 'ACT', 'NT'] as const
const HOUSE: Record<string, string> = { federal: 'Cth', cth: 'Cth', commonwealth: 'Cth', nsw: 'NSW', vic: 'Vic', victoria: 'Vic', qld: 'Qld', queensland: 'Qld', wa: 'WA', sa: 'SA', tas: 'Tas', tasmania: 'Tas', act: 'ACT', nt: 'NT' }
const jurisdictionCode = (v: unknown): string | undefined => v == null || v === '' ? undefined : HOUSE[String(v).toLowerCase()] ?? String(v)
// pay, then workforce, then money, then operations; single consultancies last
const METRICS = ['head_remuneration', 'named_remuneration', 'executive_count', 'executive_band', 'executive_remuneration_total', 'executive_average_remuneration',
  'staff_headcount', 'staff_fte', 'total_expenses', 'total_income', 'employee_expenses', 'expense_category', 'net_result', 'consultancy_total', 'funding_received', 'funding_approved', 'funding_approved_total', 'grant_expenditure', 'funding_distributed_total', 'funding_distributed',
  'matters_received', 'investigations_commenced', 'investigations_finalised', 'public_hearings', 'referrals_to_prosecution', 'recommendations_made', 'operational_other', 'consultancy'] as const
const GROUPS: Record<string, readonly string[]> = {
  pay: ['head_remuneration', 'named_remuneration', 'executive_count', 'executive_band', 'executive_remuneration_total', 'executive_average_remuneration'],
  staff: ['staff_headcount', 'staff_fte'],
  finance: ['total_expenses', 'total_income', 'employee_expenses', 'expense_category', 'net_result', 'consultancy_total', 'consultancy', 'funding_received', 'funding_approved', 'funding_approved_total', 'grant_expenditure', 'funding_distributed_total', 'funding_distributed'],
  operations: ['matters_received', 'investigations_commenced', 'investigations_finalised', 'public_hearings', 'referrals_to_prosecution', 'recommendations_made', 'operational_other'],
}
const UNIT: Record<string, string> = { dollars: 'dollars', thousands_of_dollars: "$'000", millions_of_dollars: '$ million', people: 'people', fte: 'full-time equivalent', count: 'count', percent: 'per cent', days: 'days' }
const SCALE: Record<string, number> = { thousands_of_dollars: 1e3, millions_of_dollars: 1e6 }
const EDITION: Record<string, string> = { current: 'current edition', current_corrected: 'current edition, corrected copy', prior_edition: 'earlier edition (latest verified)', archived: 'archived edition', statutory_companion: 'statutory companion document', statutory_return: 'statutory return' }
const NOTE = 'Each figure is quoted from the report with its page; units, labels and definitions differ between reports, so check the unit and label before comparing agencies. Nothing here is an allegation or a finding about any person.'
const STOP = new Set(['of', 'and', 'the', 'for', 'nsw', 'new', 'south', 'wales'])

const norm = (v: unknown) => fold(v).replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** "Independent Broad-based Anti-corruption Commission" -> "ibac" */
const acronym = (name: unknown) => norm(String(name).replace(/-/g, ' ')).split(' ').filter(w => w && !STOP.has(w)).map(w => w[0]).join('')

async function index(env: ToolEnv) {
  const data = object(await readToolAsset(env, '/agency-reports/index.json')), meta = object(data.meta)
  const documents = records(data.documents)
  if (!documents.length || typeof meta.snapshot_at !== 'string') throw new Error('Agency report projection unavailable')
  return { meta, documents }
}
type Index = Awaited<ReturnType<typeof index>>

async function factsFor(env: ToolEnv, jur: string): Promise<RecordRow[]> {
  if (!(JURISDICTIONS as readonly string[]).includes(jur)) return []
  const data = object(await readToolAsset(env, `/agency-reports/facts-${jur.toLowerCase()}.json`))
  if (data.jurisdiction !== jur) throw new Error('Agency report facts unavailable')
  return records(data.facts)
}

/** A state or territory named anywhere in an agency phrase ("Auditor-General Victoria", "Western Australian Legal Aid"). */
const PLACE: [RegExp, string][] = [[/\b(?:new south wales|nsw)\b/, 'NSW'], [/\b(?:victorian?|vic)\b/, 'Vic'], [/\b(?:queensland|qld)\b/, 'Qld'], [/\b(?:western australian?|wa)\b/, 'WA'], [/\b(?:south australian?|sa)\b/, 'SA'],
  [/\b(?:tasmanian?|tas)\b/, 'Tas'], [/\b(?:australian capital territory|act)\b/, 'ACT'], [/\b(?:northern territory|nt)\b/, 'NT'], [/\b(?:commonwealth|federal|cth)\b/, 'Cth']]

/** Documents for an agency name or acronym ("NSW ICAC", "DPC", "Auditor-General Victoria"), a jurisdiction, a year and a report id. */
function matchDocuments(ix: Index, args: Record<string, unknown>): RecordRow[] {
  const jur = jurisdictionCode(args.jurisdiction), q = args.agency ? String(args.agency) : ''
  const scoped = (j: string | undefined) => ix.documents.filter(d => (!j || d.jurisdiction === j) && (!args.year || d.reporting_year === args.year) && (!args.report_id || d.id === args.report_id))
  const named = (pool: RecordRow[], phrase: string) => {
    // A place can also be part of the full name, as in Victorian Collaborative Centre.
    const n = norm(phrase), names = new Set([n, norm(q)])
    const exact = pool.filter(d => names.has(norm(d.agency)) || acronym(d.agency) === n.replace(/ /g, ''))
    // A related body can locate a document. Its name cannot establish who reported a figure.
    const related = pool.flatMap<RecordRow>(d => {
      if (!Array.isArray(d.related_bodies) || exact.includes(d)) return []
      const name = d.related_bodies.find(body => names.has(norm(body)))
      return name ? [{ ...d, matched_related_body: name }] : []
    })
    if (related.length) return [...exact.sort(newestReport), ...related.sort(newestReport)]
    return exact.length ? exact : pool.filter(d => wordsMatch(n, [norm(d.agency)]))
  }
  if (!q) return scoped(jur)
  // A place in the name is the jurisdiction ("NSW ICAC", "Auditor-General Victoria", "Victorian Department of Health"):
  // the rest of the name is looked for there first, so a short code never matches inside another word.
  const place = PLACE.find(([re]) => re.test(norm(q)))
  if (place) {
    const rest = norm(q).replace(place[0], ' ').replace(/\s+/g, ' ').trim()
    const local = rest ? named(scoped(jur ?? place[1]), rest) : scoped(jur ?? place[1])
    if (local.length) return local
  }
  // Otherwise the name as given, where the place is part of the agency's own name.
  return named(scoped(jur), q).filter(d => !place || jur || d.jurisdiction === place[1] || norm(d.agency).split(' ').some(w => place[0].test(w)))
}

// The export is oldest first. Keep the annual report ahead of separate returns for the same year.
function newestReport(a: RecordRow, b: RecordRow) {
  const current = (d: RecordRow) => Number(d.edition === 'current' || d.edition === 'current_corrected')
  return String(b.reporting_year).localeCompare(String(a.reporting_year)) || current(b) - current(a)
}

/** The reporting years the returned figures cover, as dates: 2025-26 is 1 July 2025 to 30 June 2026; a calendar-year report is that year. */
function reportingPeriod(rows: RecordRow[], snapshot: unknown) {
  const spans = rows.map(r => /^(\d{4})(-\d{2})?$/.exec(String(r.reporting_year))).filter((m): m is RegExpExecArray => !!m)
    .map(m => m[2] ? [`${m[1]}-07-01`, `${Number(m[1]) + 1}-06-30`] : [`${m[1]}-01-01`, `${m[1]}-12-31`])
  if (spans.length !== rows.length) return { since: null, until: null, as_of: null, note: 'Reporting years of the returned figures are not all recorded.' }
  return { since: spans.map(s => s[0]).sort()[0], until: spans.map(s => s[1]).sort().at(-1)!, as_of: typeof snapshot === 'string' ? snapshot.slice(0, 10) : null, note: 'Reporting years of the returned annual report figures.' }
}
const docTitle = (d: RecordRow) => `${d.agency} (${d.jurisdiction}) ${d.reporting_year} ${d.kind}`
function docRow(env: ToolEnv, d: RecordRow): RecordRow {
  return { report_id: d.id, agency: d.agency, jurisdiction: d.jurisdiction, reporting_year: d.reporting_year, kind: d.kind, edition: d.edition, edition_label: EDITION[String(d.edition)] ?? d.edition,
    ...(d.matched_related_body ? { matched_related_body: d.matched_related_body } : {}),
    ...(d.edition_note ? { edition_note: d.edition_note } : {}), status: d.status, facts: d.facts, not_found: d.not_found, pages: d.pages,
    ...(d.tabled ? { tabled: d.tabled } : {}),
    ...(d.file_note ? { file_note: clip(d.file_note, 400) } : {}),
    source_url: sourceUrl(d.source_url), catalogue_url: sourceUrl(d.catalogue_url), ...(d.text_source ? { text_source: d.text_source } : {}),
    ...(d.companion_of ? { companion_of: d.companion_of } : {}), ...(Array.isArray(d.companions) && d.companions.length ? { companions: d.companions } : {}),
    ...(d.integrity_record ? { integrity_record: d.integrity_record, integrity_follow_up: { tool: 'integrity_reports', view: 'report', record_id: object(d.integrity_record).record_id } } : {}),
    ...(d.portal_body_id ? { portal_body_id: d.portal_body_id, portal_follow_up: { tool: 'annual_reports', body: d.portal_body_id } } : {}),
    ...(d.rights_note ? { rights_note: clip(d.rights_note, 400) } : {}),
    full_record_url: siteUrl(env, '/agency-reports/index.json'),
    ...(Number(d.facts) ? { follow_up: { view: 'facts', report_id: d.id } } : {}) }
}
// Keep publisher citations and export URLs intact. Only a single-row result
// identifies one OPAX page to open, including a single catalogue entry.
function reportLink(env: ToolEnv, rows: RecordRow[]) {
  if (rows.length !== 1) return {}
  const { report_id, fact_id } = rows[0]
  if (typeof report_id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(report_id)) return {}
  const id = agencyFigureAnchor(report_id, fact_id)
  return { opax_url: siteUrl(env, `/report/agency-report-${report_id}${id ? '#' + id : ''}`) }
}
function docCite(d: RecordRow): ToolCitation {
  if (d.status === 'catalogue_only') {
    const paper = object(d.tabled)
    return { kind: 'record', url: String(sourceUrl(d.catalogue_url)),
      text: clip(`SA Parliament listed ${docTitle(d)} on ${paper.date}. Search for “${paper.title}” in tabled papers. OPAX holds only the catalogue entry.`, 600) }
  }
  const read = d.status === 'read'
    ? `OPAX read ${d.facts} ${Number(d.facts) === 1 ? 'figure' : 'figures'} from it, each quoted with its page.`
    : d.status === 'not_read_no_text' ? 'The file is a scan without a text layer, so OPAX has not read figures from it.' : 'OPAX has not read figures from it.'
  const scan = d.text_source === 'ocr' ? ' OPAX used on-device OCR for scanned pages. Each OCR figure records how it was checked.' : ''
  const links = [d.matched_related_body ? `OPAX lists ${d.matched_related_body} as a related body.` : '',
    d.integrity_record ? 'Its findings and recommendations, if any, are in the integrity reports dataset.' : '',
    d.portal_body_id ? 'Its pay, staffing and finance figures are in the Transparency Portal annual reports dataset.' : ''].filter(Boolean).join(' ')
  return { kind: 'record', url: String(sourceUrl(d.source_url)), text: clip(`The ${docTitle(d)}, ${EDITION[String(d.edition)] ?? d.edition}${d.edition_note ? ` (${d.edition_note.toString().replace(/\.$/, '')})` : ''}, ${d.pages} pages. ${read}${scan} ${links}`, 600) }
}

const extras = (f: RecordRow) => [f.name ? `${f.name}${f.position ? `, ${f.position}` : ''}` : '', f.band ? `band ${f.band}` : '', f.counterparty ? `${f.counterparty}${f.purpose ? ` (${clip(f.purpose, 120)})` : ''}` : ''].filter(Boolean).join('; ')
function factRow(f: RecordRow): RecordRow {
  return { fact_id: f.id, report_id: f.report_id, agency: f.agency, jurisdiction: f.jurisdiction, reporting_year: f.reporting_year, edition: f.edition, metric: f.metric,
    label: f.label, column: f.column ?? null, value: f.value ?? null, value_as_published: f.value_as_published, unit: f.unit, period: f.period ?? null,
    ...Object.fromEntries(['name', 'position', 'band', 'counterparty', 'purpose', 'note'].filter(k => f[k]).map(k => [k, clip(f[k], 300)])),
    page: f.page, quote: f.quote, ...(f.extraction ? { extraction: f.extraction } : {}), source_url: sourceUrl(f.source_url) }
}
/** One plain sentence: who, which report and page, then the quote that holds the figure. */
function factCite(f: RecordRow): ToolCitation {
  const category = f.metric === 'employee_expenses' || f.metric === 'expense_category'
  const what = [category ? 'expense category' : '', extras(f), !f.counterparty && f.purpose ? clip(f.purpose, 120) : '', f.column ? `column "${f.column}"` : '', f.period ? String(f.period) : ''].filter(Boolean).join(', ')
  const source = scanSource(f.extraction)
  const scan = source ? ` (a scanned page, read by on-device OCR${source === 'image-checked' ? ' and checked against the page image' : ''})` : ''
  return { kind: 'record', url: String(f.source_url), text: clip(`The ${f.agency} (${f.jurisdiction}) ${f.reporting_year} report, page ${f.page}${scan}, prints ${f.value_as_published} (${UNIT[String(f.unit)] ?? f.unit}) under "${clip(f.label, 140)}"${what ? `, ${what}` : ''}: "${f.quote}"`, 800) }
}

/** Queensland Audit Office reports to parliament (public/audit): the list, or one report's recommendations in the QAO's words. */
async function audits(env: ToolEnv, args: Record<string, unknown>) {
  const manifest = object(await readToolAsset(env, '/audit/manifest.json')), listUrl = siteUrl(env, '/audit')
  const index = records(object(await readToolAsset(env, '/audit/index.json')).records)
  if (!index.length) throw new Error('Audit report index unavailable')
  const offset = Number(args.offset) || 0, limit = Number(args.limit) || 6
  const NOTES = ['Source: Queensland Audit Office reports to parliament (CC BY 4.0).']
  const base = (r: RecordRow): RecordRow => ({ report_id: r.id, title: r.title, report_label: r.report_label, year: r.year, tabled_date: r.tabled_date ?? null, sectors: r.sectors, entities: r.entities,
    opax_url: siteUrl(env, `/audit/${r.id}`), source_url: sourceUrl(r.canonical_url), has_responses: r.has_responses === true })
  const lead = (r: RecordRow) => `Queensland Audit Office ${r.report_label}, "${r.title}"${r.tabled_date ? `, tabled ${r.tabled_date}` : ''}${Array.isArray(r.entities) && r.entities.length ? `, about ${clip(r.entities.join('; '), 200)}` : ''}`
  if (args.report_id) {
    const chunk = object(records(manifest.chunks)[Number(object(manifest.lookup)[String(args.report_id)])])
    const report = typeof chunk.path === 'string' ? records(object(await readToolAsset(env, chunk.path)).records).find(r => r.id === args.report_id) : undefined
    if (!report) return { rows: [], citations: [{ kind: 'export' as const, url: listUrl, text: `OPAX holds ${index.length} Queensland Audit Office reports; none has the id "${clip(args.report_id, 60)}".` }], notes: NOTES, total: 0 }
    const held = object(report.licence).body_skipped ? [] : records(report.recommendations)
    const url = String(siteUrl(env, `/audit/${report.id}`))
    const picked = held.slice(offset, offset + limit)
    const rows = picked.map(rec => ({ ...base(report), recommendation: rec.number ?? null, text: clip(rec.text, 1500) }))
    const cites: ToolCitation[] = [{ kind: 'record', url, text: `${lead(report)}: ${held.length ? `${held.length} ${held.length === 1 ? 'recommendation' : 'recommendations'} in the Queensland Audit Office's words` : 'its recommendations are not reproduced here; read them on the Queensland Audit Office page'}.` },
      ...picked.map(rec => ({ kind: 'record' as const, url, text: clip(`${report.report_label}, "${report.title}", recommendation${rec.number == null ? '' : ' ' + rec.number}: ${rec.text}`, 900) }))]
    return publishedResult(rows.length ? rows : [base(report)], cites, { view: 'audits', total: held.length, offset, next_offset: offset + picked.length < held.length ? offset + picked.length : null, notes: [...NOTES, 'A recommendation is the audit office\'s advice to the entity, in its own words; an entity\'s response is on the report page.'] })
  }
  // Every word first ("prisons" also finds "prisoners": words are compared by their first five letters); then any word, best match first.
  const stems = norm(args.query ?? '').split(' ').filter(w => w.length > 2 && !STOP.has(w)).map(w => w.slice(0, 5))
  const hits = (r: RecordRow) => { const text = norm([r.title, r.sectors, r.entities].flat().join(' ')); return stems.filter(w => text.includes(w)).length }
  const scoped = index.filter(r => (!args.year || String(r.year) === args.year || String(r.year).startsWith(String(args.year).slice(0, 4))) && (!args.agency || wordsMatch(args.agency, [r.entities, r.title])))
  const every = scoped.filter(r => hits(r) === stems.length)
  const matched = (every.length ? every : scoped.filter(r => hits(r) > 0))
    .sort((a, b) => hits(b) - hits(a) || String(b.tabled_date ?? '').localeCompare(String(a.tabled_date ?? '')))
  const picked = matched.slice(offset, offset + limit)
  const cites: ToolCitation[] = [{ kind: 'count', url: listUrl, text: `OPAX holds ${index.length} Queensland Audit Office reports to parliament; ${matched.length} ${matched.length === 1 ? 'matches' : 'match'}${args.query ? ` "${clip(args.query, 60)}"` : ''}${args.agency ? ` for ${clip(args.agency, 60)}` : ''}${args.year ? ` in ${args.year}` : ''}, newest first.` },
    ...picked.map(r => ({ kind: 'record' as const, url: String(siteUrl(env, `/audit/${r.id}`)), text: `${lead(r)}.` }))]
  return publishedResult(picked.map(r => ({ ...base(r), follow_up: { view: 'audits', report_id: r.id } })), cites, { view: 'audits', total: matched.length, offset, next_offset: offset + picked.length < matched.length ? offset + picked.length : null,
    notes: [...NOTES, ...(matched.length ? ['Pass a row\'s report_id for its recommendations.'] : ['No report title, sector or entity matches. Try one or two plain words, such as "prisons" or "hospital".'])] })
}

const PROPS: ToolInputSchema['properties'] = {
  view: { type: 'string', enum: [...VIEWS] },
  agency: { type: 'string', minLength: 2, maxLength: 160, description: 'Name or acronym, e.g. "NSW Ombudsman".' },
  jurisdiction: { type: 'string', enum: [...Object.keys(HOUSE), ...JURISDICTIONS] },
  year: { type: 'string', pattern: '^\\d{4}(?:-\\d{2})?$', description: 'Reporting year as YYYY–YY (with a hyphen) or YYYY for a calendar year.' },
  metric: { type: 'string', enum: [...METRICS] },
  group: { type: 'string', enum: Object.keys(GROUPS) },
  query: { type: 'string', minLength: 2, maxLength: 160 },
  report_id: { type: 'string', pattern: '^[a-z0-9][a-z0-9-]{2,200}$' },
  limit: { type: 'integer', minimum: 1, maximum: 10 }, offset: { type: 'integer', minimum: 0, maximum: 100000 },
}
const EXAMPLES = [{ view: 'facts', agency: 'Department of Premier and Cabinet', group: 'pay' }, { view: 'facts', jurisdiction: 'NSW', metric: 'head_remuneration' }, { view: 'documents', jurisdiction: 'Vic' }]

export const tool: ToolDefinition = {
  name: 'agency_reports',
  description: 'State and territory agency annual reports (departments, health services, water corporations, integrity commissions, ombudsmen and other statutory bodies): figures read from each report with page and quote. view=facts gives executive and agency-head pay, staff numbers, expenses, income, consultancies, funding received, approvals, grant expenses, payments and oversight counts (complaints, investigations): pass agency and/or jurisdiction with group or metric; rank=highest ranks agencies by a metric. view=documents and view=coverage list what is held. view=audits searches Queensland Audit Office reports to parliament (query words, agency, year) and, with report_id, gives a report\'s recommendations. Commonwealth entities: annual_reports.',
  inputSchema: { type: 'object', additionalProperties: false, properties: PROPS, required: ['view'], examples: EXAMPLES },
  // Ask also reads Queensland audit reports and ranks a metric across agencies; the public schema is unchanged.
  askInputSchema: { type: 'object', additionalProperties: false, properties: { ...PROPS,
    view: { type: 'string', enum: [...VIEWS, 'audits'] },
    jurisdiction: { type: 'string', enum: ['federal', 'nsw', 'vic', 'qld', 'wa', 'sa', 'tas', 'act', 'nt'] },
    query: { type: 'string', minLength: 2, maxLength: 160, description: 'Words in a figure\'s label, name, funder, recipient or position, or in an audit report\'s title, sector or entity.' },
    rank: { type: 'string', enum: ['highest', 'lowest'], description: 'facts: order by value, for the largest or smallest figure across agencies.' },
  }, required: ['view'], examples: [EXAMPLES[0], { view: 'facts', jurisdiction: 'Vic', metric: 'head_remuneration', rank: 'highest' }, { view: 'audits', query: 'hospital' }] },
  validate: args => args.view === 'facts' || ['metric', 'group', 'rank'].every(k => args[k] === undefined) && (args.view === 'audits' || args.query === undefined),
  stepLabel: args => ({ label: 'Checking agency annual reports', arg: clip(args.agency ?? args.metric ?? args.group ?? args.jurisdiction ?? args.view, 40) }),
  async handler(env, args) {
    if (args.view === 'audits') return audits(env, args)
    const ix = await index(env)
    const offset = Number(args.offset) || 0, limit = Number(args.limit) || 6
    const snapshot = ix.meta.snapshot_at, indexUrl = siteUrl(env, '/agency-reports/index.json')
    const counts = object(ix.meta.counts)

    if (args.view === 'coverage') {
      const by = object(counts.by_jurisdiction)
      const rows = Object.entries(by).map(([jur, c]) => {
        const agencies = [...new Set(ix.documents.filter(d => d.jurisdiction === jur).map(d => String(d.agency)))]
        return {
          jurisdiction: jur, documents: Number(object(c).documents), agencies: Number(object(c).agencies), facts: Number(object(c).facts),
          agencies_list: agencies.slice(0, 10), agencies_list_truncated: agencies.length > 10, full_record_url: indexUrl,
        }
      })
      const cites: ToolCitation[] = [{ kind: 'count', url: indexUrl, text: `OPAX indexes ${counts.documents} annual report records, including ${counts.catalogue_only ?? 0} catalogue entries. It has read ${counts.facts} figures from ${counts.documents_read} of them, each quoted with its page (intake as at ${snapshot}).` },
        ...rows.map(r => ({ kind: 'count' as const, url: indexUrl, text: `${r.jurisdiction}: ${r.documents} ${r.documents === 1 ? 'document' : 'documents'} from ${r.agencies} ${r.agencies === 1 ? 'agency' : 'agencies'}, with ${r.facts} figures.` }))]
      return publishedResult(rows, cites, { view: 'coverage', total: rows.length, offset: 0, snapshot, notes: ['Coverage shows the reports held in OPAX. Each row shows up to ten agency names, with the full list in its linked index. Commonwealth entities on the Transparency Portal are covered by annual_reports.'] })
    }

    const matches = matchDocuments(ix, args)
    // Decide which names match once. Falling back to a word match for facts
    // could silently pass a parent agency's figures off as the related body's.
    const docs = args.view === 'facts' ? matches.filter(d => !d.matched_related_body) : matches
    const cthHint = 'Commonwealth entities and companies are covered in full by annual_reports (Transparency Portal); this dataset holds only a few Commonwealth PDFs.'
    if (!docs.length) {
      const related = matches[0]?.matched_related_body
      if (related) {
        const text = `OPAX lists "${related}" as a related body. Figures belong to the agencies that published the reports.`
        return { rows: [], citations: [{ kind: 'export', url: indexUrl, text }], total: 0, snapshot,
          notes: ['Use view=documents to identify the issuer, then request its figures by report_id.'] }
      }
      // Say what is held for the place asked about, so the answer can name it.
      const where = jurisdictionCode(args.jurisdiction) ?? PLACE.find(([re]) => re.test(norm(args.agency ?? '')))?.[1]
      const held = where ? [...new Set(ix.documents.filter(d => d.jurisdiction === where).map(d => String(d.agency)))] : []
      const text = `OPAX holds annual report documents from ${counts.agencies} agencies; none matches${args.agency ? ` "${clip(args.agency, 80)}"` : ''}${args.jurisdiction ? ` in ${jurisdictionCode(args.jurisdiction)}` : ''}${args.year ? ` for ${args.year}` : ''}.`
        + (held.length ? ` For ${where} it holds reports from ${held.length} ${held.length === 1 ? 'agency' : 'agencies'}${held.length > 12 ? ', including' : ':'} ${held.slice(0, 12).join('; ')}.` : '')
      return { rows: [], citations: [{ kind: 'export', url: indexUrl, text: clip(text, 900) }], notes: ['No matching document. This does not mean the agency publishes no annual report: OPAX holds a growing set (view=coverage lists it).', ...(jurisdictionCode(args.jurisdiction) === 'Cth' || !args.jurisdiction ? [cthHint] : [])], total: 0, snapshot }
    }

    const singleAgency = args.agency && docs.every(d => d.agency === docs[0].agency && d.jurisdiction === docs[0].jurisdiction)
    if (args.view === 'documents') {
      if (singleAgency) docs.sort(newestReport)
      const rows = docs.slice(offset, offset + limit).map(d => docRow(env, d))
      const cites: ToolCitation[] = [{ kind: 'count', url: indexUrl, text: `OPAX indexes ${docs.length} matching agency annual report ${docs.length === 1 ? 'record' : 'records'} (intake as at ${snapshot}).` }, ...docs.slice(offset, offset + limit).map(docCite)]
      const notes = [NOTE]
      if (docs.some(d => d.status !== 'catalogue_only' && d.edition !== 'current')) notes.push('Earlier editions are the latest verified for the agency. Archived editions have a newer report in the collection. Companion documents and statutory returns are separate documents.')
      if (docs.some(d => d.portal_body_id)) notes.push(cthHint)
      return publishedResult(rows, cites, { view: 'documents', ...reportLink(env, rows), total: docs.length, offset, next_offset: offset + rows.length < docs.length ? offset + rows.length : null, snapshot, notes })
    }

    // facts
    const ids = new Set(docs.map(d => String(d.id)))
    const wanted = args.metric ? [String(args.metric)] : args.group ? GROUPS[String(args.group)] : null
    const all: RecordRow[] = []
    for (const jur of [...new Set(docs.map(d => String(d.jurisdiction)))]) {
      const facts = (await factsFor(env, jur)).filter(f => ids.has(String(f.report_id)))
      // Where a report prints the agency head's pay and, on the same page, the same figure against a name, the head's
      // figure carries that name and the two are one row.
      const same = (f: RecordRow) => `${f.report_id}|${f.page}|${f.value_as_published}`
      const named = new Map(facts.filter(f => f.metric === 'named_remuneration' && f.name).map(f => [same(f), f]))
      for (const raw of facts) {
        const twin = raw.metric === 'head_remuneration' && !raw.name ? named.get(same(raw)) : undefined
        const f = twin ? { ...raw, name: twin.name, ...(twin.position ? { position: twin.position } : {}) } : raw
        if (wanted && !wanted.includes(String(f.metric))) continue
        if (args.query && !wordsMatch(args.query, [f.label, f.column, f.band, f.name, f.position, f.counterparty, f.purpose, f.note])) continue
        all.push({ ...f, jurisdiction: jur })
      }
    }
    // Where both the head's figure and its named twin are in the result, the head's row (which now carries the name) stands for both.
    const headKeys = new Set(all.filter(f => f.metric === 'head_remuneration').map(f => `${f.report_id}|${f.page}|${f.value_as_published}`))
    for (let i = all.length - 1; i >= 0; i--) if (all[i].metric === 'named_remuneration' && headKeys.has(`${all[i].report_id}|${all[i].page}|${all[i].value_as_published}`)) all.splice(i, 1)
    const order = (m: unknown) => (METRICS as readonly string[]).indexOf(String(m))
    all.sort((a, b) => order(a.metric) - order(b.metric) || String(a.agency).localeCompare(String(b.agency)) || Number(a.page) - Number(b.page))
    if (singleAgency && !args.rank) all.sort(newestReport)
    // A ranking compares like with like: numeric values in one base unit, largest or smallest first; bands and words go last.
    if (args.rank) {
      // A printed band ("$640,000–$649,999") is placed by its lower bound.
      const printed = (f: RecordRow) => { const m = /\d[\d,]*(?:\.\d+)?/.exec(String(f.value_as_published ?? '')); return m ? Number(m[0].replace(/,/g, '')) : NaN }
      const scaled = (f: RecordRow) => { const v = typeof f.value === 'number' ? f.value : printed(f); return Number.isFinite(v) ? v * (SCALE[String(f.unit)] ?? 1) : null }
      const sign = args.rank === 'lowest' ? 1 : -1
      all.sort((a, b) => { const x = scaled(a), y = scaled(b); return x == null ? (y == null ? 0 : 1) : y == null ? -1 : sign * (x - y) })
      // One row an agency for a ranked metric: its leading figure (a report can print the same measure more than once).
      if (args.metric) { const seen = new Set<string>(); for (let i = 0; i < all.length; i++) { const key = `${all[i].jurisdiction}|${all[i].agency}`; if (seen.has(key)) all.splice(i--, 1); else seen.add(key) } }
    }
    const picked = all.slice(offset, offset + limit)
    const rows = picked.map(factRow)
    const notFound = docs.filter(d => d.status === 'read' && wanted && wanted.some(m => (d.not_found as unknown[] ?? []).includes(m)))
    const noun = args.metric ? String(args.metric).replace(/_/g, ' ') : args.group ? `${args.group} figures` : 'figures'
    const scope = docs.length === 1 ? `the ${docTitle(docs[0])}` : `${docs.length} matching documents`
    const cites: ToolCitation[] = [{ kind: 'count', url: indexUrl, text: `OPAX holds ${all.length} ${noun}${args.query ? ` matching "${clip(args.query, 60)}"` : ''} read from ${scope} (intake as at ${snapshot}).` }, ...picked.map(factCite)]
    const notes = [NOTE]
    if (notFound.length) notes.push(clip(`Looked for and not found: ${notFound.slice(0, 6).map(d => `${d.agency} (${d.reporting_year}): ${(d.not_found as string[]).filter(m => wanted!.includes(m)).join(', ').replace(/_/g, ' ')}`).join('; ')}. A figure may be published elsewhere, such as a separate table on the agency's website.`, 700))
    if (docs.some(d => d.status === 'catalogue_only')) notes.push('SA Parliament catalogue entries establish tabling only. No figures were extracted from those entries.')
    const unread = docs.filter(d => d.status !== 'read' && d.status !== 'catalogue_only')
    if (unread.length) notes.push(clip(`Not read (no text layer or not yet read): ${unread.map(d => docTitle(d)).join('; ')}.`, 500))
    if (docs.some(d => d.portal_body_id)) notes.push(`${cthHint} For a linked Commonwealth body only operational figures are here.`)
    if (docs.some(d => d.integrity_body)) notes.push('Integrity commission figures here are operational counts in each commission\'s own terms; their findings and recommendations are in integrity_reports.')
    if (rows.some(r => scanSource(r.extraction))) notes.push('Figures marked extraction come from a scan. The quote is OCR text and may contain errors. Refer to the PDF page and identify the scan when quoting.')
    if (rows.some(r => r.value === null)) notes.push('value is null where the report prints a band, a range or a word; value_as_published holds the text.')
    if (args.rank && new Set(all.map(f => f.metric)).size > 1) notes.push('Ranked across more than one metric: pass metric for a like-for-like ranking.')
    if (args.rank && all.length) notes.push(`Ranked ${args.rank} first by published value (a band by its lower bound) among the ${all.length} figures read from the reports OPAX holds, which is not every agency.`)
    if (!all.length) notes.push('No figure matched. Try view=documents for what was read and not found in each report.')
    return publishedResult(rows, cites, { view: 'facts', ...reportLink(env, rows), total: all.length, offset, next_offset: offset + rows.length < all.length ? offset + rows.length : null, snapshot, notes, ...(rows.length ? { coverage: reportingPeriod(picked, snapshot) } : {}) })
  },
}
