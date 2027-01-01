import { FRL_ID, catalogueComplete, unpack, instrumentTableRows, type CatalogueRow } from '../public/instruments.js'
import { catalogueReader } from './catalogue-reader.mjs'
import { melbourneDay, validDate } from './app-http.ts'
import {applyQuery, dataTableHTML, guardTableURL, serializeQuery, type Page, type Query} from '../public/datatable.js'
import {instrumentTableConfig,registerTableQuery} from '../public/register-tables.js'
import { sourceLineHTML } from '../public/party-page.js'
import { shortDate } from '../public/format.js'
import type { Crumb } from './seo-content'
import { trail } from './nav-model.mjs'

interface Attribution { source: string; source_url: string; licence_url: string; dated: string; changes: string; exceptions: string; endorsement: string }
interface Manifest {
  count: number; exported?: number; unresolved_gap?: number; generated_at: string; index_url: string; schemas: string[][]; strings?: string[]
  attribution: Attribution; lookup: Record<string, number>
  chunks: { path: string; count: number }[]
  facets: { portfolio: string[]; type: string[]; status: string[]; commencement_year: string[] }
}
interface Version { registerId: string | null; isLatest: boolean; isCurrent: boolean; start: string; registeredAt: string | null; compilationNumber: string | null; hasUnincorporatedAmendments: boolean }
interface StatusReason {
  affect: string; dateChanged?: unknown; amendedByTitle?: unknown
  affectedByTitle?: { titleId: string; name: string; provisions: string | null } | null
}
interface Instrument {
  id: string; name: string; makingDate: string | null; asMadeRegisteredAt: string | null
  commencementDate: string | null; status: string; subCollection: string | null; isPrincipal: boolean
  administeringDepartments?: { name: string; portfolio: string | null }[]
  versions?: Version[]; seriesType: string | null; optionalSeriesNumber: string | null
  year: number | null; number: number | null; publishComments: string | null
  statusHistory: unknown[]; statusPossibleFuture?: { status: string; start: string | null; reasons?: StatusReason[] }[]; nameHistory: unknown[]
  namePossibleFuture: unknown[]; hasCommencedUnincorporatedAmendments: boolean
}
type Read = <T>(path: string) => Promise<T>
type Block = (heading: string, sentence: string, links?: string, crumbs?: Crumb[]) => string
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const clean = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim()
/** The Register's enum values in words: InForce → In force, CourtRules · Principal → Court rules · Principal. */
const WORDS: Record<string, string> = { InForce: 'In force', NotInForce: 'Not in force', ByLaws: 'By-laws', CourtRules: 'Court rules' }
export const words = (v: unknown) => clean(v).split(' · ').map(part => WORDS[part]
  ?? part.replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`)).join(' · ')
const date = (v: string | null) => v ? esc(shortDate(v)) : ''
export const instrumentReader = catalogueReader
const REGISTER = 'Federal Register of Legislation'

/** One source line for the catalogue: the date of the export, the Register, and
 *  the attribution the CC BY licence asks for in its sheet. */
function sourceLine(m: Manifest, originals: { href: string; label: string }[], notes: string[] = []) {
  const a = m.attribution
  return sourceLineHTML({ updated: m.generated_at, source: REGISTER,
    originals: [...originals, { href: a.source_url, label: 'Federal Register of Legislation' }],
    notes: [...notes, esc(a.dated), esc(a.changes), `${esc(a.exceptions)} ${esc(a.endorsement)}`],
    licence: `<a href="${esc(a.licence_url)}">CC BY 4.0</a>` })
}
/** Key-value rows; a value the Register does not supply is left out, not drawn as "Not supplied". */
const facts = (rows: [string, string][]) => `<dl class="ui-kv instrument-facts" data-stack="phone">${rows.filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`

// Only quote direct Register references. Its free-text markdown can contain links,
// and a change to a date or an intervening amendment needs more context.
function statusReference(id: string, status: string, reason: StatusReason) {
  if (reason?.affect !== (status === 'Repealed' ? 'Repeal' : 'Cease') || reason.dateChanged || reason.amendedByTitle) return ''
  const title = reason.affectedByTitle
  if (!title || typeof title.titleId !== 'string' || !FRL_ID.test(title.titleId)) return ''
  const provision = typeof title.provisions === 'string' ? clean(title.provisions) : ''
  const self = title.titleId === id
  if (self ? !provision : typeof title.name !== 'string' || !clean(title.name)) return ''
  const target = self ? 'this instrument' : `<a href="https://www.legislation.gov.au/${title.titleId}/latest" rel="noopener">${esc(title.name)}</a>`
  if (provision === 'partial') return `The Register cited ${target} and marked the reference “partial”.`
  return `The Register cited ${provision ? esc(provision) + ' of ' : ''}${target}.`
}

// These are title-level flags from the snapshot, never findings about the linked latest text.
function snapshotNotes(r: Instrument, snapshot: string) {
  const asOf = shortDate(snapshot)
  const notes = new Map<string, Set<string>>()
  if (Array.isArray(r.statusPossibleFuture) && r.statusPossibleFuture.length) {
    const today = melbourneDay(Date.now())
    for (const change of r.statusPossibleFuture) {
      const kind = change?.status === 'Repealed' ? 'repeal' : change?.status === 'Ceased' ? 'cessation' : ''
      if (!kind || typeof change.start !== 'string' || !Number.isFinite(Date.parse(change.start))) continue
      const day = change.start.slice(0, 10)
      if (!validDate(day) || day <= snapshot.slice(0, 10) || day > today) continue
      const note = `The ${asOf} snapshot lists ${shortDate(day)} as a possible ${kind} date. It does not confirm a change in status.`
      const references = notes.get(note) ?? new Set<string>()
      if (Array.isArray(change.reasons)) for (const reason of change.reasons) {
        const reference = statusReference(r.id, change.status, reason)
        if (reference) references.add(reference)
      }
      notes.set(note, references)
    }
  }
  if (r.hasCommencedUnincorporatedAmendments === true) {
    notes.set(`The ${asOf} snapshot flagged amendments that had taken effect but had yet to be incorporated into the text.`, new Set())
  }
  return [...notes].map(([note, references]) => `<p>${[esc(note), ...references].join(' ')}</p>`).join('')
}

// The shared table pages with buttons. Keep the same filtered results reachable without scripts.
function instrumentPaging(page: Page, query: Query, urlKey?: string) {
  if (page.total <= page.pageSize) return ''
  const link = (number: number, rel: 'prev' | 'next', label: string) => {
    const params = serializeQuery({...query, page:number}, urlKey)
    return `<a rel="${rel}" href="/instruments${params ? '?' + esc(params) : ''}">${label}</a>`
  }
  const prev = page.page > 1 ? link(page.page - 1, 'prev', 'Previous page') : ''
  const next = page.page * page.pageSize < page.total ? link(page.page + 1, 'next', 'Next page') : ''
  return `<noscript><nav aria-label="Instrument pages">${prev}${next}</nav></noscript>`
}

export async function instrumentPage(id: string | null, url: URL, read: Read, block: Block, readPage?: (query:Query)=>Promise<Page>) {
  // A Register lookup can check an ID outside our snapshot. Never pass arbitrary path or query text.
  const code = id && FRL_ID.test(id.toUpperCase()) ? id.toUpperCase() : ''
  const registerLookup = () => code
    ? `<p class="instrument-out"><a href="https://www.legislation.gov.au/${code}/latest" rel="noopener">Check ${code} on the ${REGISTER} ↗</a></p>`
    : `<p class="instrument-out"><a href="https://www.legislation.gov.au/" rel="noopener">Visit the ${REGISTER} ↗</a></p>`
  const missing = (asOf?: string) => {
    const description = asOf
      ? `OPAX’s ${asOf} snapshot has no entry for ${code}. It covers federal legislative instruments listed as in force on that date.`
      : 'OPAX has no instrument at this address. Check the title or Federal Register ID.'
    const search = code ? `<p><a href="/instruments?instruments.q=${code}">Search instruments for ${code}</a></p>` : ''
    return { title: 'Instrument not found · OPAX', description, status: 404,
      prerender: block('Instrument not found', description, `${asOf ? registerLookup() : search}<p><a href="/instruments">Browse legislative instruments</a></p>`, trail('/instruments', 'Not found')) }
  }
  if (id === null && url.pathname.replace(/\/+$/, '') !== '/instruments') return missing()
  if (id !== null && !code) return missing()
  const unavailable = () => {
    const description = id ? 'This instrument’s metadata is temporarily unavailable on OPAX. Please try again later.'
      : 'The OPAX instrument catalogue is temporarily unavailable. Please try again later.'
    return { title: 'Legislative instruments · OPAX', description, status: 404,
      prerender: block('Legislative instruments', description, registerLookup(), trail('/instruments')) }
  }
  try {
    const manifest = await read<Manifest>('/instruments/manifest.json')
    if (!catalogueComplete(manifest)) return unavailable()
    const asOf = shortDate(manifest.generated_at)
    if (id === null) {
      const config = instrumentTableConfig()
      const requestURL=new URL(url)
      const guarded=guardTableURL(config,url)
      const query=guarded.rejected ? guarded.query : registerTableQuery(url.searchParams,config)
      let page:Page
      if (guarded.rejected) page=applyQuery([],config,query)
      else if (readPage) page=await readPage(query)
      else {
        const index = await read<{ records: CatalogueRow[] }>(manifest.index_url)
        if (!Array.isArray(index.records) || index.records.length !== (manifest.exported ?? manifest.count)) return unavailable()
        const rows=(await instrumentTableRows(read,manifest,index.records))
        page=applyQuery(rows,config,query)
      }
      const tableURL=new URL(requestURL)
      if(!guarded.rejected)for(const [key,value]of new URLSearchParams(serializeQuery(query,config.urlKey)))tableURL.searchParams.set(key,value)
      const count = manifest.exported ?? manifest.count
      const description = `Metadata for ${count.toLocaleString('en-AU')} federal legislative ${count === 1 ? 'instrument' : 'instruments'} listed as in force on ${asOf}. Check the Federal Register of Legislation for current status and text.`
      const notes = [
        ...(manifest.unresolved_gap ? [`The Register listed ${manifest.count.toLocaleString('en-AU')} titles; ${manifest.unresolved_gap} could not be read from the Register.`] : []),
        'Registered is the as-made registration date. The Register’s in-force listing includes instruments made but not yet commenced. Dates the Register does not supply stay unknown.',
      ]
      const facts = block('Federal legislative instruments', description, '', trail('/instruments'))
      const table = `<div data-register-table="${config.id}">${dataTableHTML(config,page,tableURL)}<script type="application/json" data-register-config>${JSON.stringify({config}).replace(/</g,'\\u003c')}</script></div>`
      return { title: 'Federal legislative instruments · OPAX', description, status: 200,noindex:guarded.rejected || Boolean(url.search),
        prerender: facts + `<section class="wrap instrument-content">${table}${instrumentPaging(page, query, config.urlKey)}${sourceLine(manifest, [],notes)}</section>` }
    }
    const chunk = manifest.lookup[code]
    if (!Number.isInteger(chunk) || !manifest.chunks[chunk]) return missing(asOf)
    // Known IDs with non-canonical casing can still be found in the directory.
    if (id !== code) return missing()
    const data = await read<{ records: unknown[] }>(manifest.chunks[chunk].path)
    const records = data.records.map(v => unpack(v, manifest.schemas, manifest.strings) as { source: Instrument; opax: { canonical_url: string } })
    const record = records.find(r => r.source.id === id)
    if (!record) return unavailable()
    const r = record.source
    const departments = r.administeringDepartments || []
    const sourceVersions = r.versions || []
    // Match instrumentTableRows exactly. A line break inside a portfolio is part of
    // its filter value on the Register, even when the displayed label uses a space.
    const portfolioKeys = [...new Set(departments.flatMap(d => (d.portfolio ?? '').split(';').map(p => p.trim()).filter(Boolean)))]
    const portfolios = portfolioKeys.map(clean).join('; ')
    const names = new Set(departments.map(d => clean(d.name)).filter(Boolean))
    const related = records.map(item => item.source).filter(item => item.id !== id && FRL_ID.test(item.id)
      && item.subCollection === r.subCollection && item.administeringDepartments?.some(d => names.has(clean(d.name)))).slice(0, 4)
    const portfolioLinks = portfolioKeys.map(p => `<a href="/instruments?portfolio=${esc(encodeURIComponent(p))}">${esc(clean(p))} portfolio</a> · `).join('')
    const more = `<section class="ui-section instrument-section"><h2 class="ui-section-title">${related.length ? 'Other instruments administered by the same department' : 'Browse instruments'}</h2>
      ${related.length ? `<ul>${related.map(item => `<li><a href="/instrument/${item.id}">${esc(item.name)}</a></li>`).join('')}</ul>` : ''}
      <p>${portfolioLinks}<a href="/instruments">All federal instruments</a></p></section>`
    const kind = words([r.subCollection, r.isPrincipal === true ? 'Principal' : r.isPrincipal === false ? 'Amending' : null].filter(Boolean).join(' · '))
    const status = words(r.status).toLowerCase()
    // One meta line under the title: status, type and the making date (principle 3).
    const meta = [status ? `Listed as ${status} on ${asOf}` : '', kind, r.makingDate ? `Made ${shortDate(r.makingDate)}` : ''].filter(Boolean).join(' · ')
    const description = `Federal legislative instrument${status ? `, listed as ${status} on ${asOf}` : ''}${r.makingDate ? `, made ${shortDate(r.makingDate)}` : ''}. Check the Federal Register of Legislation for current status and text.`
    // FRL publishes /{id}/latest canonical links in its own terms page.
    // Never invent a title/version path from a returned registration id.
    const authoritative = record.opax.canonical_url
    const dates = facts([['Registered', date(r.asMadeRegisteredAt)], ['Commenced', date(r.commencementDate) || 'Date unavailable in this metadata'],
      ['Portfolio', esc(portfolios)], ['Administering department', esc(departments.map(d => clean(d.name)).join('; '))],
      ['Series', esc([r.seriesType, r.optionalSeriesNumber].filter(Boolean).join(' '))],
      ['Year and number', r.year != null && r.number != null ? `${esc(r.year)} No. ${esc(r.number)}` : ''], ['Register id', esc(r.id)]])
    const versions = sourceVersions.length ? `<details class="ui-disclosure instrument-disclosure"><summary>Version</summary><div class="ui-disclosure-body"><p>These version details come from the ${asOf} snapshot. Check the Register for the latest text.</p>${sourceVersions.map(v => facts([
      ['Registration id', esc(v.registerId)], ['Version starts', date(v.start)], ['Registered', date(v.registeredAt)], ['Compilation', esc(v.compilationNumber)],
      ['Latest registered version', v.isLatest ? 'Yes' : 'No'], ['Current version', v.isCurrent ? 'Yes' : 'No']])).join('')}</div></details>` : ''
    const notes = ['OPAX shows metadata only; the authoritative legal text is on the Register.',
      'Registered is the as-made registration date. A version’s start date is not necessarily when the whole instrument commenced. In force can include an instrument made but not yet commenced.',
      'No repeal, supersession or disallowance relationships are inferred.']
    return { title: `${r.name} · OPAX`, description, status: 200,
      prerender: block(r.name, meta, '', trail('/instruments', r.name)) + `<section class="wrap instrument-content">${dates}${snapshotNotes(r, manifest.generated_at)}<p class="instrument-out"><a href="${esc(authoritative)}" rel="noopener">Authoritative text on the Federal Register of Legislation ↗</a></p>${r.publishComments ? `<section class="ui-section instrument-section"><h2 class="ui-section-title">Publisher comments</h2><p>${esc(r.publishComments)}</p></section>` : ''}<div class="instrument-disclosures">${versions}<details class="ui-disclosure instrument-disclosure"><summary>Source metadata</summary><div class="ui-disclosure-body"><pre>${esc(JSON.stringify(r, null, 2))}</pre></div></details></div>${more}${sourceLine(manifest, [], notes)}</section>` }
  } catch { return unavailable() }
}
