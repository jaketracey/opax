/**
 * Shared machinery for the Ask dossier: read several registers at once through their own tool
 * handlers, and return each register's records side by side with their links.
 *
 * A brief adds no data and no joins of its own. Every record is a citation one of the existing
 * tools already publishes; this module only bounds them in time and size and groups them by source.
 */
import { clip, fold, siteUrl } from './record-common'
import { object, records, sourceUrl, type RecordRow } from './published-records'
import { readToolAsset, type StructuredToolResult, type ToolArgs, type ToolCitation, type ToolEnv } from './types'

/** The neutrality line every brief carries. The second sentence is the site's own wording. */
export const BRIEF_NOTE = 'These are separate public records shown side by side. An association does not prove influence.'
/** One register read can take this long before the brief goes on without it. */
export const BRIEF_SECTION_MS = 7_000
/** The whole result stays well inside Ask's 16 KiB tool-result limit, with room for its adapter. */
export const BRIEF_BYTES = 11_500
const RECORD_CHARS = 380
/** Published files one dossier may read, and one section's share. A Worker request has a subrequest limit, and a question can ask for two dossiers. */
export const BRIEF_READS = 50
export const SECTION_READS = 12
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length

export interface BriefSection {
  /** The reader's name for the register, e.g. "Pay" or "Contracts". */
  source: string
  /** The registry tool these records come from, for a follow-up call. */
  tool: string
  /** Arguments that reopen this section in its own tool for more depth. */
  more?: ToolArgs
  /** Most records to keep (default 3). */
  max?: number
  /** Keep count citations too (they are left out by default: a brief lists records). */
  counts?: boolean
  /** Words added after each record's text when the record is about something other than the subject (their party, their seat). */
  aside?: string
  /** The OPAX page for this section when a record names none of its own. */
  page?: string
  /** Published files this section may read (default SECTION_READS). */
  reads?: number
  run: (env: ToolEnv) => Promise<StructuredToolResult>
}
export interface BriefRecord { label: string; opax_url: string; source_url?: string }
interface Gathered { section: BriefSection; records: BriefRecord[]; citations: ToolCitation[]; total?: number; notes: string[]; state: 'held' | 'none' | 'unavailable' }

