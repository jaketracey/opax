/** Published campaign costs retain their source categories, GST basis and reporting periods. */
import { clip, fold } from './record-common'
import { readToolAsset, type StructuredToolResult, type ToolArgs, type ToolDefinition, type ToolEnv, type ToolInputSchema } from './types'

interface CampaignRow {
  id: string; campaign: string; entity: string; jurisdiction: string; financial_year: string
  record_kind: string; category: string; total_cents: number | null; unit: string; basis: string
  campaign_period?: string; source_value?: string; source_url: string; source_locator: string
}
const plain = (value: string) => value.replace(/[—–]/g, '-').replace(/\s+/g, ' ').trim()
const campaignName = (value: string) => fold(value).replace(/\b(?:campaigns?|advertising|advertisements?|adverts?|ads?|expenditure)\b/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ')
const money = (cents: number) => '$' + (cents / 100).toLocaleString('en-AU', { maximumFractionDigits: 2 })

export async function campaignSpend(env: ToolEnv, args: ToolArgs): Promise<StructuredToolResult> {
  const data = await readToolAsset(env, '/gov-advertising/data.json') as { rows?: CampaignRow[]; generated_at?: string } | null
  if (!data?.rows) throw new Error('Campaign advertising register unavailable.')
  const name = campaignName(String(args.campaign ?? args.query ?? ''))
  const period = args.financial_year ? String(args.financial_year) : undefined
  const eligible = data.rows.filter(r => r.record_kind === 'campaign cost' && r.campaign && (!period || r.financial_year === period) &&
    (!args.jurisdiction || fold(r.jurisdiction) === fold(args.jurisdiction)) && (!args.entity || fold(r.entity) === fold(args.entity)) &&
    (!args.since || `${r.financial_year.slice(0, 4)}-07-01` >= String(args.since)) &&
    (!args.until || `${Number(r.financial_year.slice(0, 4)) + 1}-06-30` <= String(args.until)))
  // No campaign named: the largest campaigns in one year by one published cost category (categories are never added together).
  if (!name) return rankedCampaigns(data, eligible, args)
  const exact = eligible.filter(r => campaignName(r.campaign) === name)
  const matched = exact.length ? exact : eligible.filter(r => name && name.split(' ').every(word => campaignName(r.campaign).split(' ').includes(word)))
  const rows = matched.slice(0, 30).map(({ id, campaign, entity, jurisdiction, financial_year, record_kind, category, total_cents, unit, basis, campaign_period, source_value, source_url, source_locator }) =>
    ({ id, campaign, entity, jurisdiction, financial_year, record_kind, category, total_cents, unit, basis, campaign_period, source_value, source_url, source_locator }))
  return { rows, total: matched.length, citations: rows.map(r => ({ kind: 'record' as const, url: r.source_url,
    ...(typeof r.total_cents === 'number' && r.unit === 'AUD' ? { value: r.total_cents / 100 } : {}),
    text: typeof r.total_cents === 'number' && r.unit === 'AUD'
      ? `${plain(r.campaign)} for ${r.entity} recorded ${money(r.total_cents)} for ${r.category.toLowerCase()} in financial year ${r.financial_year} (${plain(r.basis)}${r.campaign_period ? '; campaign period ' + plain(r.campaign_period) : ''}).`
      : `The advertising register lists ${plain(r.campaign)} for ${r.entity} in financial year ${r.financial_year}, but records no amount for ${r.category.toLowerCase()} as a separate cost.${r.total_cents === null && r.source_value ? ` The report says “${r.source_value}”.` : ''}` })),
    notes: matched.length ? ['Campaign figures are separate published cost categories. No combined campaign total is inferred from category rows.'] : ['No published campaign cost matches that name and reporting period.'],
    coverage: { since: rows.length ? `${rows.map(r => r.financial_year).sort()[0].slice(0, 4)}-07-01` : null,
      until: rows.length ? `${Number(rows.map(r => r.financial_year).sort().at(-1)!.slice(0, 4)) + 1}-06-30` : null, as_of: data.generated_at?.slice(0, 10) ?? null },
    truncated: matched.length > rows.length }
}

const CATEGORIES = ['Media advertising buy', 'Creative and campaign development', 'Research and evaluation', 'Print and collateral', 'Other campaign costs']
function rankedCampaigns(data: { rows?: CampaignRow[]; generated_at?: string }, eligible: CampaignRow[], args: ToolArgs): StructuredToolResult {
  const category = typeof args.category === 'string' ? args.category : CATEGORIES[0]
  const years = [...new Set((data.rows ?? []).filter(r => r.record_kind === 'campaign cost').map(r => r.financial_year))].sort()
  const year = typeof args.financial_year === 'string' ? args.financial_year : [...new Set(eligible.map(r => r.financial_year))].sort().at(-1) ?? years.at(-1)
  const ranked = eligible.filter(r => r.financial_year === year && r.category === category && typeof r.total_cents === 'number' && r.unit === 'AUD').sort((a, b) => b.total_cents! - a.total_cents!)
  const picked = ranked.slice(0, Math.min(Number(args.limit) || 8, 15))
  const held = `Campaign-level costs are held for the Victorian Government, ${years.join(' and ')}.`
  return { rows: picked.map((r, i) => ({ rank: i + 1, campaign: r.campaign, entity: r.entity, jurisdiction: r.jurisdiction, financial_year: r.financial_year, category: r.category, total_cents: r.total_cents, unit: r.unit, basis: r.basis, source_url: r.source_url, follow_up: { campaign: r.campaign, financial_year: r.financial_year, entity: r.entity } })),
    total: ranked.length,
    citations: picked.map((r, i) => ({ kind: 'record' as const, url: r.source_url, value: r.total_cents! / 100,
      text: `${plain(r.campaign)} for ${r.entity} recorded ${money(r.total_cents!)} for ${category.toLowerCase()} in financial year ${year} (${plain(r.basis)}), which ranks ${i + 1} of ${ranked.length} campaigns by that category.` })),
    notes: [held, ...(picked.length ? [`Ranked by ${category.toLowerCase()} alone. The other categories (${CATEGORIES.filter(c => c !== category).join(', ').toLowerCase()}) are separate figures. Pass the campaign name, advertiser and year from follow_up for the full breakdown.`] : ['No campaign cost is published for that year and category.'])],
    coverage: { since: year ? `${year.slice(0, 4)}-07-01` : null, until: year ? `${Number(year.slice(0, 4)) + 1}-06-30` : null, as_of: data.generated_at?.slice(0, 10) ?? null },
    truncated: ranked.length > picked.length }
}

const PROPS: ToolInputSchema['properties'] = {
  campaign: { type: 'string', minLength: 2, maxLength: 200 }, entity: { type: 'string', minLength: 2, maxLength: 160 },
  financial_year: { type: 'string', pattern: '^\\d{4}-\\d{2}$' }, jurisdiction: { type: 'string', enum: ['vic', 'nsw', 'qld', 'sa', 'wa', 'tas', 'nt', 'act', 'federal'] },
  since: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' }, until: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
}

export const tool: ToolDefinition = {
  name: 'campaign_spend',
  description: 'Victorian Government advertising campaigns and what each cost, 2017-18 and 2018-19 (the campaign-level costs held). Pass the campaign name and financial year, optionally advertiser, for its published amount in each cost category. Without a campaign name it ranks that year\'s campaigns by one cost category (default media advertising buy). Keep each published cost category separate and report its recorded amount or availability. Yearly advertising totals by government, advertiser and media: public_finances dataset advertising.',
  inputSchema: { type: 'object', additionalProperties: false, properties: PROPS, required: ['campaign'], examples: [{ campaign: '2018 recruitment', financial_year: '2017-18' }] },
  // Ask can also rank campaigns by one cost category; the public schema is unchanged.
  askInputSchema: { type: 'object', additionalProperties: false, properties: { ...PROPS,
    category: { type: 'string', enum: CATEGORIES, description: 'Ranking only: the cost category to rank by (default media advertising buy).' },
    limit: { type: 'integer', minimum: 1, maximum: 15 },
  }, examples: [{ campaign: '2018 recruitment', financial_year: '2017-18' }, { financial_year: '2018-19' }] },
  validate: args => !!args.campaign ? args.category === undefined && args.limit === undefined : true,
  stepLabel: args => ({ label: 'Checking campaign spending', arg: clip(args.campaign ?? args.financial_year ?? 'largest campaigns', 40) }),
  handler: campaignSpend,
}
