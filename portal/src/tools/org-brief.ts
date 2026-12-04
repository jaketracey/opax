/** A company or organisation across the registers: contracts and grants received, receipts disclosed to parties, lobbying, meetings and hearings. */
import { brief, counted, mentions, object, only, plainName, records, sameName, within, type BriefSection } from './brief-common'
import { excerpts } from './person-brief'
import { tool as entityProfile } from './entity-profile'
import { tool as contracts } from './contracts'
import { tool as grants } from './grants'
import { tool as moneyTotals } from './money-totals'
import { tool as access } from './access-registers'
import { tool as annualReports } from './annual-reports'
import { tool as corpus } from './corpus-records'
import { siteUrl } from './record-common'
import type { StructuredToolResult, ToolEnv } from './types'

export async function orgBrief(plain: ToolEnv, subject: string): Promise<StructuredToolResult> {
  const env = counted(plain)
  // The supplier directory gives a published identity (record id and ABN) where the organisation holds contracts.
  const found = await within(env, e => entityProfile.handler(e, { kind: 'supplier', query: subject, limit: 8 }))
  // Only a supplier of exactly this name is taken as the same organisation: a name alone does not prove identity.
  const supplier = records(found?.rows).find(s => plainName(s.name) === plainName(subject))
  const id = typeof supplier?.record_id === 'string' ? supplier.record_id : null, abn = typeof supplier?.abn === 'string' && /^\d{11}$/.test(supplier.abn) ? supplier.abn : null
  const page = id ? `/subject/supplier/${id}` : '/search?' + new URLSearchParams({ q: subject })
  // The registers search by the letters of a name ("ANZ" finds Allianz). A record is kept only where its own
  // name field is the subject's name, alone or with more words after it; identity sections go by id or ABN.
  const names = [subject, ...(supplier ? [String(supplier.name)] : [])], is = (value: unknown) => sameName(value, names)
  const sections: BriefSection[] = [
    { source: 'Commonwealth contracts received (AusTender)', tool: 'contracts', more: { supplier: subject }, max: 4, page, run: async e => only(await contracts.handler(e, { supplier: subject, limit: 3 }), row => is(row.supplier)) },
    { source: 'Paid by agencies, per their annual reports', tool: 'annual_reports', more: { view: 'suppliers', organisation: subject }, max: 3, page: '/official-reports/annual-reports',
      run: async e => only(await annualReports.handler(e, { view: 'suppliers', organisation: subject, limit: 8 }), row => abn && row.abn ? row.abn === abn : is(row.organisation)) },
    { source: 'Grants received', tool: 'grants', more: { operation: 'totals', query: subject, group_by: 'recipient' }, max: 3, page: '/money/grants',
      run: async e => only(await grants.handler(e, { operation: 'totals', query: subject, group_by: 'recipient', limit: 8 }), row => abn && /^abn:\d{11}$/.test(String(row.recipient_id)) ? row.recipient_id === 'abn:' + abn : is(row.recipient)) },
    { source: 'Receipts disclosed by parties from this name', tool: 'money_totals', more: { donor: subject, group_by: 'party' }, max: 4, page: '/money', run: async e => only(await moneyTotals.handler(e, { donor: subject, group_by: 'party', measure: 'all_types', limit: 4 }), row => is(row.donor)) },
    ...(id ? [{ source: 'Party receipts linked to the supplier identity', tool: 'entity_profile', more: { kind: 'supplier', record_id: id, section: 'receipts' }, max: 3, page,
      run: (e: ToolEnv) => entityProfile.handler(e, { kind: 'supplier', record_id: id, section: 'receipts', limit: 3 }) }] : []),
    { source: 'Lobbyists registered for it as a client', tool: 'access_registers', more: { register: 'lobbyists', client: subject }, max: 3, page: '/money/access', run: async e => only(await access.handler(e, { register: 'lobbyists', client: subject, limit: 8 }), row => is(row.client)) },
    { source: 'Ministerial diary meetings', tool: 'access_registers', more: { register: 'meetings', organisation: subject }, max: 3, page: '/money/access', run: async e => only(await access.handler(e, { register: 'meetings', organisation: subject, limit: 8 }), row => is(row.organisation)) },
    { source: 'Foreign influence register', tool: 'access_registers', more: { register: 'fits', organisation: subject }, max: 2, page: '/money/access', run: async e => only(await access.handler(e, { register: 'fits', organisation: subject, limit: 8 }), row => is(row.registrant)) },
    { source: 'Audited connections (speeches, releases and grants)', tool: 'entity_profile', more: { kind: 'connection', query: subject }, max: 2, page: '/connections', run: async e => only(await entityProfile.handler(e, { kind: 'connection', query: subject, limit: 8 }), row => sameName(row.name, names, true)) },
    ...(abn ? [{ source: 'Tax and charity records', tool: 'entity_profile', more: { kind: 'tax_charity', record_id: abn }, max: 2, page,
      run: (e: ToolEnv) => entityProfile.handler(e, { kind: 'tax_charity', record_id: abn, limit: 2 }) }] : []),
    { source: 'Estimates and committee hearings naming it', tool: 'corpus_records', more: { kind: 'speech', query: subject, venue: 'committee' }, max: 2, page: '/search',
      run: async e => only(excerpts(await corpus.handler(e, { kind: 'speech', query: subject, venue: 'committee', limit: 5 })), row => mentions(`${row.title} ${row.excerpt}`, names)) },
  ]
  return brief(env, { kind: 'organisation', subject, opax_url: siteUrl(env, page), sections, extra: supplier ? { identity: { name: object(supplier).name, abn, supplier_id: id } } : {},
    // Searching every member's declarations for a name reads each member's file, so it stays with its own tool.
    also: [{ source: 'Members\' declared interests naming it', tool: 'declared_interests', arguments: { query: subject } }] })
}
