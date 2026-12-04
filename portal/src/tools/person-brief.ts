/** A member or office holder across the registers: who they are, pay, expenses, interests, votes, bills, speeches and the money recorded for their party and seat. */
import { personUrl } from '../../public/party-page.js'
import { brief, counted, distinct, object, records, within, type BriefSection } from './brief-common'
import { findPeople } from './speech-data'
import { tool as pay } from './pay'
import { tool as expenses } from './member-expenses'
import { tool as interests } from './interests'
import { tool as divisions } from './member-divisions'
import { tool as bills } from './sponsored-bills'
import { tool as corpus } from './corpus-records'
import { tool as moneyTotals } from './money-totals'
import { tool as grants } from './grants'
import { tool as access } from './access-registers'
import { clip, siteUrl } from './record-common'
import { readToolAsset, type StructuredToolResult, type ToolEnv } from './types'

const CHAMBER: Record<string, string> = { representatives: 'House of Representatives', senate: 'Senate' }

export async function personBrief(plain: ToolEnv, subject: string): Promise<StructuredToolResult> {
  const env = counted(plain)
  const found = await within(env, e => findPeople({ asset: path => readToolAsset(e, path), kb: e.kb ?? (async () => { throw new Error('Corpus unavailable') }), origin: e.origin, signal: e.signal }, { name: subject }))
  // A roster that could not be read is an outage, not a finding about the person.
  if (!found || !found.ok) return { rows: [], citations: [], notes: [], subject, kind: 'person', error: 'The parliamentary roster could not be read just now, so this person could not be looked up.' }
  const data = object(found.data), person = records(data.people)[0]
  if (!person) return { rows: [], citations: [], subject, kind: 'person', candidates: records(data.candidates).slice(0, 5).map(c => c.name),
    notes: [...found.notes, 'The person brief reads the parliamentary roster. For someone who is not a parliamentarian, search their name with find_records or annual_reports.'] }
  // A roster name with no slug of its own still has a page under its name.
  const name = String(person.name), slug = personUrl(name), page = slug === '/subject/person' ? slug + '/' + encodeURIComponent(name) : slug, url = siteUrl(env, page)
  const seats = records(person.representation), seat = seats.find(s => s.jurisdiction === 'federal' && s.chamber === 'representatives' && typeof s.electorate === 'string')
  const party = typeof person.party === 'string' ? person.party : null, years = Array.isArray(person.years) ? person.years : []
  const federal = (Array.isArray(person.states) ? person.states : []).includes('federal')
  // Money recorded for a party or a seat is shown only beside a sitting member: the party totals run from 1998 to now and
  // the seat's grants are undated here, so for a former member they would cover years the member did not serve.
  const sitting = person.current === true
  // Their own chamber's divisions only, so the few division files a brief may read are ones they could have voted in.
  const chamber = seats.map(s => String(s.chamber)).find(c => federal ? c === 'senate' || c === 'representatives' : /^[a-z]+_[a-z]+$/.test(c))
  const where = seats.map(s => [CHAMBER[String(s.chamber)] ?? s.chamber, s.electorate ?? s.state].filter(Boolean).join(', ')).filter(Boolean).join('; ')
  const identity = `${name}: ${[party, where || (Array.isArray(person.chambers) ? person.chambers.join(', ') : ''), person.current === true ? 'sitting member' : null].filter(Boolean).join(', ')}${typeof person.speeches_indexed === 'number' ? `; ${person.speeches_indexed.toLocaleString('en-AU')} speeches indexed${years[0] ? `, ${years[0]} to ${years[1]}` : ''}` : ''}.`
  const lastYear = new Date().getUTCFullYear() - 1
  const sections: BriefSection[] = [
    ...(federal ? [
      { source: 'Pay and offices held', tool: 'parliamentary_pay', more: { person: name }, max: 2, page: page + '#person-pay', run: (e: ToolEnv) => pay.handler(e, { person: name }) },
      { source: `Parliamentary expenses, ${lastYear}`, tool: 'member_expenses', more: { person: name, year: lastYear, detail: 'itemised' }, max: 1, page: page + '#person-expenses', run: (e: ToolEnv) => expenses.handler(e, { person: name, year: lastYear }) },
      { source: 'Sponsored bills', tool: 'sponsored_bills', more: { person: name }, max: 3, counts: true, page: '/bills', run: (e: ToolEnv) => bills.handler(e, { person: name, limit: 2 }) },
    ] : []),
    { source: 'Declared interests', tool: 'declared_interests', more: { person: name }, max: 4, page, run: e => interests.handler(e, { person: name, limit: 4 }) },
    { source: 'Recent votes in divisions', tool: 'member_divisions', more: { person: name }, max: 3, page, reads: 32, run: async e => distinct(await divisions.handler(e, { person: name, limit: 8, scan_limit: 30, ...(chamber ? { chamber } : {}) }), 'title') },
    { source: 'Speeches in parliament', tool: 'corpus_records', more: { kind: 'speech', speaker: name }, max: 3, page, run: async e => excerpts(await corpus.handler(e, { kind: 'speech', speaker: name, venue: 'chamber', limit: 3 })) },
    { source: 'Committee and estimates hearings', tool: 'corpus_records', more: { kind: 'speech', speaker: name, venue: 'committee' }, max: 2, page, run: async e => excerpts(await corpus.handler(e, { kind: 'speech', speaker: name, venue: 'committee', limit: 2 })) },
    { source: 'Ministerial diary meetings', tool: 'access_registers', more: { register: 'meetings', minister: name }, max: 3, page: '/money/access', run: e => access.handler(e, { register: 'meetings', minister: name, limit: 3 }) },
    ...(party && federal && sitting ? [{ source: `Largest disclosed donors to their party (${party})`, tool: 'money_totals', more: { party, group_by: 'donor' }, max: 3, aside: `a receipt of the party, not of ${name}`, page: '/money',
      run: (e: ToolEnv) => moneyTotals.handler(e, { party, group_by: 'donor', limit: 3 }) }] : []),
    ...(seat && sitting ? [{ source: `Largest federal grants recorded in their electorate (${seat.electorate})`, tool: 'grants', more: { electorate: seat.electorate }, max: 3, aside: `a grant recorded in the electorate of ${seat.electorate}, not a payment to ${name}`, page: '/money/grants',
      run: (e: ToolEnv) => grants.handler(e, { electorate: String(seat.electorate), limit: 3 }) }] : []),
  ]
  return brief(env, { kind: 'person', subject: name, opax_url: url, sections, lead: [{ kind: 'record', text: identity, url }], extra: { person: name, party, seats } })
}

/** Verified source excerpts as records: who spoke, when, on what, and their words. */
function excerpts(result: StructuredToolResult): StructuredToolResult {
  const rows = records(result.rows).filter(r => typeof r.excerpt === 'string' && r.excerpt.trim() && typeof r.url === 'string').sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')))
  return { ...result, rows, citations: rows.map(r => ({ kind: 'record' as const, url: String(r.url), text: `${r.speaker ?? 'Speaker not recorded'}, ${r.date ?? 'undated'}, ${clip(r.title, 90)}: “${clip(r.excerpt, 230)}”` })) }
}
export { excerpts }
