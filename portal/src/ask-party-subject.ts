import {PERSON_PATHS} from '../public/party-page.js'
import {inferPeriod} from './ask-period'
import {historicalIdentityQuestion} from './ask-identity-intent'
import {rankingRepairQuestion} from './research-ranking-repair.mjs'

/** The roster establishes a current party only for one fully identified person.
 * It cannot establish dated membership or turn independents into a party.
 * A subject the roster cannot settle is never a question back to the reader: the
 * question goes to research as written, and the model resolves the person. */
export function resolvePartySubject(question: string, roster: unknown): { question: string; modelOnly?: true } {
  if (!/[’']s\s+party\b|\bthe party of\b/i.test(question)) return { question }
  const unchanged = { question }
  // Today's roster says nothing about a party in a named year or period, or "when", "during" or "after" something.
  if (inferPeriod(question).kind !== 'all' || historicalIdentityQuestion(question) || /\b(?:when|while|during|around|after)\b/i.test(question)) return unchanged
  const records = (roster as { people?: { name: string; full?: string; display_name?: string; slug?: string; party_now?: string }[] } | null)?.people ?? []
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const fullName = (s: unknown): s is string => typeof s === 'string' && /^\S+\s+\S/.test(s.trim())
  const matches: { start: number; end: number; party?: string; identity: number }[] = []
  for (const [identity, person] of records.entries()) {
    const names = [person.name, person.full, person.display_name].filter(fullName)
    if (!names.length) continue // Bare indexed surnames are never identities.
    const paths = PERSON_PATHS.exact as Record<string, string>
    const slug = person.slug ?? names.map(name => paths[name]?.split('/').at(-1)).find(Boolean)
    const aliases = new Set([...names, ...(slug && /^[\p{L}\p{N}]+(?:[-_][\p{L}\p{N}]+)+$/u.test(slug) ? [slug] : [])])
    for (const alias of aliases) {
      const pattern = new RegExp(`(?<![\\p{L}\\p{N}_-])(?:${escape(alias)}[’']s\\s+party|the party of\\s+${escape(alias)})(?![\\p{L}\\p{N}_-])`, 'giu')
      for (const m of question.matchAll(pattern)) matches.push({ start: m.index!, end: m.index! + m[0].length, party: person.party_now?.trim(), identity })
    }
  }
  const spans = matches.filter(m => !matches.some(n => n.start <= m.start && n.end >= m.end && n.end - n.start > m.end - m.start))
  let resolved = question
  for (const span of spans.sort((a, b) => b.start - a.start)) {
    const owners = spans.filter(m => m.start === span.start && m.end === span.end)
    if (new Set(owners.map(m => m.identity)).size !== 1) return unchanged
    const affiliation = span.party?.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    if (!affiliation || /^(?:independent|independents|ind|unaffiliated|not affiliated|no party|none|unknown|n a|non aligned|non partisan|nonpartisan|crossbench)$/.test(affiliation)) return unchanged
    if (owners[0] !== span) continue
    resolved = resolved.slice(0, span.start) + span.party + resolved.slice(span.end)
  }
  if (/[’']s\s+party\b|\bthe party of\b/i.test(resolved)) return unchanged
  // Only the exact donor-ranking grammar may hand a roster-inferred party to the receipts table.
  // Every other question carries the party to the research model alone.
  return rankingRepairQuestion(resolved, {}, {unqualified:true}) ? { question: resolved } : { question: resolved, modelOnly: true }
}