const external = (env: ToolEnv, value: unknown) => { const url = sourceUrl(value); return url && !url.startsWith(siteUrl(env, '/')) ? url : undefined }
const own = (env: ToolEnv, value: unknown) => { const url = sourceUrl(value); return url && url.startsWith(siteUrl(env, '/')) && !/\.json(?:$|[?#])/.test(url) ? url : undefined }
const first = <T>(values: unknown[], pick: (value: unknown) => T | undefined) => { for (const value of values) { const found = pick(value); if (found) return found } }

/** One section's records: each of the tool's own citations, with the OPAX page and the source link beside it. */
function gather(env: ToolEnv, section: BriefSection, result: StructuredToolResult): Gathered {
  const cites = (Array.isArray(result.citations) ? result.citations : []).filter(c => c && typeof c.text === 'string' && c.text.trim() && sourceUrl(c.url) && (section.counts || c.kind !== 'count'))
  // A tool lists one record citation per row, sometimes after a count: match each record to its row for the row's own links.
  const rows = records(result.rows), plain = cites.filter(c => c.kind !== 'count'), aligned = plain.length === rows.length
  // A read that matched no row holds nothing, whatever its tool says about the miss.
  const picked = rows.length && rows[0].held !== false ? cites.slice(0, section.max ?? 3) : []
  const page = own(env, result.opax_url) ?? (section.page ? siteUrl(env, section.page) : siteUrl(env, '/search'))
  const out: Gathered = { section, records: [], citations: [], notes: (Array.isArray(result.notes) ? result.notes : []).filter((n): n is string => typeof n === 'string'), state: picked.length ? 'held' : 'none',
    ...(typeof result.total === 'number' && result.total > picked.length ? { total: result.total } : {}) }
  picked.forEach(cite => {
    const row: RecordRow = aligned && cite.kind !== 'count' ? rows[plain.indexOf(cite)] : {}
    const aside = section.aside ? ` (${section.aside})` : ''
    const text = clip(cite.text, RECORD_CHARS - aside.length) + aside
    const opax = own(env, cite.url) ?? first([row.full_record_url, row.opax_url, row.url], v => own(env, v)) ?? page
    const source = external(env, cite.url) ?? first([row.source_url, row.url, row.report_url, row.latest_diary_url], v => external(env, v))
    out.records.push({ label: clip(text, 70), opax_url: opax, ...(source ? { source_url: source } : {}) })
    // In a brief a pay record is one record among several, so it travels as a plain record: the structured
    // remuneration field belongs to the pay tools' own single-figure answers (annual_reports gives it in full).
    const { remuneration: _remuneration, ...plainCite } = cite
    out.citations.push({ ...plainCite, kind: 'record', text, url: sourceUrl(cite.url)! })
  })
  return out
}

interface Reads { used: number; seen: Map<string, Promise<unknown>>; read: (path: string) => Promise<unknown> }
const READS = Symbol('brief reads')
type Counted = ToolEnv & { [READS]?: Reads }
/**
 * The env every part of one dossier reads through. Each published file is read once and shared; a new file counts
 * against the reader's own share and the dossier's total, and a reader past either limit fails (its section is
 * reported as unavailable) instead of reading on.
 */
export function counted(env: ToolEnv, share = SECTION_READS): ToolEnv {
  const outer = env as Counted
  const reads: Reads = outer[READS] ?? { used: 0, seen: new Map(), read: (() => { const { asset: _asset, signal: _signal, ...plain } = env; return (path: string) => env.asset ? env.asset(path) : readToolAsset(plain, path) })() }
  let mine = 0
  const asset = (path: string) => {
    const held = reads.seen.get(path)
    if (held) return held
    if (mine >= share || reads.used >= BRIEF_READS) return Promise.reject(new Error('Brief read limit reached'))
    mine++; reads.used++
    const next = reads.read(path)
    reads.seen.set(path, next)
    // A failed read is not kept, so a later section can try it again.
    next.catch(() => { if (reads.seen.get(path) === next) reads.seen.delete(path) })
    return next
  }
  return { ...env, asset, [READS]: reads } as Counted
}
/** A lookup that names the subject, inside the same time limit as a section. Null when it fails or runs out of time. */
export async function within<T>(env: ToolEnv, run: (env: ToolEnv) => Promise<T>, ms = BRIEF_SECTION_MS): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try { return await Promise.race([run(env), new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), ms) })]) }
  catch { env.signal?.throwIfAborted(); return null }
  finally { if (timer !== undefined) clearTimeout(timer) }
}

/** Run one section inside its own time limit. A slow or failed register is reported, never fatal. */
async function read(env: ToolEnv, section: BriefSection, ms: number): Promise<Gathered> {
  const empty = (state: Gathered['state']): Gathered => ({ section, records: [], citations: [], notes: [], state })
  const limit = AbortSignal.timeout(ms), signal = env.signal ? AbortSignal.any([env.signal, limit]) : limit
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const result = await Promise.race([section.run(counted({ ...env, signal }, section.reads ?? SECTION_READS)), new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), ms) })])
    if (!result || result.error) return empty('unavailable')
    return gather(env, section, result)
  } catch {
    // The question's own cancellation still ends the brief.
    env.signal?.throwIfAborted()
    return empty('unavailable')
  } finally { if (timer !== undefined) clearTimeout(timer) }
}

export interface BriefInput { kind: 'person' | 'body' | 'organisation'; subject: string; opax_url: string; sections: BriefSection[]; lead?: ToolCitation[]; extra?: Record<string, unknown>; ms?: number
  /** Registers this brief leaves to their own tool, with the call that reads them. */
  also?: { source: string; tool: string; arguments: ToolArgs }[] }

