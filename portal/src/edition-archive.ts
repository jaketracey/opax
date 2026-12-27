/** The web archive only reads the publication journal. Composing an edition
 * freezes it in D1 before anyone has seen it, so the date alone is not enough. */
import { storedEdition, type EditionRow } from './app-edition'
import { APP_CACHE, melbourneDay, validDate } from './app-http'
import { formatDate, formatMoney, type DailyPost, type DailyPostKind } from './daily-post'
import returns from '../public/social/donations.json' with {type:'json'}
import { htmlValidator, notModified } from './html-etag'
import { reportsEnabled, reportsPath } from './reports-gate'
import { escapeHtml as esc } from './seo-content'
import { MACHINE_NOTICE_STORED, MACHINE_SUMMARY_LABEL } from '../public/machine-notice.js'

type Journal = Pick<Env, 'COMMUNITY_DB' | 'REPORTS_ENABLED'>
type PublishedRow = EditionRow & { published: string; long_copy: number }
type Entry = { post: DailyPost; published: Date; paragraphs: string[] }

const ORIGIN = 'https://opax.com.au'
const ARCHIVE = '/editions'
export const EDITION_FEED = '/editions/rss.xml'
const TITLE = 'Daily editions'
const DESCRIPTION = 'Read past OPAX stories and check the original records behind them.'
const source: Record<DailyPostKind, [kind: string, publisher: string, action: string]> = {
  politician: ['Parliament', 'Parliamentary records', 'View parliamentary record'],
  bill: ['Bill', 'Parliament of Australia', 'View bill and source documents'],
  topic: ['Report', 'OPAX research', 'Read report and sources'],
  grant: ['Grant', 'GrantConnect', 'View grant agreement'],
  program: ['Grant program', 'GrantConnect', 'Compare awards in the program'],
  largest: ['Largest grants', 'GrantConnect', 'Compare the month’s awards'],
  donation: ['Political donations', 'Australian Electoral Commission', 'View disclosed receipts'],
  contract: ['Contract award', 'Tasmanian Government tenders', 'View contract notice'],
}
const displayDate = (date: string) => new Date(date).toLocaleDateString('en-AU', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })
const displayMonth = (month: string) => new Date(month + '-01').toLocaleDateString('en-AU', { timeZone: 'UTC', month: 'long', year: 'numeric' })
// A name on its own gives an RSS reader no hint what the story covers.
const headline = (post: DailyPost) => ['bill','largest','topic'].includes(post.kind)
  ? post.title : source[post.kind][0] + ' · ' + post.title
const link = (url: string, label: string) => `<a href="${esc(url)}">${esc(label)}</a>`

// Only public OPAX record links. No links to searches or campaign parameters,
// private donor pages, expired report pages, or arbitrary URLs embedded in copy.
function validRecordUrl(post: DailyPost, env: Journal): boolean {
  const page = new URL(post.url) // origin and userinfo checked by storedEdition
  if (page.hash || page.href !== post.url || (!reportsEnabled(env.REPORTS_ENABLED) && reportsPath(page.pathname))) return false
  const args = page.searchParams
  switch (post.kind) {
    case 'politician': return !page.search && post.subject === 'person:' + post.title && /^\/subject\/person\/[^/]+$/.test(page.pathname)
    case 'bill': return !page.search && /^\/bill\/[a-z0-9-]+$/.test(page.pathname) && post.subject === 'bill:' + page.pathname.slice('/bill/'.length)
    case 'topic': return !page.search && /^\/reports\/[a-z0-9-]+$/.test(page.pathname) && post.subject === 'topic:' + page.pathname.slice('/reports/'.length)
    case 'grant': return /^\/money\/grants\/federal\/recipient\/abn:\d{11}$/.test(decodeURIComponent(page.pathname))
      && args.size === 1 && /^grant:GA\d+(?:-A\d+)?$/.test(post.subject) && post.subject === 'grant:' + args.get('award')
    case 'program': {
      if (page.pathname !== '/money/grants' || args.size !== 2 || args.get('jur') !== 'federal') return false
      // For activity titles, the exporter disambiguates colliding slugs. Pin
      // the reviewed journal pair from 16 Nov independently of the live list.
      const id = post.subject.slice('program:'.length)
      if (id.startsWith('activity:')) return id === 'activity:Female Facilities & Water Safety Stream'
        && args.get('program') === 'activity-female-facilities-water-safety-stream'
      return args.get('program')?.toLowerCase() === id.toLowerCase()
    }
    case 'largest': return page.pathname === '/money/grants' && args.size === 2 && args.get('jur') === 'federal'
      && args.get(post.kind)?.toLowerCase() === post.subject.slice(post.kind.length + 1).toLowerCase()
    case 'contract': return args.size === 1 && post.subject === 'contract:' + args.get('record')
    // Only the company's own named annual gift edition, never a donor lookup.
    case 'donation': return !page.search && /\b(?:ltd\.?|limited)$/i.test(post.title)
      && /^donation:\d{4}-\d{2}:/.test(post.subject) && post.subject.slice('donation:0000-00:'.length) === post.title
      && page.pathname === '/subject/donor/' + encodeURIComponent(post.title)
  }
}

