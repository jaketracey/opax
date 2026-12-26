import { escapeHtml as esc } from './seo-content'
import { hubShell, type HubFooterConfig } from './hubs'
import { trail } from './nav-model.mjs'
import { shortDate } from '../public/format.js'
import { partyUrl } from '../public/canonical-urls.js'

/** Built by scripts/export_political_donations.py from the AEC's annual returns download. */
export interface DonationsFile {
  source: string; source_url: string; downloaded: string
  years: DonationYear[]
}
interface DonationYear {
  year: string; total: number; count: number; donor_count: number; party_transfers: number; returned: number
  parties: { name: string; total: number; count: number; donors: number; lodged_as?: string; page?: string }[]
  donors: { name: string; total: number; count: number; to: [string, number][]; associated?: boolean; href?: string }[]
}

export const donationsRoot = '/money/political-donations'
export const DONATIONS_FILE = '/graph/political-donations.json'
const SHOWN = 50
// Amounts above which a party had to name the giver: aec.gov.au/parties_and_representatives/public_funding/threshold.htm
const THRESHOLDS: Record<string, string> = { '2024-25': '$16,900', '2025-26': '$17,300' }
const NEXT_RETURNS = { year: '2025-26', on: '1 February 2027' }

const dollars = (n: number) => '$' + n.toLocaleString('en-AU')
const rough = (n: number) => n >= 1e6 ? `$${(n / 1e6).toFixed(1)} million` : dollars(n)
const label = (year: string) => year.replace('-', '–')
const csv = (year: string) => `/graph/political-donations-${year}.csv`
const link = (href: string | undefined, text: string) => href ? `<a href="${esc(href)}">${esc(text)}</a>` : esc(text)

function partyTable(y: DonationYear, before?: DonationYear) {
  const was = new Map(before?.parties.map(p => [p.name, p.total]))
  return `<section class="ui-section" id="parties"><h2 class="ui-section-title">Which parties received the most</h2>
    <table class="nsw-votes"><caption>Donations reported by each party</caption>
    <thead><tr><th scope="col">Party</th><th scope="col">${label(y.year)}</th>${before ? `<th scope="col">${label(before.year)}</th>` : ''}</tr></thead>
    <tbody>${y.parties.map(p => `<tr><th scope="row">${link(p.page && partyUrl(p.page), p.name)}<span>${p.donors.toLocaleString('en-AU')} ${p.donors === 1 ? 'donor' : 'donors'}${p.lodged_as ? `. The return was lodged as ${esc(p.lodged_as)}` : ''}</span></th>
      <td>${dollars(p.total)}</td>${before ? `<td>${was.has(p.name) ? dollars(was.get(p.name)!) : 'None listed'}</td>` : ''}</tr>`).join('')}</tbody></table>
    <p class="hub-meta">A party’s state and federal branches are added together. The Liberal National Party of Queensland is listed separately.</p></section>`
}

function donorTable(y: DonationYear) {
  const shown = y.donors.slice(0, SHOWN)
  return `<section class="ui-section" id="donors"><h2 class="ui-section-title">Who gave the most</h2>
    <table class="nsw-votes"><caption>${shown.length < y.donor_count ? `The ${shown.length} largest donors` : 'Every donor listed'}</caption>
    <thead><tr><th scope="col">Donor and party</th><th scope="col">Amount</th></tr></thead>
    <tbody>${shown.map(d => `<tr><th scope="row">${link(d.href, d.name)}<span>${d.to.length === 1 ? esc(d.to[0][0]) : d.to.map(([p, v]) => `${esc(p)} ${dollars(v)}`).join(', ')}${d.associated ? '. Registered with the AEC as an associated entity' : ''}</span></th>
      <td>${dollars(d.total)}</td></tr>`).join('')}</tbody></table>
    <p><a href="${csv(y.year)}" download>Download all ${y.count.toLocaleString('en-AU')} donations for ${label(y.year)} (CSV)</a></p></section>`
}

