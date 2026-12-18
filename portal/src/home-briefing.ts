import { briefingEditions } from './edition-archive'
import { escapeHtml as esc } from './seo-content'
import { reportsEnabled } from './reports-gate'
import { melbourneDay } from './app-http'

type Edition = Awaited<ReturnType<typeof briefingEditions>>[number]
type HomeEnv = Pick<Env, 'COMMUNITY_DB' | 'REPORTS_ENABLED'>
const day = (date: string, short = false) => new Date(date).toLocaleDateString('en-AU', {
  timeZone: 'UTC', day: 'numeric', month: short ? 'short' : 'long', year: 'numeric',
  ...(short ? {} : { weekday: 'long' }),
})
const editionDate = (date: string) => `<time datetime="${date}"><span>${day(date)}</span><span>${day(date,true)}</span></time>`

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
    <span class="brief-label">${esc(post.label)} <time datetime="${post.date}">${day(post.date,true)}</time></span>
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
