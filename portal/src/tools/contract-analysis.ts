/** Whole-selection figures for the Commonwealth contract register. The ordinary
 * contracts tool returns a small page and its supplier rows are awards, not bids. */
import { panelNotice } from '../../public/contract-panels.js'
import { aud, clip, fold, siteUrl } from './record-common'
import type { ToolEnv } from './types'

type Award = { id:string; agency:string; supplier:string; title:string; amount:number; start_date:string | null }
const MAX_CANDIDATES = 3000
const words = (s: string) => fold(s).match(/[\p{L}\p{N}]+/gu)?.join(' ') ?? ''
const currency = (cents: number, n = 1) => Math.round(cents / n) / 100

/** In a software search "CMS" alone also finds legal matters and case management systems.
 * Keep the evidence in the notice title, never infer a purchase from a supplier's name. */
function selection(query: string) {
  const topics = query.split(/\s+or\s+|[,|]/i).map(words)
  if (topics.length > 4 || topics.some(t => t.length < 2 || t.length > 80 || t.split(' ').length > 10)) return null
  const terms = new Set<string>()
  for (const topic of topics) {
    if (/^(dxp|digital experience platforms?)$/.test(topic)) {
      for (const term of ['dxp','digital experience platform','digital experience platforms']) terms.add(term)
    } else if (/^(cms|content management systems?)$/.test(topic)) {
      for (const ending of ['system','systems','platform','platforms','software','service','services']) terms.add('content management ' + ending)
    } else terms.add(topic)
  }
  return [...terms]
}

export async function contractAnalysis(env: ToolEnv, query: string, limit: number, year?: string) {
  const terms = selection(query)
  const note = 'Published Commonwealth contract values in the OPAX snapshot. These may span multiple years. Only agencies with matches are included. Awards give no count of tender responses.'
  const empty = (error: string) => ({ rows: [], notes: [note], citations: [], error })
  if (!terms || (year && (!/^20\d\d-\d\d$/.test(year) || (Number(year.slice(0, 4)) + 1) % 100 !== Number(year.slice(-2)))))
    return empty('Use up to four subject phrases separated by OR and a valid financial year if needed.')
  if (!env.TABLE_DB) return empty('The contract register is unavailable.')
  const start = year ? Number(year.slice(0, 4)) : 0
  // The FTS index covers all columns. Re-check whole phrases in the title
  // (the register projects the description there) so suppliers cannot create hits.
  const match = terms.map(term => '"' + term + '"').join(' OR ')
  const statement = env.TABLE_DB.prepare(`SELECT id, agency, supplier, title, amount, start_date FROM table_contracts
    WHERE rowid IN (SELECT rowid FROM table_contracts_fts WHERE table_contracts_fts MATCH ?)
    ${year ? 'AND start_date >= ? AND start_date < ?' : ''} LIMIT ?`)
  const params = year ? [match, start + '-07-01', (start + 1) + '-07-01'] : [match]
  const result = await statement.bind(...params, MAX_CANDIDATES + 1).all<Award>()
  if (!Array.isArray(result.results)) return empty('The contract register is unavailable.')
  if (result.results.length > MAX_CANDIDATES) return empty('Too many candidates to calculate reliably. Narrow the subject or specify a financial year.')
  const unique = new Map<string, Award>()
  let excluded = 0
  for (const row of result.results) {
    const title = ' ' + words(row.title) + ' '
    if (!terms.some(term => title.includes(' ' + term + ' '))) continue
    if (!row.id || !row.agency?.trim() || !Number.isFinite(row.amount) || row.amount <= 0) { excluded++; continue }
    const previous = unique.get(row.id)
    if (previous && (previous.amount !== row.amount || previous.agency !== row.agency))
      return empty('Conflicting values for the same contract notice prevent a reliable calculation.')
    unique.set(row.id, row)
  }
  const matches = [...unique.values()].sort((a,b) => b.amount - a.amount || a.id.localeCompare(b.id))
  if (!matches.length) return empty('No matching notices with a disclosed value and agency. An average cannot be calculated.')
  let cents = 0
  const agencies = new Set<string>(), dates: string[] = []
  for (const row of matches) {
    cents += Math.round(row.amount * 100)
    agencies.add(fold(row.agency))
    if (row.start_date && /^20\d\d-\d\d-\d\d/.test(row.start_date)) dates.push(row.start_date.slice(0, 10))
  }
  if (!Number.isSafeInteger(cents)) return empty('The values are too large for a reliable calculation.')
  dates.sort()
  const statistics = {
    contracts:matches.length, agencies:agencies.size, total_aud:currency(cents),
    mean_per_agency_aud:currency(cents, agencies.size), mean_per_contract_aud:currency(cents, matches.length),
    earliest_start:dates[0] ?? null, latest_start:dates.at(-1) ?? null, undated:matches.length-dates.length,
    excluded, financial_year:year, title_phrases:terms,
  }
  const rows = matches.slice(0,limit).map((r,i) => {
    const panel = panelNotice(r)
    return {rank:i+1, reference:r.id, supplier:panel?.name ?? r.supplier, ...(panel && {value_basis:panel.basis}),
      agency:r.agency, title:clip(r.title,160), amount_aud:r.amount,
      start:r.start_date, opax_url:siteUrl(env, '/money/contracts?t.q=' + encodeURIComponent(r.id))}
  })
  const url = siteUrl(env, '/money/contracts')
  const total = `${matches.length} contracts across ${agencies.size} agencies total ${aud(statistics.total_aud)}, averaging ${aud(statistics.mean_per_agency_aud)} per agency and ${aud(statistics.mean_per_contract_aud)} per contract.`
  const notes = [note, 'Matched any of these whole phrases in the contract title or description: ' + terms.join(', ') + '.']
  if (year) notes.push('Contract start dates in ' + year + ' only.')
  if (excluded) notes.push(`Excluded ${excluded} records lacking an identifier, agency or positive value.`)
  return {statistics, total:matches.length, rows, notes, citations:[
    {kind:'count' as const, text:total, url},
    ...rows.map(r=>({kind:'record' as const, text:r.value_basis ? `${r.value_basis} ${aud(r.amount_aud)} across participating agencies.` : `${r.reference}: ${r.agency} awarded ${r.supplier} ${aud(r.amount_aud)} for ${r.title}.`,url:r.opax_url,value:r.amount_aud})),
  ]}
}
