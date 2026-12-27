/** W13: the journal is the sole source. Runtime imports must stay pure. */
import {appJson, appRead, melbourneDay, readOnly, validDate, APP_CACHE} from './app-http'
import type {DailyPost} from './daily-post'

type EditionEnv = Pick<Env, 'COMMUNITY_DB'>
export type EditionRow = {date: string; subject: string; post_json: string; created_at: string}

// The recipient match was withdrawn in #662 after conflicting ABNs were found.
// Restrict the correction to the original citation in this edition's reader copy.
const correctedGrant = {date:'2026-11-18', subject:'grant:GA520888'}

export function storedEdition(row: EditionRow): DailyPost {
  const post = JSON.parse(row.post_json) as DailyPost
  if (!post || !validDate(row.date) || post.date !== row.date || post.subject !== row.subject
    || !['politician','bill','grant','topic','program','largest','contract','donation'].includes(post.kind)
    || ![post.subject,post.title,post.text,post.url].every(s => typeof s === 'string' && s.length > 0)
    || typeof row.created_at !== 'string' || !Number.isFinite(Date.parse(row.created_at))) throw new Error('Invalid edition')
  const link = new URL(post.url)
  const allowed = post.kind === 'contract' ? link.pathname === '/money/state-contracts' && /^tas:\d+$/.test(link.searchParams.get('record') || '')
    : post.kind === 'donation' ? /^\/subject\/donor\/[^/]+$/.test(link.pathname)
    : /^\/(?:subject\/person\/|bill\/|money\/grants(?:\/|$)|reports\/)/.test(link.pathname)
  if (link.origin !== 'https://opax.com.au' || link.username || link.password || !allowed) throw new Error('Invalid edition link')
  if (post.caption !== undefined && typeof post.caption !== 'string') throw new Error('Invalid caption')
  if (post.slides !== undefined && (!Array.isArray(post.slides) || post.slides.length < 3 || post.slides.length > 10
    || post.slides[0]?.type !== 'cover' || post.slides.at(-1)?.type !== 'source'
    || !post.slides.every(s => s && ['cover','number','picture','bars','ledger','timeline','division','list','source'].includes(s.type)
      && [s.kicker,s.title,s.alt].every(v => typeof v === 'string')))) throw new Error('Invalid slides')
  // The publisher put the same citation in both captions, slide prefixes and
  // source rows. Keep all other copy and credits, including the award link.
  if (post.kind === 'grant' && row.date === correctedGrant.date && row.subject === correctedGrant.subject) {
    const withdrawn = 'Disclosed donor: University of the Sunshine Coast, AEC annual return · 2018-19 · https://transparency.aec.gov.au/'
    const correction = 'We removed an incorrect donor reference because the ABNs differed.'
    post.text = post.text.replace(withdrawn, correction)
    if (post.caption) post.caption = post.caption.replace(withdrawn, correction)
    for (const slide of post.slides ?? []) {
      slide.alt = slide.alt.replace(withdrawn + '. ', '')
      if (slide.type === 'cover' && slide.line) slide.line = slide.line.replace(withdrawn + '. ', '')
      if ('lines' in slide && slide.lines?.[0] === withdrawn) slide.lines = slide.lines.slice(1)
      if (slide.type === 'source' && slide.rows?.[0] === withdrawn) slide.rows = slide.rows.slice(1)
    }
  }
  // Never add image URLs or live data to the journal's reader projection.
  return {date:post.date, kind:post.kind, subject:post.subject, title:post.title, text:post.text, url:post.url,
    ...(post.caption !== undefined ? {caption:post.caption} : {}), ...(post.slides !== undefined ? {slides:post.slides} : {})}
}

export async function appEdition(req: Request, env: EditionEnv, at = Date.now()): Promise<Response> {
  const method = readOnly(req)
  if (method) return method
  const url = new URL(req.url)
  const value = url.pathname.slice('/api/app/v1/edition/'.length)
  if (url.search) return appJson(req, {error:'invalid_query'}, 400)
  const today = melbourneDay(at)
  const date = value === 'today' || value === 'latest' ? today : value
  if (!validDate(date)) return appJson(req, {error:'invalid_date'}, 400)
  const missing = () => appJson(req, {error:'edition_not_published', date}, 404, {'cache-control':'public, max-age=60, must-revalidate'})
  if (date > today) return missing()
  try {
    // An edition is frozen before delivery. Only an accepted, journalled post
    // makes it public here; preparing/failed/uncertain editions remain absent.
    // The released v1 app cannot open donor or individual state-contract links.
    // Skip social-only rows here and in the widget so latest remains readable.
    const query = value === 'latest'
      ? env.COMMUNITY_DB.prepare(`SELECT e.date,e.subject,e.post_json,e.created_at FROM social_editions e
      WHERE e.date<=? AND EXISTS (SELECT 1 FROM social_deliveries d
        WHERE d.edition_date=e.date AND d.status='posted' AND d.post_id IS NOT NULL AND d.post_id!='')
      AND e.subject NOT LIKE 'donation:%' AND e.subject NOT LIKE 'contract:%'
      ORDER BY e.date DESC LIMIT 1`)
      : env.COMMUNITY_DB.prepare(`SELECT e.date,e.subject,e.post_json,e.created_at FROM social_editions e
      WHERE e.date=? AND EXISTS (SELECT 1 FROM social_deliveries d
        WHERE d.edition_date=e.date AND d.status='posted' AND d.post_id IS NOT NULL AND d.post_id!='')
      AND e.subject NOT LIKE 'donation:%' AND e.subject NOT LIKE 'contract:%'`)
    const row = await query.bind(date).first<EditionRow>()
    if (!row) return missing()
    const corrected = row.date === correctedGrant.date && row.subject === correctedGrant.subject
    return await appRead(req, {schema_version:1, date:row.date, created_at:row.created_at, edition:storedEdition(row)},
      value === 'today' || value === 'latest' || corrected ? APP_CACHE : 'public, max-age=86400, must-revalidate')
  } catch {
    return appJson(req, {error:'edition_unavailable'}, 503, {'retry-after':'60'})
  }
}
