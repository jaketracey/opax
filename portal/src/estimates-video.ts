import { MACHINE_NOTICE_STORED } from '../public/machine-notice.js'
import { shortDate } from '../public/format.js'
import { thumbUrl, videoCardHTML, watchUrl } from '../public/video-card.js'
import { escapeHtml as esc, type ReadAsset } from './seo-content'
import { hubShell, type HubFooterConfig } from './hubs'
import { trail } from './nav-model.mjs'

export const ESTIMATES_VIDEO = '/video/estimates'
interface Recording {
  ref: string
  committee: string
  date: string
  videos: { id: string; title: string }[]
}
export interface Hearing extends Recording {
  summary: string
  highlights: { title: string; text: string; question: string; seq: number[] }[]
  source: string
  revision: string
}
export interface HearingTurn { speaker: string; pages: number[]; text: string }
export interface VideoIndex { updated: string; hearings: Hearing[]; recordings: Recording[]; channel: string }
const title = 'Senate estimates videos'
const pathFor = (h: Hearing) => `${ESTIMATES_VIDEO}/${h.ref}`
const date = (h: Recording) => shortDate(h.date)
const fullTitle = (h: Recording) => `${h.committee} · ${date(h)}`

export async function videoIndex(read: ReadAsset) {
  const data = await read<VideoIndex>('/hubs/estimates-video.json').catch(() => null)
  return data?.hearings?.length ? data : null
}

// Only a published hearing key can select a transcript. Never accept a URL or evidence from the client.
export async function readHearing(read: ReadAsset, ref: unknown) {
  if (typeof ref !== 'string' || !/^\d{5}$/.test(ref)) return null
  const hearing = (await videoIndex(read))?.hearings.find(h => h.ref === ref)
  if (!hearing) return null
  const data = await read<{ ref: string; turns: HearingTurn[] }>(`/hubs/hearing-turns/${ref}.json`).catch(() => null)
  return data?.ref === ref && data.turns?.length ? { hearing, turns: data.turns } : null
}

export function pageLabel(turn: HearingTurn) {
  const pages = turn.pages
  return pages.length > 1 ? `pp. ${pages[0]}–${pages.at(-1)}` : `p. ${pages[0]}`
}

function card(h: Hearing) {
  return `<a class="hearing-card" href="${pathFor(h)}">
    <span class="hearing-poster"><img src="${thumbUrl(h.videos[0].id)}" width="480" height="360" alt="" loading="lazy" referrerpolicy="no-referrer">
      <svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19"/><path d="M16 12v16l12-8z"/></svg>
      <span>${esc(date(h))} · ${h.videos.length === 1 ? '1 recording' : h.videos.length + ' parts'}</span></span>
    <span class="hearing-title">${esc(h.committee)}</span>
    <span class="hearing-topics">${h.highlights.map(t => esc(t.title)).join(' · ')}</span>
  </a>`
}

function recordingLinks(recordings: Recording[]) {
  return `<p>OPAX doesn’t yet have Hansard for these hearings. Watch them on Parliament’s YouTube channel.</p>
    <ul class="ui-list" role="list">${recordings.map(h => `<li>${esc(fullTitle(h))} · ${h.videos.map((v,i) =>
      `<a href="${watchUrl(v.id)}">${h.videos.length === 1 ? 'Watch' : 'Part ' + (i+1)}</a>`).join(' · ')}</li>`).join('')}</ul>`
}

export function videoPreview(index: VideoIndex, showAll = false) {
  const hearings = showAll ? index.hearings : index.hearings.slice(0,3)
  const recordings = showAll ? index.recordings : []
  return `<section class="ui-section" data-estimates-video><h2 class="ui-section-title">Senate estimates</h2>
    ${hearings.length ? `<p class="ui-row-meta">Watch a hearing, read the highlights or ask a question about the evidence.</p>
    <div class="hearing-grid">${hearings.map(card).join('')}</div>` : ''}
    ${recordings.length && hearings.length ? '<h3 class="ui-subsection-title">More recordings</h3>' : ''}
    ${recordings.length ? recordingLinks(recordings) : ''}
    <a class="ui-button" href="${ESTIMATES_VIDEO}">All estimates hearings on video</a></section>`
}

function listing(index: VideoIndex, footer: HubFooterConfig) {
  const description = 'Watch senators question ministers and officials about public spending. Read the highlights or ask a question using the evidence from that day.'
  const { hearings, recordings } = index
  const groups = new Map<string, Hearing[]>()
  for (const h of hearings) groups.set(h.date, [...(groups.get(h.date) ?? []), h])
  const body = `<div class="ui-page-head" data-estimates-video><h1>${title}</h1><p class="ui-lede">${description}</p>
    <p class="ui-page-meta">${hearings.length} hearings with Hansard · <a href="/estimates">All estimates transcripts</a></p></div>
    <nav class="video-kinds" aria-label="Hearing dates"><ul role="list">${[...groups].map(([day, rows]) =>
      `<li><a class="ui-chip" href="#day-${day}">${esc(date(rows[0]))} <span class="video-kind-count">${rows.length}</span></a></li>`).join('')}</ul></nav>
    ${[...groups].map(([day, rows]) => `<section class="ui-section hearing-day" id="day-${day}">
      <h2 class="ui-section-title">${esc(date(rows[0]))}</h2><div class="hearing-grid">${rows.map(card).join('')}</div></section>`).join('')}
    ${recordings.length ? `<section class="ui-section"><h2 class="ui-section-title">More recordings</h2>
    ${recordingLinks(recordings)}</section>` : ''}
    <p class="ui-page-meta">Recordings from the <a href="${esc(index.channel)}">Australian Parliament House Streaming Portal</a>. Summaries use Committee Hansard.</p>`
  const jsonLd = { '@type': 'ItemList', itemListElement: hearings.map((h,i) => ({ '@type': 'ListItem', position: i+1, name: fullTitle(h), url: 'https://opax.com.au' + pathFor(h) })) }
  return { title, description, html: hubShell(body, footer, trail('/video/senate', title)), jsonLd, status: 200 }
}

