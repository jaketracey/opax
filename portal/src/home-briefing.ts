import { shortDate } from '../public/format.js'
import { briefingEditions } from './edition-archive'
import { escapeHtml as esc } from './seo-content'
import { reportsEnabled } from './reports-gate'
import { reviewedSpeechPairs } from './daily-post'
import { melbourneDay } from './app-http'

type Edition = Awaited<ReturnType<typeof briefingEditions>>[number]
type HomeEnv = Pick<Env, 'COMMUNITY_DB' | 'REPORTS_ENABLED'>
const day = (date: string) => new Date(date).toLocaleDateString('en-AU', {
  timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric', weekday: 'long',
})
const editionDate = (date: string) => `<time datetime="${date}"><span>${day(date)}</span><span>${shortDate(date)}</span></time>`

/** A reviewed lead only accompanies its matching record. Every other edition
 * gets its own title, permanent archive link and a contextual Parliament image. */
function lead(post: Edition) {
  if (post.subject === 'contract:tas:14893') return null
  const chamber = post.kind === 'bill' || post.kind === 'politician'
  const photo = chamber ? 'parliament-house-forecourt' : 'parliament-house-flagpole'
  const label = post.kind === 'politician' ? 'In Parliament' : post.label
  const title = post.kind === 'politician' ? `${post.title} in Parliament` : post.title
  const action = {
    politician:'Read the speeches and check the voting record', bill:'Read about the bill and check the source documents',
    topic:'Read the report and its sources', grant:'See the award and who received it',
    program:'Compare awards under this program', largest:'See which projects received the largest awards',
    contract:'See the contract value and supplier', donation:'Check the disclosures and amounts',
  }[post.kind]
  return `<a class="brief-lead" href="${post.href}">
    <img fetchpriority="high" src="/social/photos/${photo}.jpg" alt="">
    <div class="brief-copy"><span class="brief-label">${esc(label)}</span>
      <h2${title.length > 92 ? ' class="long-title"' : ''}>${esc(title)}</h2>
      <p>${action}</p>
    </div></a>`
}

export function renderBriefing([first, ...rest]: Edition[]) {
  if (!first) return null
  const recent = rest.map(post => `<li><a href="${post.href}">
    <span class="brief-label">${esc(post.label)} <time datetime="${post.date}">${shortDate(post.date)}</time></span>
    <h3>${esc(post.title)}</h3></a></li>`).join('')
  return { date: editionDate(first.date), lead: lead(first), recent }
}

type Result = ReturnType<typeof renderBriefing>
// Keep the public journal off the hot path. Never share results across
// bindings, Melbourne days or the optional reports publication gate.
const cache = new WeakMap<HomeEnv['COMMUNITY_DB'], { until: number; key: string; result: Result }>()
export async function homeBriefing(env: HomeEnv, now = Date.now()): Promise<Result> {
  if (!env.COMMUNITY_DB) return null
  const key = melbourneDay(now) + ':' + reportsEnabled(env.REPORTS_ENABLED)
  const hit = cache.get(env.COMMUNITY_DB)
  if (hit && hit.until > now && hit.key === key) return hit.result
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const result = await Promise.race([
      briefingEditions(env, now).then(renderBriefing),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 900) }),
    ])
    cache.set(env.COMMUNITY_DB, { result, key, until: now + (result ? 300_000 : 30_000) })
    return result
  } catch {
    return null
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

// Rotate the opening comparison in the delivered HTML, including for readers
// without JS. Interleave topics and bound the markup as the archive grows.
export function renderComparisons(file: Parameters<typeof reviewedSpeechPairs>[0], now = Date.now()) {
  const counts = new Map<string, number>()
  const pairs = reviewedSpeechPairs(file, melbourneDay(now))
    .filter(p => p.earlier.date.slice(0, 4) !== p.recent.date.slice(0, 4))
    .map(pair => {
      const round = counts.get(pair.topic) || 0
      counts.set(pair.topic, round + 1)
      return { pair, round }
    }).sort((a, b) => a.round - b.round)
  if (!pairs.length) return null
  const first = Math.floor(now / 3_600_000) % pairs.length
  const window = [...pairs.slice(first), ...pairs.slice(0, first)].slice(0, 8)
  const cards = window.map(({ pair }, i) => {
    const name = pair.chamber === 'senate' ? 'Senator ' + pair.speaker : pair.speaker + ' MP'
    const links = [pair.earlier, pair.recent].map((speech, year) => {
      const id = (year ? 'quote-late' : 'quote-early') + (i ? '-' + i : '')
      return `<a id="${id}" class="brief-quote" href="/doc/${speech.slug}" data-year="${speech.date.slice(0,4)}"${i || !year ? ' inert' : ''}>
        <blockquote>“${esc(speech.excerpt.quote)}”</blockquote>
        <span class="brief-person"><img src="/photos/${pair.personId}.webp" alt="" width="44" height="44" loading="lazy">
        <span><strong>${esc(name)}</strong><small>${shortDate(speech.date)} · ${speech.excerpt.proof ? 'Proof Hansard' : 'Hansard'}</small></span></span>
      </a>`
    }).join('')
    return `<div class="quote-pair" data-label="${esc(pair.speaker + ' · ' + pair.topic)}">${links}</div>`
  }).join('')
  const earlier = window[0].pair.earlier
  return cards + `<noscript><a href="/doc/${earlier.slug}">Read the earlier speech from ${shortDate(earlier.date)}</a></noscript>`
}