function readEntry(row: PublishedRow, env: Journal, now: number): Entry | null {
  try {
    const post = storedEdition(row)
    const published = new Date(row.published)
    if (!post.subject.startsWith((post.kind === 'politician' ? 'person' : post.kind) + ':')) return null
    if (!validRecordUrl(post, env) || !post.title.trim() || !(published.getTime() <= now) || Date.parse(row.created_at) > now) return null
    // A short-only publication must not make a longer unpublished caption visible.
    const body = (row.long_copy && post.caption?.trim()) || post.text
    const paragraphs = body.split(/\n\n+/).map(p => p.trim()).filter(p =>
      p && p !== post.url && p !== post.title &&
      // The web edition carries the full mandatory notice below a bill summary.
      !(post.kind === 'bill' && p === 'Machine-written summary; check the bill text for the full detail.'))
    // Social copy uses a literal colon for readability. Point readers straight
    // at the canonical recipient URL, retaining the individual award selection.
    if (post.kind === 'grant') post.url = post.url.replace('/recipient/abn:', '/recipient/abn%3A')
    return paragraphs.length ? { post, published, paragraphs } : null
  } catch {
    // A damaged entry is unavailable. The other editions remain readable.
    return null
  }
}

// The same receipt threshold as /api/app/v1/edition. The web can also open
// company disclosures and state-contract records which the v1 app skips.
const PUBLISHED = `FROM social_editions e JOIN social_deliveries d ON d.edition_date=e.date
  WHERE e.date<=? AND d.status='posted' AND TRIM(d.post_id)!='' AND d.updated_at<=?
  AND (?=1 OR e.subject NOT LIKE 'topic:%')`
function bindings(env: Journal, now: number) {
  return [melbourneDay(now), new Date(now).toISOString(), Number(reportsEnabled(env.REPORTS_ENABLED))]
}

async function publishedEditions(env: Journal, period: string | null, now: number, limit: 7 | 31 = 31): Promise<Entry[]> {
  const values = bindings(env, now)
  if (period) values.push(period.length === 7 ? period + '-01' : period, period.length === 7 ? period + '-31' : period)
  const { results } = await env.COMMUNITY_DB.prepare(`SELECT e.date,e.subject,e.post_json,e.created_at,
    MIN(d.updated_at) AS published, MAX(d.channel IN ('facebook','instagram')) AS long_copy
    ${PUBLISHED} ${period ? 'AND e.date BETWEEN ? AND ?' : ''}
    GROUP BY e.date ORDER BY e.date DESC LIMIT ${limit}`).bind(...values).all<PublishedRow>()
  return results.flatMap(row => readEntry(row, env, now) ?? [])
}

/** A bounded, read-only projection of confirmed editions. The homepage must
 * never compose an edition, expose a draft, or publish social-only copy. */
export async function briefingEditions(env: Journal, now = Date.now()) {
  const entries = await publishedEditions(env, null, now, 7)
  return entries.slice(0, 4).map(({post}) => ({
    date: post.date, title: post.title, subject: post.subject, kind: post.kind,
    label: source[post.kind][0], href: ARCHIVE + '/' + post.date,
  }))
}

