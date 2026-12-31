import { escapeHtml as esc } from './seo-content'
import { hubShell, type HubFooterConfig } from './hubs'
import { trail } from './nav-model.mjs'
import { shortDate } from '../public/format.js'
import { partyUrl } from '../public/party-page.js'

/** Built by scripts/export_political_donations.py from the AEC's annual returns download. */
export interface DonationsFile {
  source: string; source_url: string; downloaded: string
  years: DonationYear[]
}
interface DonationYear {
  year: string; total: number; count: number; donor_count: number; party_transfers: number; returned: number
  untyped?: { total: number; largest?: number; from?: string; to?: string }
  parties: { name: string; total: number; count: number; donors: number; lodged_as?: string; page?: string }[]
  donors: { name: string; total: number; count: number; to: [string, number][]; associated?: 'all' | 'part'; href?: string }[]
}

export const donationsRoot = '/money/political-donations'
export const DONATIONS_FILE = '/graph/political-donations.json'
const SHOWN = 50
// Amounts above which a party had to name the giver: aec.gov.au/parties_and_representatives/public_funding/threshold.htm
const THRESHOLDS: Record<string, string> = { '2024-25': '$16,900', '2025-26': '$17,300' }
const NEXT_RETURNS = { year: '2025-26', on: '1 February 2027' }

const dollars = (n: number) => '$' + n.toLocaleString('en-AU')
const rough = (n: number) => n >= 1e6 ? `$${(Math.round(n / 1e5) / 10).toFixed(1)} million` : dollars(n)
const list = (names: string[]) => names.length > 3 ? `${names.length} parties` : new Intl.ListFormat('en-AU').format(names)
const label = (year: string) => year.replace('-', '–')
const csv = (year: string) => `/graph/political-donations-${year}.csv`
const link = (href: string | undefined, text: string) => href ? `<a href="${esc(href)}">${esc(text)}</a>` : esc(text)

// Keep the latest year at the undated URL, including when navigating back from the archive.
const yearPath = (year: string, index: number) => index ? `${donationsRoot}/${year}` : donationsRoot

function yearPicker(years: DonationYear[], at: number) {
  if (years.length < 2) return ''
  return `<nav aria-label="Donation years"><details class="ui-disclosure">
    <summary>Change financial year</summary>
    <div class="ui-actions ui-disclosure-body">${years.map(({year}, i) => i === at
      ? `<strong aria-current="page">${esc(label(year))}</strong>`
      : `<a class="ui-chip" href="${esc(yearPath(year, i))}">${esc(label(year))}</a>`).join('')}
      <a class="ui-chip" href="#years">Compare yearly totals</a>
    </div>
  </details></nav>`
}

function partyTable(y: DonationYear, before?: DonationYear) {
  const was = new Map(before?.parties.map(p => [p.name, p.total]))
  return `<section class="ui-section" id="parties"><h2 class="ui-section-title">Which parties received the most</h2>
    <table class="nsw-votes"><caption>Donations reported by each party</caption>
    <thead><tr><th scope="col">Party</th><th scope="col">${label(y.year)}</th>${before ? `<th scope="col">${label(before.year)}</th>` : ''}</tr></thead>
    <tbody>${y.parties.map(p => `<tr><th scope="row">${link(p.page && partyUrl(p.page), p.name)}<span>${p.donors.toLocaleString('en-AU')} ${p.donors === 1 ? 'donor' : 'donors'}${p.lodged_as ? `. The AEC file lists this party as ${esc(p.lodged_as)}` : ''}</span></th>
      <td>${dollars(p.total)}</td>${before ? `<td>${was.has(p.name) ? dollars(was.get(p.name)!) : 'None listed'}</td>` : ''}</tr>`).join('')}</tbody></table>
    <p class="hub-meta">A party’s state and federal branches are added together. Most names are the ones the electoral commission uses now, so an older year can show a later name. The Liberal National Party of Queensland is listed separately.</p></section>`
}

