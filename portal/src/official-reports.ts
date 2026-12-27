import { REPORT_COLLECTIONS, REPORT_QUERY_LIMIT, reportRoot, reportSearchHref, reportOptions, reportState, queryReports, reportRowsHTML, reportResultsHTML, reportCount, reportFilterCount, reportFilterLabel, jurisdictionName, escapeReportHTML as esc } from '../public/official-reports-model.js'
import { shortDate } from '../public/format.js'
import type { ReportSummary as Summary, ReportIndex as Index } from '../public/official-reports-model.js'
import type { ReportType } from './report-records'

const span = (s: Summary) => s.from ? s.from === s.to ? s.from : `${s.from}–${s.to}` : 'Dates not held'
const source = (s: Summary, text: string) => `<p class="or-source">Source: ${esc(text)}. Record snapshot: <time datetime="${esc(s.snapshot_at?.slice(0, 10))}">${esc(shortDate(s.snapshot_at))}</time>. <a href="/methods">Sources and methods</a></p>`
export async function officialReportsPage(type: ReportType | null, url: URL, assets: Fetcher) {
  const read = async <T extends { schema: number }>(name: string): Promise<T> => {
    const response = await assets.fetch(new Request(`https://opax.com.au/report-records/${name}.json`))
    if (!response.ok) throw new Error('Official report index unavailable')
    const index = await response.json<T>()
    if (index.schema !== 1) throw new Error('Invalid official report index')
    return index
  }
  const title = type ? REPORT_COLLECTIONS[type].title : 'Official reports'
  const collectionIndex = async (key: ReportType) => {
    const index = await read<Index>('index-' + key)
    if (index.type !== key || !Array.isArray(index.rows)) throw new Error('Invalid official report index')
    return index
  }
  const description = type ? REPORT_COLLECTIONS[type].description : 'Explore Australian public reports, from royal commissions and integrity bodies to annual reports and agency records.'
  const overviewQuery = type ? '' : (url.searchParams.get('q') || '').slice(0, REPORT_QUERY_LIMIT).trim()
  let html = `<section id="prerender" class="wrap or-page"><header class="ui-page-head or-head"><h1>${title}</h1>`
  if (!overviewQuery) html += `<p class="or-lede">${description}</p>`
  let countLine = ''
  if (!type) {
    const summary = await read<{ schema: number; collections: Summary[] }>('index')
    const newest = [...summary.collections].sort((a, b) => b.snapshot_at.localeCompare(a.snapshot_at))[0]
    const q = overviewQuery
    const attribution = source(newest, 'Official publishers and parliamentary report records')
    html += (q ? '' : attribution) + '</header>'
    html += `<form class="or-finder or-overview" method="get" action="/official-reports" role="search" aria-label="Search all official reports" data-ui-size="large">
      <label class="ui-filter-field or-search"><span class="ui-filter-key">Search all four collections</span><input class="ui-input" type="search" name="q" maxlength="${REPORT_QUERY_LIMIT}" value="${esc(q)}" placeholder="Report title, body, acronym or year" required></label>
      <button class="ui-button" data-variant="primary" type="submit">Search reports</button></form>`
    // The unfiltered overview needs just the summary. For a search, use the same
    // compact indexes and matching rules as the individual collection pages.
    const matches = q ? (await Promise.all(summary.collections.map(async ({ type }) => ({
      type, result: queryReports(await collectionIndex(type), { q, sort: 'relevance' }),
    })))).filter(({ result }) => result.total) : []
    if (q) {
      const total = matches.reduce((n, { result }) => n + result.reports, 0)
      const label = total ? `${total.toLocaleString('en-AU')} matching ${total === 1 ? 'record' : 'records'} in ${matches.length} ${matches.length === 1 ? 'collection' : 'collections'}` : 'No matching records in any collection'
      html += `<div class="or-results-head"><h2>${label}</h2><a href="/official-reports">Clear search</a></div>`
      if (!total) html += '<p class="or-lede or-overview">Try a shorter name or browse a collection below.</p>'
      for (const { type, result } of matches) {
        const name = REPORT_COLLECTIONS[type].title
        const preview = result.rows.slice(0, 3)
        const action = result.total > preview.length ? 'View all matches' : 'View and filter'
        html += `<section aria-labelledby="or-${type}"><div class="or-results-head"><h2 id="or-${type}">${name}</h2><p>${reportCount(result, type)}</p>
          <a href="${esc(reportSearchHref(type, q))}">${action}<span class="visually-hidden"> in ${name.toLowerCase()}</span></a></div>
          ${reportRowsHTML(preview, type)}</section>`
      }
    }
    if (!matches.length) html += `<div class="or-collections">${summary.collections.map(s => {
      const c = REPORT_COLLECTIONS[s.type]
      return `<a class="ui-card or-collection" href="${reportRoot(s.type)}"><h2 class="ui-card-title">${c.title}</h2><p class="or-coverage">${s.count.toLocaleString('en-AU')} ${s.type === 'royal_commission' ? 'inquiries' : 'reports'}${s.type === 'annual_report' ? ` across ${s.bodies} bodies` : ''}<span>Record dates ${span(s)}</span></p><p class="ui-card-text">${c.description}</p></a>`
    }).join('')}</div>`
    if (q) html += attribution
    html += '<p class="or-scope">Coverage reflects the records held by OPAX. Collections have different date ranges and gaps. Each record links to its official source.</p><p class="or-scope">Looking for a Queensland Audit Office report? <a href="/audit">Browse the separate audit collection</a>.</p>'
    countLine = `${summary.collections.reduce((n, s) => n + s.count, 0).toLocaleString('en-AU')} report records in four collections`
  } else {
    const index = await collectionIndex(type)
    html += source(index, REPORT_COLLECTIONS[type].source) + '</header>'
    const state = reportState(url.searchParams, type), result = queryReports(index, state)
    const select = (key: string, label: string) => {
      const options = reportOptions(index, key)
      if (state[key] && !options.includes(state[key])) options.push(state[key])
      const all: Record<string, string> = { body: 'bodies', body_type: 'body types', year: 'years', status: type === 'agency_report' ? 'records' : 'statuses', jurisdiction: 'jurisdictions', portfolio: 'portfolios', funding: 'reports' }
      return `<label class="ui-filter-field"><span class="ui-filter-key">${label}</span><select class="ui-input" name="${key}"><option value="">All ${all[key]}</option>${options.map(value => `<option value="${esc(value)}"${state[key] === value ? ' selected' : ''}>${esc(key === 'jurisdiction' ? jurisdictionName(value) : key === 'year' ? value.replace('-', '–') : value)}</option>`).join('')}</select></label>`
    }
    const activeFilters = Boolean(state.q?.trim() || reportFilterCount(state, type))
    const tab = (key: string, label: string) => `<a href="${esc(reportSearchHref(key, state.q))}" data-or-collection="${key}"${key === type ? ' aria-current="page"' : ''}>${label}</a>`
    html += `<nav class="or-tabs" aria-label="Official report collections">${tab('', 'All official reports')}${Object.entries(REPORT_COLLECTIONS).map(([key, c]) => tab(key, c.title)).join('')}</nav>`
    if (type === 'agency_report') html += `<p class="or-scope">Choose “Figures on OPAX” to see figures with page references. Catalogue entries show where to look for a report.</p><p class="or-scope"><a href="/explainers/screenwest-lotterywest-grant">Where did Screenwest’s $10.8 million grant come from?</a> <a href="${reportSearchHref(type, 'Screenwest')}">Compare the two reports</a>. Approvals, expenses and payments can cover the same money. <a href="/agency-reports/funding.json" download>Download funding figures (JSON)</a></p>`
    const sort = `<label class="ui-filter-field"><span class="ui-filter-key">Sort by</span><select class="ui-input" name="sort">${[['newest', 'Newest first'], ['oldest', 'Oldest first'], ['title', 'Name A–Z']].map(([value, label]) => `<option value="${value}"${(state.sort || 'newest') === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label>`
    html += `<div data-official-reports="${type}" data-or-index="/report-records/index-${type}.json"><form class="or-finder" method="get" action="${reportRoot(type)}" role="search" aria-label="Search ${title.toLowerCase()}" data-ui-size="large"><label class="ui-filter-field or-search"><span class="ui-filter-key">Search ${title.toLowerCase()}</span><input class="ui-input" type="search" name="q" value="${esc(state.q)}" placeholder="${type === 'annual_report' ? 'Report title, body, acronym or reporting year' : type === 'agency_report' ? 'Agency or organisation' : 'Report title, body, acronym or year'}" autocomplete="off"></label><button class="ui-button" data-variant="primary" type="submit">Search reports</button><details class="or-more" open><summary>${reportFilterLabel(state, type)}</summary><div class="or-filters">${REPORT_COLLECTIONS[type].filters.map(([key, label]) => select(key, label)).join('')}${sort}</div></details></form><div class="or-results-head"><h2 id="or-results-title">${type === 'annual_report' ? 'Bodies and reporting years' : 'Report records'}</h2><p data-or-count role="status" aria-live="polite" aria-atomic="true">${reportCount(result, type)}</p><a href="${reportRoot(type)}" data-or-clear${activeFilters ? '' : ' hidden'}>Clear filters</a></div><section data-or-results aria-labelledby="or-results-title">${reportResultsHTML(result, type, state)}</section></div>`
    html += `<p class="or-scope">${type === 'annual_report' ? 'Select a year to open that body’s annual report record. Portfolio filters use the portfolio recorded for each reporting year. Only body-years with an official source link are listed. ' : type === 'integrity_report' || type === 'royal_commission' ? 'Hearing transcripts record evidence, not findings. ' : ''}Coverage reflects the records held by OPAX, with gaps. Dates are shown where held in the source record.</p>`
    countLine = `${index.count.toLocaleString('en-AU')} ${type === 'royal_commission' ? 'inquiry' : 'report'} records, ${span(index)}`
  }
  html += '</section>'
  return { title: title + ' · OPAX', description, prerender: html, noindex: Boolean(url.search), status: 200,
    trail: type ? [{ label: 'Official reports', href: '/official-reports' }, { label: title }] : [{ label: title }],
    card: { kicker: 'Official reports', title, lines: [countLine, description] } }
}
