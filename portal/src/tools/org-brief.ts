/** A company or organisation across the registers: contracts and grants received, receipts disclosed to parties, lobbying, meetings and hearings. */
import { brief, named, object, plainName, records, type BriefSection } from './brief-common'
import { excerpts } from './person-brief'
import { tool as entityProfile } from './entity-profile'
import { tool as contracts } from './contracts'
import { tool as grants } from './grants'
import { tool as moneyTotals } from './money-totals'
import { tool as access } from './access-registers'
import { tool as annualReports } from './annual-reports'
import { tool as interests } from './interests'
import { tool as corpus } from './corpus-records'
import { siteUrl } from './record-common'
import type { StructuredToolResult, ToolEnv } from './types'

export async function orgBrief(env: ToolEnv, subject: string): Promise<StructuredToolResult> {
  // The supplier directory gives a published identity (record id and ABN) where the organisation holds contracts.
  const found = await entityProfile.handler(env, { kind: 'supplier', query: subject, limit: 8 }).catch(() => { env.signal?.throwIfAborted(); return null })
  // Only a supplier of exactly this name is taken as the same organisation: a name alone does not prove identity.
  const supplier = records(found?.rows).find(s => plainName(s.name) === plainName(subject))
  const id = typeof supplier?.record_id === 'string' ? supplier.record_id : null, abn = typeof supplier?.abn === 'string' && /^\d{11}$/.test(supplier.abn) ? supplier.abn : null
  const page = id ? `/subject/supplier/${id}` : '/search?' + new URLSearchParams({ q: subject })
  const sections: BriefSection[] = [
    { source: 'Commonwealth contracts received (AusTender)', tool: 'contracts', more: { supplier: subject }, max: 4, page, run: e => contracts.handler(e, { supplier: subject, limit: 3 }) },
    { source: 'Paid by agencies, per their annual reports', tool: 'annual_reports', more: { view: 'suppliers', organisation: subject }, max: 3, page: '/official-reports/annual-reports', run: e => annualReports.handler(e, { view: 'suppliers', organisation: subject, limit: 3 }) },
    { source: 'Grants received', tool: 'grants', more: { operation: 'totals', query: subject, group_by: 'recipient' }, max: 3, page: '/money/grants', run: e => grants.handler(e, { operation: 'totals', query: subject, group_by: 'recipient', limit: 3 }) },
    { source: 'Receipts disclosed by parties from this name', tool: 'money_totals', more: { donor: subject, group_by: 'party' }, max: 4, page: '/money', run: e => moneyTotals.handler(e, { donor: subject, group_by: 'party', measure: 'all_types', limit: 4 }) },
    ...(id ? [{ source: 'Party receipts linked to the supplier identity', tool: 'entity_profile', more: { kind: 'supplier', record_id: id, section: 'receipts' }, max: 3, page,
      run: (e: ToolEnv) => entityProfile.handler(e, { kind: 'supplier', record_id: id, section: 'receipts', limit: 3 }) }] : []),
    { source: 'Lobbyists registered for it as a client', tool: 'access_registers', more: { register: 'lobbyists', client: subject }, max: 3, page: '/money/access', run: e => access.handler(e, { register: 'lobbyists', client: subject, limit: 3 }) },
    { source: 'Ministerial diary meetings', tool: 'access_registers', more: { register: 'meetings', organisation: subject }, max: 3, page: '/money/access', run: e => access.handler(e, { register: 'meetings', organisation: subject, limit: 3 }) },
    { source: 'Foreign influence register', tool: 'access_registers', more: { register: 'fits', organisation: subject }, max: 2, page: '/money/access', run: e => access.handler(e, { register: 'fits', organisation: subject, limit: 2 }) },
    { source: 'Members\' declared interests naming it', tool: 'declared_interests', more: { query: subject }, max: 3, page: '/interests', run: e => interests.handler(e, { query: subject, limit: 3 }) },
    { source: 'Audited connections (speeches, releases and grants)', tool: 'entity_profile', more: { kind: 'connection', query: subject }, max: 2, page: '/connections', run: async e => named(await entityProfile.handler(e, { kind: 'connection', query: subject, limit: 8 }), subject) },
    ...(abn ? [{ source: 'Tax and charity records', tool: 'entity_profile', more: { kind: 'tax_charity', record_id: abn }, max: 2, page,
      run: (e: ToolEnv) => entityProfile.handler(e, { kind: 'tax_charity', record_id: abn, limit: 2 }) }] : []),
    { source: 'Estimates and committee hearings', tool: 'corpus_records', more: { kind: 'speech', query: subject, venue: 'committee' }, max: 2, page: '/search', run: async e => excerpts(await corpus.handler(e, { kind: 'speech', query: subject, venue: 'committee', limit: 2 })) },
  ]
  return brief(env, { kind: 'organisation', subject, opax_url: siteUrl(env, page), sections, extra: supplier ? { identity: { name: object(supplier).name, abn, supplier_id: id } } : {} })
}