/** Read every section at once and lay the records out by source. */
export async function brief(plain: ToolEnv, input: BriefInput): Promise<StructuredToolResult> {
  const env = counted(plain)
  const gathered = await Promise.all(input.sections.map(section => read(env, section, input.ms ?? BRIEF_SECTION_MS)))
  env.signal?.throwIfAborted()
  const held = gathered.filter(g => g.state === 'held')
  const notes = [BRIEF_NOTE, ...new Set(held.flatMap(g => g.notes.slice(0, 1).map(n => clip(n, 220))))].slice(0, 9)
  const result = (): StructuredToolResult => ({
    subject: input.subject, kind: input.kind, ...input.extra,
    rows: held.map(g => ({ source: g.section.source, records: g.records, ...(g.total ? { total: g.total } : {}), ...(g.section.more ? { more: { tool: g.section.tool, arguments: g.section.more } } : {}) })),
    no_records: gathered.filter(g => g.state === 'none').map(g => g.section.source),
    unavailable: gathered.filter(g => g.state === 'unavailable').map(g => g.section.source),
    ...(input.also?.length ? { also: input.also } : {}),
    citations: [...input.lead ?? [], ...held.flatMap(g => g.citations)],
    notes: [...notes, ...(held.length ? ['Each source lists a few records, enough for an overview. For more on one source, call the tool named in its more.', 'no_records lists the registers read that hold nothing under this name; that is not proof nothing exists.'] : ['No register read holds a record under this name. Check the spelling, or try another kind.'])],
    opax_url: input.opax_url,
  })
  // Trim the longest section first, so every source keeps at least one record.
  while (bytes(result()) > BRIEF_BYTES) {
    const longest = held.reduce((a, b) => b.records.length > a.records.length ? b : a, held[0])
    if (!longest || longest.records.length <= 1) break
    longest.records.pop(); longest.citations.pop()
  }
  return result()
}
/** Keep the first record for each distinct value of a row field, so one debate or one body does not fill a section. */
export function distinct(result: StructuredToolResult, field: string): StructuredToolResult {
  const rows = records(result.rows), plain = (result.citations ?? []).filter(c => c.kind !== 'count')
  if (plain.length !== rows.length) return result
  const seen = new Set<string>(), keep = rows.map(row => { const key = String(row[field] ?? ''); if (seen.has(key)) return false; seen.add(key); return true })
  return { ...result, rows: rows.filter((_, i) => keep[i]), citations: result.citations.filter(c => c.kind === 'count' || keep[plain.indexOf(c)]) }
}
/** A name without its company suffix, for an exact comparison: "Thales Australia Limited" is "thales australia". */
export const plainName = (name: unknown) => fold(name).replace(/^the /, '').replace(/[.,]/g, '').replace(/(?: (?:pty|ltd|limited|inc|incorporated))+$/, '').trim()
const WORD = /[\p{L}\p{N}]/u
/**
 * Does this published name denote the subject? Its own name, or its name with more words after it
 * ("Woodside" is "Woodside Energy Ltd"). A name that only contains the letters is someone else:
 * "ANZ" is not "Allianz", "FAMANZ" or "Vanguard ANZ". With exact, only the name itself.
 */
export function sameName(value: unknown, names: readonly string[], exact = false): boolean {
  const have = plainName(value)
  return !!have && names.map(plainName).filter(Boolean).some(name => have === name || !exact && have.startsWith(name) && !WORD.test(have[name.length]))
}
/** Is the subject named in this text as whole words? "ANZ" is in "ANZ Plus" and not in "ANZAC Day Cup". */
export function mentions(text: unknown, names: readonly string[]): boolean {
  const have = fold(text)
  return names.map(fold).filter(Boolean).some(name => {
    for (let at = have.indexOf(name); at >= 0; at = have.indexOf(name, at + 1)) if (!(at > 0 && WORD.test(have[at - 1])) && !(at + name.length < have.length && WORD.test(have[at + name.length]))) return true
    return false
  })
}
/**
 * Keep only the records that are about the subject. The registers search by the letters of a name, so each
 * section says how one of its rows names the subject. Where a tool's records do not pair with its rows, the
 * section is kept only when every row passes; otherwise it is left out. A count of the wider search goes too.
 */
export function only(result: StructuredToolResult, about: (row: RecordRow) => boolean): StructuredToolResult {
  const rows = records(result.rows), plain = (Array.isArray(result.citations) ? result.citations : []).filter(c => c.kind !== 'count')
  const { total: _total, ...rest } = result
  if (plain.length !== rows.length) return rows.length && rows.every(about) ? { ...rest, citations: plain } : { ...rest, rows: [], citations: [] }
  const keep = rows.map(about)
  return { ...rest, rows: rows.filter((_, i) => keep[i]), citations: plain.filter((_, i) => keep[i]) }
}
/** Keep a result only when all its rows are about one thing (one body, one agency): several means the name was not resolved. */
export function single(result: StructuredToolResult, key: (row: RecordRow) => string): StructuredToolResult {
  return new Set(records(result.rows).map(key)).size > 1 ? { ...result, rows: [], citations: [] } : result
}
export { object, records }
