import { dataTableHTML, guardTableURL, serializeQuery, type Page } from '../public/datatable.js'
import { STATE_CONTRACTS_ENDPOINT, stateContractsTableConfig } from '../public/state-contracts-table.js'
import { tableApi } from './table-api'
import { escapeHtml } from './seo-content'

type Env = { ASSETS: Fetcher; TABLE_DB: D1Database; CACHE_EPOCH?: string }
type Block = (title: string, text: string, links?: string) => string
type Source = { name: string; url: string; coverage: string; licence?: string }
type Manifest = { sources: Record<string, Source> }

export async function stateContractsPage(url: URL, env: Env, block: Block) {
  const title = 'State and territory contracts'
  const description = 'Search selected official contract disclosures by supplier, agency, source reference or subject. Values are the amounts disclosed by each publisher.'
  const config = stateContractsTableConfig()
  const { query, rejected } = guardTableURL(config, url)
  const [receipt, response] = await Promise.all([
    env.ASSETS.fetch(new Request('https://local.invalid/state-contracts/manifest.json')),
    tableApi(new Request('https://local.invalid' + STATE_CONTRACTS_ENDPOINT + '?' + serializeQuery(query)), env),
  ])
  const links = '<p><a href="/money/contracts">Commonwealth contracts</a> · <a href="/register/act-invoices">ACT paid invoices</a></p>'
  const head = { title: title + ' · OPAX', description }
  if (!receipt.ok || !response.ok) {
    return { ...head, status: 503, noindex: true, prerender: block(title, description, links + '<p>The register is temporarily unavailable.</p>') }
  }
  const manifest = await receipt.json<Manifest>()
  const page = await response.json<Page>()
  const sources = Object.values(manifest.sources).map(source => {
    const licence = source.licence ? ` · <a href="${escapeHtml(source.licence)}">Licence</a>` : ''
    return `<li>${escapeHtml(source.coverage)} <a href="${escapeHtml(source.url)}">${escapeHtml(source.name)}</a>${licence}</li>`
  }).join('')
  return { ...head, status: 200, noindex: rejected || Boolean(url.search),
    prerender: block(title, description, links) + `<section class="wrap" aria-label="State and territory contract disclosures"><p>Contract values describe published awards and arrangements. The registers cover different reporting periods and disclosure rules.</p><ul>${sources}</ul><div data-state-contracts-table>${dataTableHTML(config, page, url)}</div></section><script type="module" src="/state-contracts-table.js"></script>` }
}
