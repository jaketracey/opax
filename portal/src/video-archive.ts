// /video/senate: every Senate upload OPAX links (public/video/senate.json, scripts/senate_video/),
// so videos outside the published sitting weeks are reachable too. Question Time and first
// speeches are the shared click-to-play card (public/video-card.js), grouped by year and month,
// newest first; the rest is a compact list of YouTube links, titled as the Senate published them.
// The filters are plain links and a GET form. They use the two published indexes, never
// a transcript fetch per hearing. The player loads only when a card is pressed.
import { sourceLineHTML } from '../public/party-page.js'
import { shortDate } from '../public/format.js'
import { videoCardHTML, watchUrl } from '../public/video-card.js'
import { escapeHtml as esc, type ReadAsset } from './seo-content'
import { hubShell, type HubFooterConfig, type Video } from './hubs'
import { ESTIMATES_VIDEO, videoIndex, videoPreview, type VideoIndex } from './estimates-video'
import { trail } from './nav-model.mjs'

export const VIDEO_PATH = '/video/senate'
const CHANNEL = 'https://www.youtube.com/@AuSenate'
const YOUTUBE_TERMS = 'https://www.youtube.com/t/terms'
const NOTE = 'Question Time and senators’ first speeches, as published by the Senate Public Information Office on YouTube.'
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/
/** What the page needs of a roster row: the name its link prints. */
interface Person { name: string; full?: string | null }

/** The filter's URL values, in chip order, and the data kind each one keeps. */
export const VIDEO_KINDS = [
  { param: 'question-time', kind: 'question_time', label: 'Question Time' },
  { param: 'first-speech', kind: 'first_speech', label: 'First speeches' },
  { param: 'other', kind: 'other', label: 'Other' },
] as const
type Kind = typeof VIDEO_KINDS[number]

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** The day a video files under: its sitting day from the title, else its upload day. */
const dayOf = (v: Video) => v.date || String(v.published || '').slice(0, 10)
const newestFirst = (a: Video, b: Video) => dayOf(b).localeCompare(dayOf(a)) || String(b.published || '').localeCompare(String(a.published || ''))
const count = (n: number) => n.toLocaleString('en-AU')
const QUERY_LIMIT = 100

function href(kind: string, query = '') {
  if (kind === 'estimates' && !query) return ESTIMATES_VIDEO
  const params = new URLSearchParams()
  if (kind) params.set('kind', kind)
  if (query) params.set('q', query)
  return params.size ? `${VIDEO_PATH}?${params}` : VIDEO_PATH
}

