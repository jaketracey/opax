/** Commonwealth contracts (AusTender) by agency, supplier or subject: published agency profiles and the contracts table. */
import { panelProfile } from '../../public/contract-panels.js'
import { aud, clip, fold, readableRange, siteUrl, tableRows } from './record-common'
import { contractAnalysis } from './contract-analysis'
import { readToolAsset, type ToolCitation, type ToolDefinition, type ToolEnv, type ToolInputSchema } from './types'
import { serializeQuery, type Query } from '../../public/datatable.js'
import { shortDate } from '../../public/format.js'
import { STATE_CONTRACTS_PATH, stateContractHref } from '../../public/state-contracts-table.js'
import { SUPPLIER_ID_RE } from '../../public/supplier-row-buckets.js'
import { isOrganisationRecipient } from '../../public/recipient-privacy.js'
import { publishedAbn } from '../../public/abn.js'

interface Agency { id: string; name: string; total: number; count: number; first_year?: number; last_year?: number }
interface AgencyProfile extends Agency { suppliers?: { id: string; name: string; total: number; count: number }[]; withheld?: { id: string; amount: number; agency?: string; status?: string; caveat?: string }[] }
interface Withheld { id: string; amount: number; agency?: string; status?: string; caveat?: string }
interface SupplierProfile { id: string; name: string; total: number; count: number; agencies?: { name: string; total: number; count: number }[]; first_year?: number | null; last_year?: number | null; withheld?: Withheld[] }
/** " (2019 to 2024)" for a recorded year span, nothing when the profile has no dated contract (search-hubs-003). */
const span = (first?: number | null, last?: number | null, sep = ' to ') => first && last ? ` (${first}${sep}${last})` : ''
/** Contracts a profile lists but leaves out of its totals, said in the source's terms (contracts-grants-001/004). */
const withheldNote = (name: string, rows?: Withheld[]) => rows?.length
  ? `${rows.length.toLocaleString('en-AU')} ${name} contract${rows.length === 1 ? ' is' : 's are'} listed but not counted in these totals: ${rows.slice(0, 3).map(r => `${r.id} (${aud(r.amount)}${r.agency ? ', ' + r.agency : ''}): ${clip(r.caveat ?? 'not counted', 400)}`).join(' ')}`
  : null
const NOTE = 'AusTender contract notices give published contract values, including amendments. They identify awarded suppliers. The number of bids and unsuccessful tenderers cannot be inferred from awards, suppliers or amendments. Contract values are not payments.'

