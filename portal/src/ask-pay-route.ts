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
// Executives, staff and employees likewise: who was paid what inside a body is in its annual report, not a set rate.
const PUBLIC_SERVANTS = /\b(?:public\s+servants?|bureaucrats?|public\s+service|APS|executives|senior\s+executive\s+service|SES|staff|employees|officials|workforce)\b/i
// A plain office ranking uses these words and no others; a named body, portfolio or other qualifier is the model's to filter.
const PLAIN_RANKING = new Set(('who what which is are was the a an of in and now currently today right show me list give name top highest best most lowest least biggest largest paid paying earning earner earners earns earn pay salary salaries remuneration wage wages gets get agency agencies head heads departmental department secretary secretaries statutory office offices officer officers holder holders tribunal set by how do does rank ranked ranking rankings has have with commonwealth federal australian australia government australias').split(' '))
const plainRanking = (question: string) => (question.toLowerCase().replace(/[’']s\b/g, '').match(/[a-z]+/g) ?? []).every(word => PLAIN_RANKING.has(word))

export async function routedPayAnswer(input: RecordQuestion, env: Pick<ToolEnv, 'asset' | 'origin' | 'signal'>): Promise<Record<string, unknown> | null> {
  if (!env.asset) return null
  const question = input.question ?? ''
  if (BEYOND_THE_RATE.test(question) || PUBLIC_SERVANTS.test(question)) return null
  // A named portfolio ("the Minister for Health", "the Defence Minister") is one person's post, in Cabinet or not; the
  // generic minister rate would be a guess, so research looks up who holds it and what that post pays.
  if (PORTFOLIO_MINISTER.test(question)) return null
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
  // A question that names a Commonwealth body ("Who at Australia Post was paid the most?") is answered here only when the
  // calculated answer is about that body (the Secretary of the Department of Defence); otherwise research reads its reports.
  const bodies = PARLIAMENTARY_OFFICE.test(question) ? [] : await bodiesNamed(question, asset).catch(() => [])
  if (bodies.length && !(NAMED_OFFICE.test(question) && bodies.some(alias => fold(String(payload!.answer ?? '')).includes(fold(alias))))) return null
  const origin = env.origin ?? 'https://opax.com.au'
  const sources = (Array.isArray(payload.sources) ? payload.sources : []) as Record<string, unknown>[]
  return { ...payload, answer_decision: 'answer',
    sources: sources.map(s => ({ ...s, slug: typeof s.slug === 'string' ? s.slug : '', url: new URL(String(s.url ?? s.href), origin).href })) }
}

// A parliamentary office is the calculator's own ground, whatever portfolio it names ("the Minister for Health").
const PARLIAMENTARY_OFFICE = /\b(?:(?:prime |assistant |shadow )?ministers?|treasurer|senators?|MPs?|members? of parliament|backbenchers?|speaker|whips?|opposition leader|leader of the)\b/i
// "Minister for X", "Minister of X" or "X Minister", where X is a portfolio and not a rank (Prime, Cabinet, assistant, shadow).
const PORTFOLIO_MINISTER = /\bministers?\s+(?:for|of|assisting)\s+(?!state\b)[a-z]|\b(?!(?:prime|cabinet|shadow|assistant|outer|junior|senior|a|an|the|each|every|any|federal|government|former|current|sitting|other|all|most|new|some|many|few|our|their|those|these|which|what|how|much|is|does|do|did|are|was|were|will|would|can|could|should|have|has|had|than|and|or|by|to|of|for|with|from|paid|pay|australian|labor|liberal|coalition|greens|nationals|state|territory|first)\s)[a-z][a-z'’-]+\s+ministers?\b/i
// An office the Tribunal sets a rate for, named in the question: with a body, "the Secretary of the Department of Defence".
const NAMED_OFFICE = /\b(?:secretar(?:y|ies)|chief executive(?: officer)?|CEO|managing director|director[- ]general|commissioners?|chair(?:man|woman|person)?|presidents?|governor|auditor[- ]general|ombudsman|registrar|head)\b/i
const fold = (text: string) => text.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9']+/g, ' ').trim()
/** The Commonwealth entities and companies a question names, by the names and short names the annual reports index lists.
 *  An acronym in capitals matches as written (ABC, CSIRO); other names match as whole phrases in any case. */
export async function bodiesNamed(question: string, asset: NonNullable<ToolEnv['asset']>): Promise<string[]> {
  const index = await asset('/annual-reports/index.json') as { bodies?: { name?: unknown; acronyms?: unknown }[] } | null
  const text = ` ${fold(question)} `, found: string[] = []
  for (const body of index?.bodies ?? []) {
    const names = [String(body.name ?? ''), ...String(body.acronyms ?? '').split(/[,;/]/)].map(n => n.trim()).filter(n => n.length >= 3 && !/^ACN\b/.test(n))
    const hit = names.filter(n => /^[A-Z0-9&]{2,8}$/.test(n) ? new RegExp(`(?<![A-Za-z0-9])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`).test(question) : text.includes(` ${fold(n)} `))
    if (hit.length) found.push(...names)
  }
  return [...new Set(found)]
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