async function monthLinks(env: Journal, now: number, selected: string | null) {
  const {results} = await env.COMMUNITY_DB.prepare(`SELECT DISTINCT substr(e.date,1,7) AS month
    ${PUBLISHED} ORDER BY month DESC`).bind(...bindings(env,now)).all<{month: string}>()
  const links = results.filter(({month}) => validDate(month + '-01')).map(({month}) =>
    `<li>${month === selected ? `<span aria-current="page">${displayMonth(month)}</span>` : link(ARCHIVE + '/' + month, displayMonth(month))}</li>`)
  if (!links.length) return ''
  return `<nav class="ui-section" id="edition-months" aria-labelledby="months-heading"><h2 class="ui-section-title" id="months-heading">Browse by month</h2><ul class="hub-jump-list" role="list">${selected ? '<li><a href="/editions">Latest</a></li>' : ''}${links.join('')}</ul></nav>`
}

function row({post}: Entry) {
  const [kind, publisher] = source[post.kind]
  return `<li><p class="ui-row-meta"><time datetime="${post.date}">${displayDate(post.date)}</time> · ${kind}</p>
    <h2 class="ui-row-title">${link(ARCHIVE + '/' + post.date, post.title)}</h2>
    <p class="ui-row-meta">${publisher} <a href="${esc(post.url.slice(ORIGIN.length))}" aria-label="View record for ${esc(post.title)}">View record</a></p></li>`
}

function captionLine(line: string) {
  // Only link the known source lines in the frozen copy. Preserve the surrounding
  // dates, proof status, qualifications, authorisation and photo credits verbatim.
  if (/^https:\/\/opax\.com\.au\/doc\/speech-\d+$/.test(line)) return link(line.slice(ORIGIN.length), 'Read the full speech in Hansard')
  if (/^https:\/\/www\.tenders\.tas\.gov\.au\/ContractAwarded\/Details\/\d+$/.test(line)) return link(line, 'Original tender notice')
  if (line === 'https://transparency.aec.gov.au/Download/AllAnnualData') return link(line, 'Download AEC annual returns (ZIP)')
  return esc(line)
}

// Never fill gaps in an archive entry from the current dataset or an unpublished
// slide. Enhance only an exact match for *all* the dated rows that went public.
function giftBreakdown({post, paragraphs}: Entry) {
  if (post.kind !== 'donation' || !paragraphs[1] ||
    post.subject !== `donation:${returns.period}:${post.title}`) return null
  const {gifts = []} = returns.donations.find(d => d.donor === post.title && d.url === post.url) ?? {}
  if (!gifts.length || !gifts.every(g => Number.isFinite(g.amount) && g.amount > 0)) return null
  const rows = gifts.map(g => `${formatDate(g.date)} · ${formatMoney(g.amount)} to ${g.recipient}`)
  if (rows.join('\n') !== paragraphs[1]) return null

  // Sum cents once per party receipt, never the corroborating donor return.
  const cents = gifts.map(g => Math.round(g.amount * 100))
  const total = cents.reduce((a,b) => a+b, 0)
  let offset = 0
  const bars = cents.map((amount,i) => {
    const x = 100 * offset / total
    offset += amount
    return `<rect data-party="${esc(gifts[i].party)}" x="${x}" width="${100 * amount / total}" height="1"/>`
  })
  const list = gifts.map(g => `<li data-party="${esc(g.party)}">
    <span>${esc(g.recipient)}<time datetime="${esc(g.date)}">${formatDate(g.date)}</time></span>
    <strong>${formatMoney(g.amount)}</strong></li>`)
  return {
    parties: [...new Set(gifts.map(g => g.party))],
    html: `<section class="edition-gifts" aria-label="Gifts in this edition">
      <h2>${formatMoney(total / 100)} <span>in ${gifts.length === 1 ? 'one gift' : gifts.length + ' gifts'}</span></h2>
      <svg aria-hidden="true" viewBox="0 0 100 1" preserveAspectRatio="none">${bars.join('')}</svg>
      <ul role="list">${list.join('')}</ul></section>`,
  }
}

