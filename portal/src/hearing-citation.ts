import { pageLabel, readHearing } from './estimates-video'
import type { ReadAsset } from './seo-content'

// One turn in the locally published PDF transcript. The sequence number is
// neither a page number nor a video timestamp. Withdraw the page on any drift.
export async function hearingCitation(read: ReadAsset, meta: Record<string, unknown>, body: string) {
  const anchor = typeof meta.citation_anchor === 'string' &&
    /^committees\/estimate\/(\d{5})\/lpdf\/(\d{4,5})$/.exec(meta.citation_anchor)
  if (!anchor) return null
  const [, ref, seq] = anchor
  const record = await readHearing(read, ref)
  // Three saved ParlInfo links still use HTTP. Match the entire published
  // HTTPS URL, including its original, sometimes non-zero document fragment.
  const source = typeof meta.source_url === 'string' && meta.source_url.replace(/^http:/, 'https:')
  if (!record || record.hearing.source !== source || record.hearing.date !== meta.date) return null
  const turn = record.turns[Number(seq) - 1]
  if (!turn?.text || turn.speaker !== meta.speaker_raw || !turn.pages?.length ||
      !turn.pages.every((page, i) => Number.isSafeInteger(page) && page > 0 && (!i || page === turn.pages[i-1] + 1))) return null
  // The indexed turn can carry a bracketed subject before the actual words.
  if (body !== turn.text && body.replace(/^\[[^\]\n]+\]\s+/, '') !== turn.text) return null
  return { url: record.hearing.source, citation: { ref, location: pageLabel(turn), revision: record.hearing.revision } }
}
