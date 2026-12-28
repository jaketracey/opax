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
  return data?.hearings?.length || data?.recordings?.length ? data : null
}

// Only a published hearing key can select a transcript. Never accept a URL or evidence from the client.
export async function readHearing(read: ReadAsset, ref: unknown) {
  if (typeof ref !== 'string' || !/^\d{5}$/.test(ref)) return null
  const hearing = (await videoIndex(read))?.hearings.find(h => h.ref === ref)
  return hearing ? readTranscript(read, hearing) : null
}

async function readTranscript(read: ReadAsset, hearing: Hearing) {
  const data = await read<{ ref: string; turns: HearingTurn[] }>(`/hubs/hearing-turns/${hearing.ref}.json`).catch(() => null)
  if (data?.ref !== hearing.ref || !data.turns?.length) return null
  // Never show an exchange or answer against a partial export missing a cited turn.
  if (hearing.highlights.some(item => item.seq.some(seq => !data.turns[seq-1]))) return null
  return { hearing, turns: data.turns }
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

export function watchLinks(h: Recording) {
  return h.videos.map((v,i) => {
    const label = h.videos.length === 1 ? 'Watch' : 'Part ' + (i+1)
    return `<a aria-label="${label} · ${esc(fullTitle(h))} on YouTube" href="${watchUrl(v.id)}">${label}</a>`
  }).join(' · ')
}

export function recordingLinks(recordings: Recording[]) {
  return `<p>OPAX doesn’t yet have Hansard for ${recordings.length === 1 ? 'this hearing' : 'these hearings'}. Watch on Parliament’s YouTube channel.</p>
    <ul class="ui-list" role="list">${recordings.map(h => `<li>${esc(fullTitle(h))} · ${watchLinks(h)}</li>`).join('')}</ul>`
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
  const description = 'Watch senators question ministers and officials about public spending. Where OPAX has Hansard, you can read highlights or ask a question about that day’s evidence.'
  const { hearings, recordings } = index
  // Count committee days, including hearings with only a recording, once per hearing.
  const total = hearings.length + recordings.length
  const days = [...new Set([...hearings, ...recordings].map(h => h.date))].sort().reverse()
  const groups = days.map(day => ({ day, rows: hearings.filter(h => h.date === day), videos: recordings.filter(h => h.date === day) }))
  const firstVideoOnly = groups.find(g => g.videos.length)
  const coverage = firstVideoOnly ? ` · <a href="#recordings-${firstVideoOnly.day}">${recordings.length} video only</a>` : ''
  const body = `<div class="ui-page-head" data-estimates-video><h1>${title}</h1><p class="ui-lede">${description}</p>
    <p class="ui-page-meta">${total} ${total === 1 ? 'hearing' : 'hearings'} · ${hearings.length} with Hansard${coverage} · <a href="/estimates">All estimates transcripts</a></p></div>
    <nav class="video-kinds" aria-label="Hearing dates"><ul role="list">${groups.map(({ day, rows, videos }) =>
      `<li><a class="ui-chip" href="#day-${day}">${esc(shortDate(day))} <span class="video-kind-count">${rows.length + videos.length}</span></a></li>`).join('')}</ul></nav>
    ${groups.map(({ day, rows, videos }) => `<section class="ui-section hearing-day" id="day-${day}">
      <h2 class="ui-section-title">${esc(shortDate(day))}</h2>
      ${rows.length ? `<div class="hearing-grid">${rows.map(card).join('')}</div>` : ''}
      ${videos.length ? `<h3 class="ui-subsection-title hub-section" id="recordings-${day}">Video only</h3>${recordingLinks(videos)}` : ''}</section>`).join('')}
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
    // Adjacent excerpts can be many pages apart. Keep omissions outside the quoted evidence.
    const gaps = item.seq.map((seq, i) => i ? seq - item.seq[i-1] - 1 : 0)
    const label = gaps.some(Boolean) ? 'Read selected excerpts' : 'Read the exchange'
    const evidence = quotes.map((t, i) => {
      const gap = gaps[i]
      const note = gap < 0 ? 'Earlier in the hearing' : `${gap} speaking ${gap === 1 ? 'turn' : 'turns'} omitted`
      return `${gap ? `<p class="ui-row-meta">${note}</p>` : ''}<blockquote><strong>${esc(t.speaker)} · ${pageLabel(t)}</strong><p>${escapeTurn(t.text)}</p></blockquote>`
    }).join('')
    return `<article><h3>${esc(item.title)}</h3><p>${esc(item.text)}</p>
      <details><summary>${label} · ${pages.length > 1 ? 'pp.' : 'p.'} ${pages.join(', ')}</summary>
      ${evidence}</details></article>`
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
      <p class="ui-row-meta">${esc(h.revision)} Hansard. ${h.revision === 'Proof' ? 'The official transcript may include corrections. ' : ''}Page numbers refer to Hansard. OPAX has no matching video timestamps. <a href="${esc(h.source)}">Open Hansard on ParlInfo</a></p>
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
  const index = ref === null || /^\d{5}$/.test(ref) ? await videoIndex(read) : null
  if (index && ref === null) return listing(index, footer)
  const hearing = index?.hearings.find(h => h.ref === ref)
  if (hearing) {
    const record = await readTranscript(read, hearing)
    if (record) return detail(hearing, record.turns, footer)
  }
  // Keep missing detail URLs out of the catalogue. Recover known recordings without
  // offering highlights or Ask, and distinguish an asset failure from a missing transcript.
  const recording = hearing ?? index?.recordings.find(h => h.ref === ref)
  const heading = recording ? fullTitle(recording) : 'Hearing unavailable'
  const description = hearing ? 'OPAX couldn’t load this transcript.'
    : recording ? 'OPAX doesn’t yet have Hansard for this hearing.' : 'This hearing is unavailable.'
  const body = `<div class="ui-page-head"><h1>${esc(heading)}</h1><p class="ui-lede">${description}</p></div>
    ${recording ? `<p>Watch on Parliament’s YouTube channel · ${watchLinks(recording)}</p>
      ${hearing ? `<p><a href="${esc(hearing.source)}">Open ${esc(hearing.revision)} Hansard on ParlInfo</a></p>` : ''}
      <p><a href="/estimates/${recording.date.slice(0,7)}">This round’s transcripts</a></p>` : ''}
    <p>${ref !== null ? `<a href="${ESTIMATES_VIDEO}">All estimates videos</a> · ` : ''}<a href="/video/senate">Browse Senate video</a></p>`
  return { title: heading, description, jsonLd: null, status: 404, html: hubShell(body, footer) }
}
