import type { RemunerationRecord } from './research-types'

/** Annual-report intent and display rules shared by retrieval and writing. */
export function agencyHeadRanking(question: string): boolean {
  // Reader text: reject oversized input before regex work. No lazy captures or optional tails.
  if (question.length > 4000) return false
  return /\b(?:highest|largest|biggest|top|most)\b/i.test(question) &&
    /\b(?:paid|pay|remuneration|salary)\b/i.test(question) &&
    /\b(?:agency heads?|departmental secretar(?:y|ies)|department secretar(?:y|ies)|public servants?)\b/i.test(question) &&
    !/\bnamed\b/i.test(question)
}

/** A head title, rather than a substring in a deputy's or functional officer's title. */
export function isAgencyHead(position: unknown): boolean {
  const title = String(position ?? '').slice(0, 400).toLowerCase().trim()
    .replace(/^(?:acting|interim|a\/g|former)\s+/, '').replace(/[–—-]/g, ' ')
  if (/\b(?:deputy|assistant|associate|second|chief financial|chief operating|chief investment|company secretary)\b/.test(title)) return false
  // The chief of a business unit or subsidiary ("Chief Executive Officer Retail", "CEO (Voyages)") is not the body's head.
  if (/^(?:group\s+)?(?:ceo|chief executive(?: officer)?|managing director)\b[\s(,]*(?:retail|inland rail|voyages|asc shipbuilding|ais|australian institute of sport|investments|operations|regulation)\b/.test(title)) return false
  return /^(?:(?:group\s+)?(?:ceo|chief executive(?: officer)?|managing director)|md and ceo|secretary|director general|commissioner|chief commissioner|electoral commissioner|esafety commissioner|australian public service commissioner|australian statistician|auditor general|commonwealth ombudsman|inspector general)\b/.test(title)
}

const POST_NOMINALS = new Set(['AC', 'AO', 'AM', 'OAM', 'PSM', 'APM', 'AFSM', 'ESM', 'CSC', 'CSM', 'DSC', 'DSM', 'CVO', 'MVO', 'RFD', 'SC', 'KC', 'QC', 'VADM', 'RADM', 'AVM'])

/** Preserve initials we cannot expand; move an explicitly capitalised surname into reading order. */
export function remunerationName(value: unknown): string {
  const words = String(value ?? '').slice(0, 160).trim().split(/\s+/)
  while (['mr','mrs','ms','dr','prof','professor','sir','dame'].includes((words[0] ?? '').toLowerCase().replace(/\.$/, ''))) words.shift()
  let surname = 0
  while (surname < words.length && /^[\p{Lu}][\p{Lu}'’-]+$/u.test(words[surname])) surname++
  // Honours and service ranks keep their capitals: "Jane Citizen AM", not "Jane Citizen Am".
  const titled = (word: string) => POST_NOMINALS.has(word) ? word : word.toLowerCase().replace(/\b\p{L}/gu, c => c.toUpperCase())
  if (surname > 0 && surname < words.length && /\p{Ll}/u.test(words[surname])) {
    const given = words.slice(surname).filter(word => !/^[\p{Lu}]\.?$/u.test(word))
    const caps = words.slice(0, surname), honours = caps.filter(word => POST_NOMINALS.has(word))
    return [...given, ...caps.filter(word => !POST_NOMINALS.has(word)).map(titled), ...honours].join(' ')
  }
  return words.map(word => /^[\p{Lu}][\p{Lu}'’-]+$/u.test(word) ? titled(word) : word).join(' ')
}

const personKey = (name: string) => remunerationName(name).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
export const remunerationPersonKey = personKey
export function governancePosition(position: string, body = ''): boolean {
  if (/\b(?:chief executive|CEO|chief [\w -]+ officer|managing director)\b/i.test(position)) return false
  if (/\bnon[- ]executive\b/i.test(position)) return true
  if (/\bexecutive (?:director|chair)\b/i.test(position)) return false
  if (/^chair(?:person|man|woman)?$/i.test(position.trim()) && /Australian (?:Prudential Regulation Authority|Securities and Investments Commission|Communications and Media Authority)/i.test(body)) return false
  return /\b(?:board|committee|non[- ]executive|chair(?:person|man|woman)?)\b/i.test(position)
}
const failedCheck = (row: RemunerationRecord) => row.ranking_excluded || (Array.isArray(row.checks) && row.checks.some(check => /do not add up|components_do_not_sum_to_total/i.test(check)))

/** Conservative extension of the older-row comparison: a million-dollar row over five times
 * every other year for that person, or every executive peer (at least two people), needs review.
 * Comparing maxima reduces sensitivity to partial-year pay and ordinary termination payments. */
export function implausibleRemuneration(row: RemunerationRecord, rows: RemunerationRecord[]): boolean {
  if (failedCheck(row)) return true
  if (row.total == null || row.total < 1_000_000) return false
  const peers = rows.filter(other => other.record_id !== row.record_id && other.total != null && other.total > 0 && !failedCheck(other))
  const years = peers.filter(other => other.body === row.body && personKey(other.name) === personKey(row.name) && other.year !== row.year)
  if (years.length && row.total > Math.max(...years.map(other => other.total!)) * 5) return true
  const body = peers.filter(other => other.body === row.body && personKey(other.name) !== personKey(row.name) && !governancePosition(other.position,other.body))
  return new Set(body.map(other => personKey(other.name))).size >= 2 && row.total > Math.max(...body.map(other => other.total!)) * 5
}

/** Keep the same eligible evidence in the follow-up prompt and its grounding filter. */
export function remunerationFollowupPassages<T extends Record<string, unknown>>(passages: T[]): T[] {
  const row = (passage: T): RemunerationRecord | undefined => {
    const value = passage.remuneration as RemunerationRecord | undefined
    return value && typeof value.record_id === 'string' && typeof value.name === 'string' && typeof value.body === 'string' && typeof value.position === 'string' && typeof value.year === 'string' && (value.total == null || (typeof value.total === 'number' && Number.isFinite(value.total))) ? value : undefined
  }
  const rows = passages.flatMap(passage => row(passage) ? [row(passage)!] : [])
  return passages.filter(passage => {
    const record = row(passage)
    return record ? !implausibleRemuneration(record, rows) : !/published components do not add up|components_do_not_sum_to_total/i.test(String(passage.text ?? ''))
  })
}