function donorTable(y: DonationYear, snapshot: string) {
  const shown = y.donors.slice(0, SHOWN)
  return `<section class="ui-section" id="donors"><h2 class="ui-section-title">Who gave the most</h2>
    <table class="nsw-votes"><caption>${shown.length < y.donor_count ? `The ${shown.length} largest donors` : 'Every donor listed'}</caption>
    <thead><tr><th scope="col">Donor and party</th><th scope="col">Amount</th></tr></thead>
    <tbody>${shown.map(d => `<tr><th scope="row">${link(d.href, d.name)}<span>${d.to.length === 1 ? esc(d.to[0][0]) : d.to.map(([p, v]) => `${esc(p)} ${dollars(v)}`).join(', ')}${d.associated === 'all' ? '. Registered with the AEC as an associated entity' : d.associated ? '. Includes a body registered with the AEC as an associated entity' : ''}</span></th>
      <td>${dollars(d.total)}</td></tr>`).join('')}</tbody></table>
    <p><a href="${csv(y.year)}" download aria-describedby="donation-rows">Download all ${y.count.toLocaleString('en-AU')} donations for ${label(y.year)} (CSV)</a></p>
    <p class="hub-meta" id="donation-rows">The last column gives the row in Detailed Receipts.csv from the AEC file dated ${esc(snapshot)}, counting the header as row 1. The AEC can revise returns and reorder rows. In a later file, compare the financial year, names on the return and amount. Identical entries can represent separate donations.</p></section>`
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
  const start = y.year.slice(0, 4)
  const receipts = '/money/receipts?' + new URLSearchParams({ jur: 'federal', from: start, to: start })
  // The exporter reads the archive timestamp. It cannot tell when OPAX downloaded the file.
  const snapshot = shortDate(data.downloaded)
  // The 22 Dec archive includes amendment 1 of return 84097. Replaying the annual
  // exporter changed the selected total by $23,000. Retire this comparison on refresh.
  const amendment = data.downloaded === '2026-09-14' && y.year === '2024-25'
    && y.total === 116_639_571 && y.count === 1_692 && y.donor_count === 891
    ? `<p class="hub-meta">The AEC file dated 22 Dec 2026 includes <a href="https://transparency.aec.gov.au/AnnualPoliticalParty/ReturnDetail?returnId=84097">South Australian Labor’s amended return</a>. Using the same counting rules, party-reported donations for 2024–25 total $116,662,571, a net increase of $23,000 over the figures in these tables and the CSV.</p>`
    : ''
  const path = yearPath(y.year, at)
  const title = `Political donations in Australia, ${when}`
  // A receipt whose type was left blank can outrank the donors the lede names (2008-09, 2011-12), so the lede says it is left out.
  const u = y.untyped
  const blank = u?.largest && u.from && u.to && u.largest + (y.donors.find(d => d.name === u.from)?.total ?? 0) > (second ?? top).total ? { largest: u.largest, from: u.from, to: u.to } : null
  const description = `${blank ? `Federal parties reported ${rough(y.total)} in donations in ${when}` : `${top.name} gave the most to federal parties in ${when}: ${rough(top.total)}`}. See the ${Math.min(SHOWN, y.donors.length)} largest donors, what each party received and the full list to download.`
  const threshold = THRESHOLDS[y.year]
  const body = `<header class="ui-page-head"><h1>${title}</h1>
    ${yearPicker(data.years, at)}
    <p class="ui-lede">Parties registered federally reported ${rough(y.total)} in donations from ${y.donor_count.toLocaleString('en-AU')} donors. ${esc(top.name)} gave the most, ${rough(top.total)} to ${esc(list(top.to.map(([p]) => p)))}${second ? `. ${esc(second.name)} was next with ${rough(second.total)}` : ''}.${blank ? ` That ranking leaves out ${rough(blank.largest)} from ${esc(blank.from)} to ${esc(blank.to)}, because the return doesn’t say what type of payment it was.` : ''}</p>
    <p class="hub-meta">Australian Electoral Commission annual returns, file dated ${esc(snapshot)}${at === 0 && y.year < NEXT_RETURNS.year ? `. The ${label(NEXT_RETURNS.year)} returns will be published on ${NEXT_RETURNS.on}` : ''}.</p>
    ${amendment}</header>
    ${donorTable(y, snapshot)}${partyTable(y, before)}
    <section class="ui-section" id="counting"><h2 class="ui-section-title">What these figures leave out</h2>
    <p>These figures count payments that parties reported as “Donation Received”. The <a href="${esc(receipts)}">political receipts ledger for ${when}</a> covers a selection of parties and includes subscriptions and other receipts. Both views exclude public electoral funding.</p>
    <p>${threshold ? `Parties only had to name donors who gave more than ${threshold} in ${when}. ` : 'Parties only have to name donors who give more than a set amount each year. '}Smaller gifts are missing unless the party chose to list them.</p>
    <p>Money given to independents’ campaigns, fundraising groups and other campaigners is not counted here, unless they lodged a party return.</p>
    ${y.party_transfers ? `<p>Another ${dollars(y.party_transfers)} came from parties and their branches. It is left out so that the same money is not counted twice. Fundraising clubs and companies with a party’s name are still counted as donors.</p>` : ''}
    ${y.untyped ? `<p>Parties did not say what type of payment ${dollars(y.untyped.total)} was, so it is not counted.${y.untyped.largest ? ` The largest payment from outside parties and government was ${dollars(y.untyped.largest)} from ${esc(y.untyped.from!)} to ${esc(y.untyped.to!)}.` : ''}</p>` : ''}
    ${y.returned ? `<p>Donations of ${dollars(y.returned)} marked as returned are left out.</p>` : ''}
    <p>Donors lodge their own returns, which can give a different figure from the party’s. This page uses the party’s.</p>
    <p>Different spellings of a donor’s name are joined only where the match is clear, so a donor can appear more than once. A union that has merged or changed its name can appear under a later one. The download keeps the name written on each return.</p>
    <p><a href="${esc(data.source_url)}">Latest annual returns from the AEC (ZIP)</a></p></section>
    <section class="ui-section" id="years"><h2 class="ui-section-title">Other years</h2>
    <table class="nsw-votes"><caption>Donations and the largest donor in each year</caption>
    <thead><tr><th scope="col">Year</th><th scope="col">Total</th></tr></thead>
    <tbody>${data.years.map((o, i) => `<tr><th scope="row">${i === at ? `<strong aria-current="page">${label(o.year)}</strong>` : link(yearPath(o.year, i), label(o.year))}<span>${esc(o.donors[0].name)}, ${dollars(o.donors[0].total)}</span></th><td>${dollars(o.total)}</td></tr>`).join('')}</tbody></table></section>
    <section class="ui-section" id="cite"><h2 class="ui-section-title">Cite this page</h2>
    <p>OPAX, “${title}”, https://opax.com.au${donationsRoot}/${y.year}. Source: Australian Electoral Commission annual returns, file dated ${esc(snapshot)}.</p></section>`
  return { status: 200, title: title + ' · OPAX', description, canonical: 'https://opax.com.au' + path,
    prerender: hubShell(body, config, trail(donationsRoot, ...(at ? [when] : []))),
    jsonLd: { '@type': 'Dataset', name: title, description, url: 'https://opax.com.au' + path, temporalCoverage: `${y.year.slice(0, 4)}-07-01/${Number(y.year.slice(0, 4)) + 1}-06-30`,
      creator: { '@type': 'Organization', name: 'OPAX', url: 'https://opax.com.au' }, isBasedOn: data.source_url,
      distribution: [{ '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: 'https://opax.com.au' + csv(y.year) }] } }
}