function editionMap(kind: DailyPostKind, parties: string[]) {
  const type = kind === 'contract' ? 'contracts' : ['grant','program','largest'].includes(kind) ? 'grants' : 'receipts'
  const controls = parties.length
    ? [['', 'All parties'], ...parties.map(p => ['party:' + p, p])]
    : [['receipts','Donations'], ['grants','Grants'], ['contracts','Contracts']]
  const scope = parties.length
    ? 'Choose a party to explore its donors across all years. The national map shows selected donors from federal returns.'
    : 'Explore selected donors in federal political returns and their Commonwealth grants and contracts.'
  return `<aside class="edition-map" aria-labelledby="edition-map-heading">
    <div class="edition-map-head"><h2 id="edition-map-heading">3D money map</h2>
      <a href="/money?type=${type}&amp;receipt=donations">Open full map</a></div>
    <p>${scope}${kind === 'contract' ? ' State contracts are outside this map.' : ''}</p>
    <div class="edition-focus" role="group" aria-label="Filter the national map by ${parties.length ? 'party' : 'record type'}" hidden>
      ${controls.map(([id,label]) => `<button type="button" class="ui-chip" data-filter="${esc(id)}" aria-pressed="${id === (parties.length ? '' : type)}">${esc(label)}</button>`).join('')}
    </div>
    <div class="edition-scene" role="group" aria-label="National money map"><p>${link('/money/receipts', 'Browse political receipts by donor and party')}</p></div>
  </aside>`
}

function paragraph(text: string) {
  const [start, ...lines] = text.split('\n')
  if (lines.length === 2 && /^“.+”$/.test(lines[0]) && /^https:\/\/opax\.com\.au\/doc\/speech-\d+$/.test(lines[1])) {
    return `<figure class="edition-quote"><figcaption>${esc(start)}</figcaption>
      <blockquote>${esc(lines[0])}</blockquote>${captionLine(lines[1])}</figure>`
  }
  if (lines.length && lines.every(line => line.startsWith('• '))) {
    return `<p><strong>${captionLine(start)}</strong></p><ul>${lines.map(line => `<li>${esc(line.slice(2))}</li>`).join('')}</ul>`
  }
  const note = /^(Photo: |Authorised by )/.test(start) ? ' class="edition-credit"' : ''
  return `<p${note}>${[start,...lines].map(captionLine).join('<br>')}</p>`
}

function lead(post: DailyPost, text: string) {
  if (!['contract','grant','program','largest'].includes(post.kind) || text.includes('\n')) return paragraph(text)
  // Keep the precise award language around each published amount.
  return `<p>${esc(text).replace(/\$\d[\d,]*(?:\.\d+)?[mkb]?\b/gi, '<strong>$&</strong>')}</p>`
}

function article(entry: Entry, recent: Awaited<ReturnType<typeof briefingEditions>>) {
  const {post, paragraphs} = entry
  const [kind, publisher, action] = source[post.kind]
  const month = post.date.slice(0,7)
  const breakdown = giftBreakdown(entry)
  const others = recent.filter(e => e.date !== post.date).slice(0,3)
  return `<div class="edition-layout">
    <article class="edition-story">
      <header>
        <p class="edition-date"><strong>${kind}</strong><time datetime="${post.date}">${displayDate(post.date)}</time></p>
        <h1>${esc(post.title)}</h1>
        ${post.kind === 'bill' ? `<strong class="ui-tag">${MACHINE_SUMMARY_LABEL}</strong>` : ''}
        <div class="edition-lead">${lead(post,paragraphs[0])}</div>
      </header>
      ${breakdown?.html ?? ''}
      <div class="edition-copy">${paragraphs.slice(breakdown ? 2 : 1).map(paragraph).join('')}
        ${post.kind === 'bill' ? `<p class="ui-section-note">${MACHINE_NOTICE_STORED}</p>` : ''}
      </div>
      <div class="edition-source">
        <a class="ui-button" data-variant="primary" href="${esc(post.url.slice(ORIGIN.length))}">${action}</a>
        <p>${publisher} · The record may have changed since this edition.</p>
      </div>
    </article>
    ${editionMap(post.kind,breakdown?.parties ?? [])}
  </div>
  <nav class="ui-section edition-more" aria-label="More editions">
    ${others.length ? `<h2 class="ui-section-title">More editions</h2><ul class="edition-stories" role="list">${others.map(e =>
      `<li><time datetime="${e.date}">${displayDate(e.date)}</time>${link(e.href,e.title)}</li>`).join('')}</ul>` : ''}
    <ul class="hub-jump-list" role="list">
    <li>${link(ARCHIVE + '/' + month, displayMonth(month) + ' editions')}</li><li>${link(ARCHIVE, 'Latest editions')}</li><li>${link(EDITION_FEED,'RSS feed')}</li></ul>
  </nav>`
}

