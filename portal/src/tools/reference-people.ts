/** The speech roster with the seat catalogue's members laid over it: one lookup for every tool that takes a name. */
import { resolvePersonName, type NameResolution } from '../person-name-matching'
import { formerReferencePeople, referenceOnlyPeople, type ReferencePerson } from '../../public/roster-party.js'
import { vicTermEnd, type VicTermRow } from '../../public/vic-term.js'
import type { ToolDeps } from '../agentic-tool-types'

const nameKey = (name: string) => name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[‘’ʼ`]/g, "'").toLowerCase().replace(/\s+/g, ' ').trim()
type Reader = Pick<ToolDeps, 'asset' | 'signal'>
export interface RosterPerson { name: string; aliases?: string[]; speeches: number | null; roster_only?: boolean; party?: string; party_now?: string; states?: string[]; chambers?: string[]; first?: number; last?: number; pid?: string; person_id?: string; current?: boolean; representation?: { electorate: string; jurisdiction: string; chamber: string; state?: string | null }[] }
/** The seat catalogue also identifies members with no full-name speech row. Reuse the page's exact
 * reference-only rule, joining an existing verified ID before adding a service-only profile. */
export async function peopleWithReference<T extends RosterPerson>(deps: Reader, people: T[]): Promise<(T | RosterPerson)[]> {
  try {
    const manifest = await deps.asset('/electorates/manifest.json') as { release_id?: string; people_url?: string; index_url?: string } | null
    const release = manifest?.release_id
    if (!release || !/^[a-f0-9]+$/.test(release) || manifest.people_url !== `/electorates/releases/${release}/people.json`) return people
    const reference = await deps.asset(manifest.people_url) as { people?: ReferencePerson[] } | null
    if (!Array.isArray(reference?.people)) return people
    const additions = [...referenceOnlyPeople(people, reference.people), ...formerReferencePeople(people, reference.people)]
    // A Victorian roster observed before expiry cannot establish membership in the next parliament.
    const index = additions.some(({ seats }) => seats.some(s => s.jurisdiction === 'vic')) && manifest.index_url === `/electorates/releases/${release}/index.json`
      ? await deps.asset(manifest.index_url).catch(() => null) as { electorates?: VicTermRow[] } | null : null
    const out: (T | RosterPerson)[] = [...people]
    for (const { person, seats } of additions) {
      const existing = out.filter(p => person.legacy_person_id && p.pid === person.legacy_person_id || person.person_id && p.person_id === person.person_id)
      if (existing.length) {
        if (existing.length !== 1) continue
        const p = existing[0]
        out[out.indexOf(p)] = { ...p, aliases: [...new Set([...(p.aliases ?? []), person.name, ...(person.aliases ?? [])])],
          chambers: [...new Set([...(p.chambers ?? []), ...seats.map(s => s.chamber)])] }
        continue
      }
      const p: RosterPerson = { name: person.name, aliases: person.aliases, pid: person.legacy_person_id, person_id: person.person_id,
        speeches: null, roster_only: true, states: [...new Set(seats.map(s => s.jurisdiction))], chambers: [...new Set(seats.map(s => s.chamber))],
        representation: seats.map(s => ({ electorate: s.name, jurisdiction: s.jurisdiction, chamber: s.chamber })) }
      const victorian = seats.some(s => s.jurisdiction === 'vic')
      if (!victorian || Array.isArray(index?.electorates)) p.current = seats.some(s => s.current) && (!victorian || !vicTermEnd(p, index!.electorates))
      out.push(p)
    }
    return out
  } catch {
    deps.signal?.throwIfAborted()
    return people
  }
}
/** Resolve a name against the speech roster, then against the seat catalogue as well when the roster has no
 * exact full-name match. A newly elected member is in the catalogue before the roster lists their speeches. */
export async function resolveRosterName<T extends { name: string }>(deps: Reader, name: string, people: T[]): Promise<NameResolution<T | RosterPerson>> {
  const own = resolvePersonName(name, people)
  if (own.status === 'matched' && own.candidates[0].confidence === 1 && own.candidates[0].person.name.includes(' ')) return own
  const all = await peopleWithReference(deps, people as (T & RosterPerson)[])
  return all.length === people.length && all.every((p, i) => p === people[i]) ? own : resolvePersonName(name, all)
}
/** The full name of the one person a name means, in the speech roster or the seat catalogue, or null. The roster's own
 * answer (rosterPerson) stands when it is that exact name, or when the catalogue holds nobody of that name. */
export async function cataloguePerson(deps: Reader, name: string, own: string | null = null): Promise<string | null> {
  if (own && nameKey(own) === nameKey(name)) return own
  const added = (await peopleWithReference(deps, ((await deps.asset('/parliamentarians.json')) as { people?: RosterPerson[] } | null)?.people ?? [])).filter(p => p.roster_only)
  const resolution = resolvePersonName(name, added)
  return resolution.status === 'matched' && resolution.candidates[0].confidence === 1 ? resolution.candidates[0].person.name : own
}
