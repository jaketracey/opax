import { PERSON_PATHS } from '../public/party-page.js'

interface Member { name: string; pid?: string; states?: string[] }

/** IPEA records use federal person IDs. A display name can lead to a
 * different parliamentarian, including a state member with a seat-only page. */
export function expenseProfilePath(pid: string, roster: unknown): string | null {
  const people = (roster as { people?: Member[] } | null)?.people
  if (!Array.isArray(people) || !/^\d+$/.test(pid)) return null
  const matches = people.filter(p => p?.pid === pid && Array.isArray(p.states) && p.states.includes('federal'))
  if (matches.length !== 1) return null
  const [member] = matches
  if (!member.name || people.some(p => p !== member && p?.name === member.name)) return null
  const path = PERSON_PATHS.exact[member.name]
  return /^\/subject\/person\/[a-z0-9-]+$/.test(path) ? path : null
}
