import { publishedAbn } from '../public/abn.js'
import { dataTableHTML, guardTableURL, serializeQuery, type Page } from '../public/datatable.js'
import { shortDate, shortMoney } from '../public/format.js'
import { STATE_CONTRACTS_ENDPOINT, STATE_CONTRACTS_PATH, stateContractDateBasis, stateContractHref, stateContractLinks, stateContractsTableConfig } from '../public/state-contracts-table.js'
import { tableApi } from './table-api'
import { escapeHtml, type Crumb } from './seo-content'
import { sourceLineHTML } from '../public/party-page.js'

type Env = { ASSETS: Fetcher; TABLE_DB: D1Database; CACHE_EPOCH?: string }
type Block = (title: string, text: string, links?: string, crumbs?: Crumb[]) => string
const hospitalGuide = '<a href="/explainers/launceston-hospital-mental-health-contract">Compare the two Launceston hospital contracts</a>'
type Source = { name: string; url: string; coverage: string; licence?: string; earliest: string | null; latest: string | null }
type Manifest = { as_of: string; sources: Record<string, Source> }

const register = 'State and territory contracts'
const tableScript = '<script type="module" src="/state-contracts-table.js"></script>'
const backToResults = '<a data-contract-results hidden>Back to results</a>'
const readReceipt = (env: Env) => env.ASSETS.fetch(new Request('https://local.invalid/state-contracts/manifest.json'))

type Disclosure = {
  id: string; jurisdiction: string; title: string; agency: string; supplier: string | null; supplier_abn: string | null
  amount: number | null; value_basis: string; award_date: string | null; financial_year: string | null
  start_date: string | null; end_date: string | null; detail_url: string | null; detail_captured: string | null
  contract_type: string | null; unspsc: string | null; price_type: string | null
  published_status: string | null; status_date: string | null; submissions: number | null
  contract_number: string | null; procurement_method: string | null; description: string | null; url: string
}

