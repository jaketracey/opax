import { CommunityError, text } from './community-core'
import { callTool, ToolInputError } from './tools'
import { corpusKb } from './tools/corpus-records'
import { grantReaders } from './tools/grant-detail'
import { markToolResult } from './tools/machine-marks'
import { MCP_DIRECT, MCP_REGISTERS, registryName } from './tools/mcp-listing'
import { registerGuide } from './tools/register-guide'
import { voiceSources } from './voice-sources'

type Data = Record<string, unknown>
const grantDetails = new Set(['read_grant_recipient', 'read_grant_program'])

/** ElevenLabs sends the varying register filters as a JSON object encoded in a string.
 * Omit the filters for the same guide as MCP. Never pass the outer session envelope to a tool. */
export async function voiceRegister(args: Data, env: Env, signal?: AbortSignal) {
  const name = text(args.register, 1, 64, 'Register')
  const grant = grantDetails.has(name)
  if (!MCP_DIRECT.has(name) && !Object.hasOwn(MCP_REGISTERS, name) && !grant)
    throw new CommunityError(400, 'Choose a listed OPAX register.')
  const guide = () => grant
    ? { register: name, arguments: 'Use jurisdiction (federal or qld) and id from lookup_grants.' }
    : registerGuide(name)
  if (args.arguments_json == null || args.arguments_json === '') return { guide: guide() }

  let filters: unknown
  try { filters = JSON.parse(text(args.arguments_json, 2, 4000, 'Filters')) } catch { filters = null }
  if (!filters || typeof filters !== 'object' || Array.isArray(filters))
    return { error: 'Send filters as one JSON object.', guide: guide() }

  const origin = env.COMMUNITY_ORIGIN
  if (grant) {
    const { jurisdiction, id } = filters as Data
    if ((jurisdiction !== 'federal' && jurisdiction !== 'qld') || typeof id !== 'string' || !id.trim() || id.length > 200)
      return { error: 'Use the published grant identifier.', guide: guide() }
    const readers = grantReaders(env)
    const read = name === 'read_grant_recipient' ? readers.readRecipient : readers.readProgram
    const result = await read({ jurisdiction, id, detail: 'concise' })
    if (!result.structuredContent) return JSON.parse(result.content[0].text) as Data
    const data = result.structuredContent
    return { sources: voiceSources([{ ...data, title: data.n, kind: 'grant' }], origin, 1), data }
  }

  // Use the public MCP argument schema, validators and retrieval bindings. No account,
  // generation or provider credentials are handed to the register.
  try {
    const result = await callTool({
      ASSETS: env.ASSETS, TABLE_DB: env.TABLE_DB, COMMUNITY_ORIGIN: origin, origin,
      signal, kb: corpusKb(env, signal),
    }, registryName(name), filters)
    const data = markToolResult(result)
    // Some MCP tools return paged items + url, others rows + citations + opax_url.
    // A methodology note alone would mask the linked register, notably for salary
    // determinations hosted outside OPAX. Only offer readable record pages here.
    const entries = Array.isArray(data.items) ? data.items : data.rows
    const records = Array.isArray(entries) ? entries.filter((r): r is Data => !!r && typeof r === 'object' && !Array.isArray(r)) : []
    const citations = (data.citations ?? []).map(c => ({ title: c.text, url: c.url }))
    const analysis = name === 'contracts' && data.statistics
    const links = voiceSources(analysis ? records : [...citations, ...records], origin, 24)
      .filter(s => !/\.(?:json|csv|gz)(?:$|[?#])/i.test(s.url) && new URL(s.url).pathname !== '/methods')
      .slice(0, analysis ? 10 : 6)
    const sources = data.error ? [] : links.length ? links : voiceSources([{
      opax_url: data.opax_url, url: data.url, title: registerGuide(name).title,
    }], origin, 1)
    // Preserve limits and cursors even when the voice excerpt cuts a long list short.
    const { notes, coverage, total, next_cursor, next_offset, ...details } = data
    return {
      sources, data: { notes, coverage, total, next_cursor, next_offset, ...details },
      ...(data.machine_notice ? { machine_notice: data.machine_notice } : {}),
    }
  } catch (error) {
    if (error instanceof ToolInputError) return { error: error.message, guide: guide() }
    throw error
  }
}