const shell = (html: string) => `<section id="prerender" class="wrap hub-page">${html}</section>`
const problem = (status: number) => {
  const title = status === 404 ? 'Edition not found' : 'Editions temporarily unavailable'
  const description = status === 404 ? 'There is no published edition at this address.' : 'Please try again shortly.'
  return {status, title:title + ' · OPAX', description, trail:[{label:TITLE,href:ARCHIVE},{label:title}],
    prerender:shell(`<h1>${title}</h1><p>${description}</p><p>${link(ARCHIVE,'Browse daily editions')}</p>`)}
}

export async function editionArchive(env: Journal, period: string | null, now = Date.now()) {
  const day = period?.length === 10
  const start = day ? period : period && period + '-01'
  if (start && (!validDate(start) || start > melbourneDay(now))) return problem(404)
  try {
    const entries = await publishedEditions(env, period, now)
    if (period && !entries.length) return problem(404)
    const canonical = ORIGIN + ARCHIVE + (period ? '/' + period : '')
    if (day) {
      const entry = entries[0]
      const {post} = entry
      const date = displayDate(post.date)
      const description = `${source[post.kind][0]} · ${date}. ${post.title}. Read the edition and check the source from ${source[post.kind][1]}.`
      return { title:`${headline(post)} · ${date} · OPAX`, description, canonical, ogType:'article' as const,
        trail:[{label:TITLE,href:ARCHIVE},{label:date}], prerender:shell(article(entry, await briefingEditions(env,now).catch(() => []))),
        jsonLd:{'@type':'Article', headline:headline(post), datePublished:entry.published.toISOString(), url:canonical,
          citation:post.url, publisher:{'@id':ORIGIN+'/#organization'}} }
    }
    const title = period ? displayMonth(period) + ' editions' : TITLE
    const nav = await monthLinks(env,now,period)
    const rows = period ? entries : entries.slice(0,14)
    const head = `<div class="ui-page-head"><h1>${title}</h1><p class="ui-lede">${DESCRIPTION}</p>
      <ul class="hub-jump-list" role="list">${nav ? '<li><a href="#edition-months">Browse by month</a></li>' : ''}
        <li>${link(EDITION_FEED,'RSS feed')}</li></ul></div>`
    return { title:title + ' · OPAX', description:DESCRIPTION, canonical, noindex:Boolean(period) || !rows.length,
      trail:period ? [{label:TITLE,href:ARCHIVE},{label:title}] : [{label:TITLE}],
      prerender:shell(head + (rows.length ? `<ul class="ui-list hub-records" data-density="airy" role="list">${rows.map(row).join('')}</ul>` : '<p>No editions have been published yet.</p>') + nav),
      jsonLd:{'@type':'ItemList', numberOfItems:rows.length, itemListElement:rows.map(({post},i) => ({
        '@type':'ListItem', position:i+1, name:post.title, url:ORIGIN + ARCHIVE + '/' + post.date,
      }))} }
  } catch { return problem(503) }
}

// RSS readers may render descriptions as HTML. Escape HTML first, then XML.
// Only edition metadata and stable sources belong here, never social captions.
function item({post, published}: Entry) {
  const [kind, publisher, action] = source[post.kind]
  const address = ORIGIN + ARCHIVE + '/' + post.date
  const description = `<p>${displayDate(post.date)} · ${kind} · ${publisher}</p><p>${link(post.url, action)}</p>`
  return `<item><title>${esc(headline(post).replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,''))}</title>
<link>${address}</link><guid isPermaLink="true">${address}</guid>
<pubDate>${published.toUTCString()}</pubDate><category>${kind}</category><description>${esc(description)}</description></item>`
}

export async function editionFeed(request: Request, env: Journal, now = Date.now()) {
  try {
    const entries = await publishedEditions(env,null,now)
    const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>OPAX daily editions</title><link>${ORIGIN}${ARCHIVE}</link><description>${DESCRIPTION}</description><language>en-au</language>
<atom:link href="${ORIGIN}${EDITION_FEED}" rel="self" type="application/rss+xml"/>
${entries.map(item).join('\n')}
</channel></rss>`
    const etag = await htmlValidator([body])
    const headers = new Headers({'content-type':'application/rss+xml; charset=utf-8', 'cache-control':APP_CACHE, 'x-robots-tag':'noindex', etag})
    return notModified(request,etag,headers) ?? new Response(request.method === 'HEAD' ? null : body,{headers})
  } catch {
    return new Response(null,{status:503, headers:{'cache-control':'no-store','retry-after':'60','x-robots-tag':'noindex'}})
  }
}
