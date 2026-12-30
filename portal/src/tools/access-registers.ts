/** Published access projections retain small samples; missing rows and URLs stay missing. */
import { lobbyingEntry, lobbyingText, lobbyingSources } from '../../public/lobbying.js'
import { clip, fold, readableDate, readableRange, siteUrl } from './record-common'
import { boundedValue, inWindow, object, publishedResult, records, sourceUrl, validWindow, wordsMatch, type RecordRow } from './published-records'
import { readToolAsset, type ToolCitation, type ToolDefinition } from './types'

const normal = (value: unknown) => fold(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const jurisdictionOf = (value: unknown) => normal(value).split(' ').filter(Boolean)
const same = (a: unknown, b: unknown) => normal(a) === normal(b)
const tuple = (r: RecordRow) => JSON.stringify([r.minister, r.organisation, r.jurisdiction, r.date, r.purpose].map(normal))
// Preserve the existing detail ID for a description's first occurrence.
const meetingKey = (r: RecordRow) => r.description_occurrence ? tuple(r) + '#' + r.description_occurrence : tuple(r)
const hasWords = (v: unknown) => /[\p{L}\p{N}]/u.test(String(v))

// A retrospective registration can have a lodgement date later than its cease date.
// Retain both source fields, but never use them as an interval or infer activity dates.
const retrospective = (r: RecordRow) => !!(r.from && r.to && String(r.from) > String(r.to))
const fitsDates = (r: RecordRow) => retrospective(r)
  ? `registered ${readableDate(r.from)}, ceased ${readableDate(r.to)}`
  : readableRange(r.from, r.to)

export const tool: ToolDefinition = {
  name: 'access_registers',
  description: 'Query published ministerial diaries, lobbying records and the Foreign Influence Transparency Scheme (FITS). Filter minister, organisation, lobbyist, client, jurisdiction and dates; use offset for rows or record_id for detail. Meetings: who met a minister or which ministers met an organisation. Lobbyists: lobbyist filters named firms. Queensland has client lists without firm names and logged contacts. FITS: organisation/lobbyist filters registrant, client filters foreign principal, minister filters a named registrant. Dates are the meeting date (some are reporting-period starts), the first client listing or first logged contact, as labelled, or overlap with the FITS registration interval. Unknown status is excluded from current and ceased filters. Rows are a retained sample of each profile: retained_matches is a sample count, and published_totals are all-time, so dated questions use explicitly dated rows. Registration or a meeting does not establish influence or wrongdoing.',
  inputSchema: { type: 'object', additionalProperties: false, properties: {
    register: { type: 'string', enum: ['meetings', 'lobbyists', 'fits'] },
    minister: { type: 'string', minLength: 2, maxLength: 120 }, organisation: { type: 'string', minLength: 2, maxLength: 200 },
    lobbyist: { type: 'string', minLength: 2, maxLength: 200 }, client: { type: 'string', minLength: 2, maxLength: 200 },
    jurisdiction: { type: 'string', enum: ['federal', 'nsw', 'qld', 'vic', 'sa', 'wa'] },
    since: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' }, until: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
    status: { type: 'string', enum: ['all', 'current', 'ceased'] },
    record_id: { type: 'string', pattern: '^a[0-9]{14}-[mlf][a-f0-9]{16}$' },
    limit: { type: 'integer', minimum: 1, maximum: 8 }, offset: { type: 'integer', minimum: 0, maximum: 100000 },
  }, required: ['register'], examples: [{ register: 'meetings', minister: 'Chris Minns', since: '2026-04-01', until: '2026-06-30' }, { register: 'lobbyists', client: 'Westpac' }, { register: 'fits', minister: 'Tony Abbott', status: 'current' }] },
  identifierFields: ['minister'],
  validate: args => validWindow(args) && ['organisation', 'lobbyist', 'client'].every(k => !args[k] || hasWords(args[k])) &&
    (args.register !== 'meetings' || !args.lobbyist && !args.status) && (args.register !== 'lobbyists' || !args.minister) &&
    (args.register !== 'fits' || !args.jurisdiction || args.jurisdiction === 'federal') &&
    (!args.record_id || !['minister', 'organisation', 'lobbyist', 'client', 'jurisdiction', 'since', 'until', 'status', 'offset'].some(k => args[k] !== undefined)),
  stepLabel: args => ({ label: 'Checking access registers', arg: clip(args.minister ?? args.client ?? args.organisation ?? args.lobbyist ?? args.register, 40) }),
  async handler(env, args) {
    const fits = args.register === 'fits', path = fits ? '/fits.json' : '/access.json', data = object(await readToolAsset(env, path)), meta = object(data.meta)
    if (!Object.keys(meta).length || !(fits ? ['by_entity', 'people'] : ['ministers', 'donors']).every(key => data[key] && typeof data[key] === 'object' && !Array.isArray(data[key]))) throw new Error('Access projection unavailable')
    const stamp = String(meta.generated ?? '').replace(/\D/g, '').slice(0, 14)
    if (!/^\d{14}$/.test(stamp)) throw new Error('Access snapshot unavailable')
    const ministers = Object.entries(object(data.ministers)).map(([key, value]) => ({ key, ...object(value) } as RecordRow))
    const aliases = object(data.aliases)
    const ministerMatches = (r: RecordRow) => !args.minister || same(r.name ?? r.minister, args.minister) || same(r.page, args.minister) ||
      typeof aliases[normal(args.minister)] === 'string' && (r.key === aliases[normal(args.minister)] || same(r.minister, object(object(data.ministers)[String(aliases[normal(args.minister)])]).name))
    const selectedMinisters = ministers.filter(m => ministerMatches(m) && (!args.jurisdiction || m.jurisdiction === args.jurisdiction))
    const donors: RecordRow[] = Object.entries(object(data.donors)).map(([name, value]) => ({ name, ...object(value) }))
    // The published snapshot ID stays stable across display changes and filters.
    const lobbyingKeys = new Map<RecordRow, unknown[]>()
    let rows: RecordRow[] = [], complete = fits, unknownDates = 0, unknownStatus = 0
    let published_totals: RecordRow | null = null
    let lobbyingGap = ''
    if (fits) {
      const unique = new Map<string, RecordRow>()
      for (const bucket of ['by_entity', 'people']) for (const [lookup, values] of Object.entries(object(data[bucket]))) for (const r of records(values)) {
        const key = JSON.stringify([r.registrant, r.principal, r.from, r.to, r.status, r.url, r.activities])
        const previous = unique.get(key)
        if (previous) (previous.lookup_names as string[]).push(lookup)
        else unique.set(key, { ...r, lookup_names: [lookup], jurisdiction: 'federal', source_url: sourceUrl(r.url), date_basis: retrospective(r)
          ? r.activity_from ? 'registered activity dates' : 'activity dates unavailable for retrospective registration'
          : 'registration interval overlap' })
      }
      rows = [...unique.values()]
    } else if (args.register === 'lobbyists') {
      // A full client name must not silently include a longer name containing it.
      const selected = [args.client, args.organisation].reduce<RecordRow[]>((choices, term) => {
        if (!term) return choices
        const exact = choices.filter(d => same(term, d.name))
        return exact.length ? exact : choices.filter(d => wordsMatch(term, [d.name]))
      }, donors)
      for (const donor of selected) for (const r of records(donor.lobbyists)) {
        if (args.jurisdiction && !jurisdictionOf(r.jurisdiction).includes(String(args.jurisdiction))) continue
        const entry = lobbyingEntry(r, args.jurisdiction ? String(args.jurisdiction) : undefined)
        const row = {
          client: donor.name, organisation: donor.name, lobbyist: entry.firm,
          jurisdiction: args.jurisdiction || r.jurisdiction, evidence_type: entry.type,
          date: entry.type === 'contact_log' ? entry.firstContact : entry.listed,
          date_basis: entry.type === 'contact_log' ? 'first logged contact' : entry.type === 'client_list' ? 'undated client list'
            : entry.listed ? 'earliest client listing' : 'listing date unavailable for this scope',
          first_contact: entry.firstContact, status: entry.status,
          status_scope: entry.status === 'unknown' ? 'registration status unconfirmed' : 'client listing in the selected registers',
          evidence: lobbyingText(entry, readableDate), source_url: sourceUrl(r.source_url ?? r.url),
          ...(args.record_id ? { register_directories: lobbyingSources([entry]) } : {}),
        }
        lobbyingKeys.set(row, [donor.name, r.firm, r.jurisdiction, r.registered ?? null, r.ceased ? 'ceased' : 'current'])
        rows.push(row)
      }
      if (selected.length === 1 && (args.client || args.organisation)) {
        const d = selected[0]
        const retained = records(d.lobbyists)
        const total = typeof d.lobbyists_total === 'number' && Number.isSafeInteger(d.lobbyists_total) ? d.lobbyists_total : null
        complete = retained.length === total
        if (total !== null && retained.length < total) {
          lobbyingGap = `Before filters, this snapshot has details for ${retained.length} of ${total} lobbying records for this client. Missing entries cannot be searched.`
        }
        if (!args.since && !args.until && !args.jurisdiction && !args.lobbyist && (!args.status || args.status === 'all') && total !== null) {
          const registered = retained.filter(r => lobbyingEntry(r).registers.length).length
          published_totals = { client: d.name, entries: total, ...(complete ? { firms: registered } : {}),
            basis: 'Entries can include contact logs and client lists. Firms count only named register matches, across all dates.' }
        }
      }
    } else {
      const unique = new Map<string, RecordRow>()
      // Repeated descriptions can be separate source rows. Pair them one at a
      // time across the minister and organisation views, never within a profile.
      const addProfile = (entries: RecordRow[]) => {
        const seen = new Map<string, number>()
        for (const row of entries) {
          const description = tuple(row)
          const occurrence = (seen.get(description) ?? 0) + 1
          seen.set(description, occurrence)
          if (occurrence > 1) row.description_occurrence = occurrence
          const key = meetingKey(row)
          if (!unique.has(key)) unique.set(key, row)
        }
      }
      for (const m of ministers) addProfile(records(m.recent).map(r => ({
        minister: m.name, minister_key: m.key, organisation: r.org, jurisdiction: m.jurisdiction, date: r.date, purpose: r.purpose,
        source_url: sourceUrl(r.source_url ?? r.url), latest_diary_url: sourceUrl(m.latest_pdf), date_basis: 'exported date; reporting-period start may replace an absent source meeting date', view: 'minister recent external meetings' })))
      for (const donor of donors) addProfile(records(donor.meetings).map(r => ({
        minister: r.minister, page: r.page, organisation: donor.name, jurisdiction: r.jurisdiction, date: r.date, purpose: r.purpose,
        source_url: sourceUrl(r.source_url ?? r.url), date_basis: 'exported date; reporting-period start may replace an absent source meeting date', view: 'organisation profile recent meetings' })))
      rows = [...unique.values()]
      if (args.minister && selectedMinisters.length === 1) {
        const m = selectedMinisters[0]
        if (!args.organisation && !args.client && !args.since && !args.until) published_totals = { minister: m.name, meetings: m.meetings_total, external_meetings: m.external_total, basis: 'all published minister-profile meetings, including internal government meetings; not dated' }
        if ((args.organisation || args.client) && !args.since && !args.until) {
          const exact = (Array.isArray(m.by_org) ? m.by_org as unknown[][] : []).find(r => same(r[0], args.organisation ?? args.client))
          if (exact && (!args.client || same(exact[0], args.client))) published_totals = { minister: m.name, organisation: exact[0], meetings: exact[1], basis: 'published all-time minister-profile count for this exact organisation label; not dated' }
        }
        // Minister recent lists exclude internal meetings, and cannot establish all-meeting totals.
        complete = false
      } else if (!args.minister && (args.organisation || args.client)) {
        const selected = donors.filter(d => (!args.organisation || wordsMatch(args.organisation, [d.name])) && (!args.client || wordsMatch(args.client, [d.name])))
        if (selected.length === 1) {
          const d = selected[0]
          const originals = records(d.meetings)
          complete = same(args.organisation ?? args.client, d.name) && Number.isSafeInteger(d.meetings_total) && originals.length === d.meetings_total && new Set(originals.map(r => tuple({ ...r, organisation: d.name }))).size === originals.length
          // Use this one complete projection when available; do not add another view's samples.
          if (complete) rows = originals.map(r => ({ ...r, organisation: d.name, source_url: sourceUrl(r.source_url ?? r.url), date_basis: 'exported date; reporting-period start may replace an absent source meeting date', view: 'organisation profile meetings' }))
          if (!args.since && !args.until && !args.jurisdiction && Number.isSafeInteger(d.meetings_total)) published_totals = { organisation: d.name, meetings: d.meetings_total, basis: 'all published organisation-profile meetings; not dated' }
        }
      }
    }
    rows = await Promise.all(rows.map(async r => {
      const identity = fits ? [r.registrant, r.principal, r.from, r.to, r.status, r.url, r.activities] : args.register === 'meetings' ? meetingKey(r) : lobbyingKeys.get(r)
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(identity))))].map(n => n.toString(16).padStart(2, '0')).join('').slice(0, 16)
      return { ...r, record_id: `a${stamp}-${fits ? 'f' : args.register === 'meetings' ? 'm' : 'l'}${hash}` }
    }))
    const matches = rows.filter(r => {
      if (args.record_id && args.record_id !== r.record_id || args.jurisdiction && !jurisdictionOf(r.jurisdiction).includes(String(args.jurisdiction))) return false
      if (!fits && args.minister && !ministerMatches({ ...r, key: r.minister_key })) return false
      if (args.register !== 'lobbyists' && args.organisation && !wordsMatch(args.organisation, [fits ? r.registrant : r.organisation])) return false
      if (args.register !== 'lobbyists' && args.client && !wordsMatch(args.client, [fits ? r.principal : r.client ?? r.organisation])) return false
      if (args.lobbyist && !wordsMatch(args.lobbyist, [fits ? r.registrant : r.lobbyist])) return false
      if (fits && args.minister && !(Array.isArray(r.lookup_names) ? r.lookup_names : []).some(name => same(name, args.minister)) && !same(r.registrant, args.minister)) return false
      if (args.status && args.status !== 'all' && args.status !== r.status) {
        if (r.status === 'unknown') unknownStatus++
        return false
      }
      if (args.since || args.until) {
        if (fits) {
          const inverted = retrospective(r)
          const start = inverted ? r.activity_from : r.from, end = inverted ? r.activity_to : r.to
          if (!start) { unknownDates++; return false }
          return (!args.until || String(start) <= String(args.until)) && (!args.since || !end || String(end) >= String(args.since))
        }
        if (!r.date) unknownDates++
        return inWindow(r.date, args)
      }
      return true
    })
    if (unknownStatus) complete = false
    const offset = Number(args.offset) || 0, limit = args.record_id ? 1 : Number(args.limit) || 5
    const picked: RecordRow[] = matches.slice(offset, offset + limit).map(r => ({ ...boundedValue(r, args.record_id ? 1200 : 500) as RecordRow,
      source_status: r.source_url ? 'original register entry' : 'original entry URL omitted by export; OPAX projection only',
      full_record_url: sourceUrl(r.source_url) ?? siteUrl(env, path), follow_up: { register: args.register, record_id: r.record_id } }))
    const notes = [fits ? 'Counts cover distinct registration terms in the published FITS projection for matched entities and people, not all registrations in the original register.'
      : args.register === 'lobbyists' ? 'Counts cover grouped lobbying records for matched clients. Older snapshots can omit entries. Register directories on record detail are search pages, not individual citations.'
      : 'The access export retains at most eight recent meetings per profile and may omit original entry URLs. Sample counts are not complete register counts.',
      ...(lobbyingGap ? [lobbyingGap] : []),
      'Meetings and registrations do not establish influence or wrongdoing. A latest diary PDF may cover a different period and is not used as an older meeting citation.',
      ...(args.register === 'meetings' ? ['Minister recent lists contain external meetings only. All-time minister totals also include internal government meetings. Repeated descriptions within a profile remain separate rows. Matching descriptions across profiles are paired in order. Without source IDs we cannot count distinct meetings.', 'Date filters use exported dates. The exporter can substitute reporting-period start for a missing meeting date and does not retain date precision.'] : []),
      ...(args.register === 'lobbyists' ? ['Queensland contact dates show the first logged contact. A client list without a firm cannot identify who represented the client. Merged dates are withheld where the source cannot be distinguished.'] : []),
      ...(unknownStatus ? ['Some records have no confirmed registration status and are excluded from this filter.'] : []),
      ...(unknownDates ? ['Some potentially matching records lack usable dates for this period. The count may be incomplete.'] : []),
      ...(matches.length ? [] : ['No retained record matches. This does not establish that no such meeting, client or registration exists.'])]
    const citations: ToolCitation[] = picked.map(r => ({ kind: 'record', url: sourceUrl(r.source_url) ?? siteUrl(env, path),
      text: clip(fits ? `${r.registrant} registered for ${r.principal} (${[r.country, r.status, fitsDates(r), r.activity_from ? `registered activities ${readableRange(r.activity_from, r.activity_to)}` : ''].filter(Boolean).join(', ')}): ${(Array.isArray(r.activities) ? r.activities : []).join('; ')}.${r.date_note ? ` ${r.date_note}` : ''}` : args.register === 'meetings' ? `${r.minister} has an exported meeting entry with ${r.organisation}, dated ${r.date ?? 'date not published'} (${r.jurisdiction}; date may be reporting-period start). ${r.purpose ?? ''}${r.source_url ? '' : ' Original entry URL is omitted from the export.'}` : `${r.client}${r.lobbyist ? ' — ' + r.lobbyist : ''}. ${r.evidence}. Registration status ${r.status}.${r.source_url ? '' : ' Original entry URL omitted from the export.'}`, 1300) }))
    const scope = ['minister', 'organisation', 'lobbyist', 'client', 'jurisdiction', 'since', 'until', 'status'].filter(k => args[k] !== undefined).map(k => `${k} ${args[k]}`).join(', ') || 'all published retained profiles'
    const count: ToolCitation = { kind: 'count', url: siteUrl(env, path), text: `${matches.length} retained ${args.register === 'lobbyists' ? 'lobbying' : args.register} descriptions match ${scope} in this published projection. ${complete && !unknownDates ? 'This is a complete count within that projection.' : 'This is a sample count, not a complete count for the requested register or period.'}${published_totals ? ' Separately, undated profile totals: ' + JSON.stringify(published_totals) : ''}` }
    return publishedResult(picked, [count, ...citations], { register: args.register, total: matches.length, counts: { retained_matches: matches.length,
      exact_count: complete && !unknownDates ? matches.length : null, complete_for_projection: complete && !unknownDates, date_unavailable: unknownDates },
      published_totals, offset, next_offset: offset + picked.length < matches.length ? offset + picked.length : null, truncated: offset + picked.length < matches.length,
      snapshot: meta.generated, notes })
  },
}