export function politicalDonationsPage(id: string | null, data: DonationsFile | null, config: HubFooterConfig) {
  const failure = (status: number, title: string) => ({ status, title: title + ' · OPAX', description: title,
    prerender: hubShell(`<h1>${title}</h1><p><a href="${donationsRoot}">Political donations</a> · <a href="/money/receipts">Political receipts</a></p>`, config) })
  if (!data?.years.length) return failure(503, 'Donation records are temporarily unavailable')
  const at = id === null ? 0 : data.years.findIndex(y => y.year === id)
  if (at < 0) return failure(404, 'Donation year not found')
  const y = data.years[at], before = data.years[at + 1]
  const [top, second] = y.donors
  const when = label(y.year)
  // The newest year is the main page, so its own address points there until a later year replaces it.
  const path = at ? `${donationsRoot}/${y.year}` : donationsRoot
  const title = `Political donations in Australia, ${when}`
  const description = `${top.name} gave the most to federal parties in ${when}: ${rough(top.total)}. See the ${Math.min(SHOWN, y.donors.length)} largest donors, what each party received and the full list to download.`
  const threshold = THRESHOLDS[y.year]
  const body = `<header class="ui-page-head"><h1>${title}</h1>
    <p class="ui-lede">Parties registered federally reported ${rough(y.total)} in donations from ${y.donor_count.toLocaleString('en-AU')} donors. ${esc(top.name)} gave the most, ${rough(top.total)} to ${esc(top.to.map(([p]) => p).join(' and '))}${second ? `. ${esc(second.name)} was next with ${rough(second.total)}` : ''}.</p>
    <p class="hub-meta">Australian Electoral Commission annual returns, downloaded ${shortDate(data.downloaded)}${at === 0 && y.year < NEXT_RETURNS.year ? `. The ${label(NEXT_RETURNS.year)} returns are due on ${NEXT_RETURNS.on}` : ''}.</p></header>
    ${donorTable(y)}${partyTable(y, before)}
    <section class="ui-section" id="counting"><h2 class="ui-section-title">What these figures leave out</h2>
    <p>The figures cover payments that a party’s own return calls a donation. Parties file other income, such as public funding, investments and many fundraising payments, as “other receipts”. You can see those in <a href="/money/receipts">political receipts</a>.</p>
    <p>${threshold ? `Parties only had to name donors who gave more than ${threshold} in ${when}. ` : 'Parties only have to name donors who give more than a set amount each year. '}Smaller gifts are missing unless the party chose to list them.</p>
    <p>Money given to independents’ campaigns, fundraising groups and other campaigners is not counted here, unless they lodged a party return.</p>
    ${y.party_transfers ? `<p>Another ${dollars(y.party_transfers)} moved between branches of parties. It is left out so that the same money is not counted twice.</p>` : ''}
    <p>Different spellings of a donor’s name are joined only where the match is clear, so a donor can appear more than once. The download keeps the name written on each return.</p>
    <p><a href="${esc(data.source_url)}">Original returns from the AEC (ZIP)</a></p></section>
    <section class="ui-section" id="years"><h2 class="ui-section-title">Other years</h2>
    <table class="nsw-votes"><caption>Donations and the largest donor in each year</caption>
    <thead><tr><th scope="col">Year</th><th scope="col">Total</th></tr></thead>
    <tbody>${data.years.map((o, i) => `<tr><th scope="row">${i === at ? `<strong aria-current="page">${label(o.year)}</strong>` : link(i ? `${donationsRoot}/${o.year}` : donationsRoot, label(o.year))}<span>${esc(o.donors[0].name)}, ${dollars(o.donors[0].total)}</span></th><td>${dollars(o.total)}</td></tr>`).join('')}</tbody></table></section>
    <section class="ui-section" id="cite"><h2 class="ui-section-title">Cite this page</h2>
    <p>OPAX, “${title}”, https://opax.com.au${donationsRoot}/${y.year}. Source: Australian Electoral Commission annual returns, downloaded ${shortDate(data.downloaded)}.</p></section>`
  return { status: 200, title: title + ' · OPAX', description, canonical: 'https://opax.com.au' + path,
    prerender: hubShell(body, config, trail(donationsRoot, ...(at ? [when] : []))),
    jsonLd: { '@type': 'Dataset', name: title, description, url: 'https://opax.com.au' + path, temporalCoverage: `${y.year.slice(0, 4)}-07-01/${Number(y.year.slice(0, 4)) + 1}-06-30`,
      creator: { '@type': 'Organization', name: 'OPAX', url: 'https://opax.com.au' }, isBasedOn: data.source_url,
      distribution: [{ '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: 'https://opax.com.au' + csv(y.year) }] } }
}