const fold = (s: string) => s.normalize('NFD').replace(/[\p{M}’']/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Two Question Time uploads have the same 2025 title, one published in 2024.
 * For date searches use the day filed, without claiming an upload day was a sitting. */
function filedDate(query: string) {
  if (/^\d{4}(-\d{2}(-\d{2})?)?$/.test(query)) return query
  const au = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(query)
  if (au) return `${au[3]}-${au[2].padStart(2, '0')}-${au[1].padStart(2, '0')}`
  const named = /^(?:(\d{1,2}) )?([a-z]{3,}) (\d{4})$/.exec(fold(query))
  if (!named) return null
  const month = MONTHS.findIndex(m => m.toLowerCase().startsWith(named[2])) + 1
  if (!month) return null
  const yearMonth = `${named[3]}-${String(month).padStart(2, '0')}`
  return named[1] ? `${yearMonth}-${named[1].padStart(2, '0')}` : yearMonth
}

/** Search only the catalogue, including roster names and estimates highlight titles. */
function videoMatcher(query: string) {
  const exact = filedDate(query)
  const terms = fold(query).split(' ').filter(Boolean)
  return (day: string, title: string) => {
    if (exact) return day.startsWith(exact)
    const month = MONTHS[Number(day.slice(5, 7)) - 1] || ''
    const words = fold(`${title} ${shortDate(day)} ${month}`).split(' ')
    // A search for 3 March must not also find 13 March.
    return terms.length > 0 && terms.every(t => /^\d+$/.test(t) ? words.includes(t) : words.some(w => w.includes(t)))
  }
}

// In a committee-and-date search, neither "Part 1" nor the month in "29/10/2026"
// should supply a missing day. Keep parts together and spell out numeric months.
function hearingTerms(text: string) {
  return text.replace(/\bpart\s+(\d+)\b/gi, 'part$1')
    .replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (date, d, m, y) =>
      MONTHS[Number(m) - 1] ? `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}` : date)
}

function searchForm(kind: string, query: string) {
  return `<form role="search" aria-label="Senate video" class="video-search" method="get" action="${VIDEO_PATH}">
    ${kind ? `<input type="hidden" name="kind" value="${esc(kind)}">` : ''}
    <label class="ui-field">Find a video
      <input class="ui-input" type="search" name="q" maxlength="${QUERY_LIMIT}" value="${esc(query)}" placeholder="Name, topic or date">
    </label>
    <button class="ui-button" data-variant="primary" type="submit">Search</button>
    ${query ? `<a href="${esc(href(kind))}">Clear search</a>` : ''}
  </form>`
}

/** Year, then month, newest first: [[year, [[month, rows]]]]. Rows without any date are left out. */
export function groupVideos(rows: readonly Video[]): [string, [string, Video[]][]][] {
  const years = new Map<string, Map<string, Video[]>>()
  for (const v of [...rows].sort(newestFirst)) {
    const day = dayOf(v)
    if (!/^\d{4}-\d{2}/.test(day)) continue
    const months = years.get(day.slice(0, 4)) ?? years.set(day.slice(0, 4), new Map()).get(day.slice(0, 4))!
    const month = day.slice(0, 7)
    months.get(month)?.push(v) ?? months.set(month, [v])
  }
  return [...years].map(([year, months]) => [year, [...months]])
}

/** A first speech matched to a roster row links that senator's page; the label is the roster's name. */
function personFor(v: Video, bySlug: ReadonlyMap<string, Person>) {
  if (v.kind !== 'first_speech' || !v.person_slug) return null
  const p = bySlug.get(v.person_slug)
  return { href: `/subject/person/${v.person_slug}`, label: p ? (p.full || p.name) : 'The senator’s page' }
}

export function renderSenateVideo(
  data: { meta?: { updated?: string }; videos?: Video[] } | null, kindParam: string | null,
  bySlug: ReadonlyMap<string, Person> = new Map(), footer: HubFooterConfig = {}, estimates?: VideoIndex | null, search = '',
) {
  const all = (Array.isArray(data?.videos) ? data!.videos : []).filter(v => v?.chamber === 'senate' && VIDEO_ID.test(v.id))
  const query = search.trim().slice(0, QUERY_LIMIT).trim()
  const matches = videoMatcher(query)
  const videos = query ? all.filter(v => {
    const person = v.kind === 'first_speech' && v.person_slug && bySlug.get(v.person_slug)
    return matches(dayOf(v), `${v.title} ${person ? person.full || person.name : ''}`)
  }) : all
  // Parliament's recording titles carry the full committee name, part and numeric date.
  // Match each part separately, keeping the hearing as the unit of the result.
  const matchesPart = videoMatcher(hearingTerms(query))
  const matchesHearing = (h: VideoIndex['recordings'][number], topics = '') =>
    h.videos.some(v => matchesPart(h.date, `Senate estimates ${h.committee} ${topics} ${hearingTerms(v.title || '')}`))
  const hearings = estimates && query ? {
    ...estimates,
    hearings: estimates.hearings.filter(h => matchesHearing(h, h.highlights.map(t => t.title).join(' '))),
    recordings: estimates.recordings.filter(h => matchesHearing(h)),
  } : estimates
  const hearingCount = hearings ? hearings.hearings.length + hearings.recordings.length : 0
  const of = (k: Kind) => videos.filter(v => v.kind === k.kind)
  // An unknown ?kind= shows everything; the canonical is the bare page either way.
  const chosen = VIDEO_KINDS.find(k => k.param === kindParam) ?? null
  const onlyEstimates = kindParam === 'estimates' && !!estimates
  const kind = chosen?.param ?? (onlyEstimates ? 'estimates' : '')
  const shown = chosen ? of(chosen) : onlyEstimates ? [] : videos
  const cards = shown.filter(v => v.kind === 'question_time' || v.kind === 'first_speech')
  const others = shown.filter(v => v.kind === 'other').sort(newestFirst)

  const title = 'Senate video'
  const description = estimates ? 'Question Time, senators’ first speeches and estimates hearings from the Australian Parliament.' : NOTE
  const channels = []
  if (!onlyEstimates && data) channels.push({ href: CHANNEL, label: 'AuSenate – Senate Public Information Office',
    name: 'AuSenate YouTube channel', series: 'AuSenate', updated: data.meta?.updated })
  if (!chosen && estimates) channels.push({ href: estimates.channel, label: 'Australian Parliament House Streaming Portal (estimates)',
    name: 'Estimates on YouTube', series: 'Estimates', updated: estimates.updated })
  const singleChannel = channels.length === 1 ? channels[0] : null
  const source = sourceLineHTML({ updated: singleChannel?.updated, source: singleChannel?.name || 'Parliament on YouTube',
    originals: [...channels, { href: YOUTUBE_TERMS, label: 'YouTube Terms of Service' }],
    facts: singleChannel ? [] : channels.filter(c => c.updated).map(c => [c.series, 'Updated ' + esc(shortDate(c.updated))]),
    notes: ['OPAX links to or embeds complete recordings. It never downloads, clips or re-hosts them. YouTube provides playback under its terms. For the words spoken, check Hansard.'] })
  let body = `<div class="ui-page-head"><h1>${esc(title)}</h1>${query ? '' : `<p class="ui-lede">${esc(description)}</p>`}${source}
    ${all.length || estimates || query ? searchForm(kind, query) : ''}</div>`

  // The archive has a separate estimates directory. A search includes matching hearings
  // in the results, counting each hearing once even if it has multiple recordings.
  const chips = [{ param: '', label: 'All', n: videos.length + hearingCount },
    ...VIDEO_KINDS.map(k => ({ param: k.param, label: k.label, n: of(k).length })).filter(c => c.n || (query && c.param === kind))]
  if (estimates && (hearingCount || onlyEstimates)) chips.push({ param: 'estimates', label: 'Estimates', n: hearingCount })
  if (all.length || estimates) body += `<nav class="video-kinds" aria-label="Show"><ul role="list">${chips.map(c =>
    `<li><a class="ui-chip" href="${esc(href(c.param, query))}"${c.param === kind ? ' aria-current="true"' : ''}>${esc(c.label)} <span class="video-kind-count">${count(c.n)}</span></a></li>`).join('')}</ul></nav>`
  const showHearings = !chosen && hearingCount > 0
  if (hearings && showHearings) body += videoPreview(hearings, !!query || onlyEstimates)

  // A lone search result already shows its date on the card.
  const single = query && cards.length === 1 && !others.length && !showHearings
  const years = single ? [] : groupVideos(cards)
  const jumps = [...years.map(([y]) => ({ id: `y${y}`, label: y })), ...(others.length && cards.length ? [{ id: 'other-video', label: 'Other Senate videos' }] : [])]
  if (jumps.length > 1) body += `<nav class="hub-jump" aria-label="Years"><ul class="hub-jump-list">${jumps.map(j => `<li><a href="#${j.id}">${esc(j.label)}</a></li>`).join('')}</ul></nav>`

  const cardGrid = (rows: Video[]) => `<div class="video-cards">${rows.map(v => videoCardHTML(v, { person: personFor(v, bySlug) })).join('')}</div>`
  if (single) body += cardGrid(cards)
  for (const [year, months] of years) {
    body += `<section class="ui-section video-year" id="y${year}"><h2 class="ui-section-title">${year}</h2>`
    for (const [month, rows] of months) {
      body += `<h3 class="ui-subsection-title" id="m${month}">${MONTHS[Number(month.slice(5, 7)) - 1]} ${year}</h3>`
        + cardGrid(rows)
    }
    body += '</section>'
  }
  if (others.length) body += `<section class="ui-section" id="other-video"><h2 class="ui-section-title">Other Senate videos</h2>`
    + `<p class="video-others-note">“60 seconds in the Senate”, lectures, valedictories and explainers. Each opens on YouTube.</p>`
    + `<ul class="ui-list video-others" role="list">${others.map(v => `<li><p class="ui-row-title"><a href="${esc(watchUrl(v.id))}" rel="noopener">${esc(v.title)}</a></p>`
      + `<p class="ui-row-meta">${esc([dayOf(v) ? (v.date ? '' : 'Uploaded ') + shortDate(dayOf(v)) : '', 'YouTube'].filter(Boolean).join(' · '))}</p></li>`).join('')}</ul></section>`
  const results = shown.length + (showHearings ? hearingCount : 0)
  if (!results) {
    if (!query) body += `<p class="video-empty">${all.length ? 'No videos of this kind yet.' : 'No Senate videos are published here yet.'} <a href="${VIDEO_PATH}">All Senate video</a></p>`
    else if (kind && (videos.length || hearingCount)) body += `<p class="video-empty">No matches in this category. <a href="${esc(href('', query))}">See matches in all categories</a></p>`
    else body += `<p class="video-empty">No matching videos. Try a surname, a shorter title or a date such as 26 November 2026.
      For words spoken in Parliament, <a href="/ask?${esc(new URLSearchParams({view: 'search', q: query}).toString())}">search the record</a>.</p>`
  }

  const pageTitle = query ? `${title} search · ${count(results)} ${results === 1 ? 'result' : 'results'}`
    : chosen ? `${title}: ${chosen.label}` : title
  return { title: pageTitle, description, html: hubShell(body, footer, trail(VIDEO_PATH)), jsonLd: null, status: 200 }
}

export async function senateVideoPage(read: ReadAsset, kindParam: string | null, bySlug: ReadonlyMap<string, Person> = new Map(), footer: HubFooterConfig = {}, search = '') {
  const [data, estimates] = await Promise.all([
    read<{ meta?: { updated?: string }; videos?: Video[] }>('/video/senate.json').catch(() => null), videoIndex(read),
  ])
  return renderSenateVideo(data, kindParam, bySlug, footer, estimates, search)
}