async function contractRecord(url: URL, env: Env, block: Block, origin: string) {
  const error = (status: number) => {
    const title = status === 404 ? 'Contract record not found' : 'Contract record temporarily unavailable'
    const description = status === 404 ? 'Search the register by supplier or contract number.' : 'Please try again shortly.'
    return { status, noindex: true, title: title + ' · OPAX', description,
      prerender: block(title, description, `<p class="record-core-pages">${backToResults}<a href="${STATE_CONTRACTS_PATH}">Browse the register</a></p>`) + tableScript }
  }
  const ids = url.searchParams.getAll('record')
  if (ids.length !== 1 || !/^[a-z]{2,3}:[a-z0-9:-]{1,128}$/i.test(ids[0])) return error(404)
  // Contract numbers can repeat or be absent. The published projection's ID
  // is unique and indexed, so one lookup suffices even for very large registers.
  if (!env.TABLE_DB) return error(503)
  const result = await Promise.all([
    env.TABLE_DB.prepare(`SELECT id, jurisdiction, title, agency, supplier, supplier_abn, amount, value_basis,
      award_date, start_date, end_date, detail_url, detail_captured, financial_year, contract_number, procurement_method, description, url,
      contract_type, unspsc, price_type, published_status, status_date, submissions
      FROM table_state_contracts WHERE id = ?`).bind(ids[0]).first<Disclosure>(),
    readReceipt(env).then(res => res.ok ? res.json<Manifest>() : null),
  ]).catch(() => null)
  if (!result) return error(503)
  const [row, manifest] = result
  if (!row || row.id !== ids[0]) return error(404)
  const source = manifest?.sources[row.jurisdiction]
  if (!manifest || !source || !/^https:\/\//.test(row.url)) return error(503)
  const value = row.amount == null ? 'Not recorded' : row.amount.toLocaleString('en-AU', {style:'currency',currency:'AUD'})
  const recordDate = row.award_date && `${stateContractDateBasis(row.id)} ${shortDate(row.award_date)}`
  const period = recordDate || (row.financial_year && `FY ${row.financial_year}`)
  const intro = [row.jurisdiction, row.agency, period].filter(Boolean).join(' · ')
  const abn = publishedAbn(row.supplier_abn)
  const byAbn = abn?.valid ? STATE_CONTRACTS_PATH + '?' + serializeQuery({q:'ABN ' + abn.text}, 't') : null
  const facts = [
    ['Supplier', row.supplier || 'Not recorded'], ['Published ABN', abn?.text, byAbn],
    ['Contract start', row.start_date && stateContractDateBasis(row.id) !== 'Contract start' ? shortDate(row.start_date) : null],
    ['End date', row.end_date && shortDate(row.end_date)],
    ['Contract number', row.contract_number], ['Financial year', row.financial_year],
    ['Status', row.published_status && row.status_date && `${row.published_status} as at ${shortDate(row.status_date)}`],
    ['Contract type', row.contract_type], ['Price type', row.price_type],
    ['Procurement method', row.procurement_method],
    ['Submissions received', row.submissions == null ? null : String(row.submissions)],
    ['UNSPSC category', row.unspsc],
  ].filter(([,v]) => v).map(([label,v,href]) => {
    const link = href ? ` · <a href="${escapeHtml(href)}">Search this ABN</a>` : ''
    return `<div><dt>${label}</dt><dd>${escapeHtml(v)}${link}</dd></div>`
  }).join('')
  const browse = STATE_CONTRACTS_PATH + '?' + serializeQuery({filters:{jurisdiction:[row.jurisdiction]}}, 't')
  // Some captures have only a date. Never reconstruct a replay URL from it.
  const archivedEntry = row.detail_url?.startsWith('https://web.archive.org/web/')
    ? `<a href="${escapeHtml(row.detail_url)}">archived register entry</a>`
    : 'archived register entry'
  const additional = row.detail_url?.startsWith('https://deangelis.com.au/')
    ? `<p>Supplier from the <a href="${escapeHtml(row.detail_url)}">October 2026 Victorian contracts extract (CSV)</a> compiled by Matthew De Angelis. Check the original register for changes.</p>`
    : row.detail_captured
      ? `<p>Additional details from an ${archivedEntry} captured on ${escapeHtml(shortDate(row.detail_captured))}.</p>`
      : ''
  const notes = sourceLineHTML({ updated:manifest.as_of, dateLabel:'Snapshot', source:source.name,
    originals:[{href:source.url,label:'Publisher register'}, ...(source.licence ? [{href:source.licence,label:'Licence'}] : [])],
    notes:[escapeHtml(source.coverage)], facts:[['OPAX record ID',escapeHtml(row.id)]] })
  const body = `<div class="state-contract-record">
    <dl><div><dt>Disclosed value</dt><dd><strong>${escapeHtml(value)}</strong> ${escapeHtml(row.value_basis)}</dd></div>${facts}</dl>
    ${additional}
    ${row.description ? `<p>${escapeHtml(row.description)}</p>` : ''}
    <p class="record-core-pages"><a class="ui-button" data-variant="primary" href="${escapeHtml(row.url)}">Open publisher source</a>
    ${backToResults}
    <a href="${escapeHtml(browse)}">Browse ${escapeHtml(row.jurisdiction)} contracts</a></p>
    ${['tas:14893', 'tas:14909'].includes(row.id) ? `<p>${hospitalGuide}</p>` : ''}${notes}</div>`
  const card = {
    kicker: [row.jurisdiction + ' contract', period].filter(Boolean).join(' · '),
    title: row.title, lines: [row.supplier || 'Supplier not recorded', row.agency],
    stat: { value: row.amount == null ? 'Not recorded' : shortMoney(row.amount), label: row.value_basis },
  }
  return {status:200, noindex:true, canonical:origin + stateContractHref(row.id), title:row.title + ' · OPAX', card,
    description:intro, prerender:block(row.title, intro, body, [{label:register,href:STATE_CONTRACTS_PATH},{label:'Contract record'}]) + tableScript}
}

export async function stateContractsPage(url: URL, env: Env, block: Block, origin = url.origin) {
  if (url.searchParams.has('record')) return contractRecord(url, env, block, origin)

  const title = register
  const description = 'Search disclosed contract values, dates and suppliers. Actual payments can differ.'
  const { query, rejected } = guardTableURL(stateContractsTableConfig(), url)
  const [receipt, response] = await Promise.all([
    readReceipt(env),
    tableApi(new Request('https://local.invalid' + STATE_CONTRACTS_ENDPOINT + '?' + serializeQuery(query)), env),
  ])
  const links = '<p><a href="/money/contracts">Commonwealth contracts</a> · <a href="/register/act-invoices">ACT paid invoices</a></p>'
  const head = { title: title + ' · OPAX', description }
  if (!receipt.ok || !response.ok) {
    return { ...head, status: 503, noindex: true, prerender: block(title, description, links + '<p>The register is temporarily unavailable.</p>') }
  }
  const manifest = await receipt.json<Manifest>()
  const page = await response.json<Page>()
  const codes = Object.keys(manifest.sources).sort()
  const config = stateContractsTableConfig(codes)
  const sources = codes.map(code => {
    const source = manifest.sources[code]
    const licence = source.licence ? ` · <a href="${escapeHtml(source.licence)}">Licence</a>` : ''
    return `<li><strong>${escapeHtml(code)}</strong> · ${escapeHtml(source.coverage)} <a href="${escapeHtml(source.url)}">${escapeHtml(source.name)}</a>${licence}</li>`
  }).join('')
  const choices = stateContractLinks(codes, query, page)
  const selected = choices.find(scope => scope.current)?.code || ''
  const coverage = choices.map(({code}) => {
    const source = manifest.sources[code]
    const note = source?.coverage || 'Counts show available records. Each government reports different years and types of contracts.'
    const range = source?.earliest && source.latest
      ? `<strong>Record dates across the ${escapeHtml(code)} dataset · ${escapeHtml(shortDate(source.earliest))} to ${escapeHtml(shortDate(source.latest))}</strong> `
      : ''
    return `<p data-contract-coverage="${escapeHtml(code)}"${code === selected ? '' : ' hidden'}>${range}${escapeHtml(note)}</p>`
  }).join('')
  const scopes = choices.map(({code, href, current, count, hidden}) =>
    `<a class="ui-chip" href="${escapeHtml(href)}" data-contract-jurisdiction="${escapeHtml(code)}" aria-current="${current}"${hidden ? ' hidden' : ''}>${escapeHtml(code || 'All')} <span>${escapeHtml(count)}</span></a>`
  ).join('')
  return { ...head, status: 200, noindex: rejected || Boolean(url.search),
    prerender: block(title, description, '', [{label:register}]) + `<section class="wrap state-contracts-guide" aria-label="State and territory contract disclosures">
      <h2>Choose a state or territory</h2>
      <nav class="ui-filter-bar state-contract-scopes" aria-label="Matching contracts by jurisdiction">${scopes}</nav>
      ${coverage}
      <details class="ui-disclosure"><summary>Sources · ${escapeHtml(shortDate(manifest.as_of))}</summary>
        <div class="ui-disclosure-body"><p>Search by supplier, ABN, agency, contract number or subject. Reporting periods and disclosure rules vary. Each publisher defines the contract value. A blank value means no amount was recorded. End dates are the published terms and may change with extensions. A blank end date means OPAX has no verified date.</p><ul>${sources}</ul>${links}</div>
      </details>
      ${url.search ? '' : `<p>${hospitalGuide}</p>`}
      <div id="contract-results" data-state-contracts-table>${dataTableHTML(config, page, url)}</div>
    </section>${tableScript}` }
}
