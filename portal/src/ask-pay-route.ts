import { paidAnswer } from './ask-pay'
import type { ReportedHead, ReportedHeads } from './ask-pay-offices'
import type { RecordQuestion } from './ask-records'
import { callTool } from './tools'
import type { ToolEnv } from './tools/types'

/**
 * Route-mode Ask answers a pay question the calculator can take before any model turn, as the
 * ordinary Ask path always has: what a parliamentarian, a departmental secretary or a statutory
 * office holder is paid is set by the Remuneration Tribunal, and the calculator states it with the
 * instrument cited. What a body's annual report says was paid ("total remuneration in 2024-25")
 * is not a set rate; the calculator declines it and the research loop takes it to annual_reports.
 * The exception is a plain "highest paid agency head" ranking, which leads with the annual reports.
 *
 * The calculator answers before the model only when it covers the whole question. A question that also
 * asks for something the rate tables do not hold goes to research, where paid_answer and annual_reports
 * are tools the model can call.
 */
// What a set rate does not include: allowances, expenses, entitlements, superannuation, travel and other benefits.
const BEYOND_THE_RATE = /\b(?:allowances?|expenses?|entitlements?|super(?:annuation)?|pensions?|travel\w*|perks?|benefits?|bonus(?:es)?)\b/i
// "Public servant" and "bureaucrat" take in far more people than the offices the Tribunal sets a rate for.
const PUBLIC_SERVANTS = /\b(?:public\s+servants?|bureaucrats?|public\s+service|APS)\b/i
// A plain office ranking uses these words and no others; a named body, portfolio or other qualifier is the model's to filter.
const PLAIN_RANKING = new Set(('who what which is are was the a an of in and now currently today right show me list give name top highest best most lowest least biggest largest paid paying earning earner earners earns earn pay salary salaries remuneration wage wages gets get agency agencies head heads departmental department secretary secretaries statutory office offices officer officers holder holders tribunal set by how do does rank ranked ranking rankings has have with commonwealth federal australian australia government australias').split(' '))
const plainRanking = (question: string) => (question.toLowerCase().replace(/[’']s\b/g, '').match(/[a-z]+/g) ?? []).every(word => PLAIN_RANKING.has(word))

export async function routedPayAnswer(input: RecordQuestion, env: Pick<ToolEnv, 'asset' | 'origin' | 'signal'>): Promise<Record<string, unknown> | null> {
  if (!env.asset) return null
  const question = input.question ?? ''
  if (BEYOND_THE_RATE.test(question) || PUBLIC_SERVANTS.test(question)) return null
  const asset = env.asset
  const assets = { fetch: async (request: Request) => {
    const data = await asset(new URL(request.url).pathname)
    return data ? Response.json(data) : new Response('', { status: 404 })
  } } as unknown as Fetcher
  let payload = await paidAnswer(input, assets).catch(() => null) as Record<string, unknown> | null
  if (!payload) return null
  // A period the pay records do not cover is history for the model to research, not a coverage notice.
  if ((payload.coverage as { matched?: boolean } | undefined)?.matched === false) return null
  if ((payload.office_shape === 'head_ranking' || payload.office_shape === 'ranking') && !plainRanking(question)) return null
  // "Highest paid agency head" leads with what each body's annual report published, company heads
  // included, and keeps the Tribunal's set rates below it.
  if (payload.office_shape === 'head_ranking') {
    const limit = Math.min(Math.max(Number(/\btop\s+(\d{1,2})\b/i.exec(question)?.[1]) || 10, 1), 30)
    const reported = await topReportedHeads(env, limit).catch(() => null)
    if (reported) payload = await paidAnswer(input, assets, reported).catch(() => null) as Record<string, unknown> | null ?? payload
  }
  const origin = env.origin ?? 'https://opax.com.au'
  const sources = (Array.isArray(payload.sources) ? payload.sources : []) as Record<string, unknown>[]
  return { ...payload, answer_decision: 'answer',
    sources: sources.map(s => ({ ...s, slug: typeof s.slug === 'string' ? s.slug : '', url: new URL(String(s.url ?? s.href), origin).href })) }
}

/** The agency heads with the highest published total remuneration in the latest settled reporting year,
 *  highest first. The tool returns at most 8 rows a call and fewer when they are long, so it is paged;
 *  pages after the first are pinned to that year, which reads one year file instead of all of them. */
async function topReportedHeads(env: Pick<ToolEnv, 'asset' | 'origin' | 'signal'>, limit: number): Promise<ReportedHeads | null> {
  const heads: ReportedHead[] = []
  let year: string | null = null, total = 0, offset: number | null = 0
  for (let page = 0; page < 8 && offset != null && heads.length < limit; page++) {
    const out = await callTool(env, 'annual_reports', { view: 'agency_heads', limit: Math.min(8, limit - heads.length), offset, ...(year ? { year } : {}) })
    if (!year) total = Number(out.total) || 0
    for (const row of out.rows as Record<string, unknown>[]) {
      if (row.historical || typeof row.total !== 'number' || typeof row.name !== 'string' || typeof row.body !== 'string' || typeof row.year !== 'string') continue
      if (year && row.year !== year) continue
      year ??= row.year
      const url = [row.report_url, row.source_url, row.full_record_url].find((u): u is string => typeof u === 'string' && /^https?:/.test(u))
      if (url) heads.push({ name: row.name, position: String(row.position ?? 'Agency head'), body: row.body, total: row.total, year: row.year, url })
    }
    offset = typeof out.next_offset === 'number' && out.next_offset > offset ? out.next_offset : null
  }
  return year && heads.length ? { year, total, rows: heads.slice(0, limit) } : null
}
