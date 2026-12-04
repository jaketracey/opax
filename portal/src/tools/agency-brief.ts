/** A government body across the registers: annual report figures, its head's pay, contracts, grants, integrity reports, advertising and hearings. */
import { brief, counted, mentions, only, sameName, single, within, type BriefSection } from './brief-common'
import { excerpts } from './person-brief'
import { tool as annualReports } from './annual-reports'
import { tool as agencyReports } from './agency-reports'
import { tool as contracts, findAgency } from './contracts'
import { tool as grants } from './grants'
import { tool as integrity } from './integrity-reports'
import { tool as corpus } from './corpus-records'
import { tool as access } from './access-registers'
import { aud, fold, siteUrl } from './record-common'
import { readToolAsset, type StructuredToolResult, type ToolEnv } from './types'

interface CampaignRow { campaign: string; entity: string; financial_year: string; record_kind: string; category: string; total_cents: number | null; unit: string; basis: string; source_url: string }
/** The body's largest published campaign costs. The campaign_spend tool looks a campaign up by name; this lists by advertiser from the same register. */
async function advertising(env: ToolEnv, body: string): Promise<StructuredToolResult> {
  const data = await readToolAsset(env, '/gov-advertising/data.json') as { rows?: CampaignRow[] } | null
  const want = fold(body).replace(/^the /, '')
  const rows = (data?.rows ?? []).filter(r => r.record_kind === 'campaign cost' && r.unit === 'AUD' && typeof r.total_cents === 'number' && fold(r.entity) === want).sort((a, b) => b.total_cents! - a.total_cents!)
  return { rows, total: rows.length, notes: ['Campaign figures are separate published cost categories. No combined campaign total is inferred from category rows.'],
    citations: rows.map(r => ({ kind: 'record' as const, url: r.source_url, value: r.total_cents! / 100, text: `${r.campaign} for ${r.entity} recorded ${aud(r.total_cents! / 100)} for ${r.category.toLowerCase()} in financial year ${r.financial_year} (${r.basis}).` })) }
}

export async function agencyBrief(plain: ToolEnv, subject: string): Promise<StructuredToolResult> {
  const env = counted(plain)
  // The contract register's own resolver gives the body a page where it buys through AusTender.
  const agency = await within(env, e => findAgency(e, subject))
  // The body's names: as asked, and as the contract register writes it. Other registers must name it exactly.
  const names = [subject, ...(agency ? [agency.name] : [])], is = (value: unknown) => sameName(value, names, true)
  // The annual report tools resolve a name or acronym themselves; a result that spans several bodies was not resolved.
  const oneBody = (result: StructuredToolResult) => single(result, row => String(row.body ?? ''))
  const sections: BriefSection[] = [
    { source: 'Annual report: spending and staff', tool: 'annual_reports', more: { view: 'profile', body: subject }, max: 2, page: '/official-reports/annual-reports', run: async e => oneBody(await annualReports.handler(e, { view: 'profile', body: subject })) },
    { source: 'Annual report: pay of the head of the body', tool: 'annual_reports', more: { view: 'remuneration', body: subject }, max: 1, page: '/official-reports/annual-reports', run: async e => oneBody(await annualReports.handler(e, { view: 'agency_heads', body: subject, limit: 1 })) },
    { source: 'Annual report: organisations it paid', tool: 'annual_reports', more: { view: 'suppliers', body: subject }, max: 3, page: '/official-reports/annual-reports', run: async e => oneBody(await annualReports.handler(e, { view: 'suppliers', body: subject, limit: 3 })) },
    { source: 'State or territory annual report figures', tool: 'agency_reports', more: { view: 'facts', agency: subject }, max: 4, page: '/official-reports/agency-reports',
      run: async e => single(only(await agencyReports.handler(e, { view: 'facts', agency: subject, limit: 4 }), row => is(row.agency)), row => String(row.jurisdiction ?? '')) },
    { source: 'Contracts and largest suppliers (AusTender)', tool: 'contracts', more: { agency: subject }, max: 4, page: '/money/contracts', run: e => contracts.handler(e, { agency: subject, limit: 3 }) },
    { source: 'Largest grants it awarded', tool: 'grants', more: { operation: 'largest', query: subject }, max: 3, page: '/money/grants', run: async e => only(await grants.handler(e, { operation: 'largest', query: subject, limit: 8 }), row => is(row.agency)) },
    { source: 'Integrity commission reports naming it', tool: 'integrity_reports', more: { view: 'reports', subject }, max: 3, page: '/official-reports/integrity',
      run: async e => only(await integrity.handler(e, { view: 'reports', subject, limit: 8 }), row => (Array.isArray(row.subjects) ? row.subjects : []).some(s => is(String(s).replace(/ \((?:body|public role)\)$/, '')))) },
    { source: 'Campaign advertising', tool: 'campaign_spend', max: 3, page: '/register/gov-advertising', run: e => advertising(e, subject) },
    { source: 'Ministerial diary meetings', tool: 'access_registers', more: { register: 'meetings', organisation: subject }, max: 2, page: '/connections', run: async e => only(await access.handler(e, { register: 'meetings', organisation: subject, limit: 8 }), row => is(row.organisation)) },
    { source: 'Estimates and committee hearings naming it', tool: 'corpus_records', more: { kind: 'speech', query: subject, venue: 'committee' }, max: 3, page: '/search',
      run: async e => only(excerpts(await corpus.handler(e, { kind: 'speech', query: subject, venue: 'committee', limit: 5 })), row => mentions(`${row.title} ${row.excerpt}`, names)) },
  ]
  return brief(env, { kind: 'body', subject, opax_url: siteUrl(env, agency ? `/subject/agency/${agency.id}` : '/official-reports/annual-reports'), sections, extra: agency ? { identity: { name: agency.name, agency_id: agency.id } } : {} })
}
