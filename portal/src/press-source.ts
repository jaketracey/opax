import { escapeHtml, safeHref } from './seo-content.ts'

// The same five publishers as words_press_releases.py. The NSW and Treasury
// records use numeric IDs in OPAX and independent editorial paths at source.
const publishers = new Map([
  ['qld', { prefix: 'qld', host: 'statements.qld.gov.au', name: 'Queensland Government' }],
  ['vic', { prefix: 'vic', host: 'www.premier.vic.gov.au', name: 'Premier of Victoria' }],
  ['nsw', { prefix: 'nsw', host: 'www.nsw.gov.au', name: 'NSW Government' }],
  ['pmtranscripts', { prefix: 'pmt', host: 'pmtranscripts.pmc.gov.au', name: 'PM Transcripts' }],
  ['treasury', { prefix: 'tre', host: 'ministers.treasury.gov.au', name: 'Australian Treasury' }],
])

/** Only link a recorded original that matches the source and record. */
function originalLink(slug: string, source: string, value: unknown): string {
  const publisher = publishers.get(source)
  const href = typeof value === 'string' && safeHref(value)
  if (!publisher || !href || !href.startsWith('https://')) return ''
  const url = new URL(href)
  const prefix = 'press-' + publisher.prefix + '-'
  if (!slug.startsWith(prefix) || url.host !== publisher.host || url.username || url.password || url.pathname === '/') return ''
  const id = slug.slice(prefix.length)
  if (source === 'qld' && url.pathname !== '/statements/' + id) return ''
  if (source === 'vic' && url.pathname !== '/' + id) return ''
  if (source === 'pmtranscripts' && url.pathname !== '/release/transcript-' + id) return ''
  return `<a href="${escapeHtml(href)}" rel="noopener noreferrer">Read the original · ${publisher.name}</a>`
}

/** The date and attribution belong to the record, even when its link is missing. */
export function pressSourceHTML(slug: string, source: string, value: unknown, byline = ''): string {
  const link = originalLink(slug, source, value)
  return `<p>${byline ? escapeHtml(byline) + '<br>' : ''}${link || 'Original link unavailable.'}</p>`
}