// The shared metadata escaper caps each input at 5,000 characters. Escape
// only the special characters so a quoted turn always runs to its end.
const escapeTurn = (text: string) => text.replace(/[&<>"']/g, esc)

function detail(h: Hearing, turns: HearingTurn[], footer: HubFooterConfig) {
  const parts = h.videos.map((v, i) => `<div data-part="${i+1}">
    ${videoCardHTML({ ...v, date:h.date, kind:'estimates' })}
    <a class="hearing-original" href="${watchUrl(v.id)}">Watch part ${i+1} on YouTube</a></div>`).join('')
  const highlights = h.highlights.map(item => {
    const quotes = item.seq.map(seq => turns[seq-1])
    const pages = [...new Set(quotes.flatMap(t => t.pages))].sort((a,b) => a-b)
    return `<article><h3>${esc(item.title)}</h3><p>${esc(item.text)}</p>
      <details><summary>Read the exchange · ${pages.length > 1 ? 'pp.' : 'p.'} ${pages.join(', ')}</summary>
      ${quotes.map(t => `<blockquote><strong>${esc(t.speaker)} · ${pageLabel(t)}</strong><p>${escapeTurn(t.text)}</p></blockquote>`).join('')}
      </details></article>`
  }).join('')
  const body = `<div class="ui-page-head" data-estimates-video>
    <p class="hearing-kicker">Senate estimates · ${esc(date(h))}</p><h1>${esc(h.committee)}</h1>
    <p class="ui-lede">${esc(h.summary)}</p></div>
    <div class="hearing-layout">
      <section class="hearing-player" aria-label="Hearing recordings">
        <div class="hearing-parts" hidden>${h.videos.map((_,i) => `<button class="ui-chip" type="button" data-show-part="${i+1}">Part ${i+1}</button>`).join('')}</div>
        ${parts}
      </section>
      <section class="hearing-ask" aria-labelledby="hearing-question" hidden>
        <h2 id="hearing-question" class="ui-section-title">Ask about this hearing</h2>
        <p>Answers use this committee’s Hansard for ${esc(date(h))}, across all parts.</p>
        <form data-hearing="${h.ref}">
          <textarea class="ui-input" aria-label="Your question about this hearing" name="question" required maxlength="2000" rows="2" placeholder="What would you like to know?"></textarea>
          <button class="ui-button" type="submit" data-variant="primary">Ask OPAX</button>
          <button class="ui-button" type="button" data-cancel hidden>Cancel</button>
          <div class="hearing-prompts">${h.highlights.map(t => `<button type="button" data-question>${esc(t.question)}</button>`).join('')}</div>
        </form>
        <p role="status"></p><div data-answer tabindex="-1"></div>
      </section>
    </div>
    <section class="ui-section hearing-summary"><h2 class="ui-section-title">Hearing highlights</h2>
      <p class="ui-row-meta">${esc(h.revision)} Hansard. ${h.revision === 'Proof' ? 'The official transcript may include corrections. ' : ''}<a href="${esc(h.source)}">Open Hansard on ParlInfo</a></p>
      ${highlights}
      <p class="ui-row-meta">${esc(MACHINE_NOTICE_STORED)}</p>
    </section>
    <nav class="hub-jump" aria-label="More hearings"><ul class="hub-jump-list">
      <li><a href="${ESTIMATES_VIDEO}">All estimates videos</a></li>
      <li><a href="/estimates/${h.date.slice(0,7)}">This round’s transcripts</a></li></ul></nav>`
  const crumbs = trail('/video/senate', { label: title, href: ESTIMATES_VIDEO }, fullTitle(h))
  return { title: fullTitle(h) + ' · Senate estimates', description: h.summary, html: hubShell(body, footer, crumbs), jsonLd: null, status: 200 }
}

export async function estimatesVideoPage(read: ReadAsset, ref: string | null, footer: HubFooterConfig = {}) {
  if (ref === null) {
    const index = await videoIndex(read)
    if (index) return listing(index, footer)
  } else {
    const record = await readHearing(read, ref)
    if (record) return detail(record.hearing, record.turns, footer)
  }
  return { title: 'Hearing unavailable', description: 'This hearing is unavailable.', jsonLd: null, status: 404,
    html: hubShell(`<h1>Hearing unavailable</h1><a href="/video/senate">Browse Senate video</a>`, footer) }
}