/** The agency a phrase names: exact name first, then every word, preferring the largest buyer ("Defence" is the Department of Defence). */
export async function findAgency(env: ToolEnv, phrase: string): Promise<Agency | null> {
  const list = (await readToolAsset(env, '/agencies.json') as { agencies?: Agency[] } | null)?.agencies ?? []
  const want = fold(phrase).replace(/^the /, ''), words = want.split(' ').filter(w => !['the', 'of', 'department', 'dept', 'and'].includes(w))
  return list.find(a => fold(a.name) === want) ?? list.filter(a => words.length && words.every(w => fold(a.name).split(/[^a-z0-9']+/).includes(w))).sort((a, b) => b.total - a.total)[0] ?? null
}
const contractCite = (env: ToolEnv, r: Record<string, unknown>): ToolCitation => ({ kind: 'record', value: Number(r.amount),
  url: typeof r.url === 'string' && /^https:\/\//.test(r.url) ? r.url : siteUrl(env, `/subject/supplier/${r.supplier_id}`),
  text: r.value_basis ? `${r.value_basis} ${aud(r.amount)} across participating agencies.` : `${r.supplier}: ${aud(r.amount)} contract "${clip(r.title, 90)}" with ${r.agency} (${[readableRange(r.start_date, r.end_date), `${r.procurement_method ?? 'method not recorded'} tender`, r.id].filter(Boolean).join(', ')})` })

async function federalAwards(env: ToolEnv, query: string, agency: Agency | null, limit: number, supplier?: string) {
  const page = await tableRows(env, 'contracts', {
    supplier, q: query || undefined, 'f.agency': agency ? JSON.stringify([agency.name]) : undefined,
    sort: 'amount:desc', pageSize: String(limit),
  })
  const rows = page.rows.map(r => ({
    reference: r.id, supplier: r.supplier, ...(r.value_basis ? {value_basis:r.value_basis} : {}), amount_aud: r.amount, title: clip(r.title, 90), agency: r.agency,
    start: r.start_date, end: r.end_date, opax_url: siteUrl(env, '/money/contracts?t.q=' + encodeURIComponent(String(r.id))),
  }))
  return { rows, total: page.total, citations: page.rows.map(r => contractCite(env, r)), notes: rows.length ? [NOTE] : ['No published contract matches.', NOTE] }
}

const ACT_PAGE = '/register/act-invoices'
const ACT_NOTE = 'ACT Government Notifiable Invoices Register: invoices of $25,000 or more that ACT directorates and agencies paid, as published (CC BY 4.0, ACT Government). These are payments on invoices, not contract values and not all ACT spending; there is no invoice id, so the same payment can be listed more than once.'
/** ACT notifiable invoices: the largest (or latest) paid invoices for a reporting entity, words in the description and a financial year. */
async function actInvoices(env: ToolEnv, args: Record<string, unknown>, limit: number) {
  const listUrl = siteUrl(env, ACT_PAGE)
  // Filters are held to the published reporting entities and periods, so the phrase is matched to those first.
  const facets = (await tableRows(env, 'act-invoices', { pageSize: '1' })).facets ?? {}
  const values = (key: string) => Array.isArray(facets[key]) ? (facets[key] as { value: string }[]).map(f => String(f.value)) : []
  const words = (v: unknown) => fold(v).split(/[^a-z0-9]+/).filter(w => w && !['the', 'of', 'and', 'act', 'directorate', 'government'].includes(w))
  const wanted = typeof args.agency === 'string' ? words(args.agency) : []
  const entities = wanted.length ? values('reporting_entity').filter(name => wanted.every(w => fold(name).includes(w))) : []
  if (wanted.length && !entities.length) return { rows: [], citations: [{ kind: 'export' as const, url: listUrl, text: `No reporting entity in the ACT Notifiable Invoices Register matches "${clip(args.agency, 60)}".` }], notes: [`Reporting entities include ${values('reporting_entity').slice(0, 12).join('; ')}.`, ACT_NOTE], total: 0 }
  const year = typeof args.financial_year === 'string' ? args.financial_year : ''
  if (year && !values('financial_year').includes(year)) return { rows: [], citations: [{ kind: 'export' as const, url: listUrl, text: `The ACT Notifiable Invoices Register here covers financial years ${values('financial_year').sort().join(', ')}.` }], notes: [ACT_NOTE], total: 0 }
  const page = await tableRows(env, 'act-invoices', { q: typeof args.query === 'string' ? args.query : undefined, ...(entities.length ? { 'f.reporting_entity': JSON.stringify(entities.slice(0, 20)) } : {}),
    ...(year ? { 'f.financial_year': JSON.stringify([year]) } : {}), sort: args.rank_by === 'date' ? 'payment_day:desc' : 'amount:desc', pageSize: String(limit) })
  const scope = [entities.length ? entities.slice(0, 3).join(', ') : 'all reporting entities', year, typeof args.query === 'string' ? `matching "${clip(args.query, 60)}"` : ''].filter(Boolean).join(', ')
  const citations: ToolCitation[] = [{ kind: 'count', url: listUrl, text: `The ACT Notifiable Invoices Register lists ${page.total.toLocaleString('en-AU')} paid invoices for ${scope}; the ${args.rank_by === 'date' ? 'latest' : 'largest'} ${page.rows.length} follow.` },
    ...page.rows.map(r => ({ kind: 'record' as const, ...(typeof r.amount === 'number' ? { value: r.amount } : {}), url: listUrl,
      text: `${r.reporting_entity} paid ${r.supplier_name} ${typeof r.amount === 'number' ? aud(r.amount) : 'an amount not published'} on ${r.payment_day ?? 'a date not published'} for "${clip(r.publish_description, 140)}" (ACT Notifiable Invoices Register${r.financial_year ? ', ' + r.financial_year : ''}${r.contract_number ? ', contract ' + r.contract_number : ''})` }))]
  const rows = page.rows.map(r => ({ supplier: r.supplier_name, amount_aud: r.amount, paid: r.payment_day ?? null, reporting_entity: r.reporting_entity, description: clip(r.publish_description, 140), financial_year: r.financial_year, contract_number: r.contract_number ?? null }))
  return { rows, total: page.total, citations, notes: [...(rows.length ? [] : ['No published ACT invoice matches.']), ACT_NOTE], list: listUrl }
}

async function stateAwards(env: ToolEnv, args: Record<string, unknown>, limit: number) {
  const jurisdiction = String(args.jurisdiction).toUpperCase()
  // The SA annual disclosures give a financial year but no individual award dates.
  const dateKey = jurisdiction === 'SA' ? 'financial_year' : 'award_date'
  // Count citations should reproduce the same search, even when other
  // jurisdictions publish similarly named contracts or suppliers.
  const query: Query = {
    filters: {jurisdiction:[jurisdiction], ...(args.financial_year ? {financial_year:[String(args.financial_year)]} : {})},
    q: [args.query, args.agency, args.supplier].filter(Boolean).join(' '),
    sort: {key:args.rank_by === 'date' ? dateKey : 'amount', dir:'desc'},
  }
  const list = siteUrl(env, STATE_CONTRACTS_PATH + '?' + serializeQuery(query, 't'))
  const [page, receipt] = await Promise.all([
    tableRows(env, 'state-contracts', Object.fromEntries(new URLSearchParams(serializeQuery({...query,pageSize:limit})))),
    readToolAsset(env, '/state-contracts/manifest.json') as Promise<{ sources?: Record<string, { coverage?: string }> } | null>,
  ])
  const notes = ['Agency and supplier arguments search for words in the record. Values describe the published award or contract arrangement. Actual payments can differ.']
  if (query.sort?.key === 'financial_year')
    notes.push('Records are sorted by financial year. The order of awards within each year is unknown.')
  if (page.rows.some(row => row.submissions != null))
    notes.push('The number of submissions is the published total. It does not identify unsuccessful bidders or count distinct suppliers.')
  const coverage = receipt?.sources?.[jurisdiction]?.coverage
  if (coverage) notes.push(coverage)
  const citations: ToolCitation[] = [{ kind: 'count', url: list,
    text: `The OPAX state contracts register holds ${page.total.toLocaleString('en-AU')} matching ${jurisdiction} records${args.financial_year ? ` for ${args.financial_year}` : ''}.` }]
  const rows = page.rows.map(row => {
    const supplier = typeof row.supplier === 'string' && row.supplier ? row.supplier : null
    const amount = typeof row.amount === 'number' ? row.amount : null
    const value = amount === null ? 'a contract without an amount in this record'
      : amount.toLocaleString('en-AU', { style:'currency', currency:'AUD' })
    const date = typeof row.award_date === 'string' ? row.award_date : null
    const year = typeof row.financial_year === 'string' ? row.financial_year : null
    const basis = date && typeof row.date_basis === 'string' ? row.date_basis : null
    const start = typeof row.start_date === 'string' ? row.start_date : basis === 'Contract start' ? date : null
    const end = typeof row.end_date === 'string' ? row.end_date : null
    const extra = typeof row.detail_url === 'string' ? row.detail_url : null
    const qualifiers = [row.value_basis, date && basis && `${basis} ${shortDate(date)}`,
      !date && year ? `Financial year ${year}` : null,
      start && basis !== 'Contract start' ? `Contract start ${shortDate(start)}` : null,
      end ? `End date ${shortDate(end)}` : null,
      extra?.startsWith('https://deangelis.com.au/') ? 'supplier from the October 2026 Victorian contracts extract' : null,
      typeof row.submissions === 'number' ? `submissions received ${row.submissions}` : null,
      row.contract_number ? `reference ${row.contract_number}` : null].filter(Boolean).join(', ')
    citations.push({ kind: 'record', url: typeof row.url === 'string' ? row.url : list,
      ...(amount === null ? {} : { value: amount }),
      text: `${row.agency} disclosed ${value} for "${clip(row.title, 120)}"${supplier ? ` with ${supplier}` : ''}${qualifiers ? ` (${qualifiers})` : ''}.` })
    return { jurisdiction, agency: row.agency, supplier, amount_aud: amount, value_basis: row.value_basis, title: clip(row.title, 120),
      record_date: date, date_basis: basis, award_date: basis === 'Award date' ? date : null, financial_year: year,
      start_date: start, end_date: end, supplier_abn: row.supplier_abn ?? null,
      ...(row.contract_type ? { contract_type: row.contract_type } : {}),
      ...(row.unspsc ? { unspsc: row.unspsc } : {}),
      ...(row.price_type ? { price_type: row.price_type } : {}),
      ...(row.procurement_method ? { procurement_method: row.procurement_method } : {}),
      ...(row.published_status ? { published_status: row.published_status, status_date: row.status_date } : {}),
      ...(row.submissions == null ? {} : { submissions: row.submissions }),
      ...(extra ? { detail_url: extra } : {}),
      ...(row.detail_captured ? { detail_captured: row.detail_captured } : {}),
      reference: row.contract_number, source_url: row.url,
      full_record_url: siteUrl(env, stateContractHref(String(row.id))) }
  })
  return { rows, total: page.total, citations, notes, list }
}

const AWARD_JURISDICTIONS = ['qld', 'tas', 'nsw', 'vic', 'sa', 'wa', 'nt']

const PROPS: ToolInputSchema['properties'] = {
  view: { type: 'string', enum: ['analysis'], description: 'For Commonwealth subject averages, totals and largest contracts. Use query with up to four title phrases joined by OR, e.g. "DXP or CMS". Optional financial_year filters start dates. Statistics cover all matches regardless of limit.' },
  agency: { type: 'string', minLength: 2, maxLength: 160, description: 'Buying agency, e.g. "Department of Defence" or "Defence".' },
  supplier: { type: 'string', minLength: 2, maxLength: 160, description: 'Supplier name, e.g. "Thales Australia". For a Commonwealth supplier profile, pass its supplier ID to resolve an ambiguous name.' },
  query: { type: 'string', minLength: 2, maxLength: 160, description: 'Words in the contract title, description, supplier or agency.' },
  group_by: { type: 'string', enum: ['agency', 'contract'], description: 'For a supplier, agency returns the complete published buying-agency aggregates.' },
  rank_by: { type: 'string', enum: ['value', 'count'], description: 'Value (default), or count for Commonwealth agency ranking.' },
  jurisdiction: { type: 'string', enum: ['federal', ...AWARD_JURISDICTIONS], description: 'Federal (default), or select a state or territory for its published award coverage.' },
  financial_year: { type: 'string', pattern: '^\\d{4}-\\d{2}$', description: 'State or territory reporting year, or contract start year for federal analysis, e.g. 2025-26.' },
  limit: { type: 'integer', minimum: 1, maximum: 10, description: 'Rows (default 5).' },
}
const EXAMPLES = [{ agency: 'Defence' }, { supplier: 'Thales Australia' }, { query: 'submarine maintenance' }, { agency: 'Department of Health', query: 'vaccine' }]

export const tool: ToolDefinition = {
  name: 'contracts',
  description: 'Government contracts and paid invoices. Use view analysis with a query for whole-selection averages by agency or contract, totals and ranked awards. Awarded suppliers do not establish bidder counts. Commonwealth AusTender (default): agency totals and largest suppliers, supplier totals and buying agencies, or matching contracts. group_by: agency ranks buying agencies by value or count with ties. Select a state or territory for its published awards and source coverage. Pass jurisdiction: act and record_type: award for historical ACT contracts. ACT Government paid invoices of $25,000 or more are the ACT default. State and territory searches support financial_year.',
  inputSchema: { type: 'object', additionalProperties: false, properties: PROPS, examples: [...EXAMPLES.slice(0, 2), { jurisdiction: 'nsw', financial_year: '2023-24', query: 'construction' }, ...EXAMPLES.slice(2)] },
  askInputSchema: { type: 'object', additionalProperties: false, properties: {...PROPS,
    rank_by: { type: 'string', enum: ['value', 'count', 'date'], description: 'Value, Commonwealth agency count, or date for state records.' },
    jurisdiction: { type: 'string', enum: ['federal', ...AWARD_JURISDICTIONS, 'act'], description: 'Federal (default), a state or territory for published awards, or ACT invoices unless record_type is award.' },
    record_type: { type: 'string', enum: ['award', 'invoice'], description: 'Use award for ACT contract records. ACT defaults to paid invoices.' },
  }, examples: [EXAMPLES[0], EXAMPLES[1], { jurisdiction: 'qld', financial_year: '2025-26', query: 'construction' }, { jurisdiction: 'act', agency: 'Health', financial_year: '2024-25' }] },
  validate: args => {
    if (args.view === 'analysis') return !!args.query && (!args.jurisdiction || args.jurisdiction === 'federal') &&
      !args.supplier && !args.agency && !args.group_by && !args.rank_by && !args.record_type
    if (!args.jurisdiction || args.jurisdiction === 'federal') return args.record_type !== 'invoice' && !args.financial_year && args.rank_by !== 'date'
    if (args.group_by || args.rank_by === 'count') return false
    if (args.jurisdiction === 'act' && args.record_type !== 'award') return !args.supplier
    return args.record_type !== 'invoice'
  },
  stepLabel: args => ({ label: 'Checking contracts', arg: clip(args.agency ?? args.supplier ?? args.query ?? '', 40) }),
  async handler(env, args) {
    const limit = Number(args.limit) || 5, citations: ToolCitation[] = [], rows: unknown[] = [], notes = [NOTE]
    if (args.view === 'analysis') return contractAnalysis(env, String(args.query), limit, args.financial_year as string | undefined)
    if (args.jurisdiction === 'act' && args.record_type !== 'award') return actInvoices(env, args, limit)
    if (args.jurisdiction && args.jurisdiction !== 'federal') return stateAwards(env, args, limit)
    const agencyName = typeof args.agency === 'string' ? args.agency : '', supplier = typeof args.supplier === 'string' ? args.supplier : '', query = typeof args.query === 'string' ? args.query : ''
    const agency = agencyName ? await findAgency(env, agencyName) : null
    if (agencyName && !agency) return { rows: [], citations: [], notes: [`No Commonwealth agency in the contract record matches "${clip(agencyName, 60)}".`, NOTE] }
    if (agency && !supplier && !query) {
      const profile = await readToolAsset(env, `/agencies/${agency.id}.json`) as AgencyProfile | null
      if (!profile || profile.id !== agency.id) return { rows: [], citations: [], notes: [], error: 'The agency contract profile is unavailable.' }
      citations.push({ kind: 'record', value: profile.total, url: siteUrl(env, `/subject/agency/${agency.id}`), text: `${profile.name}: ${aud(profile.total)} across ${profile.count.toLocaleString('en-AU')} published contracts${readableRange(profile.first_year, profile.last_year) ? ` (${readableRange(profile.first_year, profile.last_year)})` : ''}` })
      for (const s of (profile.suppliers ?? []).slice(0, limit)) {
        const panel = panelProfile(s)
        if (panel) {
          citations.push({kind:'record', value:s.total, url:siteUrl(env, `/subject/supplier/${s.id}?t.q=${panel.id}`),
            text:`${panel.basis} ${aud(s.total)} across participating agencies.`})
          rows.push({supplier:panel.name, value_basis:panel.basis, total_aud:s.total, contracts:s.count})
          continue
        }
        citations.push({ kind: 'record', value: s.total, url: siteUrl(env, `/subject/supplier/${s.id}`), text: `${s.name}: ${aud(s.total)} across ${s.count.toLocaleString('en-AU')} ${profile.name} contracts` })
        rows.push({ supplier: s.name, total_aud: Math.round(s.total), contracts: s.count })
      }
      const held = withheldNote(profile.name, profile.withheld)
      if (held) notes.push(held)
      return { rows, citations, notes }
    }
    if (supplier) {
      const directory = await readToolAsset(env, '/suppliers.json') as { suppliers?: (SupplierProfile & { abn?: string; aliases?: string[]; agency_count?: number })[] } | null
      // Multiple source spellings within one profile still represent one ID.
      // A shared name or a broad search cannot identify a supplier by value.
      const wanted = fold(supplier), byId = SUPPLIER_ID_RE.test(wanted)
      const matches = (directory?.suppliers ?? []).filter(r => byId ? r.id === wanted : [r.name, ...r.aliases ?? []].some(name => fold(name) === wanted))
      const found = byId || matches.length ? { rows: matches, total: matches.length }
        : await tableRows(env, 'suppliers', { q: supplier, sort: 'total:desc', pageSize: '10' })
      if (found.total > 1) {
        const candidates = found.rows.slice(0, 10).map(r => {
          const link = { supplier_id: r.id, opax_url: siteUrl(env, `/subject/supplier/${r.id}`) }
          // Search rows lack full registry metadata. Only label clear company entries.
          const abn = typeof r.abn === 'string' && publishedAbn(r.abn)
          return abn && abn.valid && /\b(?:ltd|limited)\.?$/i.test(String(r.name)) && isOrganisationRecipient({ ...r })
            ? { ...link, supplier: r.name, supplier_abn: abn.number } : link
        })
        return { rows: [], citations: [], match: 'ambiguous', candidate_count: found.total, candidates,
          notes: [`${found.total} supplier profiles match. Check the recorded name and ABN on the linked profiles, then pass one supplier ID as supplier before requesting awards or totals.`] }
      }
      const top = found.rows[0]
      if (!top) return { rows: [], citations: [], notes: [`No supplier in the contract record matches "${clip(supplier, 60)}".`, NOTE] }
      const id = String(top.id)
      if (!SUPPLIER_ID_RE.test(id)) return { rows: [], citations: [], notes: [], error: 'The supplier contract profile is unavailable.' }
      // Even with a buyer or topic, bind the supplier by ID. A name in an
      // award title may refer to someone other than the successful supplier.
      if (query || agency) return federalAwards(env, query, agency, limit, id)
      const profile = (await readToolAsset(env, `/suppliers/${id.slice(2, 4)}.json`) as { profiles?: Record<string, SupplierProfile> } | null)?.profiles?.[id]
      if (profile?.id === id && profile.agencies?.length) {
        const panel = panelProfile(profile)
        if (panel) {
          if (args.group_by !== 'agency' && env.TABLE_DB) return federalAwards(env, query, agency, limit, id)
          const buyer = profile.agencies[0]
          return {rows:[{agency:buyer.name, supplier:panel.name, value_basis:panel.basis, total_aud:profile.total, contracts:profile.count}],
            citations:[{kind:'record' as const, value:profile.total, url:siteUrl(env, `/subject/supplier/${id}?t.q=${panel.id}`),
              text:`${panel.basis} ${aud(profile.total)} across participating agencies.`}],
            notes:[NOTE, panel.basis], group_by:'agency', rank_by:args.rank_by ?? 'value'}
        }
        const ranked = [...profile.agencies].sort((a, b) => args.rank_by === 'count' ? b.count - a.count || b.total - a.total : b.total - a.total || b.count - a.count)
        const leaders = ranked.filter(a => args.rank_by === 'count' ? a.count === ranked[0].count : a.total === ranked[0].total)
        const picked = [...new Set([...leaders, ...ranked.slice(0, limit)])]
        const countLeaders = profile.agencies.filter(a => a.count === Math.max(...profile.agencies!.map(a => a.count)))
        const href = siteUrl(env, `/subject/supplier/${id}`)
        const agencyCitations = [...new Set([...picked, ...countLeaders])].map(a => ({ kind: 'record' as const, value: a.total, url: href,
          text: `${a.name} awarded ${profile.name} ${aud(a.total)} across ${a.count.toLocaleString('en-AU')} Commonwealth contracts${leaders.includes(a) ? `, ${args.rank_by === 'count' ? 'the ' + (leaders.length > 1 ? 'joint ' : '') + 'highest contract count' : 'the largest total contract value'} for this supplier` : ''}${countLeaders.includes(a) && args.rank_by !== 'count' ? ', the ' + (countLeaders.length > 1 ? 'joint ' : '') + 'highest contract count for this supplier' : ''}${span(profile.first_year, profile.last_year)}.` }))
        const held = withheldNote(profile.name, profile.withheld)
        if (held) notes.push(held)
        if (args.group_by === 'agency' || !env.TABLE_DB) return { rows: picked.map(a => ({ agency: a.name, supplier: profile.name, total_aud: a.total, contracts: a.count })), citations: agencyCitations, notes: [...notes, 'Agency totals cover the published supplier profile; value rankings and contract-count rankings can differ.'], group_by: 'agency', rank_by: args.rank_by ?? 'value' }
        citations.push(...agencyCitations)
      } else if (profile?.id === id) {
        const held = withheldNote(profile.name, profile.withheld)
        if (held) notes.push(held)
      }
      citations.push({ kind: 'record', value: Number(top.total), url: siteUrl(env, `/subject/supplier/${top.id}`), text: `${top.name}: ${aud(top.total)} across ${Number(top.count).toLocaleString('en-AU')} Commonwealth contracts with ${top.agency_count} agencies${span(top.first_year as number | null, top.last_year as number | null, '–')}` })
      const awards = await federalAwards(env, query, agency, limit, id)
      return { rows: awards.rows, citations: [...citations, ...awards.citations], notes }
    }
    return federalAwards(env, query, agency, limit)
  },
}
